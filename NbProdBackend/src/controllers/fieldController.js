const asyncHandler = require("express-async-handler");
const LeadFieldDefinition = require("../models/leadFieldDefinitionModel");
const UserLeadFieldConfig = require("../models/userLeadFieldConfigModel");
const CategoryLeadSchemaConfig = require("../models/categoryLeadSchemaConfigModel");

// @desc Get all field definitions (system + user custom)
// @route GET /api/fields
// @access User
const getFields = asyncHandler(async (req, res) => {
  const { userId, agencyId } = req.body.user;

  // Get system fields
  const systemFields = await LeadFieldDefinition.find({
    isSystemField: true,
  }).sort({ defaultOrder: 1 });

  // Get user's custom fields
  const customFields = await LeadFieldDefinition.find({
    createdBy: userId,
    agencyId: agencyId,
    isSystemField: false,
  }).sort({ createdAt: -1 });

  res.status(200).json({
    systemFields,
    customFields,
  });
});

// @desc Get user's field configuration
// @route GET /api/fields/config
// @access User
const getUserFieldConfig = asyncHandler(async (req, res) => {
  const { userId, agencyId } = req.body.user;

  let userConfig = await UserLeadFieldConfig.findOne({ user: userId });

  if (!userConfig) {
    // Return default configuration based on system fields
    const systemFields = await LeadFieldDefinition.find({
      isSystemField: true,
    }).sort({ defaultOrder: 1 });

    const fieldConfigurations = systemFields.map((field) => ({
      fieldInternalName: field.internalName,
      isVisible: field.defaultVisible,
      isRequired: field.defaultRequired,
      customLabel: field.displayName,
      order: field.defaultOrder || 0,
      section: field.category,
    }));

    userConfig = {
      fieldConfigurations,
      sections: [
        {
          name: "contact_info",
          label: "Contact Information",
          order: 1,
          fields: ["firstname", "lastname", "email", "mobile"],
        },
        {
          name: "call_related",
          label: "Call Information",
          order: 2,
          fields: ["leadstage", "currentstatus", "finaloutcome", "attempt"],
        },
      ],
      settings: {
        allowCustomFields: true,
        autoCreateFields: false,
      },
    };
  }

  res.status(200).json(userConfig);
});

// @desc Update user's field configuration
// @route PUT /api/fields/config
// @access User
const updateUserFieldConfig = asyncHandler(async (req, res) => {
  const { userId, agencyId } = req.body.user;
  const { fieldConfigurations, sections, settings } = req.body;

  let userConfig = await UserLeadFieldConfig.findOne({ user: userId });

  if (userConfig) {
    // Update existing config
    if (fieldConfigurations) userConfig.fieldConfigurations = fieldConfigurations;
    if (sections) userConfig.sections = sections;
    if (settings) userConfig.settings = { ...userConfig.settings, ...settings };
    await userConfig.save();
  } else {
    // Create new config
    userConfig = await UserLeadFieldConfig.create({
      user: userId,
      agencyId: agencyId,
      fieldConfigurations: fieldConfigurations || [],
      sections: sections || [],
      settings: settings || {
        allowCustomFields: true,
        autoCreateFields: false,
      },
    });
  }

  res.status(200).json({
    message: "Field configuration updated successfully",
    config: userConfig,
  });
});

// @desc Get category-specific field schema
// @route GET /api/fields/category/:categoryId
// @access User
const getCategoryFieldSchema = asyncHandler(async (req, res) => {
  const { userId, agencyId } = req.body.user;
  const { categoryId } = req.params;

  // Get category schema config
  const categoryConfig = await CategoryLeadSchemaConfig.findOne({
    category: categoryId,
    user: userId,
  });

  if (categoryConfig && categoryConfig.useCustomSchema) {
    // Return category-specific schema
    return res.status(200).json({
      useCustomSchema: true,
      fieldConfigurations: categoryConfig.fieldConfigurations,
      sections: categoryConfig.sections,
    });
  }

  // Return user's default schema
  const userConfig = await UserLeadFieldConfig.findOne({ user: userId });
  if (userConfig) {
    return res.status(200).json({
      useCustomSchema: false,
      fieldConfigurations: userConfig.fieldConfigurations,
      sections: userConfig.sections,
    });
  }

  // Return system defaults
  const systemFields = await LeadFieldDefinition.find({
    isSystemField: true,
  }).sort({ defaultOrder: 1 });

  const fieldConfigurations = systemFields.map((field) => ({
    fieldInternalName: field.internalName,
    isVisible: field.defaultVisible,
    isRequired: field.defaultRequired,
    customLabel: field.displayName,
    order: field.defaultOrder || 0,
    section: field.category,
  }));

  res.status(200).json({
    useCustomSchema: false,
    fieldConfigurations,
    sections: [
      {
        name: "contact_info",
        label: "Contact Information",
        order: 1,
        fields: ["firstname", "lastname", "email", "mobile"],
      },
      {
        name: "call_related",
        label: "Call Information",
        order: 2,
        fields: ["leadstage", "currentstatus", "finaloutcome", "attempt"],
      },
    ],
  });
});

// @desc Create custom field
// @route POST /api/fields
// @access User
const createCustomField = asyncHandler(async (req, res) => {
  const { userId, agencyId } = req.body.user;
  const {
    internalName,
    displayName,
    fieldType,
    category,
    validation,
    description,
    helpText,
    placeholder,
  } = req.body;

  // Validate required fields
  if (!internalName || !displayName || !fieldType) {
    return res.status(400).json({
      message: "Internal name, display name, and field type are required",
    });
  }

  // Check if field already exists
  const existingField = await LeadFieldDefinition.findOne({
    $or: [
      { internalName: internalName.toLowerCase() },
      { displayName: displayName, createdBy: userId },
    ],
  });

  if (existingField) {
    return res.status(400).json({
      message: "Field with this name already exists",
    });
  }

  // Create custom field
  const customField = await LeadFieldDefinition.create({
    internalName: internalName.toLowerCase().trim(),
    displayName: displayName.trim(),
    fieldType,
    category: category || "custom",
    isSystemField: false,
    createdBy: userId,
    agencyId: agencyId,
    validation: validation || {},
    description: description || "",
    helpText: helpText || "",
    placeholder: placeholder || "",
    defaultRequired: false,
    defaultVisible: true,
    defaultOrder: 0,
  });

  res.status(201).json({
    message: "Custom field created successfully",
    field: customField,
  });
});

module.exports = {
  getFields,
  getUserFieldConfig,
  updateUserFieldConfig,
  getCategoryFieldSchema,
  createCustomField,
};
