const asyncHandler = require("express-async-handler");
const crypto = require("crypto");
const fsSync = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const multer = require("multer");
const { resolveTenantScope, handleScopeError } = require("../utils/tenantScope");
const {
  createConversation,
  processConversation,
  reanalyzeConversation: runReanalyzeConversation,
  scheduleConversationProcessing,
  listContactsWithIntelligence,
  createContact: createWorkspaceContact,
  getContactDetail: loadContactDetail,
  getWorkspaceAnalytics,
  searchProspects,
  privateAudioPath,
  dataScope,
  getPrivateAudio,
  deleteConversation,
} = require("../services/conversationAgentService");
const { MAX_AUDIO_BYTES, UPLOAD_CHUNK_BYTES } = require("../services/audioProcessingService");
const {
  initUploadSession,
  getUploadSession,
  uploadChunkToSession,
  completeUploadSession,
  cancelUploadSession,
} = require("../services/audioUploadService");
const { getChatHistory, askConversationQuestion } = require("../services/conversationChatService");
const { generateProspectEmail, saveProspectEmailDraft } = require("../services/prospectEmailService");
const { getProviderDiagnostics } = require("../services/aiProvider");
const { resolveAiCredentials } = require("../utils/aiKey");
const Conversation = require("../models/conversationModel");
const ConversationContact = require("../models/conversationContactModel");
const ConversationAction = require("../models/conversationActionModel");
const CommunicationProvider = require("../models/communicationProviderModel");
const calendarService = require("../services/calendarService");

const TMP_UPLOAD_DIR = path.resolve(
  process.env.CONVERSATION_STORAGE_DIR || path.join(__dirname, "../../storage/conversations"),
  "_tmp"
);

const diskStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fsSync.mkdirSync(TMP_UPLOAD_DIR, { recursive: true });
    cb(null, TMP_UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase().slice(0, 12);
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

const parseAudioUpload = multer({
  storage: diskStorage,
  limits: { fileSize: MAX_AUDIO_BYTES, files: 1 },
}).single("audio");

const upload = (req, res, next) => parseAudioUpload(req, res, (error) => {
  if (!error) return next();
  const tooLarge = error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE";
  const maxMb = Math.round(MAX_AUDIO_BYTES / (1024 * 1024));
  return res.status(tooLarge ? 413 : 400).json({
    success: false,
    message: tooLarge ? `Audio files must be ${maxMb} MB or smaller` : error instanceof multer.MulterError ? "Upload one audio file in the audio field" : "Audio upload could not be parsed",
  });
});

const parseChunkUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(UPLOAD_CHUNK_BYTES * 2, 32 * 1024 * 1024), files: 1 },
}).single("chunk");

const uploadChunkMiddleware = (req, res, next) => parseChunkUpload(req, res, (error) => {
  if (!error) return next();
  return res.status(400).json({ success: false, message: error.message || "Chunk upload could not be parsed" });
});
const scopeFor = async (req, res) => {
  try { return await resolveTenantScope(req); }
  catch (error) { handleScopeError(error, res); return null; }
};

const importConversation = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  if (req.body.source === "audio_upload" && !req.file) return res.status(400).json({ success: false, message: "Select an audio file to upload" });
  let participants = req.body.participants || [];
  let segments = req.body.segments || [];
  let sourceMetadata = req.body.sourceMetadata || {};
  for (const [key, value] of [["participants", participants], ["segments", segments], ["sourceMetadata", sourceMetadata]]) {
    if (typeof value === "string") { try { if (key === "participants") participants = JSON.parse(value); else if (key === "segments") segments = JSON.parse(value); else sourceMetadata = JSON.parse(value); } catch { return res.status(400).json({ message: `Invalid ${key} JSON` }); } }
  }
  const result = await createConversation(scope, { ...req.body, participants, segments, sourceMetadata, audio: req.file });
  const data = result.conversation?.toObject ? result.conversation.toObject() : result.conversation;
  if (data?.audio) delete data.audio.relativePath;
  res.status(result.queued ? 202 : result.error ? 202 : result.duplicate ? 200 : 201).json({ success: !result.error, duplicate: result.duplicate, data, error: result.error, processing: result.queued ? true : undefined });
});

const listConversations = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const page = Math.max(1, Number.parseInt(req.query.page || "1", 10));
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit || "20", 10)));
  const filter = dataScope(scope);
  if (req.query.status) filter.processingStatus = req.query.status;
  const [items, total] = await Promise.all([Conversation.find(filter).select("-transcript -segments -audio.relativePath").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Conversation.countDocuments(filter)]);
  res.json({ success: true, data: items, pagination: { page, limit, total } });
});

const getConversation = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const item = await Conversation.findOne(dataScope(scope, { _id: req.params.id })).lean();
  if (!item) return res.status(404).json({ message: "Conversation not found" });
  delete item.audio?.relativePath;
  res.json({ success: true, data: item });
});

const listContacts = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const items = await listContactsWithIntelligence(scope, {
    search: req.query.search || "",
    recentlyContactedOnly: req.query.recentlyContacted === "true",
  });
  res.json({ success: true, data: items });
});

const createContactHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const contact = await createWorkspaceContact(scope, req.body || {});
  res.status(201).json({ success: true, data: contact });
});

const getContactDetailHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const detail = await loadContactDetail(scope, req.params.id);
  res.json({ success: true, data: detail });
});

const reanalyzeConversationHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const conversation = await runReanalyzeConversation(scope, req.params.id);
  const data = conversation.toObject ? conversation.toObject() : conversation;
  if (data?.audio) delete data.audio.relativePath;
  res.json({ success: true, data });
});

const getChatHistoryHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const messages = await getChatHistory(scope, req.params.id);
  res.json({ success: true, data: messages });
});

const postChatMessageHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const result = await askConversationQuestion(scope, req.params.id, { question: req.body?.question });
  res.json({ success: true, data: result });
});

const draftProspectEmailHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const draft = await generateProspectEmail(scope, req.body || {});
  res.json({ success: true, data: draft });
});

const saveProspectEmailDraftHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const saved = await saveProspectEmailDraft(scope, req.body || {});
  res.status(req.body?.actionId ? 200 : 201).json({ success: true, data: saved });
});

const listActions = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const filter = dataScope(scope);
  if (req.query.status) filter.status = req.query.status;
  const [items, calendarProvider] = await Promise.all([
    ConversationAction.find(filter).sort({ status: 1, dueAt: 1, createdAt: -1 }).limit(200).lean(),
    CommunicationProvider.findOne({ agencyId: scope.agencyId, userId: scope.userId, type: "calendar", provider: "google_calendar", isActive: true, connectionStatus: "connected" }).select("_id").lean(),
  ]);
  res.json({ success: true, data: items, capabilities: { emailSmtpConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASSWORD), calendarConnected: Boolean(calendarProvider) } });
});

const updateAction = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const action = await ConversationAction.findOne(dataScope(scope, { _id: req.params.id }));
  if (!action) return res.status(404).json({ message: "Action not found" });
  const userId = scope.userId;
  const event = req.body.status;
  if (event === "external_handoff") {
    if (!action.requiresApproval || action.status !== "approved") return res.status(409).json({ message: "Approve this proposal before opening an external handoff" });
    const expectedType = action.type === "draft_email" ? "mailto" : action.type === "calendar_event" ? "google_calendar_link" : null;
    if (!expectedType || req.body.handoffType !== expectedType) return res.status(400).json({ message: "Unsupported external handoff" });
    if (action.type === "draft_email" && !action.payload?.to) return res.status(422).json({ message: "Add a real recipient address before opening this draft in Mail." });
    if (action.type === "calendar_event" && !action.payload?.startAt) return res.status(422).json({ message: "Select an exact meeting date and time before opening the calendar handoff." });
    action.status = "awaiting_external_confirmation";
    action.executionResult = { handoffType: expectedType, handedOffAt: new Date(), awaitingUserConfirmation: true };
    action.audit.push({ event: "external_handoff_opened", userId, detail: expectedType });
    await action.save();
    return res.json({ success: true, data: action });
  }
  if (event === "confirm_external") {
    if (action.status !== "awaiting_external_confirmation" || !action.requiresApproval) return res.status(409).json({ message: "There is no external handoff awaiting confirmation" });
    action.status = "completed";
    action.completedAt = new Date();
    action.executionResult = { ...(action.executionResult || {}), awaitingUserConfirmation: false, userConfirmedAt: new Date(), confirmation: action.type === "draft_email" ? "user_confirmed_sent" : "user_confirmed_created" };
    action.audit.push({ event: "external_completion_confirmed_by_user", userId });
    await action.save();
    return res.json({ success: true, data: action });
  }
  if (req.body.payload && typeof req.body.payload === "object" && !Array.isArray(req.body.payload)) {
    if (!action.requiresApproval || !["pending_approval", "approved"].includes(action.status)) return res.status(409).json({ message: "Only an unexecuted proposal can be edited" });
    const fields = action.type === "draft_email" ? ["to", "subject", "text"] : action.type === "calendar_event" ? ["startAt", "durationMinutes", "attendees"] : [];
    const updated = {};
    for (const field of fields) {
      if (req.body.payload[field] !== undefined) {
        const value = req.body.payload[field];
        if (field === "attendees") {
          if (!Array.isArray(value) || value.length > 50) return res.status(400).json({ message: "attendees must be an array of up to 50 addresses" });
          updated[field] = value.map((item) => String(item).slice(0, 320));
        } else if (field === "durationMinutes") {
          const minutes = Number(value);
          if (!Number.isFinite(minutes) || minutes < 5 || minutes > 480) return res.status(400).json({ message: "durationMinutes must be between 5 and 480" });
          updated[field] = minutes;
        } else if (field === "to" && value !== "" && (typeof value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))) {
          return res.status(400).json({ message: "Enter a valid recipient email address" });
        } else if (field === "startAt" && value !== "" && (typeof value !== "string" || Number.isNaN(new Date(value).getTime()))) {
          return res.status(400).json({ message: "Enter a valid meeting date and time" });
        } else {
          if (typeof value !== "string" || value.length > (field === "text" ? 10000 : 500)) return res.status(400).json({ message: `Invalid ${field}` });
          updated[field] = value.trim();
        }
      }
    }
    action.payload = { ...(action.payload || {}), ...updated };
    action.status = "pending_approval";
    action.approvedBy = null;
    action.approvedAt = null;
    action.audit.push({ event: "proposal_edited", userId });
    await action.save();
    return res.json({ success: true, data: action });
  }
  if (event === "approved" || event === "rejected") {
    if (!action.requiresApproval || action.status !== "pending_approval") return res.status(409).json({ message: "This action is not awaiting approval" });
    action.status = event;
    action.approvedBy = event === "approved" ? userId : null;
    action.approvedAt = event === "approved" ? new Date() : null;
    action.audit.push({ event, userId, detail: "Human approval recorded; external effects require a separate execute request." });
  } else if (event === "completed") {
    if (action.type !== "task" || action.requiresApproval) return res.status(400).json({ message: "Only internal tasks can be completed here" });
    action.status = "completed"; action.audit.push({ event, userId });
  } else if (event === "execute" || event === "retry") {
    const expectedFailure = action.type === "draft_email" ? "EMAIL_SEND_FAILED" : "CALENDAR_CREATE_FAILED";
    const isRetry = event === "retry" && action.status === "failed" && Boolean(action.approvedAt) && action.errorCode === expectedFailure;
    if (!action.requiresApproval || (event === "execute" ? action.status !== "approved" : !isRetry)) return res.status(409).json({ message: "Approve this external action before execution" });
    if (action.type === "draft_email") {
      if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASSWORD) return res.status(503).json({ message: "Email sending is not configured. Add SMTP_HOST, SMTP_USER, SMTP_PASSWORD and SMTP_FROM to .env." });
      const { to, subject, text } = action.payload || {};
      if (!to || !subject || !text) return res.status(422).json({ message: "Email proposal must include recipient, subject and body before it can be sent." });
    } else if (action.type === "calendar_event") {
      if (!action.payload?.startAt || Number.isNaN(new Date(action.payload.startAt).getTime())) return res.status(422).json({ message: "Add a confirmed start date and time to the event proposal first." });
    } else return res.status(400).json({ message: "Unsupported external action type" });
    const calendarProvider = action.type === "calendar_event" ? await CommunicationProvider.findOne({ agencyId: scope.agencyId, userId: scope.userId, type: "calendar", provider: "google_calendar", isActive: true, connectionStatus: "connected" }).select("_id") : null;
    if (action.type === "calendar_event" && !calendarProvider) return res.status(503).json({ message: "Connect Google Calendar before executing this approved event." });
    // Atomically claim the approved action to prevent double sends from concurrent requests.
    const claimed = await ConversationAction.findOneAndUpdate(
      dataScope(scope, { _id: action._id, status: isRetry ? "failed" : "approved", ...(isRetry ? { errorCode: expectedFailure } : {}) }),
      { $set: { status: "executing", errorCode: "", errorMessage: "" }, $push: { audit: { event: isRetry ? "execution_retry_started" : "execution_started", userId } } },
      { new: true }
    );
    if (!claimed) return res.status(409).json({ message: "This approved action is already being executed or has changed." });
    try {
      if (action.type === "draft_email") {
        const nodemailer = require("nodemailer");
        const { to, subject, text } = action.payload;
        const transporter = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === "true", auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } });
        const sent = await transporter.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to, subject, text });
        claimed.executionResult = { transport: "smtp", messageId: sent.messageId || null, sentAt: new Date() };
      } else {
        const attendees = Array.isArray(action.payload.attendees) ? action.payload.attendees : [];
        const created = await calendarService.createEvent({
          userId: scope.userId,
          providerId: calendarProvider._id,
          title: action.title,
          description: action.description,
          startTime: new Date(action.payload.startAt).toISOString(),
          durationMinutes: Number(action.payload.durationMinutes) || 30,
          attendeeEmail: attendees[0] || undefined,
          context: { lead: {}, user: scope.actingUser, context: { structuredData: {} } },
          sendMeetingLink: true,
          isInternalBooking: false,
          idempotencyEventId: String(action._id),
        });
        claimed.payload = { ...claimed.payload, eventId: created.eventId, eventUrl: created.htmlLink, meetingLink: created.meetingLink };
        claimed.executionResult = { transport: "google_calendar", eventId: created.eventId, eventUrl: created.htmlLink || null, meetingLink: created.meetingLink || null, startAt: new Date(action.payload.startAt), durationMinutes: Number(action.payload.durationMinutes) || 30, attendees, createdAt: new Date() };
      }
      claimed.status = "completed"; claimed.executedAt = new Date(); claimed.completedAt = claimed.executedAt; claimed.audit.push({ event: "completed", userId });
    } catch (error) {
      claimed.status = "failed"; claimed.errorCode = action.type === "draft_email" ? "EMAIL_SEND_FAILED" : "CALENDAR_CREATE_FAILED"; claimed.errorMessage = String(error.message || "External action failed").slice(0, 1000); claimed.audit.push({ event: "execution_failed", userId, detail: claimed.errorMessage });
      await claimed.save();
      return res.status(502).json({ message: "The provider did not confirm this action. Review its status before retrying." });
    }
    await claimed.save();
    return res.json({ success: true, data: claimed });
  } else {
    return res.status(400).json({ message: "Unsupported action update" });
  }
  await action.save();
  res.json({ success: true, data: action });
});

const initChunkedUpload = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const result = await initUploadSession(scope, req.body || {});
  res.status(result.duplicate ? 200 : 201).json({ success: true, ...result });
});

const getChunkedUploadStatus = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const session = await getUploadSession(scope, req.params.sessionId);
  res.json({ success: true, data: session });
});

const uploadSessionChunk = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const result = await uploadChunkToSession(scope, req.params.sessionId, {
    chunkIndex: req.body?.chunkIndex ?? req.query?.chunkIndex,
    chunkBuffer: req.file?.buffer,
    chunkSha256: req.body?.chunkSha256,
  });
  res.json({ success: true, data: result });
});

const completeChunkedUpload = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const result = await completeUploadSession(scope, req.params.sessionId);
  const data = result.conversation?.toObject ? result.conversation.toObject() : result.conversation;
  if (data?.audio) delete data.audio.relativePath;
  res.status(result.queued ? 202 : 200).json({ success: true, duplicate: result.duplicate, processing: result.queued ? true : undefined, data });
});

const cancelChunkedUpload = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const result = await cancelUploadSession(scope, req.params.sessionId);
  res.json({ success: true, data: result });
});

const workspaceAnalytics = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const data = await getWorkspaceAnalytics(scope, {
    source: req.query.source || "",
    disposition: req.query.disposition || "",
    buyingStage: req.query.buyingStage || "",
    dateFrom: req.query.dateFrom || "",
    dateTo: req.query.dateTo || "",
    includeDemo: req.query.includeDemo === "true",
  });
  res.json({ success: true, data });
});

const prospectSearch = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const data = await searchProspects(scope, req.query.q || "");
  res.json({ success: true, data });
});

const providerDiagnosticsHandler = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const credentials = await resolveAiCredentials(scope.agencyId);
  const data = await getProviderDiagnostics(credentials);
  res.json({ success: true, data });
});

const getAudio = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const conversation = await Conversation.findOne(dataScope(scope, { _id: req.params.id }));
  if (!conversation || !conversation.audio?.relativePath) return res.status(404).json({ message: "Audio is not available" });
  const filePath = privateAudioPath(conversation.audio.relativePath);
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    return res.status(404).json({ message: "Audio is not available" });
  }

  const totalSize = stat.size;
  const mimeType = conversation.audio.mimeType || "application/octet-stream";
  const range = req.headers.range;
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "private, no-store");

  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (!match) return res.status(416).end();
    const start = match[1] ? Number.parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
    if (start >= totalSize || end < start) return res.status(416).end();
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);
    res.setHeader("Content-Length", end - start + 1);
    res.setHeader("Content-Type", mimeType);
    return fsSync.createReadStream(filePath, { start, end }).pipe(res);
  }

  res.status(200);
  res.setHeader("Content-Length", totalSize);
  res.setHeader("Content-Type", mimeType);
  return fsSync.createReadStream(filePath).pipe(res);
});

const retryConversation = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const conversation = await Conversation.findOne(dataScope(scope, { _id: req.params.id, processingStatus: { $in: ["failed", "received"] } }));
  if (!conversation) return res.status(404).json({ message: "Retryable conversation not found" });
  scheduleConversationProcessing(scope, conversation._id, { retry: true });
  res.status(202).json({ success: true, processing: true, data: conversation });
});

const removeConversation = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res); if (!scope) return;
  const conversation = await Conversation.findOne(dataScope(scope, { _id: req.params.id }));
  if (!conversation) return res.status(404).json({ message: "Conversation not found" });
  await deleteConversation(conversation);
  res.json({ success: true });
});

module.exports = {
  upload,
  uploadChunkMiddleware,
  initChunkedUpload,
  getChunkedUploadStatus,
  uploadSessionChunk,
  completeChunkedUpload,
  cancelChunkedUpload,
  workspaceAnalytics,
  prospectSearch,
  providerDiagnosticsHandler,
  importConversation,
  listConversations,
  getConversation,
  listContacts,
  createContactHandler,
  getContactDetailHandler,
  reanalyzeConversationHandler,
  getChatHistoryHandler,
  postChatMessageHandler,
  draftProspectEmailHandler,
  saveProspectEmailDraftHandler,
  listActions,
  updateAction,
  getAudio,
  retryConversation,
  removeConversation,
};
