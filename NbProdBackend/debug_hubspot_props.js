/**
 * Debug script: Fetch HubSpot properties and contacts, dump to JSON for analysis.
 * Run: node debug_hubspot_props.js
 */
require("dotenv").config();
const mongoose = require("mongoose");
const LeadSourceConnection = require("./src/models/leadSourceConnectionModel");
const hubspot = require("./src/providers/hubspot");
const { decrypt } = require("./src/utils/encryption");
const fs = require("fs");

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  console.log("Connected to DB");

  // Find a connected HubSpot connection
  const connection = await LeadSourceConnection.findOne({
    provider: "hubspot",
    status: "connected",
  });

  if (!connection) {
    console.log("No connected HubSpot account found");
    process.exit(1);
  }

  console.log("Found connection:", connection._id, "userId:", connection.userId);

  // Decrypt credentials (stored as single encrypted JSON string)
  const { decryptCredentials } = require("./src/services/hubspotSyncService");
  let credentials = decryptCredentials(connection);
  console.log("Token expires at:", new Date(credentials.expiresAt), "now:", new Date());

  // Refresh token
  const { credentials: freshCreds, refreshed } = await hubspot.ensureValidToken(credentials);
  const creds = freshCreds;
  if (refreshed) {
    console.log("Token refreshed, new expiry:", new Date(creds.expiresAt));
    // Save refreshed credentials back
    const { encrypt } = require("./src/utils/encryption");
    connection.credentials = encrypt(JSON.stringify(creds));
    await connection.save();
    console.log("Saved refreshed token to DB");
  } else {
    console.log("Token still valid");
  }

  console.log("Token ready, fetching data...");

  // 1. Fetch ALL properties
  const allProps = await hubspot.fetchAllProperties(creds);
  console.log(`Total properties: ${allProps.length}`);

  // Find "testing" property
  const testingProp = allProps.find((p) => p.name === "testing");
  console.log("Testing property:", testingProp ? "FOUND" : "NOT FOUND");
  if (testingProp) {
    console.log("  name:", testingProp.name);
    console.log("  label:", testingProp.label);
    console.log("  hidden:", testingProp.hidden);
    console.log("  calculated:", testingProp.calculated);
    console.log("  groupName:", testingProp.groupName);
    console.log("  type:", testingProp.type);
    console.log("  fieldType:", testingProp.fieldType);
  }

  // 2. Fetch 5 contact IDs
  const contactsData = await hubspot.getAllContacts(creds, []);
  const contactIds = (contactsData?.results || []).slice(0, 5).map((c) => c.id);
  console.log(`Contact IDs: ${contactIds.join(", ")}`);

  // 3. Batch read with ALL property names
  const allPropNames = allProps.map((p) => p.name);
  console.log(`Requesting ${allPropNames.length} properties in batch read...`);
  console.log("Has 'testing' in prop names:", allPropNames.includes("testing"));

  const batch = await hubspot.batchReadContacts(creds, contactIds, allPropNames);
  const contacts = batch?.results || [];

  // Check testing values
  const testingData = contacts.map((c) => ({
    id: c.id,
    firstname: c.properties?.firstname,
    testing: c.properties?.testing,
    hasTesting: c.properties?.testing !== undefined && c.properties?.testing !== null,
  }));
  console.log("\nTesting values in contacts:");
  console.table(testingData);

  // Check what properties the first contact has
  const firstContactProps = contacts[0] ? Object.keys(contacts[0].properties || {}) : [];
  console.log(`\nFirst contact has ${firstContactProps.length} properties`);
  console.log("Has 'testing':", firstContactProps.includes("testing"));

  // Check which props have data across all contacts
  const propsWithData = new Set();
  for (const c of contacts) {
    for (const [k, v] of Object.entries(c.properties || {})) {
      if (v !== null && v !== undefined && v !== "") {
        propsWithData.add(k);
      }
    }
  }
  console.log(`\nProperties with data: ${propsWithData.size}`);
  console.log("'testing' has data:", propsWithData.has("testing"));

  // Now simulate the preview filter
  const internalPrefixes = [
    "hs_analytics_", "hs_email_", "hs_social_", "hs_calculated_",
    "hs_object_", "hs_v2_", "hs_sequences_", "hs_sa_",
    "hs_prospecting_", "hs_membership_", "hs_searchable_",
    "hs_all_", "hs_merged_", "hs_predictive",
  ];
  const internalExact = new Set([
    "hs_is_contact", "hs_is_unworked", "hs_object_id", "hs_createdate",
    "hs_lastmodifieddate", "hs_updated_by_user_id", "hs_registered_member",
    "num_conversion_events", "num_unique_conversion_events",
    "first_conversion_date", "first_conversion_event_name",
    "recent_conversion_date", "recent_conversion_event_name",
    "num_associated_deals", "hs_buying_role", "hs_content_membership_status",
    "hs_pipeline", "associatedcompanyid",
  ]);

  const propMap = {};
  for (const p of allProps) {
    propMap[p.name] = { label: p.label, hidden: p.hidden, calculated: p.calculated, groupName: p.groupName };
  }

  // Simulate filter
  const passingColumns = [];
  const filteredOut = [];
  for (const name of propsWithData) {
    const meta = propMap[name];
    if (!meta) { filteredOut.push({ name, reason: "not in propMap" }); continue; }
    if (meta.hidden) { filteredOut.push({ name, label: meta.label, reason: "hidden" }); continue; }
    if (internalExact.has(name)) { filteredOut.push({ name, label: meta.label, reason: "internalExact" }); continue; }
    if (internalPrefixes.some((p) => name.startsWith(p))) { filteredOut.push({ name, label: meta.label, reason: "internalPrefix" }); continue; }
    if (meta.calculated) { filteredOut.push({ name, label: meta.label, reason: "calculated" }); continue; }
    passingColumns.push({ name, label: meta.label, groupName: meta.groupName });
  }

  console.log(`\nPassing filter: ${passingColumns.length}`);
  console.log(`Filtered out: ${filteredOut.length}`);
  console.log("\nPassing columns:", passingColumns.map(c => c.label).join(", "));

  // Check if testing was filtered
  const testingFiltered = filteredOut.find((f) => f.name === "testing");
  if (testingFiltered) {
    console.log("\n*** TESTING WAS FILTERED OUT! Reason:", testingFiltered.reason);
  } else if (passingColumns.find((c) => c.name === "testing")) {
    console.log("\n*** TESTING PASSES FILTER");
  } else {
    console.log("\n*** TESTING NOT IN propsWithData (no contacts have testing values in this sample)");
  }

  // Save full dump
  const dump = {
    testingProperty: testingProp || null,
    totalProps: allProps.length,
    propsWithData: [...propsWithData].sort(),
    passingColumns: passingColumns.sort((a, b) => a.label.localeCompare(b.label)),
    filteredOut: filteredOut.sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    contactTestingValues: testingData,
    firstContactPropertyKeys: firstContactProps.sort(),
  };

  fs.writeFileSync("hubspot_debug_dump.json", JSON.stringify(dump, null, 2));
  console.log("\nFull dump saved to hubspot_debug_dump.json");

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
