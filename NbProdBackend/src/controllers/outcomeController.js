const asyncHandler = require("express-async-handler");
const OutcomeDefinition = require("../models/outcomeDefinitionModel");
const Category = require("../models/categoryModel");
const { defaultOutcomes } = require("../scripts/seedDefaultOutcomes");
const {
  resolveTenantScope,
  handleScopeError,
} = require("../utils/tenantScope");

/**
 * @desc Get outcomes for a category (or default if not configured)
 * @route GET /api/outcomes/category/:categoryId
 * @access Private
 */
const getCategoryOutcomes = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  // Find category
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to target agency
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Unauthorized: Voice agent does not belong to this agency" });
  }

  // Check if category has custom outcomes
  if (category.outcomeSchema) {
    const outcomeDef = await OutcomeDefinition.findById(category.outcomeSchema)
      .populate("category");
    
    if (outcomeDef && !outcomeDef.useDefaultOutcomes) {
      return res.status(200).json({
        outcomes: outcomeDef.outcomes,
        useDefault: false,
        category: category.category,
      });
    }
  }

  // Return default outcomes
  return res.status(200).json({
    outcomes: defaultOutcomes,
    useDefault: true,
    category: category.category,
  });
});

/**
 * @desc Create or update outcomes for a category
 * @route POST /api/outcomes/category/:categoryId
 * @access Private
 */
const createOrUpdateCategoryOutcomes = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;
  const { outcomes, useDefaultOutcomes } = req.body;

  console.log(`[OutcomeController] Creating/updating outcomes for category ${categoryId}`);
  console.log(`[OutcomeController] Request body:`, { 
    outcomesCount: outcomes?.length, 
    useDefaultOutcomes,
    hasOutcomes: !!outcomes 
  });

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  // Find category
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to target agency
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Unauthorized: Voice agent does not belong to this agency" });
  }

  // Validate outcomes array if provided
  if (outcomes !== undefined && !Array.isArray(outcomes)) {
    console.error(`[OutcomeController] Invalid outcomes format:`, typeof outcomes);
    return res.status(400).json({ 
      success: false,
      message: "Outcomes must be an array" 
    });
  }

  // Validate unique internalNames within the outcomes array
  if (outcomes && outcomes.length > 0) {
    const internalNames = outcomes.map(o => o.internalName).filter(Boolean);
    const uniqueInternalNames = new Set(internalNames);
    if (internalNames.length !== uniqueInternalNames.size) {
      console.error(`[OutcomeController] Duplicate internalNames found in outcomes`);
      return res.status(400).json({ 
        success: false,
        message: "Duplicate internal names found in outcomes. Each outcome must have a unique internal name." 
      });
    }
  }

  // Find or create outcome definition
  let outcomeDef = await OutcomeDefinition.findOne({ category: categoryId });
  console.log(`[OutcomeController] Found existing outcomeDef:`, !!outcomeDef);

  if (outcomeDef) {
    // Update existing
    console.log(`[OutcomeController] Updating existing outcome definition`);
    if (outcomes !== undefined) {
      outcomeDef.outcomes = outcomes;
    }
    if (useDefaultOutcomes !== undefined) {
      outcomeDef.useDefaultOutcomes = useDefaultOutcomes;
    }
    await outcomeDef.save();
    console.log(`[OutcomeController] Updated outcome definition with ${outcomeDef.outcomes.length} outcomes`);
  } else {
    // Create new
    console.log(`[OutcomeController] Creating new outcome definition`);
    try {
      outcomeDef = await OutcomeDefinition.create({
        category: categoryId,
        user: targetUser._id,
        agencyId: targetAgencyId,
        outcomes: outcomes || [],
        useDefaultOutcomes: useDefaultOutcomes !== undefined ? useDefaultOutcomes : false,
      });
      console.log(`[OutcomeController] Created outcome definition with ID: ${outcomeDef._id}`);

      // Link to category
      category.outcomeSchema = outcomeDef._id;
      await category.save();
      console.log(`[OutcomeController] Linked outcome definition to category`);
      console.log(`[OutcomeController] Created outcome definition with ${outcomeDef.outcomes.length} outcomes`);
    } catch (createError) {
      console.error(`[OutcomeController] Error creating outcome definition:`, createError);
      throw createError;
    }
  }

  console.log(`[OutcomeController] Successfully saved outcomes for category ${categoryId}`);
  console.log(`[OutcomeController] Sending response...`);
  
  try {
    const response = {
      success: true,
      message: "Outcomes updated successfully",
      data: {
        outcomes: outcomeDef.outcomes,
        useDefaultOutcomes: outcomeDef.useDefaultOutcomes,
        outcomeDefinition: outcomeDef,
      },
    };
    
    console.log(`[OutcomeController] Response prepared:`, { 
      success: response.success, 
      outcomesCount: response.data.outcomes.length 
    });
    
    // Ensure response is sent
    if (!res.headersSent) {
      res.status(200).json(response);
      console.log(`[OutcomeController] Response sent successfully`);
    } else {
      console.error(`[OutcomeController] Response already sent, cannot send again`);
    }
  } catch (responseError) {
    console.error(`[OutcomeController] Error sending response:`, responseError);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Error sending response",
        error: responseError.message,
      });
    }
  }
});

/**
 * @desc Get default outcomes
 * @route GET /api/outcomes/default
 * @access Private
 */
const getDefaultOutcomes = asyncHandler(async (req, res) => {
  return res.status(200).json({
    outcomes: defaultOutcomes,
  });
});

module.exports = {
  getCategoryOutcomes,
  createOrUpdateCategoryOutcomes,
  getDefaultOutcomes,
};
