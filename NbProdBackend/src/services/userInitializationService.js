const User = require("../models/userModel");
const LeadFieldDefinition = require("../models/leadFieldDefinitionModel");
const OutcomeDefinition = require("../models/outcomeDefinitionModel");
const UserLeadFieldConfig = require("../models/userLeadFieldConfigModel");

/**
 * Initialize all default features for a new user (agency owner or agency user)
 * This ensures they have:
 * - Field definitions (system-wide, seeded once)
 * - User field configuration
 * - Default outcomes (category-specific, but we'll create defaults that can be used)
 */
async function initializeUserFeatures(userId, agencyId) {
  try {
    console.log(`Initializing features for user ${userId}...`);

    // Step 1: Ensure system field definitions exist (seed if needed)
    const existingFields = await LeadFieldDefinition.find({ isSystemField: true });
    if (existingFields.length === 0) {
      console.log("No system fields found. Creating default fields...");
      try {
        await seedDefaultSystemFields();
        console.log("Default fields seeded successfully");
      } catch (seedError) {
        console.error("Error seeding default fields:", seedError);
        // Continue even if seeding fails - fields might already exist
      }
    }

    // Step 2: Initialize user field configuration
    try {
      await initializeUserFieldConfig(userId, agencyId);
      console.log(`Field configuration initialized for user ${userId}`);
    } catch (fieldConfigError) {
      console.error(`Error initializing field configuration for user ${userId}:`, fieldConfigError);
      // Don't fail - can be initialized later
    }

    console.log(`Feature initialization completed for user ${userId}`);
    return { success: true };
  } catch (error) {
    console.error(`Error initializing features for user ${userId}:`, error);
    throw error;
  }
}

/**
 * Seed default system fields (if they don't exist)
 */
async function seedDefaultSystemFields() {
  const defaultFields = [
    {
      internalName: "firstname",
      displayName: "First Name",
      fieldType: "text",
      isSystemField: true,
      category: "contact_info",
      defaultRequired: true,
      defaultVisible: true,
      defaultOrder: 1,
      validation: { minLength: 1, maxLength: 100 },
      description: "Lead's first name",
      placeholder: "Enter first name",
    },
    {
      internalName: "lastname",
      displayName: "Last Name",
      fieldType: "text",
      isSystemField: true,
      category: "contact_info",
      defaultRequired: false,
      defaultVisible: true,
      defaultOrder: 2,
      validation: { maxLength: 100 },
      description: "Lead's last name",
      placeholder: "Enter last name",
    },
    {
      internalName: "email",
      displayName: "Email",
      fieldType: "email",
      isSystemField: true,
      category: "contact_info",
      defaultRequired: true,
      defaultVisible: true,
      defaultOrder: 3,
      validation: { pattern: "^[\\w-\\.]+@([\\w-]+\\.)+[\\w-]{2,4}$" },
      description: "Lead's email address",
      placeholder: "Enter email address",
    },
    {
      internalName: "mobile",
      displayName: "Mobile Number",
      fieldType: "phone",
      isSystemField: true,
      category: "contact_info",
      defaultRequired: true,
      defaultVisible: true,
      defaultOrder: 4,
      validation: { pattern: "^(\\+?\\d{1,4})?[\\s\\-]?(\\(?\\d{1,4}\\)?)?[\\s\\-]?\\d{1,4}[\\s\\-]?\\d{1,9}$" },
      description: "Lead's phone number",
      placeholder: "Enter phone number",
    },
    {
      internalName: "leadstage",
      displayName: "Lead Stage",
      fieldType: "select",
      isSystemField: true,
      category: "call_related",
      defaultRequired: false,
      defaultVisible: true,
      defaultOrder: 5,
      validation: {
        options: [
          { label: "New", value: "New" },
          { label: "Assigned", value: "Assigned" },
          { label: "Processing", value: "processing" },
          { label: "Completed", value: "Completed" },
          { label: "DND", value: "DND" },
        ],
      },
      description: "Current stage of the lead",
      placeholder: "Select lead stage",
    },
    {
      internalName: "currentstatus",
      displayName: "Current Status",
      fieldType: "text",
      isSystemField: true,
      category: "call_related",
      defaultRequired: false,
      defaultVisible: true,
      defaultOrder: 6,
      validation: { maxLength: 100 },
      description: "Current status of the lead",
      placeholder: "Enter current status",
    },
    {
      internalName: "finaloutcome",
      displayName: "Final Outcome",
      fieldType: "select",
      isSystemField: true,
      category: "call_related",
      defaultRequired: false,
      defaultVisible: true,
      defaultOrder: 7,
      description: "Final outcome of the call",
      placeholder: "Select outcome",
    },
    {
      internalName: "attempt",
      displayName: "Attempt",
      fieldType: "number",
      isSystemField: true,
      category: "call_related",
      defaultRequired: false,
      defaultVisible: true,
      defaultOrder: 8,
      validation: { min: 0, max: 100 },
      description: "Number of call attempts (for outbound only)",
      placeholder: "Enter attempt number",
    },
  ];

  // Check if any system fields exist
  const existingCount = await LeadFieldDefinition.countDocuments({ isSystemField: true });
  if (existingCount > 0) {
    console.log(`Found ${existingCount} existing system fields. Skipping seed.`);
    return;
  }

  await LeadFieldDefinition.insertMany(defaultFields);
  console.log(`Created ${defaultFields.length} default system fields`);
}

/**
 * Initialize default field configuration for a user
 */
async function initializeUserFieldConfig(userId, agencyId) {
  try {
    // Check if config already exists
    const existingConfig = await UserLeadFieldConfig.findOne({ user: userId });
    if (existingConfig) {
      return existingConfig;
    }

    // Get all system field definitions
    const systemFields = await LeadFieldDefinition.find({
      isSystemField: true,
    }).sort({ defaultOrder: 1 });

    // Create field configurations from defaults
    const fieldConfigurations = systemFields.map((field, index) => ({
      fieldInternalName: field.internalName,
      isVisible: field.defaultVisible,
      isRequired: field.defaultRequired,
      customLabel: field.displayName,
      order: field.defaultOrder || index,
      section: field.category,
    }));

    // Create default sections
    const sections = [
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
    ];

    // Create user field configuration
    const userConfig = await UserLeadFieldConfig.create({
      user: userId,
      agencyId: agencyId,
      fieldConfigurations: fieldConfigurations,
      sections: sections,
      settings: {
        allowCustomFields: true,
        autoCreateFields: false,
      },
    });

    return userConfig;
  } catch (error) {
    console.error("Error initializing user field config:", error);
    throw error;
  }
}

module.exports = {
  initializeUserFeatures,
  initializeUserFieldConfig,
  seedDefaultSystemFields,
};
