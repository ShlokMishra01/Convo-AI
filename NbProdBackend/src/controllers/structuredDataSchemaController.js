const asyncHandler = require("express-async-handler");
const StructuredDataSchema = require("../models/structuredDataSchemaModel");
const Category = require("../models/categoryModel");
const { mergeWithDefaultFields } = require("../utils/defaultStructuredDataFields");
const {
  resolveTenantScope,
  handleScopeError,
} = require("../utils/tenantScope");

/**
 * @desc Get structured data schema for a category (or default if not configured)
 * @route GET /api/structured-data-schema/category/:categoryId
 * @access Private
 */
const getCategoryStructuredDataSchema = asyncHandler(async (req, res) => {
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

  // Check if category has custom structured data schema
  if (category.structuredDataSchema) {
    const schema = await StructuredDataSchema.findById(category.structuredDataSchema)
      .populate("category");
    
    if (schema && !schema.useDefaultSchema) {
      return res.status(200).json({
        schema: schema,
        useDefault: false,
        category: category.category,
      });
    }
  }

  // Return schema with default reschedule time fields
  const { getDefaultRescheduleTimeFields } = require("../utils/defaultStructuredDataFields");
  return res.status(200).json({
    schema: {
      fields: getDefaultRescheduleTimeFields(),
      useDefaultSchema: true,
    },
    useDefault: true,
    category: category.category,
  });
});

/**
 * @desc Create or update structured data schema for a category
 * @route POST /api/structured-data-schema/category/:categoryId
 * @access Private
 */
const createOrUpdateCategoryStructuredDataSchema = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;
  const { fields, useDefaultSchema } = req.body;

  console.log(`[StructuredDataSchemaController] Creating/updating schema for category ${categoryId}`);

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;
  const role = scope.role;

  // Find category
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to target agency
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Unauthorized: Voice agent does not belong to this agency" });
  }

  // Only allow agency_owner and super_admin to manage schemas
  if (role !== 'agency_owner' && role !== 'super_admin') {
    return res.status(403).json({ message: "Access denied. Only agency owners can manage structured data schemas." });
  }

  // Validate fields if provided
  if (fields && Array.isArray(fields)) {
    for (const field of fields) {
      if (!field.fieldName || !field.displayName || !field.dataType) {
        return res.status(400).json({ 
          message: "Each field must have fieldName, displayName, and dataType" 
        });
      }
      
      // Validate dataType
      const validDataTypes = ['text', 'number', 'date', 'datetime', 'time', 'boolean', 'select'];
      if (!validDataTypes.includes(field.dataType)) {
        return res.status(400).json({ 
          message: `Invalid dataType: ${field.dataType}. Must be one of: ${validDataTypes.join(', ')}` 
        });
      }

      // Validate options for select type
      if (field.dataType === 'select' && (!field.options || !Array.isArray(field.options) || field.options.length === 0)) {
        return res.status(400).json({ 
          message: "Select type fields must have at least one option" 
        });
      }
    }
  }

  try {
    // Check if schema already exists
    let schema = null;
    if (category.structuredDataSchema) {
      schema = await StructuredDataSchema.findById(category.structuredDataSchema);
    }

    if (schema) {
      // Update existing schema - merge with default reschedule time fields
      const mergedFields = mergeWithDefaultFields(fields || []);
      schema.fields = mergedFields;
      schema.useDefaultSchema = useDefaultSchema !== undefined ? useDefaultSchema : false;
      await schema.save();
      
      console.log(`[StructuredDataSchemaController] Updated schema for category ${categoryId}`);
      return res.status(200).json({
        message: "Structured data schema updated successfully",
        schema: schema,
      });
    } else {
      // Create new schema - always include default reschedule time fields
      const mergedFields = mergeWithDefaultFields(fields || []);
      schema = await StructuredDataSchema.create({
        category: categoryId,
        user: targetUser._id,
        agencyId: targetAgencyId,
        fields: mergedFields,
        useDefaultSchema: useDefaultSchema !== undefined ? useDefaultSchema : false,
      });

      // Link schema to category
      category.structuredDataSchema = schema._id;
      await category.save();

      console.log(`[StructuredDataSchemaController] Created schema for category ${categoryId}`);
      return res.status(201).json({
        message: "Structured data schema created successfully",
        schema: schema,
      });
    }
  } catch (error) {
    console.error(`[StructuredDataSchemaController] Error:`, error);
    return res.status(error.status || 500).json({
      message: error.message || "Internal Server Error",
    });
  }
});

/**
 * @desc Delete structured data schema for a category
 * @route DELETE /api/structured-data-schema/category/:categoryId
 * @access Private
 */
const deleteCategoryStructuredDataSchema = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetAgencyId = scope.agencyId;
  const role = scope.role;

  // Find category
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to target agency
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Unauthorized: Voice agent does not belong to this agency" });
  }

  // Only allow agency_owner and super_admin
  if (role !== 'agency_owner' && role !== 'super_admin') {
    return res.status(403).json({ message: "Access denied. Only agency owners can delete structured data schemas." });
  }

  try {
    if (category.structuredDataSchema) {
      await StructuredDataSchema.findByIdAndDelete(category.structuredDataSchema);
      category.structuredDataSchema = undefined;
      await category.save();
    }

    return res.status(200).json({
      message: "Structured data schema deleted successfully",
    });
  } catch (error) {
    console.error(`[StructuredDataSchemaController] Error:`, error);
    return res.status(error.status || 500).json({
      message: error.message || "Internal Server Error",
    });
  }
});

module.exports = {
  getCategoryStructuredDataSchema,
  createOrUpdateCategoryStructuredDataSchema,
  deleteCategoryStructuredDataSchema,
};
