/**
 * Custom Webhook Lead Source Controller
 * Allows any third-party system to push leads into the CRM via a unique webhook URL.
 *
 * Architecture (Option A):
 *   - One LeadSourceConnection per user with provider: "webhook"
 *   - Each syncConfig inside it = one webhook endpoint
 *   - syncConfig.externalSourceId = unique webhook token (URL identifier)
 *   - Webhook secrets stored AES-encrypted in connection.credentials
 *   - Uses the same leadIngestionService pipeline as HubSpot/Facebook
 *
 * Security:
 *   - URL token (64-char hex) = primary authentication
 *   - Optional HMAC-SHA256 signature via x-webhook-signature header
 *   - In-memory sliding-window rate limiter: 60 req/min per token
 *     (single-process safe; swap for Redis-backed limiter in multi-process deploys)
 */

const asyncHandler = require("express-async-handler");
const crypto = require("crypto");
const LeadSourceConnection = require("../models/leadSourceConnectionModel");
const User = require("../models/userModel");
const Category = require("../models/categoryModel");
const SyncRunLog = require("../models/syncRunLogModel");
const { encrypt, decrypt } = require("../utils/encryption");
const {
  mapFields,
  applyTransformations,
  createLeadFromSource,
} = require("../services/leadIngestionService");

// ─── In-memory sliding-window rate limiter ────────────────────────────────────
// Map<token, number[]> — stores request timestamps (ms) for the last 60 s window.

const _rateLimitWindows = new Map();
const RATE_LIMIT_MAX = 60;       // requests
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute

function isRateLimited(token) {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  let timestamps = _rateLimitWindows.get(token) || [];
  // Evict timestamps outside the window
  timestamps = timestamps.filter((t) => t > cutoff);
  timestamps.push(now);
  _rateLimitWindows.set(token, timestamps);

  return timestamps.length > RATE_LIMIT_MAX;
}

// Periodic cleanup so the map doesn't grow unboundedly (runs every 5 min)
setInterval(() => {
  const cutoff = Date.now() - RATE_LIMIT_WINDOW_MS;
  for (const [token, timestamps] of _rateLimitWindows.entries()) {
    const pruned = timestamps.filter((t) => t > cutoff);
    if (pruned.length === 0) {
      _rateLimitWindows.delete(token);
    } else {
      _rateLimitWindows.set(token, pruned);
    }
  }
}, 5 * 60_000).unref(); // .unref() so the interval doesn't keep the process alive

// ─── Helper: resolve target user (same pattern as HubSpot/Facebook) ───────────

async function resolveTargetUser(reqUser) {
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } =
    reqUser;

  let targetUser;
  if (activeUserId && (role === "agency_owner" || role === "super_admin")) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({
      agencyId: activeAgencyId,
      role: "agency_owner",
    });
  } else {
    targetUser = await User.findOne({ email });
  }

  const targetAgencyId =
    isSuperAdmin && activeAgencyId
      ? activeAgencyId
      : agencyId || targetUser?.agencyId;

  return { targetUser, targetAgencyId };
}

// ─── Helper: get/set webhook secrets in encrypted credentials ─────────────────

function getSecrets(connection) {
  if (!connection.credentials) return {};
  try {
    return JSON.parse(decrypt(connection.credentials));
  } catch {
    return {};
  }
}

function setSecrets(connection, secrets) {
  connection.credentials = encrypt(JSON.stringify(secrets));
}

// ─── Helper: validate HMAC-SHA256 signature ───────────────────────────────────
// Header format: x-webhook-signature: sha256=<hex>

function validateSignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || !secret) return false;

  // Normalize rawBody to a string — it may arrive as a Buffer (from express rawBody
  // capture) or as a plain string. We must hash exactly the same bytes the sender signed.
  const bodyString = Buffer.isBuffer(rawBody)
    ? rawBody.toString('utf8')
    : typeof rawBody === 'string'
    ? rawBody
    : JSON.stringify(rawBody);

  const hmacHex = crypto.createHmac("sha256", secret).update(bodyString, 'utf8').digest("hex");

  // Accept both "sha256=<hex>" and plain "<hex>" from senders that omit the prefix
  const normalizedHeader = signatureHeader.startsWith("sha256=")
    ? signatureHeader
    : "sha256=" + signatureHeader;
  const expected = "sha256=" + hmacHex;

  // timingSafeEqual requires equal-length buffers; length mismatch → invalid
  const a = Buffer.from(normalizedHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;

  try {
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

// ─── Helper: extract leads from payload ───────────────────────────────────────

function extractLeads(body, payloadFormat, dataPath) {
  let data = body;

  // Navigate to the data path if specified (supports dot-notation: "response.leads")
  if (dataPath) {
    const parts = dataPath.split(".");
    for (const part of parts) {
      data = data?.[part];
      if (data === undefined || data === null) return [];
    }
  }

  if (payloadFormat === "array") {
    return Array.isArray(data) ? data : [];
  }

  // flat or nested — single lead object
  if (typeof data === "object" && !Array.isArray(data)) {
    return [data];
  }

  // Body itself is an array — treat each element as a lead
  if (Array.isArray(data)) {
    return data;
  }

  return [];
}

// ─── Helper: generate externalId for deduplication ────────────────────────────

function generateExternalId(lead, webhookToken) {
  // Prefer an explicit ID from the payload
  const explicitId =
    lead.id ||
    lead.lead_id ||
    lead.leadId ||
    lead.external_id ||
    lead.externalId;
  if (explicitId) return String(explicitId);

  const phone = lead.phone || lead.mobile || lead.phone_number || "";
  const email = lead.email || lead.email_address || "";

  // If we have at least one stable identifier, hash it (deterministic dedup)
  if (phone || email) {
    return crypto
      .createHash("sha256")
      .update([phone, email, webhookToken].join("|"))
      .digest("hex")
      .slice(0, 32);
  }

  // No identifiers at all — generate a random ID so the lead is always ingested
  // (avoids silently dropping leads that have no phone/email/id)
  return crypto.randomBytes(16).toString("hex");
}

// ─── Helper: build the public webhook URL ────────────────────────────────────

function buildWebhookUrl(req, token) {
  const base = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;
  return `${base}/api/lead-sources/webhook/ingest/${token}`;
}

// ==================== Management Endpoints (Protected) ====================

/**
 * Create a new webhook endpoint (adds a syncConfig to the webhook connection)
 * @route POST /api/lead-sources/webhook/create
 */
const create = asyncHandler(async (req, res) => {
  const { targetUser, targetAgencyId } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });
  if (!targetAgencyId)
    return res.status(400).json({ message: "Agency not found" });

  const {
    name,
    categoryId,
    fieldMapping,
    payloadFormat,
    dataPath,
    transformations,
    skipDuplicates,
    autoAddToQueue,
    requireSignature,
  } = req.body;

  if (!categoryId) {
    return res.status(400).json({ message: "voice agent is required" });
  }

  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(400).json({ message: "Voice agent not found" });
  }
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res
      .status(403)
      .json({ message: "Voice agent does not belong to this agency" });
  }

  // Generate unique 64-char hex token and HMAC secret
  const webhookToken = crypto.randomBytes(32).toString("hex");
  const webhookSecret = crypto.randomBytes(32).toString("hex");

  // Get or create the single webhook connection for this user
  let connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });

  if (!connection) {
    connection = new LeadSourceConnection({
      userId: targetUser._id,
      agencyId: targetAgencyId,
      provider: "webhook",
      displayName: "Custom Webhooks",
      status: "connected",
      connectedAt: new Date(),
      credentials: encrypt(JSON.stringify({})),
    });
  }

  // Store the HMAC secret encrypted, keyed by the token
  const secrets = getSecrets(connection);
  secrets[webhookToken] = webhookSecret;
  setSecrets(connection, secrets);

  connection.syncConfigs.push({
    name: name || `Webhook → ${category.category || category.name}`,
    sourceType: "webhook",
    externalSourceId: webhookToken,
    externalSourceName: name || "Custom Webhook",
    categoryId,
    fieldMapping: {
      field_map: fieldMapping?.field_map || {},
      transformations: transformations || fieldMapping?.transformations || {},
      payloadFormat: payloadFormat || "flat",
      dataPath: dataPath || "",
    },
    syncMode: "manual",
    skipDuplicates: skipDuplicates !== false,
    autoAddToQueue: autoAddToQueue !== false,
    requireSignature: requireSignature !== false,
    isActive: true,
  });

  await connection.save();

  const newConfig = connection.syncConfigs[connection.syncConfigs.length - 1];

  res.status(201).json({
    syncConfig: newConfig,
    webhookUrl: buildWebhookUrl(req, webhookToken),
    webhookSecret,
    webhookToken,
    message:
      "Webhook created. Copy the URL and secret into your third-party tool.",
  });
});

/**
 * Update a webhook endpoint config
 * @route PUT /api/lead-sources/webhook/:syncConfigId/update
 */
const update = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  // Simple scalar fields
  const scalars = ["name", "skipDuplicates", "autoAddToQueue", "isActive", "requireSignature"];
  for (const field of scalars) {
    if (req.body[field] !== undefined) syncConfig[field] = req.body[field];
  }
  if (req.body.name) syncConfig.externalSourceName = req.body.name;

  // fieldMapping — merge individual sub-fields so partial updates work
  const current = syncConfig.fieldMapping || {};
  syncConfig.fieldMapping = {
    field_map:
      req.body.fieldMapping?.field_map ?? req.body.field_map ?? current.field_map ?? {},
    transformations:
      req.body.fieldMapping?.transformations ?? req.body.transformations ?? current.transformations ?? {},
    payloadFormat:
      req.body.fieldMapping?.payloadFormat ?? req.body.payloadFormat ?? current.payloadFormat ?? "flat",
    dataPath:
      req.body.fieldMapping?.dataPath ?? req.body.dataPath ?? current.dataPath ?? "",
  };

  await connection.save();

  res.status(200).json({ syncConfig });
});

/**
 * Delete a webhook endpoint
 * @route DELETE /api/lead-sources/webhook/:syncConfigId
 */
const remove = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  // Remove secret from encrypted store
  const secrets = getSecrets(connection);
  delete secrets[syncConfig.externalSourceId];
  setSecrets(connection, secrets);

  // Evict from rate-limit map
  _rateLimitWindows.delete(syncConfig.externalSourceId);

  syncConfig.deleteOne();
  await connection.save();

  if (connection.syncConfigs.length === 0) {
    await connection.deleteOne();
  }

  res.status(200).json({ message: "Webhook endpoint deleted" });
});

/**
 * Get all webhook endpoints for this user
 * @route GET /api/lead-sources/webhook/status
 */
const getStatus = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  }).lean();

  if (!connection) {
    return res.status(200).json({ connected: false, endpoints: [] });
  }

  const baseUrl = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;

  const endpoints = (connection.syncConfigs || []).map((sc) => ({
    ...sc,
    webhookUrl: `${baseUrl}/api/lead-sources/webhook/ingest/${sc.externalSourceId}`,
  }));

  const { credentials, ...safeConnection } = connection;

  res.status(200).json({
    connected: true,
    connection: safeConnection,
    endpoints,
  });
});

/**
 * Get single webhook endpoint details
 * @route GET /api/lead-sources/webhook/:syncConfigId/details
 */
const getDetails = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  const webhookToken = syncConfig.externalSourceId;
  const secrets = getSecrets(connection);
  const hasSecret = !!secrets[webhookToken];

  res.status(200).json({
    syncConfig,
    webhookUrl: buildWebhookUrl(req, webhookToken),
    hasSecret,
  });
});

/**
 * Regenerate the HMAC secret for a webhook endpoint
 * @route POST /api/lead-sources/webhook/:syncConfigId/regenerate-secret
 */
const regenerateSecret = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  const newSecret = crypto.randomBytes(32).toString("hex");
  const secrets = getSecrets(connection);
  secrets[syncConfig.externalSourceId] = newSecret;
  setSecrets(connection, secrets);
  await connection.save();

  res.status(200).json({
    webhookSecret: newSecret,
    message: "Secret regenerated. Update it in your third-party tool.",
  });
});

/**
 * Toggle webhook active/inactive
 * @route POST /api/lead-sources/webhook/:syncConfigId/toggle
 */
const toggle = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  syncConfig.isActive = !syncConfig.isActive;
  await connection.save();

  res.status(200).json({
    isActive: syncConfig.isActive,
    message: syncConfig.isActive ? "Webhook activated" : "Webhook deactivated",
  });
});

/**
 * Get recent ingestion logs for a webhook endpoint
 * @route GET /api/lead-sources/webhook/:syncConfigId/logs
 */
const getLogs = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(200).json({ runs: [], total: 0 });
  }

  const page = Math.max(1, parseInt(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
  const skip = (page - 1) * limit;

  const runQuery = {
    syncConfigId: req.params.syncConfigId,
    connectionId: connection._id,
  };

  const [runs, total] = await Promise.all([
    SyncRunLog.find(runQuery)
      .sort({ startedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    SyncRunLog.countDocuments(runQuery),
  ]);

  res.status(200).json({
    runs,
    total,
    page,
    totalPages: Math.ceil(total / limit),
  });
});

/**
 * Test a webhook with sample data — dry-run, does NOT create leads
 * @route POST /api/lead-sources/webhook/:syncConfigId/test
 */
const test = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  const { samplePayload } = req.body;
  if (!samplePayload || typeof samplePayload !== "object") {
    return res
      .status(400)
      .json({ message: "samplePayload (JSON object) is required in body" });
  }

  const { payloadFormat = "flat", dataPath = "", field_map } = syncConfig.fieldMapping || {};
  const fieldMap = syncConfig.fieldMapping?.field_map || {};
  const hasFieldMap = Object.keys(fieldMap).length > 0;

  const leads = extractLeads(samplePayload, payloadFormat, dataPath);

  if (leads.length === 0) {
    return res.status(200).json({
      valid: false,
      error: `No leads extracted. Check payloadFormat (${payloadFormat}) and dataPath (${dataPath || "root"}).`,
      detectedKeys: Object.keys(samplePayload),
    });
  }

  const firstLead = leads[0];

  // Apply the same logic as processIngestAsync:
  // If no field_map configured → identity pass-through (raw lead as-is)
  const mapped = hasFieldMap
    ? mapFields(firstLead, syncConfig.fieldMapping)
    : { ...firstLead };

  const transformed = applyTransformations(
    mapped,
    syncConfig.fieldMapping?.transformations
  );

  const notes = [];
  if (!hasFieldMap) {
    notes.push(
      "ℹ️ No field mapping configured — incoming fields are used as-is. " +
      "Make sure your payload uses CRM field names (firstName, lastName, phone, email)."
    );
  }
  if (!transformed.phone) {
    notes.push("⚠️ Warning: 'phone' is not mapped — leads will fail validation");
  }
  if (!transformed.firstName && !transformed.email) {
    notes.push("⚠️ Warning: Neither 'firstName' nor 'email' is mapped — leads will fail validation");
  }

  res.status(200).json({
    valid: true,
    leadsExtracted: leads.length,
    hasFieldMap,
    detectedKeys: Object.keys(firstLead),
    rawLead: firstLead,
    mappedResult: transformed,
    externalId: generateExternalId(firstLead, syncConfig.externalSourceId),
    notes,
  });
});

/**
 * Get a sample payload + cURL command for a webhook endpoint
 * @route GET /api/lead-sources/webhook/:syncConfigId/sample-payload
 */
const getSamplePayload = asyncHandler(async (req, res) => {
  const { targetUser } = await resolveTargetUser(req.body.user);
  if (!targetUser) return res.status(404).json({ message: "User not found" });

  const connection = await LeadSourceConnection.findOne({
    userId: targetUser._id,
    provider: "webhook",
  });
  if (!connection) {
    return res.status(404).json({ message: "No webhook connection found" });
  }

  const syncConfig = connection.syncConfigs.id(req.params.syncConfigId);
  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook endpoint not found" });
  }

  const webhookToken = syncConfig.externalSourceId;
  const webhookUrl = buildWebhookUrl(req, webhookToken);

  // Build sample payload from configured field_map
  const samplePayload = {};
  const fieldMap = syncConfig.fieldMapping?.field_map || {};

  if (Object.keys(fieldMap).length > 0) {
    for (const [crmField, incomingKey] of Object.entries(fieldMap)) {
      const samples = {
        firstName: "John",
        lastName: "Doe",
        email: "john@example.com",
        phone: "+919876543210",
      };
      samplePayload[incomingKey] = samples[crmField] ?? `sample_${crmField}`;
    }
  } else {
    samplePayload.name = "John Doe";
    samplePayload.phone = "+919876543210";
    samplePayload.email = "john@example.com";
  }

  const secrets = getSecrets(connection);
  const secret = secrets[webhookToken];
  const payloadStr = JSON.stringify(samplePayload);
  const sampleSignature = secret
    ? "sha256=" + crypto.createHmac("sha256", secret).update(payloadStr).digest("hex")
    : null;

  const curlCommand = [
    `curl -X POST '${webhookUrl}'`,
    `-H 'Content-Type: application/json'`,
    sampleSignature ? `-H 'x-webhook-signature: ${sampleSignature}'` : null,
    `-d '${payloadStr}'`,
  ]
    .filter(Boolean)
    .join(" \\\n  ");

  res.status(200).json({
    webhookUrl,
    samplePayload,
    headers: {
      "Content-Type": "application/json",
      ...(sampleSignature ? { "x-webhook-signature": sampleSignature } : {}),
    },
    curlCommand,
    notes: [
      "The x-webhook-signature header is optional but strongly recommended.",
      "Signature = HMAC-SHA256(exact request body bytes, webhook secret).",
    ],
  });
});

// ==================== Ingest Endpoint (Unprotected — Public) ====================

/**
 * Receive leads from external systems.
 * Security layers: URL token → rate limit → optional HMAC signature → async processing.
 * @route POST /api/lead-sources/webhook/ingest/:webhookToken
 */
const ingest = asyncHandler(async (req, res) => {
  const { webhookToken } = req.params;
  console.log(`[Webhook] Ingest received — token: ...${webhookToken.slice(-8)}, sig: ${req.headers["x-webhook-signature"] ? "present" : "absent"}, ip: ${req.ip}`);

  // 1. Rate limit per token (60 req/min sliding window)
  if (isRateLimited(webhookToken)) {
    return res.status(429).json({
      message: "Too many requests. Limit: 60 per minute per webhook token.",
    });
  }

  // 2. Look up connection by token
  const connection = await LeadSourceConnection.findOne({
    provider: "webhook",
    "syncConfigs.externalSourceId": webhookToken,
    "syncConfigs.sourceType": "webhook",
  });

  if (!connection) {
    return res.status(404).json({ message: "Webhook not found" });
  }

  const syncConfig = connection.syncConfigs.find(
    (sc) => sc.externalSourceId === webhookToken && sc.sourceType === "webhook"
  );

  if (!syncConfig) {
    return res.status(404).json({ message: "Webhook not found" });
  }

  if (!syncConfig.isActive) {
    return res.status(403).json({ message: "Webhook is disabled" });
  }

  // 3. Validate HMAC signature
  const secrets = getSecrets(connection);
  const secret = secrets[webhookToken];
  const signatureHeader = req.headers["x-webhook-signature"];
  const rawBody = req.rawBody || JSON.stringify(req.body);

  if (secret) {
    if (signatureHeader) {
      // Signature was provided — always validate it regardless of requireSignature
      if (!validateSignature(rawBody, signatureHeader, secret)) {
        return res.status(401).json({ message: "Invalid webhook signature" });
      }
    } else if (syncConfig.requireSignature !== false) {
      // No signature and enforcement is on (default) → reject
      return res.status(401).json({
        message:
          "Missing x-webhook-signature header. This webhook requires HMAC-SHA256 authentication. " +
          "Disable signature requirement from the webhook settings if your tool cannot sign requests.",
      });
    }
    // else: no signature but requireSignature is false → allow through
  }

  // 4. Respond immediately — external systems often have short timeouts
  const requestId = crypto.randomUUID();
  res.status(200).json({ status: "received", requestId });

  // 5. Process asynchronously
  processIngestAsync(req.body, syncConfig, connection, requestId).catch((err) => {
    console.error(
      `[Webhook Ingest] Unhandled async error (token: ${webhookToken.slice(0, 8)}...):`,
      err.message
    );
  });
});

// ─── Async processing ─────────────────────────────────────────────────────────

async function processIngestAsync(body, syncConfig, connection, requestId) {
  const webhookToken = syncConfig.externalSourceId;
  const { payloadFormat = "flat", dataPath = "" } = syncConfig.fieldMapping || {};
  const syncStartTime = new Date();

  const stats = { totalReceived: 0, synced: 0, failed: 0, duplicates: 0, errors: [] };

  try {
    const leads = extractLeads(body, payloadFormat, dataPath);
    stats.totalReceived = leads.length;

    if (leads.length === 0) {
      console.warn(
        `[Webhook Ingest] No leads extracted (token: ${webhookToken.slice(0, 8)}..., ` +
          `format: ${payloadFormat}, dataPath: ${dataPath || "root"})`
      );
      syncConfig.lastError = {
        message: `No leads extracted. Check payloadFormat (${payloadFormat}) and dataPath (${dataPath || "root"}).`,
        timestamp: new Date(),
        details: { payloadKeys: Object.keys(body || {}), payloadFormat, dataPath },
      };
      await connection.save();
      return;
    }

    console.log(
      `[Webhook Ingest] Processing ${leads.length} lead(s) (token: ${webhookToken.slice(0, 8)}...)`
    );

    for (const rawLead of leads) {
      try {
        const fieldMap = syncConfig.fieldMapping?.field_map || {};
        const hasMapping = Object.keys(fieldMap).length > 0;

        // If no field_map is configured, use the raw payload as-is (identity mapping).
        // This lets webhooks work immediately without setup when the sender already
        // uses the same field names as the CRM schema (firstName, phone, email, etc.)
        const mapped = hasMapping
          ? mapFields(rawLead, syncConfig.fieldMapping)
          : { ...rawLead };

        const transformed = applyTransformations(
          mapped,
          syncConfig.fieldMapping?.transformations
        );

        console.log(
          `[Webhook Ingest] Lead mapped (identity=${!hasMapping}):`,
          JSON.stringify(transformed)
        );

        const externalId = generateExternalId(rawLead, webhookToken);

        const result = await createLeadFromSource({
          mappedData: transformed,
          userId: connection.userId,
          agencyId: connection.agencyId,
          categoryId: syncConfig.categoryId,
          source: "webhook",
          connectionId: connection._id,
          syncConfigId: syncConfig._id,
          externalId,
          rawData: rawLead,
          skipDuplicates: syncConfig.skipDuplicates,
          autoAddToQueue: syncConfig.autoAddToQueue,
        });

        if (result.status === "synced") stats.synced++;
        else if (result.status === "duplicate") stats.duplicates++;
        else {
          stats.failed++;
          stats.errors.push({ externalId, error: result.error });
          console.error(`[Webhook Ingest] Lead failed — externalId: ${externalId}, reason: ${result.error}`);
        }
      } catch (err) {
        stats.failed++;
        stats.errors.push({ error: err.message });
        console.error(`[Webhook Ingest] Lead threw exception:`, err.message);
      }
    }

    // Update per-syncConfig stats
    syncConfig.totalLeadsSynced += stats.synced;
    syncConfig.totalLeadsFailed += stats.failed;
    syncConfig.totalLeadsSkipped += stats.duplicates;
    syncConfig.lastSyncAt = syncStartTime;
    syncConfig.lastSyncStatus =
      stats.failed === 0
        ? "success"
        : stats.synced > 0
        ? "partial"
        : "failed";

    if (stats.errors.length > 0) {
      syncConfig.lastError = {
        message: `${stats.errors.length} lead(s) failed to ingest`,
        timestamp: new Date(),
        details: { errors: stats.errors.slice(0, 5) },
      };
    } else {
      syncConfig.lastError = undefined;
    }

    connection.totalLeadsImported += stats.synced;
    connection.lastActivityAt = new Date();
    await connection.save();

    // Create SyncRunLog entry
    const completedAt = new Date();
    // SyncRunLog only accepts "running" | "completed" | "failed"
    const finalStatus = stats.synced === 0 && stats.failed > 0 ? "failed" : "completed";

    await SyncRunLog.create({
      connectionId: connection._id,
      syncConfigId: syncConfig._id,
      userId: connection.userId,
      agencyId: connection.agencyId,
      trigger: "manual",
      syncType: "incremental",
      status: finalStatus,
      startedAt: syncStartTime,
      completedAt,
      durationMs: completedAt - syncStartTime,
      totalProcessed: stats.totalReceived,
      synced: stats.synced,
      duplicates: stats.duplicates,
      filtered: 0,
      failed: stats.failed,
      // errors schema expects { contactId, error }
      errors: stats.errors.slice(0, 10).map((e) => ({
        contactId: e.externalId || null,
        error: e.error || "Unknown error",
      })),
    });

    console.log(
      `[Webhook Ingest] Done — received: ${stats.totalReceived}, ` +
        `synced: ${stats.synced}, duplicates: ${stats.duplicates}, failed: ${stats.failed}`
    );
  } catch (err) {
    console.error(`[Webhook Ingest] Fatal error:`, err.message);
    syncConfig.lastSyncStatus = "failed";
    syncConfig.lastError = { message: err.message, timestamp: new Date() };
    await connection.save();
  }
}

module.exports = {
  create,
  update,
  remove,
  getStatus,
  getDetails,
  regenerateSecret,
  toggle,
  getLogs,
  test,
  getSamplePayload,
  ingest,
};
