const mongoose = require("mongoose");

/**
 * Unified Lead Source Connection Model
 * One record per user ↔ provider connection (e.g., one HubSpot account per user).
 * Each connection can have multiple syncConfigs mapping different lists/segments → categories.
 */

const pushBackConfigSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },

    // Update a HubSpot contact property with the call outcome
    outcomeSync: {
      enabled: { type: Boolean, default: false },
      propertyName: { type: String, default: "call_outcome" },
      // Maps internal outcome names → provider values, e.g. { "meeting_booked": "Qualified" }
      outcomeMapping: { type: Object, default: {} },
    },

    // Update HubSpot lifecycle stage based on outcome
    lifecycleSync: {
      enabled: { type: Boolean, default: false },
      // Maps internal outcome names → lifecycle stages, e.g. { "meeting_booked": "opportunity" }
      outcomeMapping: { type: Object, default: {} },
    },

    // Log the AI call as a HubSpot call engagement on the contact timeline
    activitySync: {
      enabled: { type: Boolean, default: false },
      includeRecording: { type: Boolean, default: false },
      includeTranscript: { type: Boolean, default: false },
      includeSummary: { type: Boolean, default: true },
    },

    // Push specific structured data fields back to HubSpot contact properties
    fieldPushMapping: {
      enabled: { type: Boolean, default: false },
      // Maps CRM field → HubSpot property, e.g. { "budget": "budget_range" }
      mappings: { type: Object, default: {} },
    },

    // Create a HubSpot deal when specific outcomes occur
    dealCreation: {
      enabled: { type: Boolean, default: false },
      triggerOutcomes: [{ type: String }], // e.g. ["meeting_booked", "qualified"]
      pipeline: { type: String, default: "default" },
      dealStage: { type: String },
      dealNameTemplate: {
        type: String,
        default: "{{firstName}} {{lastName}} - {{categoryName}}",
      },
    },

    // Add/remove contacts from HubSpot lists based on outcome
    listManagement: {
      enabled: { type: Boolean, default: false },
      rules: [
        {
          outcome: { type: String },
          action: { type: String, enum: ["add", "remove"] },
          listId: { type: String },
          listName: { type: String },
        },
      ],
    },
  },
  { _id: false }
);

const syncConfigSchema = new mongoose.Schema({
  name: { type: String, required: true },

  // What to sync FROM
  sourceType: {
    type: String,
    enum: ["list", "all_contacts", "segment", "view", "form", "page", "webhook"],
    required: true,
  },
  externalSourceId: { type: String }, // HubSpot list ID, Facebook form ID, etc.
  externalSourceName: { type: String }, // Human-readable name

  // Where to sync TO
  categoryId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Category",
    required: true,
  },

  // Field mapping: { field_map: { categoryFieldName: providerFieldName } }
  fieldMapping: {
    // Maps category schema field names to provider field names
    // e.g. { "firstName": "firstname", "phone": "phone", "company": "company" }
    field_map: { type: Object, default: {} },

    // Per-field transformations: { fieldName: { trim, lowercase, uppercase, prefix, suffix, default } }
    transformations: { type: Object, default: {} },

    // Webhook-specific: how to extract the lead object from the incoming payload
    payloadFormat: {
      type: String,
      enum: ["flat", "nested", "array"],
      default: "flat",
    },
    // JSONPath-like dot-notation to the lead data, e.g. "data" or "response.leads"
    dataPath: { type: String, default: "" },
  },

  // Columns selected in Step 1 (persisted so edit can restore them)
  selectedColumns: [{ type: String }],

  // Sync behavior
  syncMode: {
    type: String,
    enum: ["manual", "polling"],
    default: "manual",
  },
  pollingInterval: { type: Number, default: 15 }, // minutes
  skipDuplicates: { type: Boolean, default: true },
  autoAddToQueue: { type: Boolean, default: true },
  // Webhook: if true, requests without a valid x-webhook-signature are rejected (401)
  // if false, signature is optional — verified when present but not required
  requireSignature: { type: Boolean, default: true },

  // Contact filters — applied during sync to skip non-matching contacts
  // e.g. [{ field: "testing", operator: "equals", value: "YES" }]
  filters: [
    {
      field: { type: String },
      operator: { type: String, enum: ["equals", "not_equals", "contains", "not_contains", "is_empty", "is_not_empty"] },
      value: { type: String, default: "" },
    },
  ],

  // Incremental sync — only fetch contacts modified after this timestamp
  lastSyncAt: { type: Date },

  // Status & stats
  isActive: { type: Boolean, default: true },
  lastSyncStatus: {
    type: String,
    enum: ["success", "partial", "failed", "in_progress", null],
  },
  totalLeadsSynced: { type: Number, default: 0 },
  totalLeadsFailed: { type: Number, default: 0 },
  totalLeadsSkipped: { type: Number, default: 0 },

  // Live progress (updated per page during sync)
  syncProgress: {
    status: { type: String, enum: ["idle", "running", "completed", "failed"], default: "idle" },
    processed: { type: Number, default: 0 },
    synced: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },
    duplicates: { type: Number, default: 0 },
    startedAt: { type: Date },
  },

  // Error tracking
  lastError: {
    message: { type: String },
    timestamp: { type: Date },
    details: { type: Object },
  },

  // Push-back configuration (per sync config / per category)
  pushBackConfig: { type: pushBackConfigSchema, default: () => ({}) },
});

const leadSourceConnectionSchema = new mongoose.Schema(
  {
    // Multi-tenancy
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

    // Provider identity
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
        "indiamart",
        "justdial",
      ],
      required: true,
    },
    displayName: { type: String }, // "My HubSpot Account"
    status: {
      type: String,
      enum: ["connected", "disconnected", "error"],
      default: "connected",
    },

    // Encrypted credentials (encrypt(JSON.stringify({ accessToken, refreshToken, ... })))
    credentials: { type: String },

    // Provider-specific metadata
    portalId: { type: String }, // HubSpot portal ID
    accountId: { type: String }, // Generic external account ID
    connectedAt: { type: Date, default: Date.now },

    // Multiple sync configs — one connection feeds multiple categories
    syncConfigs: [syncConfigSchema],

    // Connection-level stats
    totalLeadsImported: { type: Number, default: 0 },
    lastActivityAt: { type: Date },

    // Webhook config (for webhook-type sources)
    webhookConfig: {
      webhookToken: { type: String },
      webhookSecret: { type: String },
      isActive: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

// One connection per user per provider
leadSourceConnectionSchema.index(
  { userId: 1, provider: 1 },
  { unique: true }
);
leadSourceConnectionSchema.index({ userId: 1, agencyId: 1, provider: 1 });
leadSourceConnectionSchema.index({ "syncConfigs.categoryId": 1 });
// Fast lookup for webhook ingest endpoint: find connection by provider + webhook token
leadSourceConnectionSchema.index(
  { provider: 1, "syncConfigs.externalSourceId": 1 }
);

module.exports = mongoose.model(
  "LeadSourceConnection",
  leadSourceConnectionSchema
);
