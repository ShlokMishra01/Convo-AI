const asyncHandler = require("express-async-handler");
const { resolveTenantScope, handleScopeError } = require("../utils/tenantScope");
const {
  getGoogleMeetStatus,
  syncRecentMeetings,
  startCompanionCapture,
  appendCompanionChunk,
  completeCompanionCapture,
} = require("../services/googleMeetService");

const scopeFor = async (req, res) => {
  try {
    return await resolveTenantScope(req);
  } catch (error) {
    handleScopeError(error, res);
    return null;
  }
};

const status = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res);
  if (!scope) return;
  const data = await getGoogleMeetStatus(scope);
  res.json({ success: true, data });
});

const sync = asyncHandler(async (req, res) => {
  try {
    const { result } = await syncRecentMeetings(req);
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(error.status || 502).json({
      success: false,
      message: error.status ? error.message : "Google Meet sync failed. Check backend logs and Google API permissions.",
    });
  }
});

const startCapture = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res);
  if (!scope) return;
  const result = await startCompanionCapture(scope, req.body || {});
  const data = result.conversation?.toObject ? result.conversation.toObject() : result.conversation;
  res.status(result.duplicate ? 200 : 201).json({
    success: true,
    duplicate: result.duplicate,
    resumable: result.resumable,
    data,
  });
});

const uploadChunk = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res);
  if (!scope) return;
  if (!req.file) {
    return res.status(400).json({ success: false, message: "Upload an audio chunk in the audio field" });
  }
  const result = await appendCompanionChunk(scope, req.params.id, {
    file: req.file,
    offsetMs: req.body?.offsetMs,
    speakerName: req.body?.speakerName,
  });
  res.json({
    success: true,
    data: {
      conversationId: String(result.conversation._id),
      addedSegments: result.addedSegments,
      totalSegments: result.totalSegments,
      transcriptLength: result.transcriptLength,
    },
  });
});

const completeCapture = asyncHandler(async (req, res) => {
  const scope = await scopeFor(req, res);
  if (!scope) return;
  const result = await completeCompanionCapture(scope, req.params.id, req.body || {});
  const data = result.conversation?.toObject ? result.conversation.toObject() : result.conversation;
  res.status(result.queued ? 202 : result.error ? 422 : 200).json({
    success: !result.error,
    duplicate: result.duplicate,
    processing: result.queued ? true : undefined,
    error: result.error,
    data,
  });
});

module.exports = { status, sync, startCapture, uploadChunk, completeCapture };
