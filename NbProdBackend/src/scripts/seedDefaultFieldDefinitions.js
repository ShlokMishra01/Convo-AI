const mongoose = require("mongoose");
const CategoryLeadSchemaConfig = require("../models/categoryLeadSchemaConfigModel");
require("dotenv").config();

/**
 * Default Field Schema
 * These are the default fields available to all categories unless customized
 */
const defaultFieldDefinitions = [
  {
    fieldName: "firstName",
    displayName: "First Name",
    fieldType: "text",
    isRequired: false, // Can be made required per category
    isVisible: true,
    validation: {
      minLength: 1,
      maxLength: 100,
    },
    order: 1,
  },
  {
    fieldName: "lastName",
    displayName: "Last Name",
    fieldType: "text",
    isRequired: false,
    isVisible: true,
    validation: {
      minLength: 0,
      maxLength: 100,
    },
    order: 2,
  },
  {
    fieldName: "email",
    displayName: "Email",
    fieldType: "email",
    isRequired: false,
    isVisible: true,
    validation: {
      pattern: "^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}$",
    },
    order: 3,
  },
  {
    fieldName: "phone",
    displayName: "Mobile Number",
    fieldType: "phone",
    isRequired: true, // Phone is always required for voice CRM
    isVisible: true,
    validation: {},
    order: 4,
  },
  {
    fieldName: "leadStage",
    displayName: "Lead Stage",
    fieldType: "select",
    isRequired: false,
    isVisible: true,
    options: ["New", "Assigned", "processing", "Completed", "DND"],
    defaultValue: "New",
    order: 5,
  },
  {
    fieldName: "currentStatus",
    displayName: "Current Status",
    fieldType: "select",
    isRequired: false,
    isVisible: true,
    // Options are populated dynamically from distinct lead.subStage values
    // via the /lead/distinct-substages endpoint (not hardcoded here)
    options: [],
    order: 6,
  },
  {
    fieldName: "finalOutcome",
    displayName: "Final Outcome",
    fieldType: "select",
    isRequired: false,
    isVisible: true,
    // Options will be populated from category's outcome definition
    order: 7,
  },
  {
    fieldName: "attempt",
    displayName: "Attempt",
    fieldType: "number",
    isRequired: false,
    isVisible: true, // Only for outbound categories
    validation: {
      min: 0,
      max: 100,
    },
    defaultValue: 0,
    order: 8,
  },
];

/**
 * This function creates default field schema configurations
 * Note: Default schema is not stored in DB - it's used when category doesn't have custom schema
 * This function is mainly for reference/documentation
 */
async function seedDefaultFieldDefinitions() {
  try {
    console.log("Default field definitions (for reference):");
    console.log(JSON.stringify(defaultFieldDefinitions, null, 2));
    console.log("\nNote: Default schema is not stored in database.");
    console.log("Categories without custom schema will use these defaults.");
  } catch (error) {
    console.error("Error:", error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  seedDefaultFieldDefinitions();
}

module.exports = { seedDefaultFieldDefinitions, defaultFieldDefinitions };
