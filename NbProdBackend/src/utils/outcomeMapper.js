/**
 * Outcome Mapper Utility
 * Maps AI call outcomes to custom outcomes from OutcomeDefinition
 * Handles category-based custom outcomes and behavior flags
 */

const OutcomeDefinition = require('../models/outcomeDefinitionModel');
const Category = require('../models/categoryModel');

/**
 * Get custom outcomes for a category
 * @param {string} categoryId - Category ID
 * @param {string} userId - User ID
 * @param {string} agencyId - Agency ID
 * @returns {Promise<Object>} - Outcome definition with outcomes array
 */
async function getCategoryOutcomes(categoryId, userId, agencyId) {
  try {
    // Get category to check if it has custom outcomes
    const category = await Category.findById(categoryId);
    if (!category) {
      console.warn(`[OutcomeMapper] Category not found: ${categoryId}`);
      return null;
    }

    // If category has outcomeSchema reference, use it
    if (category.outcomeSchema) {
      const outcomeDef = await OutcomeDefinition.findById(category.outcomeSchema);
      if (outcomeDef && !outcomeDef.useDefaultOutcomes) {
        return outcomeDef;
      }
    }

    // Otherwise, try to find by category, user, and agency
    let outcomeDef = await OutcomeDefinition.findOne({
      category: categoryId,
      user: userId,
      agencyId: agencyId,
      useDefaultOutcomes: false
    });

    if (!outcomeDef) {
      // Try to find system defaults (category = null)
      outcomeDef = await OutcomeDefinition.findOne({
        category: null,
        user: userId,
        agencyId: agencyId,
        useDefaultOutcomes: false
      });
    }

    return outcomeDef;
  } catch (error) {
    console.error(`[OutcomeMapper] Error getting category outcomes:`, error);
    return null;
  }
}

/**
 * Map AI outcome string to custom outcome internalName
 * @param {string} aiOutcome - AI outcome string (e.g., "meeting-booked", "not-interested")
 * @param {Object} outcomeDef - OutcomeDefinition document
 * @returns {Object|null} - Matched outcome object or null
 */
function mapAIOutcomeToCustom(aiOutcome, outcomeDef) {
  if (!outcomeDef || !outcomeDef.outcomes || outcomeDef.outcomes.length === 0) {
    return null;
  }

  // Normalize AI outcome for matching
  const normalizedAI = aiOutcome.toLowerCase().trim().replace(/\s+/g, '-').replace(/_/g, '-');
  
  // Try exact match first (internalName)
  let matched = outcomeDef.outcomes.find(
    out => out.internalName.toLowerCase() === normalizedAI
  );

  // Try displayName match
  if (!matched) {
    matched = outcomeDef.outcomes.find(
      out => out.displayName.toLowerCase().replace(/\s+/g, '-') === normalizedAI
    );
  }

  // Try partial match on displayName
  if (!matched) {
    matched = outcomeDef.outcomes.find(
      out => out.displayName.toLowerCase().includes(aiOutcome.toLowerCase()) ||
             aiOutcome.toLowerCase().includes(out.displayName.toLowerCase())
    );
  }

  // Try matching common variations
  if (!matched) {
    const variations = {
      'meeting_booked': ['meeting', 'booked', 'appointment', 'scheduled', 'meeting-booked'],
      'not_interested': ['not interested', 'not-interested', 'declined', 'not_interested'],
      'already_purchased': ['already purchased', 'already-purchased', 'existing customer', 'already_purchased'],
      'call_back_later': ['callback', 'call back', 'call-back', 'reschedule', 'call back later'],
      'whatsapp_details': ['whatsapp', 'whats app', 'send details', 'share details', 'whatsapp details'],
      'category_mismatch': ['category mismatch', 'wrong category', 'category-mismatch'],
      'partial_qualification': ['partial', 'partially qualified', 'partial qualification', 'partial-qualification'],
      'payment_link': ['payment', 'payment link', 'payment-link'],
      'voicemail': ['voicemail', 'voice mail'],
      'technical_issue': ['technical', 'tech issue', 'technical issue'],
      'agent_issue': ['agent', 'agent issue'],
      'language_mismatch': ['language', 'language mismatch'],
      'wrong_person': ['wrong person', 'not the right person'],
      'qualified': ['qualified', 'qualified lead'],
      'rejected': ['rejected', 'reject'],
      'dnd': ['dnp', 'do not proceed', 'dnd'],
    };

    const aiLower = aiOutcome.toLowerCase();
    for (const [key, aliases] of Object.entries(variations)) {
      if (aliases.some(alias => aiLower.includes(alias))) {
        matched = outcomeDef.outcomes.find(
          out => out.internalName.toLowerCase() === key.toLowerCase() ||
                 out.displayName.toLowerCase() === key.toLowerCase()
        );
        if (matched) break;
      }
    }
  }

  return matched || null;
}

/**
 * Get outcome behavior flags
 * @param {Object} outcome - Outcome object from OutcomeDefinition
 * @returns {Object} - Behavior flags
 */
function getOutcomeBehavior(outcome) {
  if (!outcome) {
    return {
      marksAsCompleted: false,
      marksAsDND: false,
      requiresFollowUp: false
    };
  }

  return {
    marksAsCompleted: outcome.marksAsCompleted || false,
    marksAsDND: outcome.marksAsDND || false,
    requiresFollowUp: outcome.requiresFollowUp || false
  };
}

/**
 * Process outcome and return mapped result
 * @param {string} aiOutcome - AI outcome string
 * @param {string} categoryId - Category ID
 * @param {string} userId - User ID
 * @param {string} agencyId - Agency ID
 * @returns {Promise<Object>} - Mapped outcome with behavior flags
 */
async function mapOutcome(aiOutcome, categoryId, userId, agencyId) {
  try {
    // Get custom outcomes for category
    const outcomeDef = await getCategoryOutcomes(categoryId, userId, agencyId);

    // If no custom outcomes, return default behavior
    if (!outcomeDef || !outcomeDef.outcomes || outcomeDef.outcomes.length === 0) {
      console.log(`[OutcomeMapper] No custom outcomes found, using default for: ${aiOutcome}`);
      return {
        internalName: aiOutcome.toLowerCase().replace(/\s+/g, '-'),
        displayName: aiOutcome,
        isCustom: false,
        behavior: getOutcomeBehavior(null),
        outcomeDef: null
      };
    }

    // Map AI outcome to custom outcome
    const matchedOutcome = mapAIOutcomeToCustom(aiOutcome, outcomeDef);

    if (matchedOutcome) {
      console.log(`[OutcomeMapper] Mapped "${aiOutcome}" to custom outcome: ${matchedOutcome.internalName}`);
      return {
        internalName: matchedOutcome.internalName,
        displayName: matchedOutcome.displayName,
        isCustom: true,
        behavior: getOutcomeBehavior(matchedOutcome),
        outcomeDef: outcomeDef,
        outcome: matchedOutcome
      };
    } else {
      console.warn(`[OutcomeMapper] Could not map "${aiOutcome}" to custom outcome, using as-is`);
      return {
        internalName: aiOutcome.toLowerCase().replace(/\s+/g, '-'),
        displayName: aiOutcome,
        isCustom: false,
        behavior: getOutcomeBehavior(null),
        outcomeDef: outcomeDef
      };
    }
  } catch (error) {
    console.error(`[OutcomeMapper] Error mapping outcome:`, error);
    // Return default on error
    return {
      internalName: aiOutcome.toLowerCase().replace(/\s+/g, '-'),
      displayName: aiOutcome,
      isCustom: false,
      behavior: getOutcomeBehavior(null),
      outcomeDef: null
    };
  }
}

module.exports = {
  getCategoryOutcomes,
  mapAIOutcomeToCustom,
  getOutcomeBehavior,
  mapOutcome
};
