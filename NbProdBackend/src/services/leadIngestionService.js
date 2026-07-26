/**
 * Lead Ingestion Service
 * Universal service for creating leads from ANY external source.
 * Handles field mapping, transformations, deduplication, and lead creation.
 */

const Lead = require("../models/leadModel");
const Category = require("../models/categoryModel");
const ExternalLeadMapping = require("../models/externalLeadMappingModel");
const { normalizePhone } = require("../utils/phoneNormalization");
const { addLeadToQueue } = require("./queueService");
const activityService = require("./activityService");

/**
 * Map raw external contact data to CRM lead fields using the field mapping config.
 * @param {Object} rawContact - Raw data from external system (key-value properties)
 * @param {Object} fieldMapping - { field_map } where field_map is { categoryFieldName: externalFieldName }
 * @returns {Object} Mapped lead data
 */
function mapFields(rawContact, fieldMapping) {
  const mapped = {};
  const { field_map = {} } = fieldMapping || {};

  // field_map: { "firstName": "firstname", "phone": "phone", "company": "company" }
  // means rawContact["firstname"] → mapped.firstName
  for (const [crmField, externalField] of Object.entries(field_map)) {
    if (externalField && rawContact[externalField] !== undefined && rawContact[externalField] !== null) {
      mapped[crmField] = rawContact[externalField];
    }
  }

  return mapped;
}

/**
 * Apply transformations to mapped data.
 * Supports: prefix, suffix, default, uppercase, lowercase, trim
 */
function applyTransformations(data, transformations) {
  if (!transformations || Object.keys(transformations).length === 0) return data;

  const result = { ...data };

  for (const [field, rules] of Object.entries(transformations)) {
    if (result[field] === undefined || result[field] === null) {
      // Apply default value if field is missing
      if (rules.default !== undefined) {
        result[field] = rules.default;
      }
      continue;
    }

    let value = String(result[field]);

    if (rules.trim) value = value.trim();
    if (rules.uppercase) value = value.toUpperCase();
    if (rules.lowercase) value = value.toLowerCase();
    if (rules.prefix && !value.startsWith(rules.prefix)) {
      value = rules.prefix + value;
    }
    if (rules.suffix && !value.endsWith(rules.suffix)) {
      value = value + rules.suffix;
    }

    result[field] = value;
  }

  return result;
}

/**
 * Validate that required lead fields are present.
 * @returns {{ valid: boolean, errors: string[] }}
 */
function validateLead(data) {
  const errors = [];

  if (!data.phone) errors.push("phone is required");
  if (!data.firstName && !data.email) {
    errors.push("at least firstName or email is required");
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Check if a lead with this phone already exists for this user+category.
 * @returns {{ isDuplicate: boolean, existingLead: Object|null }}
 */
async function deduplicateCheck(phone, userId, categoryId) {
  const normalized = normalizePhone(phone);
  if (!normalized) return { isDuplicate: false, existingLead: null };

  const existing = await Lead.findOne({
    user: userId,
    category: categoryId,
    normalizedPhone: normalized,
  }).lean();

  return {
    isDuplicate: !!existing,
    existingLead: existing || null,
  };
}

/**
 * Create a lead from an external source.
 * Full pipeline: validate → dedupe → create lead → create mapping → add to queue.
 *
 * @param {Object} params
 * @param {Object} params.mappedData - Already mapped + transformed lead data
 * @param {string} params.userId
 * @param {string} params.agencyId
 * @param {string} params.categoryId
 * @param {string} params.source - e.g. 'hubspot', 'facebook'
 * @param {string} params.connectionId - LeadSourceConnection._id
 * @param {string} params.syncConfigId - syncConfig._id
 * @param {string} params.externalId - External system's ID for this record
 * @param {Object} params.rawData - Raw external data (for mapping record)
 * @param {boolean} params.skipDuplicates - Skip if phone already exists (default true)
 * @param {boolean} params.autoAddToQueue - Add to calling queue (default true)
 * @returns {{ status: 'synced'|'duplicate'|'failed'|'skipped', leadId: string|null, error: string|null }}
 */
async function createLeadFromSource({
  mappedData,
  userId,
  agencyId,
  categoryId,
  source,
  connectionId,
  syncConfigId,
  externalId,
  rawData,
  skipDuplicates = true,
  autoAddToQueue = true,
}) {
  try {
    // 1. Validate
    const { valid, errors } = validateLead(mappedData);
    if (!valid) {
      // Create mapping with failed status
      await ExternalLeadMapping.findOneAndUpdate(
        { provider: source, externalId, connectionId },
        {
          provider: source,
          externalId,
          userId,
          agencyId,
          connectionId,
          syncConfigId,
          syncStatus: "failed",
          syncDirection: "inbound",
          rawData,
          lastError: {
            message: `Validation failed: ${errors.join(", ")}`,
            timestamp: new Date(),
          },
        },
        { upsert: true, new: true }
      );
      return { status: "failed", leadId: null, error: errors.join(", ") };
    }

    // 2. Check for existing mapping (already synced this exact external record)
    const existingMapping = await ExternalLeadMapping.findOne({
      provider: source,
      externalId,
      connectionId,
      syncStatus: "synced",
    });
    if (existingMapping && existingMapping.leadId) {
      return { status: "duplicate", leadId: existingMapping.leadId, error: null };
    }

    // 3. Deduplicate by phone
    if (skipDuplicates && mappedData.phone) {
      const { isDuplicate, existingLead } = await deduplicateCheck(
        mappedData.phone,
        userId,
        categoryId
      );
      if (isDuplicate) {
        // Create/update mapping pointing to existing lead
        await ExternalLeadMapping.findOneAndUpdate(
          { provider: source, externalId, connectionId },
          {
            provider: source,
            externalId,
            leadId: existingLead._id,
            userId,
            agencyId,
            connectionId,
            syncConfigId,
            syncStatus: "duplicate",
            syncDirection: "inbound",
            rawData,
          },
          { upsert: true, new: true }
        );
        return { status: "duplicate", leadId: existingLead._id, error: null };
      }
    }

    // 4. Create the lead
    const leadData = {
      ...mappedData,
      user: userId,
      agencyId,
      category: categoryId,
      leadSource: source,
      leadSourceProvider: source,
      externalLeadId: externalId,
      leadSourceConnectionId: connectionId,
    };

    const lead = new Lead(leadData);
    await lead.save();

    // 5. Create mapping record
    await ExternalLeadMapping.findOneAndUpdate(
      { provider: source, externalId, connectionId },
      {
        provider: source,
        externalId,
        leadId: lead._id,
        userId,
        agencyId,
        connectionId,
        syncConfigId,
        syncStatus: "synced",
        syncDirection: "inbound",
        rawData,
      },
      { upsert: true, new: true }
    );

    // 6. Log activity
    try {
      await activityService.logLeadCreated({
        leadId: lead._id,
        userId,
        agencyId,
        leadSource: source,
        leadSourceDetail: `${mappedData.firstName || ""} ${mappedData.lastName || ""} — ${mappedData.phone}`.trim(),
      });
    } catch (err) {
      console.warn("[LeadIngestion] Activity log failed:", err.message);
    }

    // 7. Add to calling queue
    if (autoAddToQueue) {
      try {
        await addLeadToQueue(lead._id, userId, categoryId);
      } catch (err) {
        console.warn("[LeadIngestion] Queue add failed:", err.message);
      }
    }

    return { status: "synced", leadId: lead._id, error: null };
  } catch (err) {
    console.error("[LeadIngestion] createLeadFromSource error:", err.message);

    // Record failure in mapping
    try {
      await ExternalLeadMapping.findOneAndUpdate(
        { provider: source, externalId, connectionId },
        {
          provider: source,
          externalId,
          userId,
          agencyId,
          connectionId,
          syncConfigId,
          syncStatus: "failed",
          syncDirection: "inbound",
          rawData,
          lastError: {
            message: err.message,
            timestamp: new Date(),
          },
        },
        { upsert: true, new: true }
      );
    } catch (mappingErr) {
      console.error("[LeadIngestion] Failed to save error mapping:", mappingErr.message);
    }

    return { status: "failed", leadId: null, error: err.message };
  }
}

module.exports = {
  mapFields,
  applyTransformations,
  validateLead,
  deduplicateCheck,
  createLeadFromSource,
};
