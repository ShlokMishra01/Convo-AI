const mongoose = require("mongoose");

/**
 * Partner — a reseller that onboards and manages client workspaces.
 *
 * Sits ABOVE the existing Agency, which is the tenant boundary (one workspace:
 * its own leads, voice agents, users and calling key). A direct SME/Enterprise
 * customer is an Agency with no partner. A reseller's client is an Agency whose
 * `partnerId` points here.
 *
 *     Partner (optional)
 *       └─ Agency  ← the tenant; everything is scoped by agencyId
 *            ├─ Users
 *            ├─ Voice agents / leads / workflows
 *            └─ Its own calling API key
 *
 * Deliberately thin: it owns commercial terms and white-label identity, and
 * nothing operational. All lead and call data continues to live under an
 * Agency, so no existing query or index has to change.
 */
const partnerSchema = mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please add a partner name"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Please add a partner email"],
      trim: true,
      lowercase: true,
    },
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
    },

    /*
     * Commercial terms. Credits and margin exist only in the partner product —
     * direct customers bring their own calling key and are billed by their
     * provider, so nothing is metered for them.
     */
    credits: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Floor rate per minute. A client workspace may be billed at or above this;
    // the difference is the partner's margin.
    costFactor: {
      type: Number,
      required: [true, "Please add a rate per minute for the partner"],
      min: 0,
      default: 18.7,
    },
    maxAgencies: {
      type: Number,
      default: 25,
    },

    // White-label is a partner-tier capability: resellers present the product as
    // their own. Direct customers use the platform's own domain and branding.
    whiteLabelEnabled: {
      type: Boolean,
      default: true,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

// Partners are looked up by email on login and listed by status in the console.
partnerSchema.index({ email: 1 }, { unique: true });
partnerSchema.index({ status: 1 });

module.exports = mongoose.model("Partner", partnerSchema);
