const mongoose = require("mongoose");
require("dotenv").config();

const OutcomeDefinition = require("../models/outcomeDefinitionModel");
const SystemConfig = require("../models/systemConfigModel");
const User = require("../models/userModel");
const { defaultOutcomes } = require("./seedDefaultOutcomes");
const { defaultFieldDefinitions } = require("./seedDefaultFieldDefinitions");

/**
 * Initialize default schemas in the database
 * This should be run when the database is empty or after deletion
 */
async function initializeDefaultSchemas() {
  try {
    console.log("Initializing default schemas...");

    // 1. Initialize Default Outcome Schema
    console.log("1. Initializing default outcome schema...");
    
    // Find first super admin user
    const systemUser = await User.findOne({ role: "super_admin" });
    if (!systemUser) {
      console.error("ERROR: No super admin user found. Please create a super admin user first.");
      return { success: false, error: "No super admin user found" };
    }

    // Check if default outcome schema already exists
    let defaultOutcomeDef = await OutcomeDefinition.findOne({
      category: null,
      user: systemUser._id,
      $or: [{ agencyId: null }, { agencyId: { $exists: false } }],
    });

    if (!defaultOutcomeDef) {
      defaultOutcomeDef = await OutcomeDefinition.create({
        category: null,
        user: systemUser._id,
        agencyId: null,
        outcomes: defaultOutcomes,
        useDefaultOutcomes: false,
      });
      console.log(`✓ Created default outcome schema with ${defaultOutcomes.length} outcomes`);
    } else {
      // Update if outcomes array is empty or missing
      if (!defaultOutcomeDef.outcomes || defaultOutcomeDef.outcomes.length === 0) {
        defaultOutcomeDef.outcomes = defaultOutcomes;
        await defaultOutcomeDef.save();
        console.log(`✓ Updated default outcome schema with ${defaultOutcomes.length} outcomes`);
      } else {
        console.log(`✓ Default outcome schema already exists with ${defaultOutcomeDef.outcomes.length} outcomes`);
      }
    }

    // 2. Initialize Default Lead Field Schema
    console.log("2. Initializing default lead field schema...");
    
    let defaultLeadSchema = await SystemConfig.findOne({ configType: 'default_lead_schema' });
    
    if (!defaultLeadSchema) {
      defaultLeadSchema = await SystemConfig.create({
        configType: 'default_lead_schema',
        fieldConfigurations: defaultFieldDefinitions,
      });
      console.log(`✓ Created default lead field schema with ${defaultFieldDefinitions.length} fields`);
    } else {
      // Update if fieldConfigurations array is empty or missing
      if (!defaultLeadSchema.fieldConfigurations || defaultLeadSchema.fieldConfigurations.length === 0) {
        defaultLeadSchema.fieldConfigurations = defaultFieldDefinitions;
        await defaultLeadSchema.save();
        console.log(`✓ Updated default lead field schema with ${defaultFieldDefinitions.length} fields`);
      } else {
        console.log(`✓ Default lead field schema already exists with ${defaultLeadSchema.fieldConfigurations.length} fields`);
      }
    }

    console.log("\n✅ Default schemas initialized successfully!");
    return {
      success: true,
      outcomeSchema: defaultOutcomeDef,
      leadSchema: defaultLeadSchema,
    };
  } catch (error) {
    console.error("❌ Error initializing default schemas:", error);
    return { success: false, error: error.message };
  }
}

// Run if called directly
if (require.main === module) {
  // Connect to database
  const dbConnection = require("../config/dbConnection");
  
  dbConnection().then(() => {
    initializeDefaultSchemas()
      .then((result) => {
        if (result.success) {
          console.log("\n✅ Initialization complete!");
          process.exit(0);
        } else {
          console.error("\n❌ Initialization failed:", result.error);
          process.exit(1);
        }
      })
      .catch((error) => {
        console.error("\n❌ Fatal error:", error);
        process.exit(1);
      });
  });
}

module.exports = { initializeDefaultSchemas };
