const mongoose = require("mongoose");

const domainSchema = new mongoose.Schema({
  domain: {
    type: String,
    required: true,
    trim: true,
  },
  isActive: {
    type: Boolean,
    default: false,
  },
  isVerified: {
    type: Boolean,
    default: false,
  },
  sslStatus: {
    type: String,
    enum: ["pending", "active", "expired", "error"],
    default: "pending",
  },
  setupError: {
    type: String,
    default: null,
  },
  verificationToken: {
    type: String,
  },
  verifiedAt: {
    type: Date,
  },
});

const brandingSchema = new mongoose.Schema({
  logoUrl: {
    type: String,
  },
  primaryColor: {
    type: String,
    default: "#000000",
  },
  secondaryColor: {
    type: String,
    default: "#ffffff",
  },
  accentColor: {
    type: String,
    default: "#0284c7",
  },
  footerText: {
    type: String,
  },
  customCSS: {
    type: String,
  },
});

const settingsSchema = new mongoose.Schema({
  timezone: {
    type: String,
    default: "UTC",
  },
  dateFormat: {
    type: String,
    default: "MM/DD/YYYY",
  },
  currency: {
    type: String,
    default: "USD",
  },
  language: {
    type: String,
    default: "en",
  },
  timeFormat: {
    type: String,
    enum: ["12-hour", "24-hour"],
    default: "12-hour",
  },
  // Cost Display Settings
  costDisplay: {
    showTotalCost: {
      type: Boolean,
      default: true, // Show by default (for per-minute billing)
    },
    showAvgPricePerCall: {
      type: Boolean,
      default: true, // Show by default (for per-minute billing)
    },
  },
});

const AgencySchema = mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please add agency name"],
      trim: true,
    },

    /*
     * The reseller that owns this workspace, if any.
     *
     * null  → a direct SME/Enterprise customer, self-serve, BYO calling key.
     * set   → a partner's client. Credits and margin flow through the partner,
     *         and white-label is available.
     *
     * Nullable on purpose: every existing agency is a direct customer, so this
     * needs no backfill.
     */
    partnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Partner",
      default: null,
      index: true,
    },
    email: {
      type: String,
      required: [true, "Please add agency email"],
      trim: true,
      lowercase: true,
    },
    status: {
      type: String,
      enum: ["active", "suspended"],
      default: "active",
    },
    isActive: {
      type: Boolean,
      default: true,
      // When false, all users in this agency cannot login
    },
    credits: {
      type: Number,
      default: 0,
      min: 0,
    },
    /*
     * Subscription plan. Limits live in src/config/plans.js rather than on the
     * document so a plan change applies to every workspace at once, instead of
     * requiring a backfill.
     */
    plan: {
      type: String,
      enum: ["free", "starter", "growth", "enterprise"],
      default: "free",
      index: true,
    },

    /*
     * Calls analysed in the current billing month — the metered cost driver.
     * Reset lazily: whenever the period no longer matches the current month the
     * counter is zeroed on read, so no cron job is needed and a dormant
     * workspace cannot accumulate a stale count.
     */
    usage: {
      callsAnalysed: { type: Number, default: 0, min: 0 },
      period: { type: String, default: "" }, // "YYYY-MM"
    },

    maxUsers: {
      type: Number,
      default: 10,
    },
    maxLeads: {
      type: Number,
      default: 1000,
    },
    bolchoToken: {
      type: String,
      required: false, // Optional — only needed when CALL_PROVIDER=bolcho
      trim: true,
    },
    /*
     * This workspace's own OpenAI API key, used for post-call analysis and other
     * CRM AI features. Stored ENCRYPTED (utils/encryption.js) and never returned
     * to the client in plaintext — the API only reports whether one is set and a
     * masked preview. Falls back to the deployment-wide OPENAI_API_KEY when unset.
     * See utils/aiKey.js for resolution order.
     */
    openaiApiKey: {
      type: String,
      required: false,
      trim: true,
      select: false, // never comes back on ordinary Agency reads
    },
    // When true, agency owner can view/update their own calling provider token
    // Controlled exclusively by super admin
    allowAgencyTokenEdit: {
      type: Boolean,
      default: false,
    },
    costFactor: {
      type: Number,
      required: [true, "Please add cost factor for the agency"],
      min: 0,
      default: 18.7,
    },
    domains: [domainSchema],
    branding: brandingSchema,
    settings: settingsSchema,
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

// Index for fast domain lookups
AgencySchema.index({ "domains.domain": 1 });
AgencySchema.index({ status: 1 });

module.exports = mongoose.model("Agency", AgencySchema);

