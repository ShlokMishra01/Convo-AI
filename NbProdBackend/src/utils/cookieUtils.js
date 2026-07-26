/**
 * Generate a cookie name from a domain
 * Replaces dots with underscores and removes protocol
 * @param {string} domain - The domain (e.g., "agency.bolcho.ai" or "https://edquest.cloud")
 * @returns {string} - Cookie name (e.g., "jwt_agency_bolcho_ai" or "jwt_edquest_cloud")
 */
const generateCookieName = (domain) => {
  if (!domain) {
    return 'jwt'; // Default fallback
  }

  // Remove protocol if present
  let cleanDomain = domain.replace(/^https?:\/\//, '');
  
  // Remove trailing slash
  cleanDomain = cleanDomain.replace(/\/$/, '');
  
  // Remove port if present
  cleanDomain = cleanDomain.split(':')[0];
  
  // Replace dots with underscores
  const cookieName = cleanDomain.replace(/\./g, '_');
  
  // Return with jwt prefix
  return `jwt_${cookieName}`;
};

/**
 * Extract domain from request
 * Checks Origin header, Referer header, or request body
 * @param {object} req - Express request object
 * @returns {string|null} - Domain or null
 */
const getDomainFromRequest = (req) => {
  // Priority 1: Check request body (explicitly sent by frontend)
  if (req.body?.domain) {
    return req.body.domain;
  }

  // Priority 2: Check Origin header
  if (req.headers.origin) {
    try {
      const url = new URL(req.headers.origin);
      return url.hostname;
    } catch (e) {
      // Invalid URL, continue
    }
  }

  // Priority 3: Check Referer header
  if (req.headers.referer) {
    try {
      const url = new URL(req.headers.referer);
      return url.hostname;
    } catch (e) {
      // Invalid URL, continue
    }
  }

  return null;
};

module.exports = {
  generateCookieName,
  getDomainFromRequest,
};

