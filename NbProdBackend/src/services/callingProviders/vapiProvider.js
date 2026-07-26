/**
 * VAPI Calling Provider
 *
 * Implements initiateCall() and getCallStatus() using the VAPI SDK.
 * Token is global (process.env.VOLA_TOKEN).
 */

const { VapiClient } = require("@vapi-ai/server-sdk");

/**
 * Get a VAPI client instance. Uses the global VOLA_TOKEN.
 */
function getClient() {
  const token = process.env.VOLA_TOKEN;
  if (!token) {
    throw new Error("VOLA_TOKEN environment variable is not set");
  }
  return new VapiClient({ token });
}

/**
 * Initiate an outbound call via VAPI.
 *
 * @param {Object} params
 * @param {String} params.formattedPhoneNumber - E.164 phone number
 * @param {String} params.assistantId - VAPI assistant ID
 * @param {String} params.phoneNumberId - VAPI phone number ID
 * @param {Object} params.variableValues - Call variable values (mapped to VAPI's variableValues)
 * @param {Object} params.agency - Agency document (not used for auth in VAPI, but kept for interface parity)
 * @returns {Object} Normalized response { id, createdAt, updatedAt, status, endedReason }
 */
async function initiateCall({ formattedPhoneNumber, assistantId, phoneNumberId, variableValues, agency }) {
  const client = getClient();

  const response = await client.calls.create({
    assistantId: assistantId,
    phoneNumberId: phoneNumberId,
    customer: {
      number: formattedPhoneNumber,
    },
    // VAPI supports assistantOverrides.variableValues for passing variables
    ...(variableValues && Object.keys(variableValues).length > 0
      ? {
          assistantOverrides: {
            variableValues: variableValues,
          },
        }
      : {}),
  });

  console.log("VAPI initiateCall response:", response);

  // Normalize to internal shape (VAPI SDK returns these fields natively)
  return {
    id: response.id,
    createdAt: response.createdAt,
    updatedAt: response.updatedAt,
    status: response.status,
    endedReason: response.endedReason || "initiated",
  };
}

/**
 * Get call status from VAPI and normalize to internal callStats shape.
 *
 * @param {String} callId - The VAPI call ID
 * @param {Object} agency - Agency document (not used for VAPI auth, kept for interface parity)
 * @returns {Object} Normalized callStats object compatible with callAnalysis()
 */
async function getCallStatus(callId, agency) {
  const client = getClient();
  const vapiData = await client.calls.get(callId);
  console.log("VAPI data: ", vapiData);

  // --- Transcript normalization ---
  // VAPI returns transcript as a string or array of messages
  let transcript = null;
  if (typeof vapiData.transcript === "string") {
    transcript = vapiData.transcript;
  } else if (Array.isArray(vapiData.messages)) {
    // VAPI sometimes uses messages array instead of transcript
    transcript = vapiData.messages
      .filter((m) => m.role && m.message)
      .map((m) => `${m.role}: ${m.message}`)
      .join("\n");
  } else if (vapiData.artifact?.transcript) {
    transcript = vapiData.artifact.transcript;
  }

  // --- Duration calculation ---
  let duration = 0;
  if (vapiData.startedAt && vapiData.endedAt) {
    duration =
      (new Date(vapiData.endedAt) - new Date(vapiData.startedAt)) / 1000;
  }

  // --- Analysis fields ---
  // VAPI returns analysis directly on the call object or under artifact
  const analysis = vapiData.analysis || vapiData.artifact?.analysis || null;
  const successEvaluation =
    analysis?.successEvaluation ||
    vapiData.artifact?.successEvaluation ||
    null;
  const summary =
    analysis?.summary ||
    vapiData.artifact?.summary ||
    vapiData.summary ||
    null;
  const structuredData =
    analysis?.structuredData ||
    vapiData.artifact?.structuredData ||
    null;

  // --- Normalized callStats ---
  return {
    id: vapiData.id || null,
    status: vapiData.status || null,
    endedReason: vapiData.endedReason || "customer ended call",
    startedAt: vapiData.startedAt || null,
    endedAt: vapiData.endedAt || null,
    transcript: transcript,
    recordingUrl: vapiData.recordingUrl || vapiData.artifact?.recordingUrl || null,
    recordingPath: null, // VAPI doesn't have a separate recording key
    updatedAt: vapiData.updatedAt || vapiData.endedAt || new Date(),
    duration: duration,
    analysis: analysis,
    successEvaluation: successEvaluation,
    summary: summary,
    structuredData: structuredData,
  };
}

module.exports = { initiateCall, getCallStatus };
