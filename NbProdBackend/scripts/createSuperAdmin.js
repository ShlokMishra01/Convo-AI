const mongoose = require("mongoose");
require("dotenv/config");
const bcrypt = require("bcrypt");
const User = require("../src/models/userModel.js");

const createSuperAdmin = async () => {
  try {
    // Connect to database
    console.log("Connecting to database...");
    await mongoose.connect(process.env.MONGODB_URI);
    console.log("✅ Connected to database\n");

    const superAdminEmail = "bolcho@gmail.com";
    const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD;
    if (!superAdminPassword || superAdminPassword.length < 12) {
      throw new Error("Set SUPER_ADMIN_PASSWORD to a password with at least 12 characters.");
    }

    // Check if super admin already exists
    let superAdmin = await User.findOne({ email: superAdminEmail });

    if (superAdmin) {
      console.log(`⚠️  Super admin "${superAdminEmail}" already exists`);
      console.log("   Updating password...\n");
      
      // Update password
      const hashedPassword = await bcrypt.hash(superAdminPassword, 10);
      superAdmin.password = hashedPassword;
      superAdmin.role = "super_admin";
      superAdmin.isActive = true;
      await superAdmin.save();
      
      console.log("✅ Super admin password updated successfully!");
    } else {
      // Create super admin
      console.log("Creating super admin...");
      const hashedPassword = await bcrypt.hash(superAdminPassword, 10);
      superAdmin = await User.create({
        email: superAdminEmail,
        password: hashedPassword,
        role: "super_admin",
        firstName: "Super",
        lastName: "Admin",
        companyName: "Bolcho",
        isActive: true,
        // agencyId is not required for super_admin
      });

      console.log("✅ Super admin created successfully!");
    }

    console.log("\n" + "=".repeat(60));
    console.log("📋 Super Admin Details:");
    console.log("=".repeat(60));
    console.log(`   Email: ${superAdminEmail}`);
    console.log(`   Password: ${superAdminPassword}`);
    console.log(`   Role: super_admin`);
    console.log(`   ID: ${superAdmin._id}`);
    console.log("=".repeat(60) + "\n");

    // Close database connection
    await mongoose.connection.close();
    console.log("✅ Database connection closed");
    process.exit(0);
  } catch (error) {
    console.error("❌ Error creating super admin:", error);
    process.exit(1);
  }
};

// Run the script
createSuperAdmin();

