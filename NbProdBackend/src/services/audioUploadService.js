const crypto = require("crypto");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const AudioUploadSession = require("../models/audioUploadSessionModel");
const Conversation = require("../models/conversationModel");
const {
  MAX_AUDIO_BYTES,
  UPLOAD_CHUNK_BYTES,
  ALLOWED_EXTENSIONS,
  validateAudioFileHeader,
} = require("./audioProcessingService");
const { createConversation, dataScope } = require("./conversationAgentService");

const STORAGE_ROOT = path.resolve(
  process.env.CONVERSATION_STORAGE_DIR || path.join(__dirname, "../../storage/conversations")
);

const clean = (value, max = 500) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function sessionTempPath(tempRelativePath) {
  const absolute = path.resolve(STORAGE_ROOT, tempRelativePath || "");
  if (!absolute.startsWith(`${STORAGE_ROOT}${path.sep}`)) {
    throw Object.assign(new Error("Invalid upload path"), { status: 400 });
  }
  return absolute;
}

function computeFileSha256Stream(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("end", () => resolve(hash.digest("hex")));
    stream.on("error", reject);
  });
}

async function initUploadSession(scope, input = {}) {
  if (!input.consentConfirmed) {
    throw Object.assign(new Error("Confirm that you are authorized to submit this recording"), { status: 400 });
  }
  const originalName = path.basename(clean(input.originalName || input.filename, 240));
  const ext = path.extname(originalName).toLowerCase();
  if (!originalName || !ALLOWED_EXTENSIONS.has(ext)) {
    throw Object.assign(new Error("Unsupported audio format"), { status: 400 });
  }
  const fileSize = Number(input.fileSize);
  if (!Number.isFinite(fileSize) || fileSize < 12) {
    throw Object.assign(new Error("Audio file is empty or invalid"), { status: 400 });
  }
  if (fileSize > MAX_AUDIO_BYTES) {
    throw Object.assign(new Error(`Audio files must be ${Math.round(MAX_AUDIO_BYTES / (1024 * 1024))} MB or smaller`), { status: 413 });
  }

  const chunkSize = Math.min(UPLOAD_CHUNK_BYTES, Math.max(256 * 1024, Number(input.chunkSize) || UPLOAD_CHUNK_BYTES));
  const totalChunks = Math.ceil(fileSize / chunkSize);
  const fileSha256 = clean(input.fileSha256, 128) || null;
  const idempotencyKey = clean(input.idempotencyKey, 240) || (fileSha256 ? `audio:${fileSha256}` : null);

  if (fileSha256) {
    const existingConv = await Conversation.findOne(dataScope(scope, { "audio.sha256": fileSha256 }));
    if (existingConv) {
      return { duplicate: true, conversation: existingConv };
    }
  }

  if (idempotencyKey) {
    const existingSession = await AudioUploadSession.findOne({
      agencyId: scope.agencyId,
      userId: scope.userId,
      idempotencyKey,
      status: { $in: ["uploading", "completing", "completed"] },
    });
    if (existingSession) {
      return { duplicate: true, session: existingSession };
    }
  }

  const sessionId = crypto.randomUUID();
  const tempRelativePath = path.join("_uploads", String(scope.agencyId), `${sessionId}${ext}`);
  const tempAbs = sessionTempPath(tempRelativePath);
  await fsp.mkdir(path.dirname(tempAbs), { recursive: true });
  await fsp.writeFile(tempAbs, Buffer.alloc(0));

  const session = await AudioUploadSession.create({
    agencyId: scope.agencyId,
    userId: scope.userId,
    originalName,
    mimeType: clean(input.mimeType, 120),
    fileSize,
    chunkSize,
    totalChunks,
    receivedChunks: [],
    fileSha256,
    idempotencyKey,
    title: clean(input.title, 240) || path.basename(originalName, ext) || "Imported conversation",
    source: clean(input.source, 60) || "audio_upload",
    sourceLabel: clean(input.sourceLabel, 120) || "Audio upload",
    participants: Array.isArray(input.participants) ? input.participants : [],
    sourceMetadata: input.sourceMetadata && typeof input.sourceMetadata === "object" ? input.sourceMetadata : {},
    consentConfirmed: true,
    tempRelativePath,
    status: "uploading",
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  return { duplicate: false, session };
}

async function getUploadSession(scope, sessionId) {
  const session = await AudioUploadSession.findOne(dataScope(scope, { _id: sessionId })).lean();
  if (!session) throw Object.assign(new Error("Upload session not found"), { status: 404 });
  return session;
}

async function uploadChunkToSession(scope, sessionId, { chunkIndex, chunkBuffer, chunkSha256 } = {}) {
  const session = await AudioUploadSession.findOne(dataScope(scope, { _id: sessionId }));
  if (!session) throw Object.assign(new Error("Upload session not found"), { status: 404 });
  if (session.status !== "uploading") {
    throw Object.assign(new Error(`Upload session is ${session.status}`), { status: 409 });
  }

  const index = Number(chunkIndex);
  if (!Number.isInteger(index) || index < 0 || index >= session.totalChunks) {
    throw Object.assign(new Error("Invalid chunk index"), { status: 400 });
  }
  if (!Buffer.isBuffer(chunkBuffer) || chunkBuffer.length === 0) {
    throw Object.assign(new Error("Empty upload chunk"), { status: 400 });
  }
  if (chunkSha256) {
    const actualSha = crypto.createHash("sha256").update(chunkBuffer).digest("hex");
    if (actualSha !== String(chunkSha256).trim().toLowerCase()) {
      throw Object.assign(new Error("Chunk integrity check failed (SHA-256 mismatch)"), { status: 400 });
    }
  }

  const tempAbs = sessionTempPath(session.tempRelativePath);
  const offset = index * session.chunkSize;
  const fh = await fsp.open(tempAbs, "r+");
  try {
    await fh.write(chunkBuffer, 0, chunkBuffer.length, offset);
  } finally {
    await fh.close();
  }

  const updated = await AudioUploadSession.findOneAndUpdate(
    dataScope(scope, { _id: session._id }),
    { $addToSet: { receivedChunks: index } },
    { new: true }
  );

  const receivedCount = updated.receivedChunks.length;
  return {
    sessionId: String(updated._id),
    receivedChunks: updated.receivedChunks,
    totalChunks: updated.totalChunks,
    progressPercent: Math.round((receivedCount / updated.totalChunks) * 100),
  };
}

async function completeUploadSession(scope, sessionId) {
  const session = await AudioUploadSession.findOne(dataScope(scope, { _id: sessionId }));
  if (!session) throw Object.assign(new Error("Upload session not found"), { status: 404 });
  if (session.status === "completed" && session.conversationId) {
    const existing = await Conversation.findOne(dataScope(scope, { _id: session.conversationId }));
    if (existing) return { conversation: existing, duplicate: true };
  }
  if (session.status !== "uploading") {
    throw Object.assign(new Error(`Upload session cannot be completed from status ${session.status}`), { status: 409 });
  }

  const receivedSet = new Set(session.receivedChunks || []);
  for (let i = 0; i < session.totalChunks; i += 1) {
    if (!receivedSet.has(i)) {
      throw Object.assign(new Error(`Missing upload chunk ${i + 1} of ${session.totalChunks}`), { status: 400 });
    }
  }

  session.status = "completing";
  await session.save();

  const tempAbs = sessionTempPath(session.tempRelativePath);
  try {
    const { extension, mimeType, sizeBytes } = await validateAudioFileHeader(tempAbs, session.originalName);
    const sha256 = session.fileSha256 || await computeFileSha256Stream(tempAbs);

    const finalRelativePath = path.join(String(scope.agencyId), `${crypto.randomUUID()}${extension}`);
    const finalAbs = sessionTempPath(finalRelativePath);
    await fsp.mkdir(path.dirname(finalAbs), { recursive: true });
    await fsp.rename(tempAbs, finalAbs);

    const result = await createConversation(scope, {
      title: session.title,
      source: session.source,
      sourceLabel: session.sourceLabel,
      participants: session.participants,
      sourceMetadata: session.sourceMetadata,
      consentConfirmed: true,
      idempotencyKey: session.idempotencyKey || `audio:${sha256}`,
      preStoredAudio: {
        relativePath: finalRelativePath,
        originalName: session.originalName,
        mimeType,
        sizeBytes,
        sha256,
      },
    });

    session.status = "completed";
    session.conversationId = result.conversation._id;
    await session.save();
    return result;
  } catch (error) {
    session.status = "failed";
    await session.save().catch(() => {});
    throw error;
  }
}

async function cancelUploadSession(scope, sessionId) {
  const session = await AudioUploadSession.findOne(dataScope(scope, { _id: sessionId }));
  if (!session) throw Object.assign(new Error("Upload session not found"), { status: 404 });
  if (session.tempRelativePath) {
    await fsp.unlink(sessionTempPath(session.tempRelativePath)).catch(() => {});
  }
  session.status = "cancelled";
  await session.save();
  return { cancelled: true };
}

async function cleanupAbandonedUploads() {
  const expired = await AudioUploadSession.find({
    status: { $in: ["uploading", "failed", "cancelled"] },
    expiresAt: { $lte: new Date() },
  }).limit(200);
  for (const session of expired) {
    if (session.tempRelativePath) {
      await fsp.unlink(sessionTempPath(session.tempRelativePath)).catch(() => {});
    }
    await AudioUploadSession.deleteOne({ _id: session._id });
  }
  return expired.length;
}

module.exports = {
  initUploadSession,
  getUploadSession,
  uploadChunkToSession,
  completeUploadSession,
  cancelUploadSession,
  cleanupAbandonedUploads,
};
