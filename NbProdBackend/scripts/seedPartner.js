/**
 * Seed a demo partner and its owner, for local testing of the partner tier.
 *   node scripts/seedPartner.js
 */
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const Partner = require("../src/models/partnerModel");
const User = require("../src/models/userModel");

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);

  const email = "owner@demopartner.com";
  await User.deleteMany({ email });
  await Partner.deleteMany({ email });

  const partner = await Partner.create({
    name: "Demo Partner",
    email,
    status: "active",
    credits: 50000,
    costFactor: 12,
    maxAgencies: 25,
    whiteLabelEnabled: true,
  });

  const seedPassword = process.env.SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 12) {
    throw new Error("Set SEED_PASSWORD to a password with at least 12 characters.");
  }

  await User.create({
    email,
    password: await bcrypt.hash(seedPassword, 10),
    role: "partner_owner",
    partnerId: partner._id,
    firstName: "Demo",
    lastName: "Partner",
    activeEmail: email,
    companyName: "Demo Partner",
  });

  console.log(`Partner: ${partner.name} (${partner._id})`);
  console.log(`Login:   ${email} / value of SEED_PASSWORD`);
  console.log(`Credits: ${partner.credits}  Rate floor: ${partner.costFactor}/min`);
  await mongoose.disconnect();
})();
