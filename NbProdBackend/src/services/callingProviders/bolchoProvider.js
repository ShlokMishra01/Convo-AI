/**
 * Bolcho Calling Provider
 *
 * Talks to the Bolcho REST API at api.bolchoai.in. The key is per-workspace
 * (`agency.bolchoToken`).
 *
 * ── Migrated from the old api.bolcho.ai API ──────────────────────────────────
 *
 *   base URL   https://api.bolcho.ai/v1      →  https://api.bolchoai.in/v1
 *   dial       POST /phone-numbers/call      →  POST /telephony/dial
 *   body       assistant_id                  →  agentId
 *              phone_number_id               →  fromNumberId
 *              to_number                     →  to
 *              type / direction              →  (gone — the endpoint is
 *                                                outbound telephony by
 *                                                definition)
 *   status     GET /calls/{id}               →  unchanged
 *   casing     snake_case                    →  camelCase
 *
 * ── Two things the published spec does not settle ────────────────────────────
 *
 * 1. NO RESPONSE SCHEMAS. All 104 responses in the OpenAPI document are
 *    `"description": "Successful response."` with no content schema, so the
 *    exact field names coming back are not specified anywhere authoritative.
 *    The prose names `status`, `endReason`, `duration`, `summary`,
 *    `structuredData`, `transcript`, `recordingUrl`, and `cost`.
 *
 *    Everything read from a response therefore goes through `pick()`, which
 *    accepts the documented camelCase name, the old snake_case name, and the
 *    obvious alternates. That is deliberate: guessing one name and being wrong
 *    fails silently — a call completes, nothing is extracted, and every lead
 *    lands unclassified. Tolerating several names costs nothing and fails loudly
 *    only when the field genuinely is not there.
 *
 * 2. NO PER-CALL VARIABLES ON DIAL. `variableValues` appears in the spec only on
 *    POST /conversations/{id}/messages. `POST /telephony/dial` documents exactly
 *    three properties — fromNumberId, to, agentId — with no route for the lead
 *    data this CRM personalises scripts with (first name, booking reference).
 *    It is still sent below, because the old API accepted it and an ignored
 *    extra property is harmless, but DO NOT assume personalisation works until
 *    a real call proves it. See CALLING-API.md.
 */

const axios = require("axios");

/** Overridable so the host can be moved without a code change. */
const BOLCHO_BASE_URL = (process.env.BOLCHO_API_URL || "https://api.bolchoai.in/v1").replace(/\/$/, "");

/** First present, non-empty value among several candidate property names. */
function pick(obj, ...names) {
  if (!obj) return undefined;
  for (const n of names) {
    const v = obj[n];
    if (v !== undefined && v !== null && v !== "") return v;
  }
  return undefined;
}

/**
 * Some APIs wrap the payload in `data`. Unwrap one level when the outer object
 * carries nothing else useful, so both shapes read the same downstream.
 */
function unwrap(body) {
  if (body && typeof body === "object" && body.data && typeof body.data === "object") {
    return body.data;
  }
  return body || {};
}

function authHeaders(agency) {
  return {
    // Both are accepted by the API; Bearer is the documented primary.
    Authorization: `Bearer ${agency.bolchoToken}`,
    "Content-Type": "application/json",
  };
}

/**
 * Place an outbound call.
 *
 * @param {Object} params
 * @param {String} params.formattedPhoneNumber - destination, E.164
 * @param {String} params.assistantId          - Bolcho agent id  → agentId
 * @param {String} params.phoneNumberId        - Bolcho number id → fromNumberId
 * @param {Object} params.variableValues       - script variables (see caveat 2 above)
 * @param {Object} params.agency               - must carry bolchoToken
 * @returns {Object} { id, createdAt, updatedAt, status, endedReason }
 */
async function initiateCall({ formattedPhoneNumber, assistantId, phoneNumberId, variableValues, agency }) {
  if (!agency || !agency.bolchoToken) {
    throw new Error(`Bolcho API key not set for workspace ${agency?._id || "unknown"}`);
  }
  if (!phoneNumberId) {
    // Named for what the operator has to go and fix, not for the API property.
    throw new Error(
      "This voice agent has no phone number ID. Add it in the voice agent's settings."
    );
  }

  /*
   * Exactly the three properties the /telephony/dial spec documents. An earlier
   * version also sent `variableValues` on the theory that an ignored extra
   * property is harmless — but api.bolchoai.in validates the body strictly and
   * rejects unknown keys ("property variableValues should not exist", HTTP 400),
   * failing the dial before any call is placed. Per-call script personalisation
   * is therefore not available on dial; see caveat 2 in the header.
   */
  const payload = {
    fromNumberId: phoneNumberId,
    to: formattedPhoneNumber,
    ...(assistantId ? { agentId: assistantId } : {}),
  };

  let response;
  try {
    response = await axios.post(`${BOLCHO_BASE_URL}/telephony/dial`, payload, {
      headers: authHeaders(agency),
      timeout: 30000,
    });
  } catch (err) {
    /*
     * Surface the API's own message. Without this the queue logs a bare
     * "Request failed with status code 400" and the actual cause — an expired
     * key, a number not on an outbound trunk — is invisible.
     */
    const detail =
      err.response?.data?.message ||
      err.response?.data?.error ||
      (typeof err.response?.data === "string" ? err.response.data : null);
    throw new Error(
      `Bolcho dial failed (${err.response?.status || "no response"})${detail ? `: ${detail}` : ""}`
    );
  }

  const body = unwrap(response.data);
  const callId = pick(body, "id", "callId", "call_id", "callID");

  if (!callId) {
    /*
     * Loud on purpose. Without an id the call cannot ever be polled, so it
     * would sit as a placed-but-unresolvable call — billed, never analysed.
     * Better to fail the dispatch than to record a call we can never follow up.
     */
    throw new Error(
      `Bolcho dial returned no call id. Response keys: ${Object.keys(body).join(", ") || "(empty)"}`
    );
  }

  const createdAt = pick(body, "createdAt", "created_at", "startedAt", "started_at") || new Date();

  return {
    id: callId,
    createdAt,
    updatedAt: createdAt,
    status: pick(body, "status") || "queued",
    endedReason: "initiated",
  };
}

/**
 * Fetch a call and normalise it to the internal callStats shape that
 * callAnalysis() consumes.
 */
async function getCallStatus(callId, agency) {
  if (!agency || !agency.bolchoToken) {
    throw new Error(`Bolcho API key not set for workspace ${agency?._id || "unknown"}`);
  }

  const response = await axios.get(`${BOLCHO_BASE_URL}/calls/${callId}`, {
    headers: authHeaders(agency),
    timeout: 30000,
  });

  const d = unwrap(response.data);

  // ── Transcript ────────────────────────────────────────────────────────────
  // Documented as `transcript` (array of turns); the docs also mention `turns`.
  let transcript = null;
  const rawTurns = pick(d, "transcript", "turns", "messages");
  if (Array.isArray(rawTurns) && rawTurns.length > 0) {
    transcript = rawTurns
      .map((t) => {
        const who = pick(t, "role", "speaker", "from") || "unknown";
        const what = pick(t, "text", "content", "message", "transcript") || "";
        return `${who}: ${what}`;
      })
      .join("\n");
  } else if (typeof rawTurns === "string") {
    transcript = rawTurns;
  }

  // ── Timings ───────────────────────────────────────────────────────────────
  const startedAt = pick(d, "startedAt", "started_at", "createdAt", "created_at") || null;
  const endedAt = pick(d, "endedAt", "ended_at", "completedAt", "completed_at") || null;

  let duration = Number(pick(d, "duration", "durationSeconds", "duration_seconds")) || 0;
  if (!duration && startedAt && endedAt) {
    duration = (new Date(endedAt) - new Date(startedAt)) / 1000;
  }

  // ── Analysis ──────────────────────────────────────────────────────────────
  // Now top-level per the docs; the old API nested these under `analysis`.
  const analysis = d.analysis || null;
  const summary = pick(d, "summary") || pick(analysis, "summary") || null;
  const structuredData =
    pick(d, "structuredData", "structured_data") ||
    pick(analysis, "structuredData", "structured_data") ||
    null;
  const successEvaluationRaw =
    pick(d, "successEvaluation", "success_evaluation") ||
    pick(analysis, "successEvaluation", "success_evaluation");

  /*
   * Status enum is queued | in_progress | completed | failed. The rest of this
   * codebase branches on "ended", so completed/failed are mapped onto it —
   * a failed call has still finished, and treating it as in-flight would leave
   * it being polled forever.
   */
  const rawStatus = pick(d, "status") || null;
  const status = rawStatus === "completed" || rawStatus === "failed" ? "ended" : rawStatus;

  return {
    id: pick(d, "id", "callId", "call_id") || callId,
    status,
    endedReason: pick(d, "endReason", "end_reason", "endedReason", "ended_reason") || "customer ended call",
    startedAt,
    endedAt,
    transcript,
    recordingUrl: pick(d, "recordingUrl", "recording_url") || null,
    recordingPath: pick(d, "recordingKey", "recording_key", "recordingPath") || null,
    updatedAt: endedAt || startedAt || new Date(),
    duration,
    analysis: analysis || (summary || structuredData ? { summary, structuredData } : null),
    successEvaluation:
      successEvaluationRaw !== undefined && successEvaluationRaw !== null
        ? String(successEvaluationRaw)
        : null,
    summary,
    structuredData,
    // Reported by the API; useful for reconciling against your Bolcho invoice.
    cost: Number(pick(d, "cost")) || 0,
  };
}

module.exports = { initiateCall, getCallStatus, BOLCHO_BASE_URL };
