/**
 * Normalize phone number for comparison
 * Removes spaces, dashes, parentheses, dots
 * Standardizes country code format
 * 
 * @param {string} phone - Raw phone number
 * @returns {string} - Normalized phone number
 */
function normalizePhone(phone) {
  if (!phone || typeof phone !== "string") {
    return "";
  }

  // Remove all non-digit characters except +
  let normalized = phone.replace(/[^\d+]/g, "");

  // Handle common formats
  // Remove leading zeros (e.g., 08816802531 -> 8816802531)
  if (normalized.startsWith("0") && !normalized.startsWith("+")) {
    normalized = normalized.substring(1);
  }

  // Handle Indian numbers without country code
  // If it's 10 digits and doesn't start with +, assume it's Indian
  if (normalized.length === 10 && !normalized.startsWith("+")) {
    normalized = "+91" + normalized;
  }

  // Handle US numbers without country code
  // If it's 10 digits and doesn't start with +, and user context suggests US
  // For now, we'll keep it as is if it doesn't have country code
  // The system will handle this based on user's locale

  // Ensure + is at the start if we have a country code
  if (normalized.length > 10 && !normalized.startsWith("+")) {
    // If it starts with country code digits (like 91 or 1), add +
    if (normalized.startsWith("91") && normalized.length === 12) {
      normalized = "+" + normalized;
    } else if (normalized.startsWith("1") && normalized.length === 11) {
      normalized = "+" + normalized;
    }
  }

  return normalized;
}

/**
 * Compare two phone numbers (normalized)
 * 
 * @param {string} phone1 - First phone number
 * @param {string} phone2 - Second phone number
 * @returns {boolean} - True if phones match (after normalization)
 */
function comparePhones(phone1, phone2) {
  const normalized1 = normalizePhone(phone1);
  const normalized2 = normalizePhone(phone2);
  return normalized1 === normalized2 && normalized1 !== "";
}

module.exports = {
  normalizePhone,
  comparePhones,
};
