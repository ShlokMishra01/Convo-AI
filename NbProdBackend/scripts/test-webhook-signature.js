/**
 * End-to-end test for the webhook lead source ingest endpoint.
 * Tests:
 * 1. Ingest WITHOUT signature when requireSignature=false → should succeed
 * 2. Ingest WITH correct HMAC signature               → should succeed
 * 3. Ingest WITH wrong signature                      → should return 401
 * 4. Ingest WITHOUT signature when requireSignature=true → should return 401
 *
 * Usage: node scripts/test-webhook-signature.js
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const crypto = require('crypto');
const { encrypt, decrypt } = require('../src/utils/encryption');
const mongoose = require('mongoose');
const LeadSourceConnection = require('../src/models/leadSourceConnectionModel');

const BASE_URL = process.env.BACKEND_URL || 'http://localhost:3500';

async function run() {
  console.log('\n🔗 Connecting to MongoDB...');
  await mongoose.connect(process.env.MONGODB_URI);

  // ── 1. Create a test webhook connection directly in DB ─────────────────────
  const webhookToken = crypto.randomBytes(32).toString('hex');
  const webhookSecret = 'test-secret-fixed-abc123'; // predictable for testing

  const secrets = {};
  secrets[webhookToken] = webhookSecret;

  // Find an existing user to own the connection
  const User = require('../src/models/userModel');
  const user = await User.findOne({ role: 'agency_owner' }).lean();
  if (!user) throw new Error('No agency_owner user found in DB');

  console.log(`✓ Found user: ${user.email}`);

  // Create/upsert test connection
  let conn = await LeadSourceConnection.findOne({ userId: user._id, provider: 'webhook' });
  if (!conn) {
    conn = new LeadSourceConnection({
      userId: user._id,
      agencyId: user.agencyId,
      provider: 'webhook',
      displayName: 'Test Webhook',
      status: 'connected',
      connectedAt: new Date(),
      credentials: encrypt(JSON.stringify(secrets)),
    });
    await conn.save();
  } else {
    // Merge new token into existing secrets
    let existing = {};
    try { existing = JSON.parse(decrypt(conn.credentials)); } catch {}
    existing[webhookToken] = webhookSecret;
    conn.credentials = encrypt(JSON.stringify(existing));
  }

  // Find any category to attach to
  const Category = require('../src/models/categoryModel');
  const category = await Category.findOne({ agencyId: user.agencyId }).lean();
  if (!category) throw new Error('No category found for this agency');

  conn.syncConfigs.push({
    name: 'Signature Test Endpoint',
    sourceType: 'webhook',
    externalSourceId: webhookToken,
    externalSourceName: 'Test',
    categoryId: category._id,
    fieldMapping: { field_map: {}, payloadFormat: 'flat', dataPath: '' },
    syncMode: 'manual',
    skipDuplicates: false,
    autoAddToQueue: false,
    requireSignature: true, // start with enforcement on
    isActive: true,
  });

  await conn.save();
  console.log(`✓ Test webhook connection created (token: ${webhookToken.slice(0, 8)}...)`);

  const ingestUrl = `${BASE_URL}/api/lead-sources/webhook/ingest/${webhookToken}`;
  const payload = { firstName: 'Webhook', lastName: 'Test', phone: '8000000001', email: 'webhooktest@example.com' };
  const payloadStr = JSON.stringify(payload);

  function sign(body, secret) {
    return 'sha256=' + crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
  }

  async function post(url, body, extraHeaders = {}) {
    const { default: fetch } = await import('node-fetch');
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...extraHeaders },
      body,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, json };
  }

  console.log('\n─────────────────────────────────────────');
  console.log('Test 1: No signature, requireSignature=true → expect 401');
  const t1 = await post(ingestUrl, payloadStr);
  console.log(`  Status: ${t1.status}  Message: ${t1.json.message}`);
  console.assert(t1.status === 401, `❌ Expected 401, got ${t1.status}`);
  console.log(t1.status === 401 ? '  ✅ PASS' : '  ❌ FAIL');

  console.log('\nTest 2: Wrong signature → expect 401');
  const t2 = await post(ingestUrl, payloadStr, { 'x-webhook-signature': 'sha256=badhash' });
  console.log(`  Status: ${t2.status}  Message: ${t2.json.message}`);
  console.assert(t2.status === 401, `❌ Expected 401, got ${t2.status}`);
  console.log(t2.status === 401 ? '  ✅ PASS' : '  ❌ FAIL');

  console.log('\nTest 3: Correct signature, requireSignature=true → expect 200');
  const correctSig = sign(payloadStr, webhookSecret);
  console.log(`  Signature: ${correctSig}`);
  const t3 = await post(ingestUrl, payloadStr, { 'x-webhook-signature': correctSig });
  console.log(`  Status: ${t3.status}  Body: ${JSON.stringify(t3.json)}`);
  console.assert(t3.status === 200, `❌ Expected 200, got ${t3.status}`);
  console.log(t3.status === 200 ? '  ✅ PASS' : '  ❌ FAIL');

  // Now set requireSignature=false and test without sig
  const freshConn = await LeadSourceConnection.findById(conn._id);
  const sc = freshConn.syncConfigs.find(s => s.externalSourceId === webhookToken);
  sc.requireSignature = false;
  await freshConn.save();

  console.log('\nTest 4: No signature, requireSignature=false → expect 200');
  const t4 = await post(ingestUrl, payloadStr);
  console.log(`  Status: ${t4.status}  Body: ${JSON.stringify(t4.json)}`);
  console.assert(t4.status === 200, `❌ Expected 200, got ${t4.status}`);
  console.log(t4.status === 200 ? '  ✅ PASS' : '  ❌ FAIL');

  // ── Cleanup: remove test syncConfig ───────────────────────────────────────
  const cleanConn = await LeadSourceConnection.findById(conn._id);
  const idx = cleanConn.syncConfigs.findIndex(s => s.externalSourceId === webhookToken);
  if (idx !== -1) cleanConn.syncConfigs.splice(idx, 1);
  await cleanConn.save();
  console.log('\n🧹 Cleaned up test webhook config');

  await mongoose.disconnect();
  console.log('✓ Done.\n');
}

run().catch(err => {
  console.error('❌ Test script error:', err.message);
  process.exit(1);
});
