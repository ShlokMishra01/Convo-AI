/**
 * Test Webhook Receiver
 * Captures and inspects webhook payloads — headers, body, and auth.
 *
 * POST   /api/test-webhook-receiver              — open endpoint, logs everything
 * POST   /api/test-webhook-receiver/bearer       — requires: Authorization: Bearer test-secret-token
 * POST   /api/test-webhook-receiver/basic        — requires: Authorization: Basic (user=testuser, pass=testpass)
 * POST   /api/test-webhook-receiver/apikey       — requires: X-API-Key: test-api-key-12345
 * GET    /api/test-webhook-receiver/log          — view last 50 received payloads
 * DELETE /api/test-webhook-receiver/log          — clear the log
 *
 * Test credentials:
 *   Bearer token : test-secret-token
 *   Basic auth   : testuser / testpass
 *   API key      : X-API-Key: test-api-key-12345
 */

const express = require('express');
const router = express.Router();

const MAX_LOG = 50;
const receivedRequests = [];

const CREDS = {
  bearer:  'test-secret-token',
  basicUser: 'testuser',
  basicPass: 'testpass',
  apiKey: 'test-api-key-12345',
  apiKeyHeader: 'X-API-Key',
};

function parseAuth(req) {
  const authHeader = req.headers['authorization'] || '';
  if (!authHeader) return { type: 'none', valid: null };

  const [scheme, value] = authHeader.split(' ');
  const s = (scheme || '').toLowerCase();

  if (s === 'bearer') {
    return { type: 'bearer', token: value, valid: value === CREDS.bearer };
  }

  if (s === 'basic') {
    try {
      const decoded = Buffer.from(value, 'base64').toString('utf8');
      const [u, p] = decoded.split(':');
      return {
        type: 'basic',
        username: u,
        valid: u === CREDS.basicUser && p === CREDS.basicPass,
      };
    } catch {
      return { type: 'basic', valid: false };
    }
  }

  return { type: scheme || 'unknown', raw: value, valid: null };
}

function parseApiKey(req) {
  const key = req.headers[CREDS.apiKeyHeader.toLowerCase()];
  if (!key) return null;
  return { header: CREDS.apiKeyHeader, key, valid: key === CREDS.apiKey };
}

function captureRequest(req, authOverride) {
  const auth = authOverride ?? parseAuth(req);
  const apiKey = parseApiKey(req);

  // Strip internal/noise headers to keep the log readable
  const { host, connection, 'content-length': _cl, 'accept-encoding': _ae, ...cleanHeaders } = req.headers;

  const entry = {
    id: Date.now(),
    receivedAt: new Date().toISOString(),
    method: req.method,
    path: req.path,
    auth,
    apiKey,
    headers: cleanHeaders,
    body: req.body,
    query: req.query,
  };
  receivedRequests.unshift(entry);
  if (receivedRequests.length > MAX_LOG) receivedRequests.pop();

  console.log(`[TestReceiver] ${entry.receivedAt} | path=${entry.path} | auth=${JSON.stringify(auth)} | apiKey=${JSON.stringify(apiKey)} | body keys=${Object.keys(req.body || {}).join(',')}`);
  return entry;
}

// ── Open endpoint — no auth required ─────────────────────────────────────────
router.post('/', (req, res) => {
  const entry = captureRequest(req);
  res.status(200).json({
    success: true,
    message: 'Received — no auth required',
    id: entry.id,
    receivedAt: entry.receivedAt,
    auth: entry.auth,
    apiKey: entry.apiKey,
    headersReceived: entry.headers,
    bodyReceived: entry.body,
  });
});

// ── Bearer token endpoint ─────────────────────────────────────────────────────
router.post('/bearer', (req, res) => {
  const auth = parseAuth(req);
  captureRequest(req, auth);

  if (auth.type !== 'bearer' || !auth.valid) {
    return res.status(401).json({
      success: false,
      error: `Unauthorized — expected: Authorization: Bearer ${CREDS.bearer}`,
      received: auth,
    });
  }
  res.status(200).json({ success: true, message: 'Bearer token verified ✓', received: auth });
});

// ── Basic auth endpoint ───────────────────────────────────────────────────────
router.post('/basic', (req, res) => {
  const auth = parseAuth(req);
  captureRequest(req, auth);

  if (auth.type !== 'basic' || !auth.valid) {
    return res.status(401).json({
      success: false,
      error: `Unauthorized — expected Basic auth: ${CREDS.basicUser} / ${CREDS.basicPass}`,
      received: auth,
    });
  }
  res.status(200).json({ success: true, message: 'Basic auth verified ✓', received: auth });
});

// ── API key endpoint ──────────────────────────────────────────────────────────
router.post('/apikey', (req, res) => {
  const apiKey = parseApiKey(req);
  captureRequest(req);

  if (!apiKey || !apiKey.valid) {
    return res.status(401).json({
      success: false,
      error: `Unauthorized — expected header: ${CREDS.apiKeyHeader}: ${CREDS.apiKey}`,
      received: apiKey,
    });
  }
  res.status(200).json({ success: true, message: 'API key verified ✓', received: apiKey });
});

// ── View log ─────────────────────────────────────────────────────────────────
router.get('/log', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 10, MAX_LOG);
  res.json({ count: receivedRequests.length, requests: receivedRequests.slice(0, limit) });
});

// ── Clear log ─────────────────────────────────────────────────────────────────
router.delete('/log', (_req, res) => {
  receivedRequests.length = 0;
  res.json({ success: true, message: 'Log cleared' });
});

module.exports = router;
