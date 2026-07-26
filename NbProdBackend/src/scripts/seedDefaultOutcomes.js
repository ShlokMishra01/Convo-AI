const mongoose = require("mongoose");
const OutcomeDefinition = require("../models/outcomeDefinitionModel");
require("dotenv").config();

const defaultOutcomes = [
  {
    internalName: "meeting_booked",
    displayName: "Meeting Booked",
    description: "Customer confirmed a meeting or appointment. They provided date and time.",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: true, // Default: counts as qualified
    color: "#10B981", // Green
    order: 1,
  },
  {
    internalName: "qualified",
    displayName: "Qualified",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: true, // Default: counts as qualified
    color: "#3B82F6", // Blue
    order: 2,
  },
  {
    internalName: "call_back_later",
    displayName: "Call Back Later",
    description: "Customer requests callback at specific time/date or says 'call me later'.",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: true,
    countsAsQualified: false, // Does NOT count as qualified (needs follow-up)
    color: "#F59E0B", // Amber
    order: 3,
    // These fields are always present in structured data schema by default
    rescheduleTimeFields: ["call_later_datetime", "call_later_time_expression", "call_later_time"],
  },
  {
    internalName: "not_interested",
    displayName: "Not Interested",
    description: "Customer explicitly says not interested, is angry, rude, or hostile, or clearly rejects the offer.",
    isSystemOutcome: true,
    marksAsCompleted: true,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: false, // Negative outcome
    color: "#EF4444", // Red
    order: 4,
  },
  {
    internalName: "rejected",
    displayName: "Rejected",
    isSystemOutcome: true,
    marksAsCompleted: true,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: false, // Negative outcome
    color: "#DC2626", // Dark red
    order: 5,
  },
  {
    internalName: "already_purchased",
    displayName: "Already Purchased",
    isSystemOutcome: true,
    marksAsCompleted: true,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: false, // Not a new qualification
    color: "#6B7280", // Gray
    order: 6,
  },
  {
    internalName: "junk_lead",
    displayName: "Junk Lead",
    isSystemOutcome: true,
    marksAsCompleted: true,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: false, // Negative outcome
    color: "#6B7280", // Gray
    order: 7,
  },
  {
    internalName: "dnd",
    displayName: "DND",
    isSystemOutcome: true,
    marksAsCompleted: true,
    marksAsDND: true,
    requiresFollowUp: false,
    countsAsQualified: false, // Negative outcome
    color: "#DC2626", // Dark red
    order: 8,
  },
  {
    internalName: "tried_reaching",
    displayName: "Tried Reaching",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: true,
    countsAsQualified: false, // Does NOT count as qualified (needs follow-up)
    color: "#F59E0B", // Amber
    order: 9,
  },
  {
    internalName: "whatsapp_details",
    displayName: "WhatsApp Details",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: true, // Default: counts as qualified
    color: "#25D366", // WhatsApp green
    order: 10,
  },
  {
    internalName: "category_mismatch",
    displayName: "Category Mismatch",
    isSystemOutcome: true,
    marksAsCompleted: true,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: false, // Not a valid lead
    color: "#6B7280", // Gray
    order: 11,
  },
  {
    internalName: "payment_link",
    displayName: "Payment Link",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: true, // Default: counts as qualified
    color: "#10B981", // Green
    order: 12,
  },
  {
    internalName: "partial_qualification",
    displayName: "Partial Qualification",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: true,
    countsAsQualified: false, // Does NOT count as qualified (incomplete)
    color: "#3B82F6", // Blue
    order: 13,
  },
  {
    internalName: "other",
    displayName: "Other",
    isSystemOutcome: true,
    marksAsCompleted: false,
    marksAsDND: false,
    requiresFollowUp: false,
    countsAsQualified: false, // User must decide
    color: "#6B7280", // Gray
    order: 14,
  },
];

/**
 * Note: Default outcomes are not stored as a single document
 * They are used as reference when creating category-specific outcome definitions
 * This function is for reference/documentation
 */
async function seedDefaultOutcomes() {
  try {
    console.log("Default system outcomes (for reference):");
    console.log(JSON.stringify(defaultOutcomes, null, 2));
    console.log("\nNote: Default outcomes are not stored in database.");
    console.log("Categories without custom outcomes will use these defaults.");
    console.log("When creating OutcomeDefinition for a category, these can be used as base.");
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  seedDefaultOutcomes();
}

module.exports = { seedDefaultOutcomes, defaultOutcomes };
