const mongoose = require("mongoose");
require("dotenv").config();

const dbConnection = require("../config/dbConnection");

/**
 * Drop the problematic unique index on outcomes.internalName
 * This index was created by Mongoose's unique: true on nested array field
 * and causes duplicate key errors across different documents
 */
async function dropOutcomeIndex() {
  try {
    await dbConnection();
    console.log("Connected to database");

    const db = mongoose.connection.db;
    const collection = db.collection("outcomedefinitions");

    // List all indexes
    const indexes = await collection.indexes();
    console.log("Current indexes:", indexes.map(idx => idx.name));

    // Drop the problematic index
    try {
      await collection.dropIndex("outcomes.internalName_1");
      console.log("✓ Dropped index: outcomes.internalName_1");
    } catch (error) {
      if (error.codeName === "IndexNotFound") {
        console.log("Index 'outcomes.internalName_1' does not exist, skipping...");
      } else {
        throw error;
      }
    }

    // List indexes after drop
    const indexesAfter = await collection.indexes();
    console.log("Indexes after drop:", indexesAfter.map(idx => idx.name));

    console.log("\n✅ Index drop completed!");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error dropping index:", error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  dropOutcomeIndex();
}

module.exports = { dropOutcomeIndex };
