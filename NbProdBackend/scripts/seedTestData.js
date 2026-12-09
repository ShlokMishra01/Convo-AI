const mongoose = require("mongoose");
require("dotenv/config");
const bcrypt = require("bcrypt");
const User = require("../src/models/userModel.js");
const Agency = require("../src/models/agencyModel.js");
const Configuration = require("../src/models/configurationModel.js");

const seedData = async () => {
  try {
    // Connect to database
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("Connected to database");

    // Clear existing test data (optional - comment out if you want to keep existing data)
    // await User.deleteMany({ email: { $in: ["superadmin@test.com", "owner@agency1.com", "user@agency1.com"] } });
    // await Agency.deleteMany({ email: "agency1@test.com" });

    // 1. Create Super Admin
    console.log("Creating super admin...");
    const seedPassword = process.env.SEED_PASSWORD;
    if (!seedPassword || seedPassword.length < 12) {
      throw new Error("Set SEED_PASSWORD to a password with at least 12 characters.");
    }
    const superAdminPassword = await bcrypt.hash(seedPassword, 10);
    let superAdmin = await User.findOne({ email: "superadmin@test.com" });
    
    if (!superAdmin) {
      superAdmin = await User.create({
        email: "superadmin@test.com",
        password: superAdminPassword,
        role: "super_admin",
        firstName: "Super",
        lastName: "Admin",
        companyName: "Neobound",
        isActive: true,
      });
      console.log("✓ Super admin created:", superAdmin.email);
    } else {
      console.log("✓ Super admin already exists:", superAdmin.email);
    }

    // 2. Create Agency
    console.log("\nCreating agency...");
    let agency = await Agency.findOne({ email: "agency1@test.com" });
    
    if (!agency) {
      agency = await Agency.create({
        name: "Test Agency",
        email: "agency1@test.com",
        status: "active",
        credits: 10000,
        maxUsers: 10,
        maxLeads: 1000,
        domains: [
          {
            domain: "crm.testagency.com",
            isActive: true,
            isVerified: true,
            sslStatus: "active",
          },
        ],
        branding: {
          logoUrl: null,
          primaryColor: "#3B82F6",
          secondaryColor: "#1E40AF",
          footerText: "Powered by Test Agency",
        },
        settings: {
          timezone: "UTC",
          dateFormat: "MM/DD/YYYY",
          currency: "USD",
          language: "en",
        },
        createdBy: superAdmin._id,
      });
      console.log("✓ Agency created:", agency.name);
    } else {
      console.log("✓ Agency already exists:", agency.name);
    }

    // 3. Create Agency Owner
    console.log("\nCreating agency owner...");
    const ownerPassword = await bcrypt.hash(seedPassword, 10);
    let agencyOwner = await User.findOne({ email: "owner@agency1.com" });
    
    if (!agencyOwner) {
      agencyOwner = await User.create({
        email: "owner@agency1.com",
        password: ownerPassword,
        role: "agency_owner",
        agencyId: agency._id,
        firstName: "Agency",
        lastName: "Owner",
        companyName: "Test Agency",
        creditLimit: 5000,
        isActive: true,
      });
      console.log("✓ Agency owner created:", agencyOwner.email);
    } else {
      console.log("✓ Agency owner already exists:", agencyOwner.email);
    }

    // 4. Create Agency User
    console.log("\nCreating agency user...");
    const userPassword = await bcrypt.hash(seedPassword, 10);
    let agencyUser = await User.findOne({ email: "user@agency1.com" });
    
    if (!agencyUser) {
      agencyUser = await User.create({
        email: "user@agency1.com",
        password: userPassword,
        role: "agency_user",
        agencyId: agency._id,
        firstName: "Agency",
        lastName: "User",
        companyName: "Test Agency",
        creditLimit: 2000,
        isActive: true,
      });
      console.log("✓ Agency user created:", agencyUser.email);
    } else {
      console.log("✓ Agency user already exists:", agencyUser.email);
    }

    // 5. Create Configuration for agency users
    console.log("\nCreating configurations...");
    const users = [agencyOwner, agencyUser];
    for (const user of users) {
      let config = await Configuration.findOne({ user: user._id });
      if (!config) {
        await Configuration.create({
          user: user._id,
          newLeadAction: "immediate",
          maxAttempts: 3,
          retryInterval: "fifteensec",
          callFreqCap: 5,
          holidayCall: false,
          startTime: "09:00",
          endTime: "18:00",
          responseActions: {
            retry: {
              action: "retry",
            },
          },
        });
        console.log(`✓ Configuration created for ${user.email}`);
      }
    }

    console.log("\n" + "=".repeat(50));
    console.log("✅ Test data seeded successfully!");
    console.log("=".repeat(50));
    console.log("\n📋 Test Accounts:");
    console.log("\n1. Super Admin:");
    console.log("   Email: superadmin@test.com");
    console.log("   Password: value of SEED_PASSWORD");
    console.log("   Role: super_admin");
    console.log("\n2. Agency Owner:");
    console.log("   Email: owner@agency1.com");
    console.log("   Password: value of SEED_PASSWORD");
    console.log("   Role: agency_owner");
    console.log("   Agency: Test Agency");
    console.log("\n3. Agency User:");
    console.log("   Email: user@agency1.com");
    console.log("   Password: value of SEED_PASSWORD");
    console.log("   Role: agency_user");
    console.log("   Agency: Test Agency");
    console.log("\n" + "=".repeat(50));

    process.exit(0);
  } catch (error) {
    console.error("Error seeding data:", error);
    process.exit(1);
  }
};

seedData();

