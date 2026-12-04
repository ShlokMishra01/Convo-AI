const mongoose = require("mongoose");

const conversationActionSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, ref: "Agency", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true, index: true },
  contactId: { type: mongoose.Schema.Types.ObjectId, ref: "ConversationContact", default: null, index: true },
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", default: null },
  actionKey: { type: String, required: true },
  type: { type: String, enum: ["task", "draft_email", "calendar_event", "update_contact", "notify"], required: true },
  status: {
    type: String,
    enum: ["open", "pending_approval", "approved", "executing", "executed", "failed", "rejected", "completed", "needs_configuration", "awaiting_external_confirmation"],
    default: "open",
    index: true,
  },
  requiresApproval: { type: Boolean, default: false },
  title: { type: String, required: true, trim: true, maxlength: 300 },
  description: { type: String, default: "", maxlength: 5000 },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  evidence: { type: String, default: "", maxlength: 3000 },
  confidence: { type: Number, min: 0, max: 1, default: null },
  dueAt: { type: Date, default: null, index: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  approvedAt: { type: Date, default: null },
  executedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  executionResult: { type: mongoose.Schema.Types.Mixed, default: null },
  errorCode: { type: String, default: "" },
  errorMessage: { type: String, default: "", maxlength: 1000 },
  audit: [{
    event: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    at: { type: Date, default: Date.now },
    detail: { type: String, default: "" },
  }],
}, { timestamps: true });

conversationActionSchema.index({ agencyId: 1, actionKey: 1 }, { unique: true });
conversationActionSchema.index({ agencyId: 1, status: 1, dueAt: 1 });

module.exports = mongoose.model("ConversationAction", conversationActionSchema);
