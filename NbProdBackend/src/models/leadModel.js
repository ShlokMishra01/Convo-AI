const mongoose = require("mongoose");
const { normalizePhone } = require("../utils/phoneNormalization");

const leadStageEnum = ["New", "Assigned", "processing", "Completed", "DND"];
const callStatusEnum = [
  "Connected",
  "Customer busy",
  "Customer did not answer",
  "Other",
];
const callOutcomeEnum = [
  "Meeting Booked",
  "Call back later",
  "Not Interested",
  "Qualified",
  "Rejected",
  "Already Purchased",
  "Junk Lead",
  "DND",
  "Tried Reaching",
  "Whatsapp details",
  "Category Mismatch",
  "Other",
  "Credits Exhausted",
  "Partial Qualification",
  "Wrong Person",
  "Language Mismatch",
  "Payment Link",
  "DNP",
];

const leadSchema = mongoose.Schema(
  {
    // Note: This schema allows additional fields from configurable schema per category
    // Additional fields (like area, property_type, etc.) will be stored directly on the document
    leadId: {
      type: String,
      unique: true,
      default: () => {
        const randomString = Math.random().toString(36).substring(2, 15);
        return `lead-${randomString}`;
      },
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    agencyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Agency",
    },
    firstName: {
      type: String,
      // Not required - will be validated based on category schema
      trim: true,
    },
    lastName: {
      type: String,
      trim: true,
      default: "",
    },
    email: {
      type: String,
      // Not required - will be validated based on category schema
      trim: true,
      lowercase: true,
    },
    phone: {
      type: String,
      // Required for voice CRM (primary identifier)
      required: true,
      trim: true,
      validate: {
        validator: function (v) {
          if (!v) return false;
          // Indian numbers: 10 digits, or +91/91/0 followed by 10 digits
          const indianPattern = /^(\d{10}|(\+91|91|0)\d{10})$/;

          // US numbers: 10 digits, or +1/1 followed by 10 digits, or (XXX) XXX-XXXX format
          const usPattern = /^(\d{10}|(\+1|1)\d{10}|\(\d{3}\)\s?\d{3}-\d{4})$/;

          // International format: + followed by country code and number
          const internationalPattern = /^\+\d{1,4}\d{6,14}$/;

          return (
            indianPattern.test(v) ||
            usPattern.test(v) ||
            internationalPattern.test(v)
          );
        },
        message:
          "Phone number must be a valid Indian (+91/91/0 + 10 digits), US (+1/1 + 10 digits or (XXX) XXX-XXXX), or international (+country code + number) format",
      },
    },
    // Normalized phone for duplicate checking (primary key: user + normalizedPhone + category)
    normalizedPhone: {
      type: String,
      trim: true,
      // Indexed for fast duplicate checks
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },

    /*
     * Who is working this lead right now.
     *
     * Distinct from `user`, which is the tenant owner and part of the duplicate
     * key — reassigning by moving `user` would change which record counts as a
     * duplicate. This is the field that moves when a lead is handed to a
     * colleague; `user` never moves.
     *
     * Null means unassigned, which is a normal resting state: leads arriving
     * from a webhook or an import have nobody on them until someone picks them
     * up or a manager hands them out.
     */
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    assignedAt: {
      type: Date,
      default: null,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    creationTime: {
      type: Date,
      default: Date.now,
    },
    leadStage: {
      type: String,
      trim: true,
      enum: leadStageEnum,
      default: "New",
    },
    // callStatus: {
    //     type: String,
    //     enum: callStatusEnum,
    //     required: function() { return this.leadStage !== 'New' && this.leadStage !== "Assigned"; }
    // },
    queueStatus: {
      type: String,
      enum: ["pending", "processing", "completed", "failed"],
      default: "pending",
    },
    nextCallTime: {
      type: Date,
      default: () => Date.now(),
    },
    totalAttempts: {
      type: Number,
      default: 0,
    },
    lastAttemptTime: {
      type: Date,
    },
    isDnd: {
      type: Boolean,
      default: false,
    },
    callHistory: [
      {
        callId: String,
        timestamp: Date,
        status: callStatusEnum,
        outcome: String,
        duration: Number,
        nextAction: String,
        nextActionTime: Date,
        callStats: Object,
      },
    ],
    requirements: { type: mongoose.Schema.Types.Mixed, default: {} },
    manualInteractions: [{
      _id: false,
      callId: { type: String, required: true },
      transcript: { type: String, required: true },
      summary: String,
      analysis: mongoose.Schema.Types.Mixed,
      structuredData: mongoose.Schema.Types.Mixed,
      provider: String,
      createdAt: { type: Date, default: Date.now },
      nextAction: String,
      nextActionTime: Date,
    }],
    productId: {
      type: String,
      trim: true,
    },
    productName: {
      type: String,
      trim: true,
    },
    assistantId: {
      type: String,
      trim: true,
    },
    subStage: {
      type: String,
    },
    //-------------------------------------Final outcomes-----------------------------------
    finalOutcome: {
      type: String,
      // Removed enum constraint to support custom outcomes from OutcomeDefinition
      // enum: callOutcomeEnum, // Kept for reference but not enforced
      // required: function () { return this.leadStage === 'Completed' }
    },
    // Store custom outcome internalName for workflow matching
    finalOutcomeInternalName: {
      type: String,
      // Internal name from OutcomeDefinition (e.g., "meeting_booked", "not_interested")
    },
    bantScore: {
      type: Object,
      // required: function() { return this.leadStage === 'Completed' }
    },
    // Last booking/appointment details (for "Booked for Today" page, calendar integration)
    lastBookingDetails: {
      outcomeInternalName: String,
      eventDate: Date,
      eventDateTime: Date,
      structuredData: Object,
      callId: String,
      eventId: String,           // Google Calendar event ID for managing the event
      calendarId: String,       // Calendar ID where event was created (default: 'primary')
      providerId: mongoose.Schema.Types.ObjectId, // CommunicationProvider ID
    },
    // Lead source tracking (for integrations)
    leadSource: {
      type: String,
      enum: ['manual', 'csv', 'facebook', 'hubspot', 'salesforce', 'zoho', 'google_ads', 'webhook', 'api', 'indiamart', 'justdial', 'other'],
      default: 'manual'
    },
    leadSourceProvider: {
      type: String, // e.g. 'hubspot', 'facebook' — matches LeadSourceConnection.provider
      trim: true
    },
    externalLeadId: {
      type: String, // External system's ID for this lead (e.g. HubSpot contact ID)
      trim: true
    },
    leadSourceConnectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LeadSourceConnection' // Reference to the connection that imported this lead
    },
    // customFields removed - all fields now come from configurable schema per category
  },
  {
    timestamps: true,
    strict: false // Allow additional fields from configurable schema per category
  }
);

// Drop any existing indexes first
// leadSchema.index({ user: 1, email: 1, phone: 1, category: 1 }, { unique: true });

// Pre-save hook: Normalize phone number
leadSchema.pre("save", function (next) {
  if (this.phone) {
    this.normalizedPhone = normalizePhone(this.phone);
  }
  next();
});

// Add performance indexes
leadSchema.index({ user: 1 });
leadSchema.index({ agencyId: 1 });
leadSchema.index({ leadStage: 1 });
leadSchema.index({ createdAt: -1 });
leadSchema.index({ agencyId: 1, createdAt: -1 }); // Compound index for agency queries
// Compound index for duplicate checking (primary key: user + normalizedPhone + category)
leadSchema.index({ user: 1, normalizedPhone: 1, category: 1 }, { unique: true });
// Index for "Booked for Today" page queries
leadSchema.index({ user: 1, "lastBookingDetails.eventDate": 1 });
/*
 * A rep's lead list filters on agency + assignee, and their "my leads" view is
 * the hottest query in the product once assignment is in use.
 */
leadSchema.index({ agencyId: 1, assignedTo: 1 });

module.exports = mongoose.model("Lead", leadSchema);

// const mongoose = require('mongoose');

// const leadSchema = mongoose.Schema({
//     firstName: {
//         type: String,
//         required: [true, 'Please add first name']
//     },
//     lastName: {
//         type: String,
//         required: [true, 'Please add last name']
//     },
//     email: {
//         type: String,
//         required: [true, 'Please add email']
//     },
//     phone: {
//         type: String,
//         required: [true, 'Please add phone']
//     },
//     city: {
//         type: String,
//     },
//     country: {
//         type: String,
//     },
//     leadSource: {
//         type: String,
//         required: [true, 'Please add lead source']
//     },
//     creationTime: {
//         type: Date,
//         optional: true
//     }
// }, { timestamps: true });

// const leadsSchema = mongoose.Schema({
//     user: {
//         type: mongoose.Schema.Types.ObjectId,
//         ref: 'User',
//         required: [true, 'Please add user']
//     },
//     leads: {
//         type: [leadSchema],
//         required: [true, 'Please add leads']
//     }
// },
//     { timestamps: true });

// module.exports = mongoose.model('Lead', leadsSchema);
