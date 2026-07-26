/**
 * Calling Provider Resolver
 *
 * Reads CALL_PROVIDER env variable and returns the correct provider implementation.
 * Supported values: "vapi", "bolcho" (default: "bolcho")
 *
 * Usage:
 *   const { getProvider } = require("./callingProviders");
 *   const provider = getProvider();
 *   const response = await provider.initiateCall(...);
 *   const callStats = await provider.getCallStatus(...);
 */

const PROVIDER = (process.env.CALL_PROVIDER || "bolcho").toLowerCase().trim();

let _cached = null;

function getProvider() {
  if (_cached) return _cached;

  switch (PROVIDER) {
    case "vapi":
      _cached = require("./vapiProvider");
      console.log("[CallingProvider] Using VAPI provider");
      break;
    case "bolcho":
    default:
      _cached = require("./bolchoProvider");
      console.log("[CallingProvider] Using Bolcho provider");
      break;
  }

  return _cached;
}

/**
 * Returns the active provider name (for logging / debugging).
 */
function getProviderName() {
  return PROVIDER === "vapi" ? "vapi" : "bolcho";
}

module.exports = { getProvider, getProviderName };
