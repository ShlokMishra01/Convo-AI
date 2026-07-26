const mongoose = require("mongoose");

const syncRunLogSchema = new mongoose.Schema(
  {
    connectionId: { type: mongoose.Schema.Types.ObjectId, ref: "LeadSourceConnection", required: true, index: true },
    syncConfigId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    agencyId: { type: mongoose.Schema.Types.ObjectId, ref: "Agency" },

    // Run metadata
    trigger: { type: String, enum: ["manual", "polling", "initial"], default: "manual" },
    syncType: { type: String, enum: ["full", "incremental"], default: "full" },
    status: { type: String, enum: ["running", "completed", "failed"], default: "running" },

    // Timing
    startedAt: { type: Date, required: true },
    completedAt: { type: Date },
    durationMs: { type: Number },

    // Stats
    totalProcessed: { type: Number, default: 0 },
    synced: { type: Number, default: 0 },
    duplicates: { type: Number, default: 0 },
    filtered: { type: Number, default: 0 },
    failed: { type: Number, default: 0 },

    // Error summary (first 10 errors)
    errors: [
      {
        contactId: { type: String },
        error: { type: String },
      },
    ],

    // Top-level error if the entire run failed
    errorMessage: { type: String },
  },
  {
    timestamps: true,
  }
);

// Index for fetching recent runs for a sync config
syncRunLogSchema.index({ syncConfigId: 1, startedAt: -1 });

module.exports = mongoose.model("SyncRunLog", syncRunLogSchema);
