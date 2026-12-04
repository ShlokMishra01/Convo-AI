const mongoose = require("mongoose");

const conversationContactSchema = new mongoose.Schema({
  agencyId: { type: mongoose.Schema.Types.ObjectId, ref: "Agency", required: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  linkedLeadId: { type: mongoose.Schema.Types.ObjectId, ref: "Lead", default: null, index: true },
  firstName: { type: String, trim: true, default: "" },
  lastName: { type: String, trim: true, default: "" },
  email: { type: String, trim: true, lowercase: true, default: "" },
  emailNormalized: { type: String, trim: true, lowercase: true, default: "" },
  phone: { type: String, trim: true, default: "" },
  phoneNormalized: { type: String, trim: true, default: "" },
  company: { type: String, trim: true, default: "" },
  companyNormalized: { type: String, trim: true, lowercase: true, default: "" },
  location: { type: String, trim: true, default: "" },
  notes: { type: String, trim: true, default: "", maxlength: 5000 },
  profile: { type: mongoose.Schema.Types.Mixed, default: {} },
  identityEvidence: [{ field: String, quote: String, confidence: Number, conversationId: mongoose.Schema.Types.ObjectId }],
  lastConversationAt: { type: Date, default: null },
}, { timestamps: true });

conversationContactSchema.index(
  { agencyId: 1, emailNormalized: 1 },
  { unique: true, partialFilterExpression: { emailNormalized: { $type: "string", $gt: "" } } }
);
conversationContactSchema.index(
  { agencyId: 1, phoneNormalized: 1 },
  { unique: true, partialFilterExpression: { phoneNormalized: { $type: "string", $gt: "" } } }
);
conversationContactSchema.index({ agencyId: 1, companyNormalized: 1, firstName: 1, lastName: 1 });

module.exports = mongoose.model("ConversationContact", conversationContactSchema);
