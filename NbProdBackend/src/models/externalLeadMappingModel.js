const mongoose = require("mongoose");

/**
 * External Lead Mapping Model
 * Tracks the relationship between external system records (e.g., HubSpot contact)
 * and internal CRM leads. Used for deduplication, sync status tracking, and push-back history.
 */

const externalLeadMappingSchema = new mongoose.Schema(
  {
    provider: {
      type: String,
      enum: [
        "hubspot",
        "salesforce",
        "zoho",
        "facebook",
        "google_ads",
        "webhook",
        "api",
      ],
      required: true,
    },
    externalId: { type: String, required: true }, // e.g., HubSpot contact ID

    // Internal references
    leadId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lead",
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    agencyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agency",
      required: true,
    },
    connectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "LeadSourceConnection",
      required: true,
    },
    syncConfigId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },

    // Sync tracking
    syncStatus: {
      type: String,
      enum: ["pending", "synced", "failed", "duplicate", "skipped"],
      default: "pending",
    },
    syncDirection: {
      type: String,
      enum: ["inbound", "outbound"],
      default: "inbound",
    },

    // Raw data from external system (for debugging/reprocessing)
    rawData: { type: Object },

    // Push-back tracking
    lastPushBackAt: { type: Date },
    pushBackHistory: [
      {
        timestamp: { type: Date, default: Date.now },
        type: {
          type: String,
          enum: [
            "outcome_sync",
            "lifecycle_sync",
            "activity_sync",
            "field_push",
            "deal_creation",
            "list_management",
          ],
        },
        success: { type: Boolean },
        details: { type: Object },
        error: { type: String },
      },
    ],

    // Error tracking
    lastError: {
      message: { type: String },
      timestamp: { type: Date },
      details: { type: Object },
    },
  },
  { timestamps: true }
);

// One mapping per external record per connection
externalLeadMappingSchema.index(
  { provider: 1, externalId: 1, connectionId: 1 },
  { unique: true }
);
externalLeadMappingSchema.index({ leadId: 1, provider: 1 });
externalLeadMappingSchema.index({ connectionId: 1, syncStatus: 1 });
externalLeadMappingSchema.index({ userId: 1, syncConfigId: 1 });

module.exports = mongoose.model("ExternalLeadMapping", externalLeadMappingSchema);
