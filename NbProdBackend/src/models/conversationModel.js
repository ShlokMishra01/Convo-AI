const mongoose = require("mongoose");

const transcriptSegmentSchema = new mongoose.Schema({
  speakerId: { type: String, default: null },
  speakerName: { type: String, default: null },
  startMs: { type: Number, min: 0 },
  endMs: { type: Number, min: 0 },
  text: { type: String, required: true },
}, { _id: false });

const participantSchema = new mongoose.Schema({
  externalId: { type: String, default: null },
  name: { type: String, trim: true, default: "" },
  email: { type: String, trim: true, lowercase: true, default: "" },
  phone: { type: String, trim: true, default: "" },
  company: { type: String, trim: true, default: "" },
  location: { type: String, trim: true, default: "" },
  role: { type: String, enum: ["internal", "external", "unknown"], default: "unknown" },
}, { _id: false });

const conversationSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, ref: "Agency", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  contactId: { type: mongoose.Schema.Types.ObjectId, ref: "ConversationContact", default: null, index: true },
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", default: null, index: true },
  source: {
    type: String,
    enum: ["transcript", "audio_upload", "demo", "google_meet", "zoom", "whatsapp", "telephony"],
    required: true,
    index: true,
  },
  sourceLabel: { type: String, trim: true, default: "Imported conversation" },
  externalConversationId: { type: String, trim: true, default: null },
  idempotencyKey: { type: String, trim: true, default: null },
  title: { type: String, trim: true, default: "Conversation" },
  startedAt: { type: Date, default: null, index: true },
  durationSeconds: { type: Number, min: 0, default: null },
  participants: { type: [participantSchema], default: [] },
  // Audio-only imports are persisted before transcription, so an empty value
  // is valid while processingStatus is received/processing.
  transcript: { type: String, default: "", maxlength: 500000 },
  segments: { type: [transcriptSegmentSchema], default: [] },
  audio: {
    relativePath: { type: String, default: null },
    normalizedRelativePath: { type: String, default: null },
    originalName: { type: String, default: null },
    mimeType: { type: String, default: null },
    sizeBytes: { type: Number, default: 0 },
    sha256: { type: String, default: null },
    durationSeconds: { type: Number, default: null },
    sampleRate: { type: Number, default: null },
    channels: { type: Number, default: null },
    codec: { type: String, default: null },
    bitRate: { type: Number, default: null },
    trackCount: { type: Number, default: 1 },
    transcriptionProgress: {
      completedChunks: { type: Number, default: 0 },
      totalChunks: { type: Number, default: 0 },
      lastCompletedChunkIndex: { type: Number, default: -1 },
      chunkResults: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
    expiresAt: { type: Date, default: null },
  },
  consent: {
    confirmed: { type: Boolean, required: true, default: false },
    basis: { type: String, enum: ["user_confirmed", "synthetic_demo", "provider_authorized"], default: "user_confirmed" },
    confirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    confirmedAt: { type: Date, default: null },
  },
  processingStatus: {
    type: String,
    enum: ["received", "processing", "processed", "failed", "awaiting_transcript", "review_required"],
    default: "received",
    index: true,
  },
  processingStage: {
    type: String,
    enum: [
      "received",
      "validating_audio",
      "preparing_recording",
      "transcribing",
      "merging_transcript",
      "analyzing",
      "generating_report",
      "updating_dashboard",
      "preparing_actions",
      "completed",
      "failed",
    ],
    default: "received",
  },
  processingAttempts: { type: Number, default: 0 },
  processingError: { type: String, default: "" },
  providerUsed: { type: String, enum: ["groq", "gemini", "unknown", null], default: null },
  modelUsed: { type: String, default: null },
  analysisVersion: { type: Number, default: 1 },
  analysis: { type: mongoose.Schema.Types.Mixed, default: null },
  analysisHistory: [{
    version: { type: Number, required: true },
    analyzedAt: { type: Date, default: Date.now },
    providerUsed: { type: String, default: null },
    modelUsed: { type: String, default: null },
    analysis: { type: mongoose.Schema.Types.Mixed, default: null },
  }],
  chatMessages: [{
    role: { type: String, enum: ["user", "assistant"], required: true },
    content: { type: String, required: true, maxlength: 20000 },
    citations: [{
      quote: { type: String, default: "" },
      speakerName: { type: String, default: null },
      timestamp: { type: String, default: null },
      conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", default: null },
      conversationTitle: { type: String, default: "" },
    }],
    providerUsed: { type: String, default: null },
    modelUsed: { type: String, default: null },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    createdAt: { type: Date, default: Date.now },
  }],
  actionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: "ConversationAction" }],
  sourceMetadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  retentionUntil: { type: Date, default: null, index: true },
}, { timestamps: true });

conversationSchema.index({ agencyId: 1, createdAt: -1 });
conversationSchema.index(
  { agencyId: 1, source: 1, externalConversationId: 1 },
  { unique: true, partialFilterExpression: { externalConversationId: { $type: "string", $gt: "" } } }
);
conversationSchema.index(
  { agencyId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string", $gt: "" } } }
);

module.exports = mongoose.model("Conversation", conversationSchema);
