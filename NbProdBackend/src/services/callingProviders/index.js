/**
 * Calling Provider Resolver
 *
 * Reads CALL_PROVIDER env variable and returns the correct provider implementation.
 * Supported values: "vapi", "bolcho" (legacy opt-in only)
 *
 * Usage:
 *   const { getProvider } = require("./callingProviders");
 *   const provider = getProvider();
 *   const response = await provider.initiateCall(...);
 *   const callStats = await provider.getCallStatus(...);
 */

const PROVIDER = (process.env.CALL_PROVIDER || "vapi").toLowerCase().trim();

let _cached = null;

function getProvider() {
  if (_cached) return _cached;

  switch (PROVIDER) {
    case "vapi":
      _cached = require("./vapiProvider");
      console.log("[CallingProvider] Using VAPI provider");
      break;
    case "bolcho":
      _cached = require("./bolchoProvider");
      console.log("[CallingProvider] Using legacy Bolcho provider (explicit opt-in)");
      break;
    default:
      throw new Error(`Unsupported CALL_PROVIDER: ${PROVIDER}`);
  }

  return _cached;
}

/**
 * Returns the active provider name (for logging / debugging).
 */
function getProviderName() {
  return PROVIDER;
}

module.exports = { getProvider, getProviderName };
