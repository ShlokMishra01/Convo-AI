const mongoose = require("mongoose");
require("dotenv/config");
const bcrypt = require("bcrypt");
const User = require("../src/models/userModel.js");
const Agency = require("../src/models/agencyModel.js");
const Configuration = require("../src/models/configurationModel.js");
const { setupDomain } = require("../src/utils/domainAutomation.js");
const { invalidateAgencyDomainsCache } = require("../src/config/corsOptions.js");

const createAgency = async () => {
  try {
    if (!process.env.AGENCY_OWNER_PASSWORD || process.env.AGENCY_OWNER_PASSWORD.length < 12) {
      throw new Error("Set AGENCY_OWNER_PASSWORD to a password with at least 12 characters.");
    }
    if (!process.env.BOLCHO_TOKEN) {
      throw new Error("Set BOLCHO_TOKEN before creating an agency.");
    }

    // Connect to database
    console.log("Connecting to database...");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("✅ Connected to database\n");

    // Agency details
    const agencyData = {
      name: "ShinExperts",
      email: "shine@gmail.com",
      domain: "shine.bolcho.ai", // Domain without https://
      bolchoToken: process.env.BOLCHO_TOKEN,
      costFactor: 18.7, // Default cost factor
      credits: 0,
      maxUsers: 10,
      maxLeads: 1000,
      // Owner details
      ownerEmail: "shine@gmail.com",
      ownerPassword: process.env.AGENCY_OWNER_PASSWORD,
      ownerFirstName: "Shine",
      ownerLastName: "Expert",
      ownerCompanyName: "ShinExperts",
    };

    console.log("=".repeat(60));
    console.log("Creating Agency: " + agencyData.name);
    console.log("=".repeat(60) + "\n");

    // Check if agency email already exists
    const existingAgency = await Agency.findOne({ email: agencyData.email });
    if (existingAgency) {
      console.log(`⚠️  Agency with email "${agencyData.email}" already exists`);
      console.log("   Skipping creation...\n");
      await mongoose.connection.close();
      process.exit(0);
    }

    // Check if domain already exists
    const existingDomain = await Agency.findOne({ "domains.domain": agencyData.domain });
    if (existingDomain) {
      console.log(`⚠️  Domain "${agencyData.domain}" already in use`);
      console.log("   Skipping creation...\n");
      await mongoose.connection.close();
      process.exit(0);
    }

    // Check if owner email already exists
    const existingOwner = await User.findOne({ email: agencyData.ownerEmail });
    if (existingOwner) {
      console.log(`⚠️  Owner email "${agencyData.ownerEmail}" already registered`);
      console.log("   Skipping creation...\n");
      await mongoose.connection.close();
      process.exit(0);
    }

    // Get super admin (for createdBy field)
    const superAdmin = await User.findOne({ role: "super_admin" });
    if (!superAdmin) {
      console.log("❌ Error: No super admin found. Please create super admin first.");
      await mongoose.connection.close();
      process.exit(1);
    }

    // Create agency
    console.log("Creating agency...");
    const agency = await Agency.create({
      name: agencyData.name,
      email: agencyData.email,
      status: "active",
      credits: agencyData.credits || 0,
      maxUsers: agencyData.maxUsers || 10,
      maxLeads: agencyData.maxLeads || 1000,
      bolchoToken: agencyData.bolchoToken.trim(),
      costFactor: agencyData.costFactor || 18.7,
      domains: [
        {
          domain: agencyData.domain.trim().toLowerCase(),
          isActive: true,
          isVerified: false, // Will be verified when domain automation runs
          sslStatus: "pending",
        },
      ],
      branding: {
        logoUrl: null,
        primaryColor: "#3B82F6",
        secondaryColor: "#1E40AF",
        footerText: null,
      },
      settings: {
        timezone: "UTC",
        dateFormat: "MM/DD/YYYY",
        currency: "USD",
        language: "en",
      },
      createdBy: superAdmin._id,
    });
    console.log("✅ Agency created successfully!");

    // Create agency owner user
    console.log("\nCreating agency owner...");
    const hashedPassword = await bcrypt.hash(agencyData.ownerPassword, 10);
    const owner = await User.create({
      email: agencyData.ownerEmail,
      password: hashedPassword,
      role: "agency_owner",
      agencyId: agency._id,
      firstName: agencyData.ownerFirstName,
      lastName: agencyData.ownerLastName || "",
      companyName: agencyData.ownerCompanyName || agencyData.name,
      credits: agency.credits || 0, // Agency owner gets the same credits as agency
      costFactor: agency.costFactor, // Agency owner's costFactor = agency's costFactor (fixed)
      isActive: true,
    });
    console.log("✅ Agency owner created successfully!");

    // Create configuration for owner
    console.log("\nCreating configuration for owner...");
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
    console.log("✅ Configuration created successfully!");

    console.log("\n" + "=".repeat(60));
    console.log("📋 Agency Details:");
    console.log("=".repeat(60));
    console.log(`   Name: ${agency.name}`);
    console.log(`   Email: ${agency.email}`);
    console.log(`   Domain: ${agency.domains[0].domain}`);
    console.log(`   Status: ${agency.status}`);
    console.log(`   Credits: ${agency.credits}`);
    console.log(`   Cost Factor: ${agency.costFactor}`);
    console.log("\n📋 Agency Owner Details:");
    console.log("=".repeat(60));
    console.log(`   Email: ${owner.email}`);
    console.log(`   Password: ${agencyData.ownerPassword}`);
    console.log(`   Role: ${owner.role}`);
    console.log(`   Name: ${owner.firstName} ${owner.lastName}`);
    console.log("=".repeat(60) + "\n");

    // Invalidate CORS cache to include new agency domain
    invalidateAgencyDomainsCache();
    console.log("✅ CORS cache invalidated");

    // Setup domain automatically (nginx + SSL) - run in background
    console.log("\n🚀 Starting domain automation (nginx + SSL)...");
    console.log("⚠️  Make sure DNS is configured: Add A record " + agencyData.domain + " → 44.222.177.85");
    console.log("   This may take 1-2 minutes...\n");
    
    setupDomain(agencyData.domain, true)
      .then((result) => {
        if (result.success) {
          // Update agency domain status
          Agency.findOne({ "domains.domain": agencyData.domain })
            .then((agency) => {
              if (agency) {
                const domainObj = agency.domains.find(d => d.domain === agencyData.domain);
                if (domainObj) {
                  domainObj.isActive = true;
                  domainObj.isVerified = true;
                  domainObj.sslStatus = result.sslStatus || 'pending';
                  agency.save().catch(err => console.error("Error updating domain status:", err));
                }
              }
            })
            .catch(err => console.error("Error finding agency:", err));
          console.log(`✅ Domain ${agencyData.domain} setup completed successfully!`);
          console.log(`   Access at: https://${agencyData.domain}`);
        } else {
          console.error(`❌ Domain ${agencyData.domain} setup failed:`, result.error);
          console.log("   Domain will work on HTTP, but SSL setup failed.");
          console.log("   Check DNS configuration and port 80 accessibility.");
        }
      })
      .catch((error) => {
        console.error(`❌ Error setting up domain ${agencyData.domain}:`, error);
      });

    // Close database connection
    await mongoose.connection.close();
    console.log("\n✅ Database connection closed");
    console.log("✅ Agency creation completed!");
    console.log("\n💡 Note: Domain automation is running in background.");
    console.log("   Check domain status in super admin panel or logs.\n");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error creating agency:", error);
    process.exit(1);
  }
};

// Run the script
createAgency();

