const mongoose = require("mongoose");
require("dotenv/config");
const bcrypt = require("bcrypt");
const User = require("../src/models/userModel.js");
const Agency = require("../src/models/agencyModel.js");
const Configuration = require("../src/models/configurationModel.js");

const logoUrl = "https://skiddlyai.com/assets/skiddly.svg";
const seedPassword = process.env.SEED_PASSWORD;

const agencies = [
  {
    name: "Agency 1",
    email: "contact@agency1.com",
    domain: "agency1.localhost",
    primaryColor: "#3B82F6",
    secondaryColor: "#1E40AF",
    ownerEmail: "owner1@agency1.com",
    ownerPassword: seedPassword,
    ownerFirstName: "John",
    ownerLastName: "Doe",
    credits: 10000,
    costFactor: 4.0,
    bolchoToken: process.env.BOLCHO_TOKEN,
  },
  {
    name: "Acme Corporation",
    email: "contact@acme.com",
    domain: "acme.localhost",
    primaryColor: "#EF4444",
    secondaryColor: "#DC2626",
    ownerEmail: "owner@acme.com",
    ownerPassword: seedPassword,
    ownerFirstName: "Jane",
    ownerLastName: "Smith",
    credits: 15000,
    costFactor: 4.5,
    bolchoToken: process.env.BOLCHO_TOKEN,
  },
  {
    name: "Agency 2",
    email: "contact@agency2.com",
    domain: "agency2.localhost",
    primaryColor: "#10B981",
    secondaryColor: "#059669",
    ownerEmail: "owner2@agency2.com",
    ownerPassword: seedPassword,
    ownerFirstName: "Bob",
    ownerLastName: "Johnson",
    credits: 8000,
    costFactor: 3.5,
    bolchoToken: process.env.BOLCHO_TOKEN,
  },
  {
    name: "Agency 3",
    email: "contact@agency3.com",
    domain: "agency3.test",
    primaryColor: "#F59E0B",
    secondaryColor: "#D97706",
    ownerEmail: "owner3@agency3.com",
    ownerPassword: seedPassword,
    ownerFirstName: "Alice",
    ownerLastName: "Williams",
    credits: 12000,
    costFactor: 5.0,
    bolchoToken: process.env.BOLCHO_TOKEN,
  },
  {
    name: "Agency 4",
    email: "contact@agency4.com",
    domain: "agency4.localhost",
    primaryColor: "#8B5CF6",
    secondaryColor: "#7C3AED",
    ownerEmail: "owner4@agency4.com",
    ownerPassword: seedPassword,
    ownerFirstName: "Charlie",
    ownerLastName: "Brown",
    credits: 20000,
    costFactor: 4.2,
    bolchoToken: process.env.BOLCHO_TOKEN,
  },
];

const seedAllData = async () => {
  try {
    if (!seedPassword || seedPassword.length < 12) {
      throw new Error("Set SEED_PASSWORD to a password with at least 12 characters.");
    }
    // Connect to database
    console.log("Connecting to database...");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("✅ Connected to database\n");

    // ============================================
    // STEP 1: CREATE SUPER ADMIN
    // ============================================
    console.log("=".repeat(60));
    console.log("STEP 1: Creating Super Admin");
    console.log("=".repeat(60) + "\n");

    const superAdminEmail = "superadmin@test.com";
    const superAdminPassword = seedPassword;

    // Check if super admin already exists
    let superAdmin = await User.findOne({ email: superAdminEmail });

    if (superAdmin) {
      console.log(`⚠️  Super admin "${superAdminEmail}" already exists`);
      console.log("   Deleting and recreating...\n");
      await User.deleteOne({ email: superAdminEmail });
    }

    // Create super admin
    console.log("Creating super admin...");
    const hashedSuperAdminPassword = await bcrypt.hash(superAdminPassword, 10);
    superAdmin = await User.create({
      email: superAdminEmail,
      password: hashedSuperAdminPassword,
      role: "super_admin",
      firstName: "Super",
      lastName: "Admin",
      companyName: "Neobound",
      isActive: true,
      // agencyId is not required for super_admin
    });

    console.log("✅ Super admin created successfully!");
    console.log(`   Email: ${superAdminEmail}`);
    console.log(`   Password: ${superAdminPassword}`);
    console.log(`   Role: super_admin\n`);

    // ============================================
    // STEP 2: CREATE AGENCIES
    // ============================================
    console.log("=".repeat(60));
    console.log("STEP 2: Creating Agencies");
    console.log("=".repeat(60) + "\n");

    let createdCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < agencies.length; i++) {
      const agencyData = agencies[i];

      try {
        // Check if agency already exists
        let agency = await Agency.findOne({ email: agencyData.email });

        if (agency) {
          console.log(`⚠️  Agency "${agencyData.name}" already exists, skipping...\n`);
          skippedCount++;
          continue;
        }

        // Check if domain already exists
        const existingDomain = await Agency.findOne({
          "domains.domain": agencyData.domain,
        });

        if (existingDomain) {
          console.log(
            `⚠️  Domain "${agencyData.domain}" already in use, skipping...\n`
          );
          skippedCount++;
          continue;
        }

        // Check if owner email already exists
        const existingOwner = await User.findOne({
          email: agencyData.ownerEmail,
        });

        if (existingOwner) {
          console.log(
            `⚠️  Owner email "${agencyData.ownerEmail}" already exists, skipping...\n`
          );
          skippedCount++;
          continue;
        }

        // Create agency
        console.log(`Creating agency: ${agencyData.name}...`);
        agency = await Agency.create({
          name: agencyData.name,
          email: agencyData.email,
          status: "active",
          credits: agencyData.credits,
          maxUsers: 10,
          maxLeads: 1000,
          bolchoToken: agencyData.bolchoToken,
          costFactor: agencyData.costFactor || 18.7,
          domains: [
            {
              domain: agencyData.domain,
              isActive: true,
              isVerified: true,
              sslStatus: "active",
            },
          ],
          branding: {
            logoUrl: logoUrl,
            primaryColor: agencyData.primaryColor,
            secondaryColor: agencyData.secondaryColor,
            footerText: `Powered by ${agencyData.name}`,
          },
          settings: {
            timezone: "UTC",
            dateFormat: "MM/DD/YYYY",
            currency: "USD",
            language: "en",
          },
          createdBy: superAdmin._id,
        });

        // Create agency owner with all agency credits
        const ownerPassword = await bcrypt.hash(agencyData.ownerPassword, 10);
        const owner = await User.create({
          email: agencyData.ownerEmail,
          password: ownerPassword,
          role: "agency_owner",
          agencyId: agency._id,
          firstName: agencyData.ownerFirstName,
          lastName: agencyData.ownerLastName,
          companyName: agencyData.name,
          credits: agencyData.credits, // Agency owner gets all agency credits initially
          costFactor: agency.costFactor, // Agency owner's costFactor = agency's costFactor (fixed)
          isActive: true,
        });

        // Create configuration for owner
        await Configuration.create({
          user: owner._id,
          agencyId: agency._id,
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

        console.log(`✅ Created: ${agencyData.name}`);
        console.log(`   Domain: ${agencyData.domain}`);
        console.log(
          `   Owner: ${agencyData.ownerEmail} / ${agencyData.ownerPassword}`
        );
        console.log(`   Credits: ${agencyData.credits}`);
        console.log(
          `   Colors: ${agencyData.primaryColor} / ${agencyData.secondaryColor}`
        );
        console.log("");
        createdCount++;
      } catch (error) {
        console.error(
          `❌ Error creating agency "${agencyData.name}":`,
          error.message
        );
        console.log("");
      }
    }

    // ============================================
    // SUMMARY
    // ============================================
    console.log("=".repeat(60));
    console.log("✅ Seeding completed!");
    console.log("=".repeat(60));
    console.log(`\n📊 Summary:`);
    console.log(`   Super Admin: ✅ Created`);
    console.log(`   Agencies Created: ${createdCount}`);
    console.log(`   Agencies Skipped: ${skippedCount}`);

    console.log("\n" + "=".repeat(60));
    console.log("🔐 Login Credentials");
    console.log("=".repeat(60));

    console.log("\n1. Super Admin:");
    console.log(`   URL: http://localhost:3000/login`);
    console.log(`   Email: ${superAdminEmail}`);
    console.log(`   Password: ${superAdminPassword}`);
    console.log(`   → Redirects to: /super-admin/dashboard`);

    console.log("\n2. Agency Owners:");
    agencies.forEach((agency, index) => {
      console.log(`\n   ${index + 1}. ${agency.name}:`);
      console.log(`      URL: http://${agency.domain}:3000/login`);
      console.log(`      Email: ${agency.ownerEmail}`);
      console.log(`      Password: ${agency.ownerPassword}`);
      console.log(`      → Redirects to: /dashboard`);
    });

    console.log("\n" + "=".repeat(60));
    console.log("🎨 All agencies use logo: " + logoUrl);
    console.log("=".repeat(60) + "\n");

    process.exit(0);
  } catch (error) {
    console.error("❌ Error seeding data:", error);
    process.exit(1);
  }
};

seedAllData();

