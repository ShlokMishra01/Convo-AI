const { google } = require("googleapis");
const CommunicationProvider = require("../models/communicationProviderModel");
const Conversation = require("../models/conversationModel");
const { decrypt } = require("../utils/encryption");
const { resolveTenantScope } = require("../utils/tenantScope");
const { resolveAiCredentials } = require("../utils/aiKey");
const { transcribeWithGroq } = require("./aiProvider");
const { normalizeSegments, assembleTranscript } = require("./conversationSummaryUtils");
const {
  createConversation,
  validateAudioFile,
  scheduleConversationProcessing,
  dataScope,
} = require("./conversationAgentService");

const MEET_READONLY_SCOPE = "https://www.googleapis.com/auth/meetings.space.readonly";
const clean = (value, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function googleClient(credentials) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_CALENDAR_REDIRECT_URL || process.env.GOOGLE_REDIRECT_URL;
  if (!clientId || !clientSecret || !redirectUri) throw new Error("Google OAuth is not configured");
  const auth = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
  auth.setCredentials({ access_token: credentials.access_token, refresh_token: credentials.refresh_token, expiry_date: credentials.expires_in });
  return auth;
}

async function listPages(list, params, field) {
  const output = [];
  let pageToken;
  do {
    const response = await list({ ...params, pageSize: 100, ...(pageToken ? { pageToken } : {}) });
    output.push(...(response.data[field] || []));
    pageToken = response.data.nextPageToken;
  } while (pageToken && output.length < 5000);
  return output;
}

async function getGoogleMeetStatus(scope) {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.GOOGLE_CALENDAR_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_CALENDAR_REDIRECT_URL || process.env.GOOGLE_REDIRECT_URL;
  const oauthConfigured = Boolean(clientId && clientSecret && redirectUri);

  const [provider, aiCredentials] = await Promise.all([
    CommunicationProvider.findOne({
      agencyId: scope.agencyId,
      userId: scope.userId,
      type: "calendar",
      provider: "google_calendar",
      isActive: true,
      connectionStatus: "connected",
    })
      .select("+credentials")
      .lean(),
    resolveAiCredentials(scope.agencyId),
  ]);

  let credentials = null;
  if (provider?.credentials) {
    try {
      credentials = JSON.parse(decrypt(provider.credentials));
    } catch {
      credentials = null;
    }
  }

  const scopeList = String(credentials?.scope || "")
    .split(/\s+/)
    .filter(Boolean);
  const googleConnected = Boolean(provider && credentials && (credentials.access_token || credentials.refresh_token));
  const meetScopeGranted = googleConnected && scopeList.includes(MEET_READONLY_SCOPE);

  return {
    oauthConfigured,
    googleConnected,
    meetScopeGranted,
    needsReauth: googleConnected && !meetScopeGranted,
    aiTranscriptionReady: Boolean(aiCredentials.groq),
    aiAnalysisReady: Boolean(aiCredentials.groq || aiCredentials.gemini),
  };
}

async function syncRecentMeetings(req) {
  if (req.body?.consentConfirmed !== true) throw Object.assign(new Error("Confirm that you have permission to import and process recordings or transcripts from the selected meetings"), { status: 400 });
  const scope = await resolveTenantScope(req);
  const provider = await CommunicationProvider.findOne({ agencyId: scope.agencyId, userId: scope.userId, type: "calendar", provider: "google_calendar", isActive: true, connectionStatus: "connected" }).select("+credentials");
  if (!provider) throw Object.assign(new Error("Connect a Google account first"), { status: 409 });
  const credentials = JSON.parse(decrypt(provider.credentials));
  const auth = googleClient(credentials);
  const meet = google.meet({ version: "v2", auth });
  const days = Math.max(1, Math.min(30, Number.parseInt(req.body.days || "30", 10)));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  let records;
  try {
    records = await listPages(meet.conferenceRecords.list.bind(meet.conferenceRecords), { filter: `start_time >= "${since}"` }, "conferenceRecords");
  } catch (error) {
    if (error.code === 401 || error.code === 403) throw Object.assign(new Error("Google Meet access is missing. Reconnect Google Calendar and grant the Google Meet read-only permission."), { status: 403 });
    throw error;
  }

  const result = { scanned: records.length, imported: 0, duplicates: 0, withoutTranscript: 0, failed: 0 };
  for (const record of records) {
    try {
      const transcripts = await listPages(meet.conferenceRecords.transcripts.list.bind(meet.conferenceRecords.transcripts), { parent: record.name }, "transcripts");
      const ready = transcripts.filter((item) => item.state === "FILE_GENERATED");
      if (!ready.length) { result.withoutTranscript += 1; continue; }
      const participants = await listPages(meet.conferenceRecords.participants.list.bind(meet.conferenceRecords.participants), { parent: record.name }, "participants");
      const byParticipant = new Map(participants.map((item) => [item.name, item]));
      for (const transcriptResource of ready) {
        const entries = await listPages(meet.conferenceRecords.transcripts.entries.list.bind(meet.conferenceRecords.transcripts.entries), { parent: transcriptResource.name }, "transcriptEntries");
        if (!entries.length) { result.withoutTranscript += 1; continue; }
        const start = record.startTime ? new Date(record.startTime).getTime() : 0;
        const normalizedParticipants = participants.map((item) => ({ externalId: item.name, name: item.signedinUser?.displayName || item.anonymousUser?.displayName || participantDisplayName(item) || "", email: item.signedinUser?.email || "", role: "unknown" }));
        const segments = entries.map((entry) => {
          const participant = byParticipant.get(entry.participant);
          const speakerName = participant?.signedinUser?.displayName || participant?.anonymousUser?.displayName || participant?.phoneUser?.displayName || "";
          const toOffset = (value) => value && start ? Math.max(0, new Date(value).getTime() - start) : undefined;
          return { speakerId: entry.participant || null, speakerName: speakerName || null, startMs: toOffset(entry.startTime), endMs: toOffset(entry.endTime), text: entry.text || "" };
        }).filter((segment) => segment.text.trim());
        const transcript = segments.map((segment) => `${segment.speakerName || "Speaker"}: ${segment.text}`).join("\n");
        if (transcript.length < 20) { result.withoutTranscript += 1; continue; }
        const imported = await createConversation(scope, {
          source: "google_meet",
          sourceLabel: "Google Meet",
          externalConversationId: `${record.name}:${transcriptResource.name}`,
          title: `Google Meet · ${record.startTime ? new Date(record.startTime).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }) : "Completed meeting"}`,
          startedAt: record.startTime,
          durationSeconds: record.startTime && record.endTime ? Math.max(0, Math.round((new Date(record.endTime) - new Date(record.startTime)) / 1000)) : undefined,
          participants: normalizedParticipants,
          transcript,
          segments,
          consentConfirmed: true,
          consentBasis: "user_confirmed",
          sourceMetadata: { provider: "google_meet", conferenceRecord: record.name, transcriptResource: transcriptResource.name },
        });
        if (imported.error) result.failed += 1;
        else if (imported.duplicate) result.duplicates += 1;
        else result.imported += 1;
      }
    } catch (error) {
      result.failed += 1;
      console.error("[Google Meet] Meeting ingestion failed:", error.code || error.name || "error");
    }
  }
  return { scope, result };
}

function participantDisplayName(item) {
  return item?.signedinUser?.displayName || item?.anonymousUser?.displayName || item?.phoneUser?.displayName || "";
}

async function startCompanionCapture(scope, input = {}) {
  if (input.consentConfirmed !== true) {
    throw Object.assign(new Error("Confirm participant consent before starting Google Meet capture"), { status: 400 });
  }
  const meetingCode = clean(input.meetingCode, 64);
  const meetingUrl = clean(input.meetingUrl, 500);
  const idempotencyKey = clean(input.idempotencyKey, 240) || (meetingCode && input.sessionId ? `meet-companion:${meetingCode}:${clean(input.sessionId, 120)}` : null);
  const externalConversationId = clean(input.externalConversationId, 240) || null;

  if (idempotencyKey || externalConversationId) {
    const query = dataScope(scope, {
      ...(externalConversationId ? { source: "google_meet", externalConversationId } : { idempotencyKey }),
    });
    const existing = await Conversation.findOne(query);
    if (existing) {
      return {
        conversation: existing,
        duplicate: true,
        resumable: existing.processingStatus === "awaiting_transcript",
      };
    }
  }

  const participants = Array.isArray(input.participants)
    ? input.participants.slice(0, 50).map((p) => ({
        name: clean(p?.name, 150),
        email: clean(p?.email, 320).toLowerCase(),
        role: ["internal", "external", "unknown"].includes(p?.role) ? p.role : "unknown",
      }))
    : [];

  const startedAt = input.startedAt && !Number.isNaN(new Date(input.startedAt).getTime()) ? new Date(input.startedAt) : new Date();
  const title = clean(input.title, 240) || (meetingCode ? `Google Meet · ${meetingCode}` : "Google Meet Companion Capture");

  const conversation = new Conversation({
    agencyId: scope.agencyId,
    userId: scope.userId,
    source: "google_meet",
    sourceLabel: "Google Meet Companion",
    externalConversationId,
    idempotencyKey,
    title,
    startedAt,
    participants,
    transcript: "",
    segments: [],
    consent: {
      confirmed: true,
      basis: "user_confirmed",
      confirmedBy: scope.userId,
      confirmedAt: new Date(),
    },
    processingStatus: "awaiting_transcript",
    processingStage: "received",
    sourceMetadata: {
      provider: "google_meet_companion",
      captureMode: "batch_tab_audio",
      meetingCode: meetingCode || null,
      meetingUrl: meetingUrl || null,
    },
  });

  try {
    await conversation.save();
  } catch (error) {
    if (error.code === 11000 && (idempotencyKey || externalConversationId)) {
      const query = dataScope(scope, {
        ...(externalConversationId ? { source: "google_meet", externalConversationId } : { idempotencyKey }),
      });
      const existing = await Conversation.findOne(query);
      if (existing) {
        return {
          conversation: existing,
          duplicate: true,
          resumable: existing.processingStatus === "awaiting_transcript",
        };
      }
    }
    throw error;
  }

  return { conversation, duplicate: false, resumable: true };
}

async function appendCompanionChunk(scope, conversationId, { file, offsetMs = 0, speakerName = null, transcribeFn = transcribeWithGroq } = {}) {
  const conversation = await Conversation.findOne(dataScope(scope, { _id: conversationId }));
  if (!conversation) throw Object.assign(new Error("Conversation not found"), { status: 404 });
  if (conversation.processingStatus !== "awaiting_transcript") {
    throw Object.assign(new Error("This capture session has already been finalized"), { status: 409 });
  }

  validateAudioFile(file);
  const credentials = await resolveAiCredentials(scope.agencyId);
  if (!credentials.groq) {
    throw Object.assign(new Error("Configure a Groq API key in workspace AI settings before transcribing captured audio"), { status: 503 });
  }

  const transcription = await transcribeFn(
    credentials.groq,
    file.buffer,
    file.originalname || "meet-chunk.webm",
    file.mimetype || "audio/webm",
    { includeSegments: true, language: clean(process.env.GROQ_TRANSCRIPTION_LANGUAGE, 5) || undefined }
  );

  const baseOffset = Number.isFinite(Number(offsetMs)) && Number(offsetMs) >= 0 ? Math.round(Number(offsetMs)) : 0;
  const newSegments = Array.isArray(transcription.segments) && transcription.segments.length
    ? transcription.segments.map((seg) => ({
        speakerId: null,
        speakerName: clean(speakerName, 150) || null,
        startMs: baseOffset + (Number.isFinite(Number(seg.startMs)) ? Number(seg.startMs) : 0),
        endMs: seg.endMs != null ? baseOffset + Number(seg.endMs) : undefined,
        text: seg.text,
      }))
    : [{
        speakerId: null,
        speakerName: clean(speakerName, 150) || null,
        startMs: baseOffset,
        text: transcription.text,
      }];

  const mergedSegments = normalizeSegments([...(conversation.segments || []), ...newSegments]);
  const assembled = assembleTranscript({ segments: mergedSegments });
  conversation.segments = mergedSegments;
  conversation.transcript = assembled.rawTranscript.slice(0, 500000);
  conversation.processingStage = "transcribing";
  await conversation.save();

  return {
    conversation,
    addedSegments: newSegments.length,
    totalSegments: mergedSegments.length,
    transcriptLength: conversation.transcript.length,
  };
}

async function completeCompanionCapture(scope, conversationId, input = {}, { scheduleFn = scheduleConversationProcessing } = {}) {
  const conversation = await Conversation.findOne(dataScope(scope, { _id: conversationId }));
  if (!conversation) throw Object.assign(new Error("Conversation not found"), { status: 404 });
  if (conversation.processingStatus !== "awaiting_transcript") {
    return { conversation, duplicate: true, queued: ["received", "processing"].includes(conversation.processingStatus) };
  }

  if (Number.isFinite(Number(input.durationSeconds)) && Number(input.durationSeconds) >= 0) {
    conversation.durationSeconds = Math.round(Number(input.durationSeconds));
  }

  if (Array.isArray(input.segments) && input.segments.length > 0 && !(conversation.segments || []).length) {
    const normalized = normalizeSegments(input.segments);
    conversation.segments = normalized;
    conversation.transcript = assembleTranscript({ segments: normalized }).rawTranscript.slice(0, 500000);
  } else if (typeof input.transcript === "string" && input.transcript.trim().length > conversation.transcript.length) {
    conversation.transcript = input.transcript.trim().slice(0, 500000);
  }

  if (!conversation.transcript || conversation.transcript.trim().length < 20) {
    conversation.processingStatus = "failed";
    conversation.processingStage = "failed";
    conversation.processingError = "No usable speech was captured from the meeting";
    await conversation.save();
    return { conversation, error: conversation.processingError, queued: false };
  }

  conversation.processingStatus = "received";
  conversation.processingStage = "analyzing";
  conversation.processingError = "";
  await conversation.save();
  scheduleFn(scope, conversation._id);

  return { conversation, queued: true };
}

module.exports = {
  MEET_READONLY_SCOPE,
  getGoogleMeetStatus,
  syncRecentMeetings,
  startCompanionCapture,
  appendCompanionChunk,
  completeCompanionCapture,
};
