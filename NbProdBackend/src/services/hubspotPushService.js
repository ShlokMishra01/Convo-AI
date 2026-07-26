/**
 * HubSpot Push-Back Service
 * Pushes call results, outcomes, and activities back to HubSpot after AI calls.
 */

const LeadSourceConnection = require("../models/leadSourceConnectionModel");
const ExternalLeadMapping = require("../models/externalLeadMappingModel");
const Lead = require("../models/leadModel");
const Category = require("../models/categoryModel");
const hubspot = require("../providers/hubspot");
const { encrypt, decrypt } = require("../utils/encryption");

/**
 * Execute push-back for a lead after call analysis completes.
 * Runs each enabled section independently — one failure doesn't block others.
 *
 * @param {string} leadId - CRM Lead._id
 * @param {Object} callData - { callId, duration, recordingUrl, transcript, summary, timestamp }
 * @param {Object} outcomeData - { outcome, outcomeInternalName, structuredData }
 */
async function executePushBack(leadId, callData, outcomeData) {
  // 1. Load the lead
  const lead = await Lead.findById(leadId);
  if (!lead || !lead.leadSourceConnectionId || lead.leadSourceProvider !== "hubspot") {
    return; // Not a HubSpot-sourced lead
  }

  // 2. Load the connection
  const connection = await LeadSourceConnection.findById(lead.leadSourceConnectionId);
  if (!connection || connection.status !== "connected") {
    console.warn("[HubSpotPush] Connection not found or disconnected for lead:", leadId);
    return;
  }

  // 3. Find the matching sync config
  const syncConfig = connection.syncConfigs.find(
    (sc) => sc.categoryId.toString() === lead.category.toString() && sc.isActive
  );
  if (!syncConfig || !syncConfig.pushBackConfig?.enabled) {
    return; // Push-back not enabled for this category
  }

  // 4. Get the external mapping to find HubSpot contact ID
  const mapping = await ExternalLeadMapping.findOne({
    leadId: lead._id,
    provider: "hubspot",
    connectionId: connection._id,
    syncStatus: "synced",
  });
  if (!mapping) {
    console.warn("[HubSpotPush] No external mapping found for lead:", leadId);
    return;
  }

  const hubspotContactId = mapping.externalId;

  // 5. Decrypt and refresh credentials
  let credentials;
  try {
    credentials = JSON.parse(decrypt(connection.credentials));
  } catch (err) {
    console.error("[HubSpotPush] Failed to decrypt credentials:", err.message);
    return;
  }

  const { credentials: freshCreds, refreshed } = await hubspot.ensureValidToken(credentials);
  credentials = freshCreds;
  if (refreshed) {
    connection.credentials = encrypt(JSON.stringify(credentials));
    await connection.save();
  }

  const pushBack = syncConfig.pushBackConfig;
  const outcomeInternal = outcomeData?.outcomeInternalName || outcomeData?.outcome;

  // 6. Execute each enabled section independently
  const results = [];

  // 6a. Outcome sync — update contact property with call outcome
  if (pushBack.outcomeSync?.enabled) {
    await executeSafely("outcome_sync", mapping, async () => {
      const propertyName = pushBack.outcomeSync.propertyName || "call_outcome";
      const mappedValue =
        pushBack.outcomeSync.outcomeMapping?.[outcomeInternal] || outcomeInternal;

      await hubspot.updateContact(credentials, hubspotContactId, {
        [propertyName]: mappedValue,
      });
    });
  }

  // 6b. Lifecycle sync — update lifecycle stage
  if (pushBack.lifecycleSync?.enabled && outcomeInternal) {
    await executeSafely("lifecycle_sync", mapping, async () => {
      const stage = pushBack.lifecycleSync.outcomeMapping?.[outcomeInternal];
      if (stage) {
        await hubspot.updateContact(credentials, hubspotContactId, {
          lifecyclestage: stage,
        });
      }
    });
  }

  // 6c. Activity sync — log call as HubSpot engagement
  if (pushBack.activitySync?.enabled) {
    await executeSafely("activity_sync", mapping, async () => {
      let body = "";
      if (pushBack.activitySync.includeSummary && callData.summary) {
        body += `Summary: ${callData.summary}\n\n`;
      }
      if (pushBack.activitySync.includeTranscript && callData.transcript) {
        body += `Transcript:\n${callData.transcript}`;
      }

      await hubspot.createCallEngagement(credentials, {
        contactId: hubspotContactId,
        timestamp: callData.timestamp || new Date().toISOString(),
        direction: "OUTBOUND",
        body: body || `AI call — Outcome: ${outcomeInternal || "N/A"}`,
        duration: callData.duration || 0,
        recordingUrl:
          pushBack.activitySync.includeRecording && callData.recordingUrl
            ? callData.recordingUrl
            : undefined,
        status: "COMPLETED",
      });
    });
  }

  // 6d. Field push mapping — push structured data fields to HubSpot
  if (pushBack.fieldPushMapping?.enabled && outcomeData?.structuredData) {
    await executeSafely("field_push", mapping, async () => {
      const properties = {};
      const mappings = pushBack.fieldPushMapping.mappings || {};

      for (const [crmField, hubspotProp] of Object.entries(mappings)) {
        const value = outcomeData.structuredData[crmField];
        if (value !== undefined && value !== null) {
          properties[hubspotProp] = String(value);
        }
      }

      if (Object.keys(properties).length > 0) {
        await hubspot.updateContact(credentials, hubspotContactId, properties);
      }
    });
  }

  // 6e. Deal creation — create a deal when specific outcomes occur
  if (pushBack.dealCreation?.enabled && outcomeInternal) {
    const shouldCreateDeal =
      pushBack.dealCreation.triggerOutcomes?.includes(outcomeInternal);

    if (shouldCreateDeal) {
      await executeSafely("deal_creation", mapping, async () => {
        // Resolve template variables in deal name
        const category = await Category.findById(lead.category).lean();
        let dealName = pushBack.dealCreation.dealNameTemplate || "{{firstName}} - Deal";
        dealName = dealName
          .replace("{{firstName}}", lead.firstName || "")
          .replace("{{lastName}}", lead.lastName || "")
          .replace("{{categoryName}}", category?.category || category?.name || "")
          .replace("{{outcome}}", outcomeInternal || "")
          .trim();

        await hubspot.createDeal(credentials, {
          dealname: dealName,
          pipeline: pushBack.dealCreation.pipeline || "default",
          dealstage: pushBack.dealCreation.dealStage,
          contactId: hubspotContactId,
          properties: {},
        });
      });
    }
  }

  // 6f. List management — add/remove from lists based on outcome
  if (pushBack.listManagement?.enabled && outcomeInternal) {
    const rules = pushBack.listManagement.rules || [];
    for (const rule of rules) {
      if (rule.outcome === outcomeInternal && rule.listId) {
        await executeSafely("list_management", mapping, async () => {
          if (rule.action === "add") {
            await hubspot.addContactToList(credentials, rule.listId, hubspotContactId);
          } else if (rule.action === "remove") {
            await hubspot.removeContactFromList(credentials, rule.listId, hubspotContactId);
          }
        });
      }
    }
  }

  // Update push-back timestamp
  mapping.lastPushBackAt = new Date();
  await mapping.save();
}

/**
 * Execute a push-back action safely, logging success/failure to the mapping's pushBackHistory.
 */
async function executeSafely(type, mapping, fn) {
  try {
    await fn();
    mapping.pushBackHistory.push({
      timestamp: new Date(),
      type,
      success: true,
      details: {},
    });
  } catch (err) {
    console.error(`[HubSpotPush] ${type} failed:`, err.message);
    mapping.pushBackHistory.push({
      timestamp: new Date(),
      type,
      success: false,
      error: err.message,
    });
  }
}

module.exports = {
  executePushBack,
};
