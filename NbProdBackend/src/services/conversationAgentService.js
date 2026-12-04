const crypto = require("crypto");
const fsSync = require("fs");
const fs = require("fs/promises");
const path = require("path");
const mongoose = require("mongoose");
const Conversation = require("../models/conversationModel");
const ConversationContact = require("../models/conversationContactModel");
const ConversationAction = require("../models/conversationActionModel");
const Lead = require("../models/leadModel");
const Category = require("../models/categoryModel");
const { resolveAiCredentials } = require("../utils/aiKey");
const { analyzeConversation, buildTranscriptMatcher, transcribeWithGroq } = require("./aiProvider");
const {
  MAX_AUDIO_BYTES,
  validateAudioFileHeader,
  transcribeLargeAudio,
} = require("./audioProcessingService");
const {
  DEFAULT_SINGLE_PASS_MAX_CHARS,
  DEFAULT_CHUNK_MAX_CHARS,
  DEFAULT_CHUNK_OVERLAP_CHARS,
  normalizeSegments,
  assembleTranscript,
  chunkTranscript,
  buildSinglePassPrompt,
  buildChunkExtractionPrompt,
  buildSynthesisPrompt,
  buildDashboardAnalytics,
} = require("./conversationSummaryUtils");
const { normalizePhone } = require("../utils/phoneNormalization");
const { leadScopedFilter, isWorkspaceManager } = require("../utils/tenantScope");

const MAX_TRANSCRIPT_CHARS = 500000;
const MAX_PARTICIPANTS = 50;
const STORAGE_ROOT = path.resolve(
  process.env.CONVERSATION_STORAGE_DIR || path.join(__dirname, "../../storage/conversations")
);

const clean = (value, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";
const normalizedEmail = (value) => clean(value, 320).toLowerCase();
const normalizedName = (value) => clean(value, 150).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const slug = (value) => clean(value, 100).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "action";
const evidenceText = (value) => clean(value, 1000).replace(/\\["']/g, "").replace(/^["'`]+|["'`]+$/g, "").replace(/\s+/g, " ").trim();
const hasTranscriptEvidence = (quote, transcript) => Boolean(evidenceText(quote) && buildTranscriptMatcher(transcript)(quote));

const dataScope = (scope, extra = {}) => {
  const filter = { agencyId: scope.agencyId, ...extra };
  if (!isWorkspaceManager(scope)) filter.userId = scope.userId;
  return filter;
};

function retentionDate() {
  const configuredDays = Number.parseInt(process.env.CONVERSATION_RETENTION_DAYS || "90", 10);
  const days = Number.isFinite(configuredDays) ? Math.max(1, Math.min(configuredDays, 3650)) : 90;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function normalizeParticipants(input) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, MAX_PARTICIPANTS).map((participant) => ({
    externalId: clean(participant?.externalId, 200) || null,
    name: clean(participant?.name, 150),
    email: normalizedEmail(participant?.email),
    phone: clean(participant?.phone, 80),
    company: clean(participant?.company, 200),
    location: clean(participant?.location, 200),
    role: ["internal", "external", "unknown"].includes(participant?.role) ? participant.role : "unknown",
  }));
}

function sourceContact(participants) {
  const participant = participants.find((item) => item.role === "external") || participants[0];
  if (!participant) return {};
  const [firstName = "", ...last] = participant.name.split(/\s+/).filter(Boolean);
  return {
    firstName,
    lastName: last.join(" "),
    email: participant.email,
    phone: participant.phone,
    company: participant.company,
    location: participant.location,
  };
}

function fieldIsQuoted(value, quote, transcript, field) {
  if (value === null || value === undefined || !quote || !transcript) return false;
  const cleanValue = clean(String(value), 320);
  if (!cleanValue || !transcript.toLocaleLowerCase().includes(quote.toLocaleLowerCase())) return false;
  if (field === "email") return quote.toLocaleLowerCase().includes(cleanValue.toLocaleLowerCase());
  if (field === "phone") {
    const digits = normalizePhone(cleanValue).replace(/\D/g, "");
    return digits.length >= 7 && normalizePhone(quote).replace(/\D/g, "").includes(digits);
  }
  return quote.toLocaleLowerCase().includes(cleanValue.toLocaleLowerCase());
}

function verifiedIdentity(proposal, transcript) {
  const identity = proposal?.structuredData?.identity || {};
  const evidence = proposal?.structuredData?.fieldEvidence || proposal?.fieldEvidence || {};
  const verified = {};
  for (const field of ["firstName", "lastName", "email", "phone", "company", "location"]) {
    const fact = evidence[field];
    if (!fact || typeof fact !== "object") continue;
    const value = fact.value ?? identity[field];
    const quote = clean(fact.quote || fact.evidence, 1000);
    const confidence = Number(fact.confidence);
    if (confidence >= 0.9 && fieldIsQuoted(value, quote, transcript, field)) {
      verified[field] = { value: field === "email" ? normalizedEmail(String(value)) : clean(String(value), 320), quote, confidence };
    }
  }
  return verified;
}

function identityValues(participants, verified) {
  const fromParticipants = sourceContact(participants);
  const result = { ...fromParticipants };
  for (const [field, fact] of Object.entries(verified)) {
    if (!result[field]) result[field] = fact.value;
  }
  result.email = normalizedEmail(result.email);
  result.phone = clean(result.phone, 80);
  result.company = clean(result.company, 200);
  result.location = clean(result.location, 200);
  return result;
}

async function findVisibleLead(scope, identity, explicitLeadId) {
  if (explicitLeadId) {
    return Lead.findOne(leadScopedFilter(scope, { _id: explicitLeadId }));
  }
  const filter = leadScopedFilter(scope, {});
  if (identity.email) {
    const byEmail = await Lead.findOne({ ...filter, email: normalizedEmail(identity.email) });
    if (byEmail) return byEmail;
  }
  if (identity.phone) {
    const phone = normalizePhone(identity.phone);
    if (phone) {
      const byPhone = await Lead.findOne({ ...filter, $or: [{ normalizedPhone: phone }, { phone: identity.phone }] });
      if (byPhone) return byPhone;
    }
  }
  return null;
}

async function findContact(scope, identity, explicitContactId, explicitLeadId) {
  if (explicitContactId) return ConversationContact.findOne(dataScope(scope, { _id: explicitContactId }));
  const lead = await findVisibleLead(scope, identity, explicitLeadId);
  if (lead) {
    const linked = await ConversationContact.findOne(dataScope(scope, { linkedLeadId: lead._id }));
    if (linked) return { contact: linked, lead };
    return { contact: null, lead };
  }

  const email = normalizedEmail(identity.email);
  const phone = normalizePhone(identity.phone);
  if (email) {
    const byEmail = await ConversationContact.findOne(dataScope(scope, { emailNormalized: email }));
    if (byEmail) return { contact: byEmail, lead: null };
  }
  if (phone) {
    const byPhone = await ConversationContact.findOne(dataScope(scope, { phoneNormalized: phone }));
    if (byPhone) return { contact: byPhone, lead: null };
  }
  const company = normalizedName(identity.company);
  const fullName = normalizedName(`${identity.firstName || ""} ${identity.lastName || ""}`);
  if (company && fullName) {
    const candidates = await ConversationContact.find(dataScope(scope, { companyNormalized: company })).limit(20);
    const exact = candidates.find((candidate) => normalizedName(`${candidate.firstName} ${candidate.lastName}`) === fullName);
    if (exact) return { contact: exact, lead: exact.linkedLeadId ? await findVisibleLead(scope, {}, exact.linkedLeadId) : null };
  }
  return { contact: null, lead: null };
}

async function getConversationMemory(agencyId, contactId, currentId) {
  if (!contactId) return { memory: "", count: 0 };
  const previous = await Conversation.find({ agencyId, contactId, _id: { $ne: currentId }, processingStatus: { $in: ["processed", "review_required"] } })
    .select("title startedAt createdAt analysis.summary analysis.structuredData.requirements")
    .sort({ startedAt: -1, createdAt: -1 }).limit(5).lean();
  if (!previous.length) return { memory: "", count: 0 };
  const entries = previous.reverse().map((item) => {
    const date = item.startedAt || item.createdAt;
    const label = date ? new Date(date).toISOString().slice(0, 10) : "Previous interaction";
    const summary = clean(item.analysis?.summary, 600);
    const reqs = JSON.stringify(item.analysis?.structuredData?.requirements || {});
    return `- ${label} (${clean(item.title, 100) || "Conversation"}): ${summary}; known requirements: ${reqs}`;
  });
  while (entries.length > 1 && entries.join("\n").length > 5000) {
    entries.shift();
  }
  return { memory: entries.join("\n").slice(0, 5000), count: entries.length };
}

async function analyzeFullConversation({
  conversation,
  memory = "",
  credentials = {},
  analyzeFn = analyzeConversation,
  singlePassMaxChars = Number(process.env.CONVERSATION_SINGLE_PASS_MAX_CHARS) || DEFAULT_SINGLE_PASS_MAX_CHARS,
  chunkMaxChars = Number(process.env.CONVERSATION_CHUNK_MAX_CHARS) || DEFAULT_CHUNK_MAX_CHARS,
  chunkOverlapChars = Number(process.env.CONVERSATION_CHUNK_OVERLAP_CHARS) || DEFAULT_CHUNK_OVERLAP_CHARS,
  clients,
} = {}) {
  const { formattedTranscript } = assembleTranscript(conversation);
  if (!formattedTranscript || formattedTranscript.length < 20) {
    throw new Error("No usable transcript was produced; the imported source is retained for retry");
  }

  if (formattedTranscript.length <= singlePassMaxChars) {
    const prompt = buildSinglePassPrompt(conversation, memory, formattedTranscript);
    const proposal = await analyzeFn({
      credentials,
      prompt,
      transcript: formattedTranscript,
      mode: "analysis",
      requireSummary: true,
      requireDetailedSummary: true,
      clients,
    });
    return { ...proposal, chunkCount: 1, transcriptForVerification: formattedTranscript };
  }

  const chunks = chunkTranscript(formattedTranscript, { maxChars: chunkMaxChars, overlapChars: chunkOverlapChars });
  const chunkExtractions = [];
  for (const chunk of chunks) {
    const chunkPrompt = buildChunkExtractionPrompt(conversation, chunk, chunks.length);
    const extracted = await analyzeFn({
      credentials,
      prompt: chunkPrompt,
      transcript: chunk.text,
      mode: "chunk",
      requireSummary: true,
      requireDetailedSummary: false,
      clients,
    });
    chunkExtractions.push({
      chunkIndex: chunk.index + 1,
      totalChunks: chunks.length,
      provider: extracted.provider || null,
      summary: extracted.summary,
      meetingPurposeSignals: extracted.meetingPurposeSignals || null,
      participantNotes: extracted.participantNotes || [],
      requirements: extracted.requirements || {},
      questions: extracted.questions || [],
      decisions: extracted.decisions || [],
      objections: extracted.objections || [],
      agreements: extracted.agreements || [],
      commitments: extracted.commitments || [],
      intentChanges: extracted.intentChanges || [],
      positiveSignals: extracted.positiveSignals || [],
      negativeSignals: extracted.negativeSignals || [],
      unresolvedMatters: extracted.unresolvedMatters || [],
      engagementTimeline: extracted.engagementTimeline || [],
      keyFacts: extracted.keyFacts || [],
      fieldEvidence: extracted.fieldEvidence || {},
      nextSteps: extracted.nextSteps || [],
    });
  }

  const synthesisPrompt = buildSynthesisPrompt(conversation, memory, chunkExtractions);
  try {
    const synthesized = await analyzeFn({
      credentials,
      prompt: synthesisPrompt,
      transcript: formattedTranscript,
      mode: "analysis",
      requireSummary: true,
      requireDetailedSummary: true,
      clients,
    });
    return {
      ...synthesized,
      chunkCount: chunks.length,
      transcriptForVerification: formattedTranscript,
    };
  } catch (err) {
    if (!/truncated|max_tokens|maxOutputTokens/i.test(String(err.message || ""))) throw err;
    // Staged split fallback when combined JSON + 13-section report exceeds output budget
    const structuredOnly = await analyzeFn({
      credentials,
      prompt: `${synthesisPrompt}\n\nIMPORTANT: Set "detailedSummary" to a brief placeholder string; focus all tokens on complete structuredData, summary, successEvaluation, fieldEvidence, and suggestedActions.`,
      transcript: formattedTranscript,
      mode: "analysis",
      requireSummary: true,
      requireDetailedSummary: false,
      clients,
    });
    const reportOnly = await analyzeFn({
      credentials,
      prompt: `Generate ONLY a JSON object {"detailedSummary": "...markdown..."} containing the comprehensive 13-section adaptive business report (sections A through M) from these ordered chunk findings and summary.\n\nSummary: ${structuredOnly.summary}\n\nChunk Findings:\n${JSON.stringify(chunkExtractions)}`,
      transcript: formattedTranscript,
      mode: "report_only",
      requireSummary: false,
      requireDetailedSummary: true,
      clients,
    });
    return {
      ...structuredOnly,
      detailedSummary: reportOnly.detailedSummary,
      chunkCount: chunks.length,
      transcriptForVerification: formattedTranscript,
    };
  }
}

function buildAnalysisRecord(proposal, { memory = "", memoryCount = 0, segments = [] } = {}) {
  return {
    summary: clean(proposal.summary, 5000),
    detailedSummary: clean(proposal.detailedSummary, 30000),
    outcome: clean(proposal.successEvaluation, 500),
    structuredData: proposal.structuredData || {},
    fieldEvidence: proposal.structuredData?.fieldEvidence || proposal.fieldEvidence || {},
    suggestedActions: Array.isArray(proposal.suggestedActions) ? proposal.suggestedActions : [],
    dashboardAnalytics: buildDashboardAnalytics(proposal.structuredData, segments),
    previousContextUsed: Boolean(memory),
    previousContextCount: memoryCount,
    chunkCount: proposal.chunkCount || 1,
  };
}

function isValidPcmWav(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return false;
  const riffEnd = buffer.readUInt32LE(4) + 8;
  if (riffEnd > buffer.length || riffEnd < 44) return false;
  let hasFormat = false;
  let hasAudioData = false;
  for (let offset = 12; offset + 8 <= riffEnd;) {
    const chunkName = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const chunkEnd = offset + 8 + chunkSize;
    if (chunkEnd > riffEnd) return false;
    if (chunkName === "fmt " && chunkSize >= 16) hasFormat = true;
    if (chunkName === "data" && chunkSize > 0) hasAudioData = true;
    offset = chunkEnd + (chunkSize % 2);
  }
  return hasFormat && hasAudioData;
}

async function ensureConversationCategory(userId, agencyId) {
  let category = await Category.findOne({ agencyId, category: "Conversation Imports" });
  if (category) return category;
  try {
    return await Category.create({ ownerEmail: userId, agencyId, category: "Conversation Imports", type: "inbound" });
  } catch (error) {
    if (error.code === 11000) return Category.findOne({ agencyId, category: "Conversation Imports" });
    throw error;
  }
}

async function ensureLeadForContact(scope, contact) {
  if (contact.linkedLeadId) {
    const existing = await Lead.findOne(leadScopedFilter(scope, { _id: contact.linkedLeadId }));
    if (existing) return existing;
  }
  if (!contact.phone) return null;
  const normalizedPhoneNumber = normalizePhone(contact.phone);
  const validPhone = /^(\+\d{7,15}|\d{10}|\d{11}|\d{12})$/.test(normalizedPhoneNumber);
  if (!validPhone) return null;
  const existing = await findVisibleLead(scope, { email: contact.email, phone: contact.phone });
  if (existing) {
    contact.linkedLeadId = existing._id;
    await contact.save();
    return existing;
  }
  const category = await ensureConversationCategory(scope.userId, scope.agencyId);
  if (!category) return null;
  try {
    const lead = await Lead.create({
      user: scope.userId,
      agencyId: scope.agencyId,
      firstName: contact.firstName || undefined,
      lastName: contact.lastName || "",
      email: contact.email || undefined,
      phone: contact.phone,
      normalizedPhone: normalizedPhoneNumber,
      category: category._id,
      leadSource: "other",
      leadSourceProvider: "conversation_agent",
      leadStage: "New",
      // Imported conversation contacts must not enter the outbound call queue.
      queueStatus: "completed",
      totalAttempts: 0,
      requirements: contact.profile?.requirements || {},
    });
    contact.linkedLeadId = lead._id;
    await contact.save();
    return lead;
  } catch (error) {
    // A concurrent import can win the lead insert. Re-read the matching lead.
    if (error.code === 11000) {
      const existing = await findVisibleLead(scope, { email: contact.email, phone: contact.phone });
      if (existing) {
        contact.linkedLeadId = existing._id;
        await contact.save();
        return existing;
      }
    }
    throw error;
  }
}

async function createActionOnce(conversation, action) {
  const actionKey = `${conversation._id}:${action.key}`;
  const existing = await ConversationAction.findOne({ agencyId: conversation.agencyId, actionKey });
  if (existing) return existing;
  try {
    return await ConversationAction.create({
      agencyId: conversation.agencyId,
      userId: conversation.userId,
      conversationId: conversation._id,
      contactId: conversation.contactId || null,
      leadId: conversation.leadId || null,
      actionKey,
      type: action.type,
      status: action.status,
      requiresApproval: action.requiresApproval,
      title: clean(action.title, 300) || "Review conversation action",
      description: clean(action.description, 5000),
      payload: action.payload || {},
      evidence: clean(action.evidence, 3000),
      confidence: Number.isFinite(Number(action.confidence)) ? Math.max(0, Math.min(1, Number(action.confidence))) : null,
      dueAt: action.dueAt && !Number.isNaN(new Date(action.dueAt).getTime()) ? new Date(action.dueAt) : null,
      audit: [{ event: action.status === "pending_approval" ? "proposed_for_approval" : "created", userId: conversation.userId }],
    });
  } catch (error) {
    if (error.code === 11000) return ConversationAction.findOne({ agencyId: conversation.agencyId, actionKey });
    throw error;
  }
}

async function matchOrCreateContact(scope, conversation, identity, verified) {
  let match = await findContact(scope, identity, null, conversation.leadId);
  let contact = match?.contact || null;
  let lead = match?.lead || null;

  if (!contact && lead) {
    contact = await ConversationContact.create({
      agencyId: scope.agencyId,
      userId: scope.userId,
      linkedLeadId: lead._id,
      firstName: lead.firstName || "",
      lastName: lead.lastName || "",
      email: normalizedEmail(lead.email),
      emailNormalized: normalizedEmail(lead.email),
      phone: lead.phone || "",
      phoneNormalized: normalizePhone(lead.phone),
      company: lead.companyName || lead.company || "",
      companyNormalized: normalizedName(lead.companyName || lead.company || ""),
      lastConversationAt: conversation.startedAt || new Date(),
    });
  }

  if (!contact && (identity.firstName || identity.lastName || identity.email || identity.phone || identity.company)) {
    const contactValues = {
      agencyId: scope.agencyId,
      userId: scope.userId,
      firstName: clean(identity.firstName, 150),
      lastName: clean(identity.lastName, 150),
      email: normalizedEmail(identity.email),
      emailNormalized: normalizedEmail(identity.email),
      phone: clean(identity.phone, 80),
      phoneNormalized: normalizePhone(identity.phone),
      company: clean(identity.company, 200),
      companyNormalized: normalizedName(identity.company),
      location: clean(identity.location, 200),
      lastConversationAt: conversation.startedAt || new Date(),
      identityEvidence: Object.entries(verified).map(([field, fact]) => ({ field, quote: fact.quote, confidence: fact.confidence, conversationId: conversation._id })),
    };
    try {
      contact = await ConversationContact.create(contactValues);
    } catch (error) {
      if (error.code !== 11000) throw error;
      contact = await findContact(scope, identity, null, null).then((found) => found?.contact || null);
    }
  }

  if (contact) {
    contact.lastConversationAt = conversation.startedAt || new Date();
    const verifiedFields = [];
    for (const field of ["firstName", "lastName", "email", "phone", "company", "location"]) {
      const fact = verified[field];
      if (!fact) continue;
      const storedField = field === "email" ? "emailNormalized" : field === "phone" ? "phoneNormalized" : field;
      const value = field === "email" ? normalizedEmail(fact.value) : field === "phone" ? normalizePhone(fact.value) : clean(fact.value, 320);
      const previous = field === "email" ? contact.emailNormalized : field === "phone" ? contact.phoneNormalized : contact[field];
      if (!previous) {
        if (field === "email") { contact.email = value; contact.emailNormalized = value; }
        else if (field === "phone") { contact.phone = clean(fact.value, 80); contact.phoneNormalized = value; }
        else contact[storedField] = value;
        if (field === "company") contact.companyNormalized = normalizedName(value);
        verifiedFields.push({ field, value, evidence: fact.quote });
      }
    }
    await contact.save();
    if (verifiedFields.length) {
      await createActionOnce(conversation, {
        key: "confirmed-profile-update",
        type: "update_contact",
        status: "executed",
        requiresApproval: false,
        title: "Save explicitly stated contact details",
        description: "Added contact fields that were directly supported by transcript quotes.",
        payload: { fields: verifiedFields.map(({ field, value }) => ({ field, value })) },
        evidence: verifiedFields.map((item) => `${item.field}: “${item.evidence}”`).join("\n"),
        confidence: Math.min(...verifiedFields.map((item) => verified[item.field].confidence)),
      });
    }
    lead = lead || await ensureLeadForContact(scope, contact);
  }
  return { contact, lead };
}

function explicitDate(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function createPlannedActions(conversation, proposal) {
  const actions = [];
  const structured = proposal.structuredData || {};
  const followUp = structured.followUp || {};
  const generated = Array.isArray(proposal.suggestedActions) ? proposal.suggestedActions.slice(0, 12) : [];
  const actionItems = Array.isArray(proposal.analysis?.actionItems) ? proposal.analysis.actionItems.slice(0, 12) : [];

  const taskCandidates = [];
  if (typeof followUp.nextAction === "string" && followUp.nextAction.trim() && hasTranscriptEvidence(followUp.evidence, conversation.transcript)) {
    taskCandidates.push({ title: followUp.nextAction, description: "Suggested next step from the conversation.", dueAt: followUp.suggestedDate, evidence: followUp.evidence || "", confidence: followUp.confidence });
  }
  for (const item of [...generated.filter((item) => item?.type === "task"), ...actionItems].filter((item) => hasTranscriptEvidence(item.evidence || item.quote, conversation.transcript))) {
    taskCandidates.push({ title: item.title || item.task, description: item.description || item.context || "", dueAt: item.dueAt, evidence: item.evidence || item.quote || "", confidence: item.confidence });
  }

  let index = 0;
  for (const task of taskCandidates) {
    const title = clean(task.title, 300);
    if (!title) continue;
    const key = `task-${slug(title)}-${index++}`;
    actions.push(await createActionOnce(conversation, {
      key, type: "task", status: "open", requiresApproval: false, title,
      description: task.description, dueAt: explicitDate(task.dueAt), evidence: task.evidence, confidence: task.confidence,
      payload: { recommendation: true },
    }));
  }

  index = 0;
  for (const item of generated.filter((candidate) => ["draft_email", "calendar_event"].includes(candidate?.type) && hasTranscriptEvidence(candidate.evidence || candidate.quote, conversation.transcript))) {
    const type = item.type;
    const title = clean(item.title, 300) || (type === "draft_email" ? "Review follow-up email draft" : "Review proposed calendar event");
    const key = `external-${type}-${slug(title)}-${index++}`;
    const payload = item.payload && typeof item.payload === "object" ? { ...item.payload } : {};
    if (type === "draft_email" && payload.to && !conversation.transcript.toLowerCase().includes(String(payload.to).toLowerCase())) payload.to = "";
    actions.push(await createActionOnce(conversation, {
      key, type, status: "pending_approval", requiresApproval: true, title,
      description: item.description, evidence: item.evidence || item.quote, confidence: item.confidence,
      dueAt: explicitDate(item.dueAt), payload,
    }));
  }
  return actions;
}

function validateAudioFile(file) {
  if (!file || (!Buffer.isBuffer(file.buffer) && !file.path) || file.size < 12) {
    throw Object.assign(new Error("The uploaded audio is empty or was not received correctly"), { status: 400 });
  }
  if (file.size > MAX_AUDIO_BYTES) {
    throw Object.assign(new Error(`Audio files must be ${Math.round(MAX_AUDIO_BYTES / (1024 * 1024))} MB or smaller`), { status: 413 });
  }
  const extension = path.extname(clean(file.originalname, 240)).toLowerCase();
  const allowedExtensions = new Set([".flac", ".mp3", ".mp4", ".mpeg", ".mpga", ".m4a", ".ogg", ".oga", ".wav", ".webm", ".aac", ".opus"]);
  if (!allowedExtensions.has(extension)) throw Object.assign(new Error("Unsupported audio format"), { status: 400 });
  if (Buffer.isBuffer(file.buffer)) {
    if (file.buffer.length !== file.size) {
      throw Object.assign(new Error("The uploaded audio is empty or was not received correctly"), { status: 400 });
    }
    const bytes = file.buffer;
    const signature = bytes.toString("ascii", 0, 4);
    if (extension === ".wav" && !isValidPcmWav(bytes)) {
      throw Object.assign(new Error("This file is not a valid WAV recording (expected RIFF/WAVE audio)"), { status: 400 });
    }
    if ([".ogg", ".oga", ".opus"].includes(extension) && signature !== "OggS") throw Object.assign(new Error("The uploaded OGG file does not have a valid Ogg container signature"), { status: 400 });
    if (extension === ".flac" && signature !== "fLaC") throw Object.assign(new Error("The uploaded FLAC file has an invalid audio signature"), { status: 400 });
    if ([".mp4", ".m4a"].includes(extension) && bytes.toString("ascii", 4, 8) !== "ftyp") throw Object.assign(new Error("The uploaded MP4/M4A file does not have a valid MP4 container signature"), { status: 400 });
    if ([".mp3", ".mpga", ".mpeg"].includes(extension)) {
      const isId3 = bytes.toString("ascii", 0, 3) === "ID3";
      const isMpegFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
      if (!isId3 && !isMpegFrame) throw Object.assign(new Error("The uploaded MP3 file does not contain an ID3 tag or MPEG audio frame"), { status: 400 });
    }
    if (extension === ".webm" && (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3)) throw Object.assign(new Error("The uploaded WebM file does not have a valid WebM container signature"), { status: 400 });
  }
  const mimeType = extension === ".wav" ? "audio/wav" : [".mp3", ".mpga", ".mpeg"].includes(extension) ? "audio/mpeg" : [".ogg", ".oga", ".opus"].includes(extension) ? "audio/ogg" : extension === ".flac" ? "audio/flac" : extension === ".webm" ? "audio/webm" : extension === ".aac" ? "audio/aac" : "audio/mp4";
  return { extension, mimeType };
}

function streamSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fsSync.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function persistPrivateAudio(agencyId, file) {
  if (file.path) {
    const { extension, mimeType, sizeBytes } = await validateAudioFileHeader(file.path, file.originalname);
    const relativePath = path.join(String(agencyId), `${crypto.randomUUID()}${extension}`);
    const destination = path.resolve(STORAGE_ROOT, relativePath);
    if (!destination.startsWith(`${STORAGE_ROOT}${path.sep}`)) throw Object.assign(new Error("Invalid audio path"), { status: 400 });
    await fs.mkdir(path.dirname(destination), { recursive: true });
    const sha256 = await streamSha256(file.path);
    await fs.rename(file.path, destination).catch(async () => {
      await fs.copyFile(file.path, destination);
      await fs.unlink(file.path).catch(() => {});
    });
    return {
      relativePath,
      originalName: path.basename(clean(file.originalname, 240)),
      mimeType,
      sizeBytes,
      sha256,
      expiresAt: retentionDate(),
    };
  }
  const { extension, mimeType } = validateAudioFile(file);
  const relativePath = path.join(String(agencyId), `${crypto.randomUUID()}${extension}`);
  const destination = path.resolve(STORAGE_ROOT, relativePath);
  if (!destination.startsWith(`${STORAGE_ROOT}${path.sep}`)) throw Object.assign(new Error("Invalid audio path"), { status: 400 });
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, file.buffer, { flag: "wx", mode: 0o600 });
  return {
    relativePath,
    originalName: path.basename(clean(file.originalname, 240)),
    mimeType,
    sizeBytes: file.size,
    sha256: crypto.createHash("sha256").update(file.buffer).digest("hex"),
    expiresAt: retentionDate(),
  };
}

function privateAudioPath(relativePath) {
  const absolute = path.resolve(STORAGE_ROOT, relativePath || "");
  if (!absolute.startsWith(`${STORAGE_ROOT}${path.sep}`)) throw Object.assign(new Error("Invalid audio path"), { status: 400 });
  return absolute;
}

async function createConversation(scope, input) {
  const participants = normalizeParticipants(input.participants);
  const segments = normalizeSegments(input.segments);
  const rawTranscript = typeof input.transcript === "string" ? input.transcript.trim() : "";
  const transcript = rawTranscript || (segments.length ? assembleTranscript({ segments }).rawTranscript : "");
  if (transcript.length > MAX_TRANSCRIPT_CHARS) throw Object.assign(new Error("Transcript exceeds the 500,000 character limit"), { status: 413 });
  if (!input.audio && !input.preStoredAudio && transcript.length < 20) throw Object.assign(new Error("Provide a transcript of at least 20 characters or an audio file"), { status: 400 });
  if (!input.consentConfirmed) throw Object.assign(new Error("Confirm that you are authorized to submit this conversation"), { status: 400 });

  const audio = input.preStoredAudio
    ? { ...input.preStoredAudio, expiresAt: retentionDate() }
    : input.audio
      ? await persistPrivateAudio(scope.agencyId, input.audio)
      : undefined;
  const source = input.source || (audio ? "audio_upload" : "transcript");
  const externalId = clean(input.externalConversationId, 240) || null;
  const idempotencyKey = clean(input.idempotencyKey, 240) || (audio ? `audio:${audio.sha256}` : null);
  const existingQuery = { agencyId: scope.agencyId, userId: scope.userId };
  if (externalId) Object.assign(existingQuery, { source, externalConversationId: externalId });
  else if (idempotencyKey) existingQuery.idempotencyKey = idempotencyKey;
  if (externalId || idempotencyKey) {
    const existing = await Conversation.findOne(existingQuery);
    if (existing) {
      if (audio?.relativePath) await fs.unlink(privateAudioPath(audio.relativePath)).catch(() => {});
      if (existing.processingStatus === "failed") {
        scheduleConversationProcessing(scope, existing._id, { retry: true });
        return { conversation: existing, duplicate: true, queued: true };
      }
      return { conversation: existing, duplicate: true };
    }
  }

  const conversation = new Conversation({
    agencyId: scope.agencyId,
    userId: scope.userId,
    source,
    sourceLabel: clean(input.sourceLabel, 120) || source.replace(/_/g, " "),
    externalConversationId: externalId,
    idempotencyKey,
    title: clean(input.title, 240) || "Imported conversation",
    startedAt: input.startedAt && !Number.isNaN(new Date(input.startedAt).getTime()) ? new Date(input.startedAt) : null,
    durationSeconds: Number.isFinite(Number(input.durationSeconds)) && Number(input.durationSeconds) >= 0 ? Number(input.durationSeconds) : null,
    participants,
    transcript,
    segments,
    audio,
    consent: {
      confirmed: true,
      basis: source === "demo" ? "synthetic_demo" : input.consentBasis === "provider_authorized" ? "provider_authorized" : "user_confirmed",
      confirmedBy: scope.userId,
      confirmedAt: new Date(),
    },
    processingStatus: "received",
    sourceMetadata: input.sourceMetadata && typeof input.sourceMetadata === "object" ? input.sourceMetadata : {},
    retentionUntil: retentionDate(),
  });

  try {
    await conversation.save();
  } catch (error) {
    if (audio?.relativePath) await fs.unlink(privateAudioPath(audio.relativePath)).catch(() => {});
    if (error.code === 11000 && (externalId || idempotencyKey)) {
      const duplicate = await Conversation.findOne(existingQuery);
      if (duplicate) return { conversation: duplicate, duplicate: true };
    }
    throw error;
  }
  scheduleConversationProcessing(scope, conversation._id);
  return { conversation, duplicate: false, queued: true };
}

function scheduleConversationProcessing(scope, conversationId, { retry = false } = {}) {
  Promise.resolve().then(async () => {
    try {
      const { agenda } = require("./queueService");
      await agenda.now("process-conversation-agent", {
        agencyId: String(scope.agencyId),
        userId: String(scope.userId),
        conversationId: String(conversationId),
        retry,
      });
    } catch (error) {
      console.error("[conversationAgent] Could not enqueue durable processing job; running in-process:", error.message);
      setImmediate(() => processConversation(scope, conversationId, { retry }).catch((processError) => {
        console.error("[conversationAgent] Background processing failed:", processError.message);
      }));
    }
  });
}

async function processConversation(scope, conversationId, { retry = false } = {}) {
  const filter = dataScope(scope, { _id: conversationId, ...(retry ? { processingStatus: { $in: ["failed", "received"] } } : { processingStatus: "received" }) });
  const conversation = await Conversation.findOneAndUpdate(filter, {
    $set: { processingStatus: "processing", processingStage: "transcribing", processingError: "" },
    $inc: { processingAttempts: 1 },
  }, { new: true });
  if (!conversation) {
    const current = await Conversation.findOne(dataScope(scope, { _id: conversationId }));
    if (!current) throw Object.assign(new Error("Conversation not found"), { status: 404 });
    return { conversation: current, duplicate: current.processingStatus === "processed" || current.processingStatus === "review_required" };
  }
  if (conversation.transcript) {
    conversation.processingStage = "analyzing";
    await conversation.save();
  }

  try {
    let segments = conversation.segments || [];
    if (!conversation.transcript && conversation.audio?.relativePath) {
      const credentials = await resolveAiCredentials(scope.agencyId);
      if (!credentials.groq) throw new Error("Configure a Groq key before transcribing audio");
      conversation.processingStage = "validating_audio";
      await conversation.save();
      const audioPath = privateAudioPath(conversation.audio.relativePath);
      await validateAudioFileHeader(audioPath, conversation.audio.originalName);

      conversation.processingStage = "preparing_recording";
      await conversation.save();

      conversation.processingStage = "transcribing";
      await conversation.save();

      const { merged } = await transcribeLargeAudio({
        conversation,
        filePath: audioPath,
        credentials,
        transcribeFn: transcribeWithGroq,
        language: clean(process.env.GROQ_TRANSCRIPTION_LANGUAGE, 5) || undefined,
      });

      conversation.processingStage = "merging_transcript";
      await conversation.save();

      conversation.transcript = merged.text;
      segments = merged.segments;
      conversation.segments = segments;
      conversation.processingStage = "analyzing";
      await conversation.save();
    }
    const { formattedTranscript } = assembleTranscript(conversation);
    if (conversation.transcript.length < 20 && formattedTranscript.length < 20) {
      throw new Error("No usable transcript was produced; the imported source is retained for retry");
    }

    const initialIdentity = sourceContact(conversation.participants);
    const initialMatch = await findContact(scope, initialIdentity, null, null);
    let contact = initialMatch?.contact || null;
    let linkedLead = initialMatch?.lead || null;
    if (contact) conversation.contactId = contact._id;
    if (linkedLead) conversation.leadId = linkedLead._id;

    const { memory, count: memoryCount } = await getConversationMemory(scope.agencyId, conversation.contactId, conversation._id);
    const credentials = await resolveAiCredentials(scope.agencyId);
    const proposal = await analyzeFullConversation({ conversation, memory, credentials });
    const verificationTranscript = proposal.transcriptForVerification || conversation.transcript;
    conversation.processingStage = "generating_report";
    await conversation.save();
    conversation.processingStage = "updating_dashboard";
    await conversation.save();
    conversation.processingStage = "preparing_actions";
    await conversation.save();
    const verified = verifiedIdentity(proposal, verificationTranscript);
    const identity = identityValues(conversation.participants, verified);
    const matched = await matchOrCreateContact(scope, conversation, identity, verified);
    contact = matched.contact || contact;
    linkedLead = matched.lead || linkedLead;
    conversation.contactId = contact?._id || null;
    conversation.leadId = linkedLead?._id || contact?.linkedLeadId || null;

    const actions = [];
    if (!contact) {
      actions.push(await createActionOnce(conversation, {
        key: "identify-contact",
        type: "task",
        status: "open",
        requiresApproval: false,
        title: "Review conversation and identify the contact",
        description: "The transcript did not contain a reliably identified person. Add participant details before linking it to a contact.",
        evidence: "The source did not provide a participant identifier or a quoted identity.",
        confidence: null,
        payload: { reason: "contact_unresolved" },
      }));
    }

    if (contact) {
      linkedLead = linkedLead || await ensureLeadForContact(scope, contact);
      if (linkedLead) {
        conversation.leadId = linkedLead._id;
        for (const [field, fact] of Object.entries(verified)) {
          const current = linkedLead[field];
          if (!current && ["firstName", "lastName", "email", "phone"].includes(field)) linkedLead[field] = fact.value;
        }
        const requirements = proposal.structuredData?.requirements;
        if (requirements && typeof requirements === "object") {
          linkedLead.requirements = { ...(linkedLead.requirements || {}), conversationContext: requirements };
        }
        await linkedLead.save();
      }
    }

    conversation.analysis = buildAnalysisRecord(proposal, { memory, memoryCount, segments: conversation.segments });
    conversation.markModified("analysis");
    conversation.providerUsed = proposal.provider || "unknown";
    conversation.modelUsed = proposal.model || null;
    conversation.analysisVersion = conversation.analysisVersion || 1;
    const planned = await createPlannedActions({ ...conversation.toObject(), transcript: verificationTranscript }, proposal);
    conversation.actionIds = [...new Set([...conversation.actionIds.map(String), ...actions.map((item) => String(item._id)), ...planned.map((item) => String(item._id))])].map((id) => new mongoose.Types.ObjectId(id));
    conversation.processingStatus = contact ? "processed" : "review_required";
    conversation.processingStage = "completed";
    conversation.processingError = "";
    await conversation.save();
    return { conversation, duplicate: false };
  } catch (error) {
    const message = clean(error.message, 1000).replace(process.env.GROQ_API_KEY || "\u0000", "[redacted]").replace(process.env.GEMINI_API_KEY || "\u0000", "[redacted]");
    conversation.processingStatus = "failed";
    conversation.processingStage = "failed";
    conversation.processingError = message || "Conversation processing failed";
    await conversation.save();
    return { conversation, error: conversation.processingError, duplicate: false };
  }
}

async function getPrivateAudio(conversation) {
  if (!conversation?.audio?.relativePath) return null;
  return fs.readFile(privateAudioPath(conversation.audio.relativePath));
}

async function deleteConversation(conversation) {
  if (conversation.audio?.relativePath) await fs.unlink(privateAudioPath(conversation.audio.relativePath)).catch(() => {});
  await ConversationAction.deleteMany({ conversationId: conversation._id, agencyId: conversation.agencyId });
  await Conversation.deleteOne({ _id: conversation._id, agencyId: conversation.agencyId });
}

async function cleanupExpiredConversations() {
  const expired = await Conversation.find({ retentionUntil: { $lte: new Date() } }).select("_id agencyId audio").limit(500);
  for (const item of expired) {
    if (item.audio?.relativePath) await fs.unlink(privateAudioPath(item.audio.relativePath)).catch(() => {});
    await ConversationAction.deleteMany({ conversationId: item._id, agencyId: item.agencyId });
    await Conversation.deleteOne({ _id: item._id, agencyId: item.agencyId });
  }
  return expired.length;
}

async function reanalyzeConversation(scope, conversationId, { analyzeFn } = {}) {
  const conversation = await Conversation.findOne(dataScope(scope, { _id: conversationId }));
  if (!conversation) throw Object.assign(new Error("Conversation not found"), { status: 404 });
  if (!conversation.transcript && !(conversation.segments || []).length) {
    throw Object.assign(new Error("No transcript is available to reanalyze"), { status: 400 });
  }

  if (conversation.analysis) {
    conversation.analysisHistory = [
      ...(Array.isArray(conversation.analysisHistory) ? conversation.analysisHistory.slice(-19) : []),
      {
        version: conversation.analysisVersion || 1,
        analyzedAt: conversation.updatedAt || new Date(),
        providerUsed: conversation.providerUsed || "unknown",
        modelUsed: conversation.modelUsed || null,
        analysis: conversation.analysis,
      },
    ];
  }

  const { memory, count: memoryCount } = await getConversationMemory(scope.agencyId, conversation.contactId, conversation._id);
  const credentials = await resolveAiCredentials(scope.agencyId);
  const proposal = await analyzeFullConversation({ conversation, memory, credentials, ...(analyzeFn ? { analyzeFn } : {}) });

  conversation.analysisVersion = (conversation.analysisVersion || 1) + 1;
  conversation.analysis = buildAnalysisRecord(proposal, { memory, memoryCount, segments: conversation.segments });
  conversation.markModified("analysis");
  conversation.providerUsed = proposal.provider || "unknown";
  conversation.modelUsed = proposal.model || null;
  conversation.processingStatus = conversation.contactId ? "processed" : "review_required";
  conversation.processingStage = "completed";
  conversation.processingError = "";
  await conversation.save();
  return conversation;
}

async function listContactsWithIntelligence(scope, { search = "", recentlyContactedOnly = false } = {}) {
  const filter = dataScope(scope);
  const contacts = await ConversationContact.find(filter)
    .sort({ lastConversationAt: -1, updatedAt: -1 })
    .limit(300)
    .lean();

  const contactIds = contacts.map((c) => c._id);
  const [conversations, openActions] = await Promise.all([
    Conversation.find(dataScope(scope, {
      contactId: { $in: contactIds },
      processingStatus: { $in: ["processed", "review_required"] },
    }))
      .select("contactId title startedAt createdAt providerUsed analysis.summary analysis.outcome analysis.structuredData.disposition analysis.structuredData.interestAssessment")
      .sort({ startedAt: -1, createdAt: -1 })
      .lean(),
    ConversationAction.find(dataScope(scope, {
      contactId: { $in: contactIds },
      status: { $in: ["open", "pending_approval", "approved", "awaiting_external_confirmation", "failed"] },
    }))
      .select("contactId type status")
      .lean(),
  ]);

  const convByContact = new Map();
  for (const conv of conversations) {
    const key = String(conv.contactId);
    if (!convByContact.has(key)) convByContact.set(key, []);
    convByContact.get(key).push(conv);
  }

  const actionCountByContact = new Map();
  for (const act of openActions) {
    const key = String(act.contactId);
    actionCountByContact.set(key, (actionCountByContact.get(key) || 0) + 1);
  }

  const query = clean(search, 200).toLowerCase();
  const enriched = contacts
    .map((contact) => {
      const linked = convByContact.get(String(contact._id)) || [];
      const latest = linked[0] || null;
      const latestDate = latest ? (latest.startedAt || latest.createdAt) : null;
      return {
        ...contact,
        conversationCount: linked.length,
        openActionsCount: actionCountByContact.get(String(contact._id)) || 0,
        latestConversation: latest
          ? {
              _id: latest._id,
              title: latest.title,
              date: latestDate,
              outcome: latest.analysis?.outcome || "",
              disposition: latest.analysis?.structuredData?.disposition?.value || "unknown",
              interestScore: latest.analysis?.structuredData?.interestAssessment?.score ?? null,
              interestLabel: latest.analysis?.structuredData?.interestAssessment?.label || "unknown",
              summary: latest.analysis?.summary || "",
            }
          : null,
      };
    })
    .filter((contact) => {
      if (recentlyContactedOnly && contact.conversationCount === 0) return false;
      if (!query) return true;
      const fullName = `${contact.firstName || ""} ${contact.lastName || ""}`.toLowerCase();
      return (
        fullName.includes(query) ||
        String(contact.email || "").toLowerCase().includes(query) ||
        String(contact.phone || "").toLowerCase().includes(query) ||
        String(contact.company || "").toLowerCase().includes(query)
      );
    });

  if (recentlyContactedOnly) {
    enriched.sort((a, b) => new Date(b.latestConversation?.date || 0) - new Date(a.latestConversation?.date || 0));
  }

  return enriched;
}

async function createContact(scope, input = {}) {
  const fullName = clean(input.fullName || `${input.firstName || ""} ${input.lastName || ""}`, 200);
  if (!fullName) {
    throw Object.assign(new Error("Full name is required"), { status: 400 });
  }
  const email = normalizedEmail(input.email);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Object.assign(new Error("Enter a valid email address"), { status: 400 });
  }
  const rawPhone = clean(input.phone, 80);
  const phoneNormalized = rawPhone ? normalizePhone(rawPhone) : "";
  if (!email && !rawPhone) {
    throw Object.assign(new Error("Provide at least an email address or a phone number"), { status: 400 });
  }
  if (rawPhone && (!phoneNormalized || phoneNormalized.replace(/\D/g, "").length < 7)) {
    throw Object.assign(new Error("Enter a valid phone number"), { status: 400 });
  }

  if (email) {
    const existingEmail = await ConversationContact.findOne({ agencyId: scope.agencyId, emailNormalized: email }).lean();
    if (existingEmail) {
      throw Object.assign(new Error("A contact with this email already exists in your workspace"), { status: 409, existingContactId: existingEmail._id });
    }
  }
  if (phoneNormalized) {
    const existingPhone = await ConversationContact.findOne({ agencyId: scope.agencyId, phoneNormalized }).lean();
    if (existingPhone) {
      throw Object.assign(new Error("A contact with this phone number already exists in your workspace"), { status: 409, existingContactId: existingPhone._id });
    }
  }

  const [firstName = "", ...rest] = fullName.split(/\s+/).filter(Boolean);
  const lastName = rest.join(" ");
  const company = clean(input.company, 200);

  return ConversationContact.create({
    agencyId: scope.agencyId,
    userId: scope.userId,
    firstName,
    lastName,
    email,
    emailNormalized: email,
    phone: rawPhone,
    phoneNormalized,
    company,
    companyNormalized: normalizedName(company),
    notes: clean(input.notes, 5000),
    lastConversationAt: null,
  });
}

async function getContactDetail(scope, contactId) {
  const contact = await ConversationContact.findOne(dataScope(scope, { _id: contactId })).lean();
  if (!contact) throw Object.assign(new Error("Contact not found"), { status: 404 });

  const [conversations, actions] = await Promise.all([
    Conversation.find(dataScope(scope, { contactId: contact._id }))
      .select("-audio.relativePath")
      .sort({ startedAt: -1, createdAt: -1 })
      .limit(50)
      .lean(),
    ConversationAction.find(dataScope(scope, { contactId: contact._id }))
      .sort({ createdAt: -1 })
      .limit(100)
      .lean(),
  ]);

  const latestProcessed = conversations.find((c) => ["processed", "review_required"].includes(c.processingStatus)) || conversations[0] || null;
  const commitments = conversations.flatMap((c) =>
    (c.analysis?.structuredData?.commitments || []).map((item) => ({
      ...item,
      conversationId: c._id,
      conversationTitle: c.title,
    }))
  );
  const requirementsList = conversations
    .map((c) => c.analysis?.structuredData?.requirements)
    .filter((r) => r && typeof r === "object" && Object.values(r).some(Boolean));

  return {
    contact,
    conversations,
    actions,
    tasks: actions.filter((a) => a.type === "task"),
    emailDrafts: actions.filter((a) => a.type === "draft_email"),
    commitments,
    requirements: requirementsList[0] || contact.profile?.requirements || {},
    latestRecommendedNextAction: latestProcessed?.analysis?.structuredData?.nextStep || latestProcessed?.analysis?.structuredData?.followUp || null,
  };
}

async function getWorkspaceAnalytics(scope, filters = {}) {
  const baseFilter = dataScope(scope, {
    processingStatus: { $in: ["processed", "review_required"] },
  });
  if (filters.source) baseFilter.source = clean(filters.source, 60);
  if (filters.dateFrom || filters.dateTo) {
    baseFilter.createdAt = {};
    if (filters.dateFrom) baseFilter.createdAt.$gte = new Date(filters.dateFrom);
    if (filters.dateTo) baseFilter.createdAt.$lte = new Date(filters.dateTo);
  }

  const [allProcessed, openActions] = await Promise.all([
    Conversation.find(baseFilter)
      .select("source title startedAt createdAt contactId analysis.structuredData.disposition analysis.structuredData.interestAssessment analysis.structuredData.sentiment analysis.structuredData.buyingStage")
      .sort({ startedAt: -1, createdAt: -1 })
      .lean(),
    ConversationAction.find(dataScope(scope, {
      status: { $in: ["open", "pending_approval", "approved", "awaiting_external_confirmation", "failed"] },
    }))
      .select("dueAt status type")
      .lean(),
  ]);

  const demoCount = allProcessed.filter((c) => c.source === "demo").length;
  const realConversations = filters.includeDemo === true
    ? allProcessed
    : allProcessed.filter((c) => c.source !== "demo");

  const filtered = realConversations.filter((c) => {
    const sd = c.analysis?.structuredData || {};
    if (filters.disposition && (sd.disposition?.value || "unknown") !== filters.disposition) return false;
    if (filters.buyingStage && (sd.buyingStage || "unknown") !== filters.buyingStage) return false;
    return true;
  });

  const countBy = (fn) => {
    const map = {};
    for (const c of filtered) {
      const k = fn(c) || "unknown";
      map[k] = (map[k] || 0) + 1;
    }
    return map;
  };

  const dispositions = countBy((c) => c.analysis?.structuredData?.disposition?.value || "unknown");
  const sentiments = countBy((c) => c.analysis?.structuredData?.sentiment?.label || "unknown");
  const buyingStages = countBy((c) => c.analysis?.structuredData?.buyingStage || "unknown");

  const scores = filtered
    .map((c) => Number(c.analysis?.structuredData?.interestAssessment?.score))
    .filter((s) => Number.isFinite(s));
  const averageInterest = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  const trendMap = new Map();
  for (const c of filtered) {
    const d = new Date(c.startedAt || c.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 7);
    if (!trendMap.has(key)) trendMap.set(key, { period: key, total: 0, interested: 0, accepted: 0, scores: [] });
    const entry = trendMap.get(key);
    entry.total += 1;
    const disp = c.analysis?.structuredData?.disposition?.value;
    if (disp === "interested") entry.interested += 1;
    if (disp === "accepted") entry.accepted += 1;
    const score = Number(c.analysis?.structuredData?.interestAssessment?.score);
    if (Number.isFinite(score)) entry.scores.push(score);
  }
  const interestTrends = [...trendMap.values()]
    .sort((a, b) => a.period.localeCompare(b.period))
    .slice(-12)
    .map((t) => ({
      period: t.period,
      total: t.total,
      interested: t.interested,
      accepted: t.accepted,
      averageInterest: t.scores.length ? Math.round(t.scores.reduce((a, b) => a + b, 0) / t.scores.length) : null,
    }));

  const now = Date.now();
  const followUpsDue = openActions.length;
  const overdueActions = openActions.filter((a) => a.dueAt && new Date(a.dueAt).getTime() < now).length;
  const recentlyContactedCount = new Set(filtered.map((c) => c.contactId && String(c.contactId)).filter(Boolean)).size;

  return {
    totalConversations: filtered.length,
    demoCount,
    interestedProspects: dispositions.interested || 0,
    exploringProspects: buyingStages.discovery || 0,
    acceptedOutcomes: dispositions.accepted || 0,
    stalledOpportunities: dispositions.stalled || 0,
    rejectedProspects: dispositions.rejected || 0,
    averageInterest,
    sentimentDistribution: sentiments,
    buyingStageDistribution: buyingStages,
    interestTrends,
    followUpsDue,
    overdueActions,
    recentlyContactedCount,
  };
}

async function searchProspects(scope, query = "") {
  const q = clean(query, 200).toLowerCase();
  const [contacts, conversations] = await Promise.all([
    ConversationContact.find(dataScope(scope)).sort({ lastConversationAt: -1, updatedAt: -1 }).limit(150).lean(),
    Conversation.find(dataScope(scope, { processingStatus: { $in: ["processed", "review_required", "received", "processing"] } }))
      .select("title contactId participants transcript startedAt createdAt source analysis.summary analysis.structuredData.identity")
      .sort({ startedAt: -1, createdAt: -1 })
      .limit(150)
      .lean(),
  ]);

  const convByContact = new Map();
  for (const c of conversations) {
    if (!c.contactId) continue;
    const key = String(c.contactId);
    if (!convByContact.has(key)) convByContact.set(key, c);
  }

  const results = [];
  const seenKeys = new Set();

  for (const contact of contacts) {
    const fullName = [contact.firstName, contact.lastName].filter(Boolean).join(" ").trim();
    const haystack = `${fullName} ${contact.company || ""} ${contact.email || ""} ${contact.phone || ""}`.toLowerCase();
    if (q && !haystack.includes(q)) continue;
    const latest = convByContact.get(String(contact._id)) || null;
    seenKeys.add(`contact:${contact._id}`);
    results.push({
      id: `contact:${contact._id}`,
      sourceType: "contact",
      contactId: String(contact._id),
      conversationId: latest ? String(latest._id) : null,
      conversationTitle: latest?.title || null,
      conversationDate: latest ? (latest.startedAt || latest.createdAt) : null,
      name: fullName || contact.email || contact.phone || "Unnamed contact",
      email: contact.email || "",
      phone: contact.phone || "",
      company: contact.company || "",
      matchContext: latest?.analysis?.summary || (latest ? `Latest conversation: ${latest.title}` : "Saved contact"),
    });
  }

  for (const conv of conversations) {
    const identity = conv.analysis?.structuredData?.identity || {};
    const identityName = [identity.firstName, identity.lastName].filter(Boolean).join(" ").trim();
    const participantNames = (conv.participants || []).map((p) => p.name).filter(Boolean);
    const candidateName = identityName || participantNames[0] || "";
    const transcriptSnippet = q && String(conv.transcript || "").toLowerCase().includes(q)
      ? conv.transcript.split(/\r?\n/).find((line) => line.toLowerCase().includes(q)) || ""
      : "";

    const haystack = `${candidateName} ${participantNames.join(" ")} ${identity.company || ""} ${conv.title || ""} ${transcriptSnippet}`.toLowerCase();
    if (q && !haystack.includes(q)) continue;
    if (conv.contactId && seenKeys.has(`contact:${conv.contactId}`) && !q) continue;
    if (conv.contactId && seenKeys.has(`contact:${conv.contactId}`)) continue;

    results.push({
      id: `conv:${conv._id}`,
      sourceType: "transcript_match",
      contactId: conv.contactId ? String(conv.contactId) : null,
      conversationId: String(conv._id),
      conversationTitle: conv.title,
      conversationDate: conv.startedAt || conv.createdAt,
      name: candidateName || conv.title || "Conversation participant",
      email: identity.email || "",
      phone: identity.phone || "",
      company: identity.company || "",
      matchContext: transcriptSnippet || conv.analysis?.summary || `Matched in ${conv.title}`,
    });
  }

  return results.slice(0, 50);
}

module.exports = {
  MAX_TRANSCRIPT_CHARS,
  validateAudioFile,
  createConversation,
  processConversation,
  reanalyzeConversation,
  analyzeFullConversation,
  buildAnalysisRecord,
  getConversationMemory,
  listContactsWithIntelligence,
  createContact,
  getContactDetail,
  getWorkspaceAnalytics,
  searchProspects,
  privateAudioPath,
  getPrivateAudio,
  deleteConversation,
  cleanupExpiredConversations,
  scheduleConversationProcessing,
  dataScope,
};
