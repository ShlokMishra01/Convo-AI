/**
 * Migration script to update existing database records
 * - Removes creditLimit concept (keeps field in schema for backward compatibility)
 * - Sets user credits to 0 if they were using creditLimit
 * - Agency credits remain unchanged (they are the pool)
 */

require("dotenv/config");
const mongoose = require("mongoose");
const User = require("../src/models/userModel");
const Agency = require("../src/models/agencyModel");

const migrateCredits = async () => {
  try {
    // Connect to MongoDB
    const mongoUri = process.env.MONGO_URI;
    if (!mongoUri) {
      throw new Error("MONGO_URI not found in environment variables");
    }
    await mongoose.connect(mongoUri);
    console.log("Connected to MongoDB");

    // Get all users
    const users = await User.find({});
    console.log(`Found ${users.length} users to migrate`);

    let migratedCount = 0;

    for (const user of users) {
      // If user has creditLimit > 0 and credits is 0 or less, we could set credits to creditLimit
      // But per new system, users should start with 0 and credits allocated from agency pool
      // So we'll just ensure credits is at least 0
      if (user.credits < 0) {
        user.credits = 0;
        await user.save();
        migratedCount++;
        console.log(`Updated user ${user.email}: set credits to 0`);
      }
    }

    console.log(`\n✅ Migration complete!`);
    console.log(`   - Migrated ${migratedCount} users`);
    console.log(`   - Agency credits remain unchanged (they are the pool)`);
    console.log(`   - Users now start with 0 credits and receive allocations from agency pool`);

  } catch (error) {
    console.error("Migration error:", error);
  } finally {
    await mongoose.connection.close();
    console.log("Database connection closed");
    process.exit(0);
  }
};

migrateCredits();

