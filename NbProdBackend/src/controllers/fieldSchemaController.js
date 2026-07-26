const asyncHandler = require("express-async-handler");
const CategoryLeadSchemaConfig = require("../models/categoryLeadSchemaConfigModel");
const Category = require("../models/categoryModel");
const { defaultFieldDefinitions } = require("../scripts/seedDefaultFieldDefinitions");
const {
  resolveTenantScope,
  handleScopeError,
} = require("../utils/tenantScope");

/**
 * @desc Get field schema for a category (or default if not configured)
 * @route GET /api/field-schema/category/:categoryId
 * @access Private
 */
const getCategoryFieldSchema = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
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

  // Check if category has custom schema
  if (category.fieldSchema) {
    const schemaConfig = await CategoryLeadSchemaConfig.findById(category.fieldSchema)
      .populate("category");
    
    if (schemaConfig && !schemaConfig.useDefaultSchema) {
      return res.status(200).json({
        schema: schemaConfig.fieldConfigurations,
        useDefault: false,
        category: category.category,
      });
    }
  }

  // Return default schema
  return res.status(200).json({
    schema: defaultFieldDefinitions,
    useDefault: true,
    category: category.category,
  });
});

/**
 * @desc Create or update field schema for a category
 * @route POST /api/field-schema/category/:categoryId
 * @access Private
 */
const createOrUpdateCategoryFieldSchema = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;
  const { fieldConfigurations, useDefaultSchema } = req.body;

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

  // Find or create schema config
  let schemaConfig = await CategoryLeadSchemaConfig.findOne({ category: categoryId });

  if (schemaConfig) {
    // Update existing
    schemaConfig.fieldConfigurations = fieldConfigurations || schemaConfig.fieldConfigurations;
    schemaConfig.useDefaultSchema = useDefaultSchema !== undefined ? useDefaultSchema : schemaConfig.useDefaultSchema;
    await schemaConfig.save();
  } else {
    // Create new
    schemaConfig = await CategoryLeadSchemaConfig.create({
      category: categoryId,
      user: targetUser._id,
      agencyId: targetAgencyId,
      fieldConfigurations: fieldConfigurations || [],
      useDefaultSchema: useDefaultSchema || false,
    });

    // Link to category
    category.fieldSchema = schemaConfig._id;
    await category.save();
  }

  return res.status(200).json({
    message: "Field schema updated successfully",
    schema: schemaConfig,
  });
});

/**
 * @desc Get default field schema
 * @route GET /api/field-schema/default
 * @access Private
 */
const getDefaultFieldSchema = asyncHandler(async (req, res) => {
  return res.status(200).json({
    schema: defaultFieldDefinitions,
  });
});

module.exports = {
  getCategoryFieldSchema,
  createOrUpdateCategoryFieldSchema,
  getDefaultFieldSchema,
};
