const mongoose = require("mongoose");

const audioUploadSessionSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, ref: "Agency", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  originalName: { type: String, required: true, trim: true, maxlength: 240 },
  mimeType: { type: String, default: "" },
  fileSize: { type: Number, required: true, min: 1 },
  chunkSize: { type: Number, required: true, min: 1 },
  totalChunks: { type: Number, required: true, min: 1 },
  receivedChunks: { type: [Number], default: [] },
  fileSha256: { type: String, default: null },
  idempotencyKey: { type: String, default: null },
  title: { type: String, default: "Imported conversation", maxlength: 240 },
  source: { type: String, default: "audio_upload" },
  sourceLabel: { type: String, default: "Audio upload" },
  participants: { type: [mongoose.Schema.Types.Mixed], default: [] },
  sourceMetadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  consentConfirmed: { type: Boolean, required: true, default: false },
  tempRelativePath: { type: String, required: true },
  status: {
    type: String,
    enum: ["uploading", "completing", "completed", "cancelled", "failed"],
    default: "uploading",
    index: true,
  },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", default: null },
  expiresAt: { type: Date, required: true, index: true },
}, { timestamps: true });

audioUploadSessionSchema.index({ agencyId: 1, userId: 1, idempotencyKey: 1 });

module.exports = mongoose.model("AudioUploadSession", audioUploadSessionSchema);
