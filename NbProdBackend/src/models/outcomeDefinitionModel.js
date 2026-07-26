const mongoose = require('mongoose');

/**
 * OutcomeDefinition Model
 * Stores call outcome definitions per category
 * If a category doesn't have custom outcomes, it uses the default system outcomes
 */
const outcomeDefinitionSchema = mongoose.Schema({
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: false, // null = system default outcomes
    default: null,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  agencyId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Agency',
    required: false, // Allow null for system defaults
    default: null,
  },
  // Outcome definitions
  outcomes: [{
    internalName: {
      type: String,
      required: true, // e.g., "meeting_booked", "not_interested"
    },
    displayName: {
      type: String,
      required: true, // e.g., "Meeting Booked", "Not Interested"
    },
    // User-defined description sent to AI for outcome classification
    description: {
      type: String,
      default: '',
    },
    isSystemOutcome: {
      type: Boolean,
      default: false,
    },
    // Behavior flags
    marksAsCompleted: {
      type: Boolean,
      default: false,
    },
    marksAsDND: {
      type: Boolean,
      default: false,
    },
    requiresFollowUp: {
      type: Boolean,
      default: false,
    },
    // User-defined: Does this outcome count as a "qualified lead" for dashboard metrics?
    // Users can mark which outcomes should be counted in success/qualified metrics
    countsAsQualified: {
      type: Boolean,
      default: false,
    },
    color: {
      type: String,
      default: '#37a843',
    },
    order: {
      type: Number,
      default: 0,
    },
    // For requiresFollowUp: which field(s) from structuredDataSchema contain the next action time? (checked in order)
    // These reference fieldName from the category's StructuredDataSchema
    rescheduleTimeFields: [{ type: String }],
  }],
  // Whether this category uses default outcomes or custom
  useDefaultOutcomes: {
    type: Boolean,
    default: false, // false = using custom outcomes, true = using default
  },
}, { timestamps: true });

// Index for fast lookups
outcomeDefinitionSchema.index({ category: 1 });
outcomeDefinitionSchema.index({ user: 1, agencyId: 1 });
// Index for system defaults (category = null)
outcomeDefinitionSchema.index({ category: 1, user: 1 });

module.exports = mongoose.model('OutcomeDefinition', outcomeDefinitionSchema);
