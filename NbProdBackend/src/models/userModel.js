const mongoose = require("mongoose");

const UserSchema = mongoose.Schema({
  companyName: {
    type: String,
    optional: true,
  },
  email: {
    type: String,
    required: [true, "Please add user email address"],
    unique: [true, "Email address already taken"],
  },
  password: { type: String, required: [true, "Please add user password"] },
  role: { 
    type: String, 
    enum: [
      "super_admin",                    // platform operator
      "partner_owner", "partner_admin", // reseller staff, manage client workspaces
      "agency_owner", "agency_user",    // the customer's own team
    ],
    required: true
  },
  // Set for partner staff instead of agencyId; they act on client workspaces
  // by switching into one, never by belonging to it.
  partnerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Partner",
    default: null,
    index: true,
  },
  agencyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Agency",
    // Required for anyone who belongs to a workspace. Platform operators and
    // partner staff do not — they reach a workspace by switching into it.
    required: function () {
      return !["super_admin", "partner_owner", "partner_admin"].includes(this.role);
    },
  },
  creditLimit: {
    type: Number,
    default: 0,
    min: 0,
  },
  firstName: { type: String },
  lastName: { type: String },
  volaToken: { type: String },
  dndListedNumbers: [
    {
      phoneNumber: {
        type: String,
      },
      updatedAt: { type: Date, default: Date.now }
    },
  ],
  credits: {
    type: Number,
    default: 0,
  },
  costFactor: {
    type: Number,
    default: 18.7,
  },
  activeEmail: { type: String },
  mailchimpCredentials: {
    accessToken: String,
    serverPrefix: String
  },
  isActive: { type: Boolean, default: true },
  additionalEmails: { type: [String], default: [] },
  // Localization Override (optional - if not set, uses agency settings)
  localization: {
    currency: {
      type: String,
      // Optional - if null, use agency.settings.currency
    },
    timezone: {
      type: String,
      // Optional - if null, use agency.settings.timezone
    },
    dateFormat: {
      type: String,
      // Optional - if null, use agency.settings.dateFormat
    },
    timeFormat: {
      type: String,
      enum: ["12-hour", "24-hour"],
      // Optional - if null, use agency.settings.timeFormat
    },
    costDisplay: {
      showTotalCost: {
        type: Boolean,
        // Optional - if null, use agency.settings.costDisplay.showTotalCost
      },
      showAvgPricePerCall: {
        type: Boolean,
        // Optional - if null, use agency.settings.costDisplay.showAvgPricePerCall
      },
    },
  },
}, {
  timestamps: true // Automatically adds createdAt and updatedAt fields in UTC
});

// Index for agency lookups
UserSchema.index({ agencyId: 1 });
UserSchema.index({ email: 1, agencyId: 1 });

module.exports = mongoose.model("User", UserSchema);
