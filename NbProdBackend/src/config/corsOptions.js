// backend/src/config/corsOptions.js
const allowedOrigins = require("./allowedOrigins");
const Agency = require("../models/agencyModel.js");

// localhost and .test origins are allowed only outside production.
const isDevelopment = process.env.NODE_ENV !== "production";

// Cache for agency domains to reduce database queries
let agencyDomainsCache = null;
let cacheTimestamp = null;
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

// Function to normalize domain (remove protocol, www, port, etc.)
const normalizeDomain = (domain) => {
  if (!domain) return null;
  return domain
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(':')[0] // Remove port
    .toLowerCase()
    .trim();
};

// Function to get all active agency domains from database
const getAgencyDomains = async () => {
  try {
    const now = Date.now();
    // Return cached data if still valid
    if (agencyDomainsCache && cacheTimestamp && (now - cacheTimestamp) < CACHE_TTL) {
      return agencyDomainsCache;
    }

    // Fetch active agency domains from database
    const agencies = await Agency.find({
      status: "active",
      "domains.isActive": true,
    }).select("domains").lean();

    // Extract all active domains
    const domains = new Set();
    agencies.forEach(agency => {
      agency.domains?.forEach(domainObj => {
        if (domainObj.isActive) {
          const normalized = normalizeDomain(domainObj.domain);
          if (normalized) {
            domains.add(normalized);
          }
        }
      });
    });

    // Convert to array and cache
    agencyDomainsCache = Array.from(domains);
    cacheTimestamp = now;
    return agencyDomainsCache;
  } catch (error) {
    console.error("Error fetching agency domains for CORS:", error);
    // Return cached data if available, even if expired
    return agencyDomainsCache || [];
  }
};

// Function to invalidate cache (call this when agencies are created/updated/deleted)
const invalidateAgencyDomainsCache = () => {
  agencyDomainsCache = null;
  cacheTimestamp = null;
};

const corsOptions = {
  origin: async (origin, callback) => {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) {
      return callback(null, true);
    }

    // Check if origin is in allowed list
    if (allowedOrigins.indexOf(origin) !== -1) {
      return callback(null, true);
    }

    /*
     * These checks used `origin.includes(...)`, which matches the needle
     * ANYWHERE in the string — so `https://x.bolcho.ai.attacker.com` and
     * `https://evil-localhost.example.com` both passed. Combined with
     * `credentials: true` that is a cross-origin credential path.
     *
     * We now parse the origin and compare against the hostname: an exact match
     * on the apex, or a true subdomain (suffixed with a leading dot). Anything
     * that is not a parseable URL is rejected outright.
     */
    let hostname;
    try {
      hostname = new URL(origin).hostname.toLowerCase();
    } catch {
      return callback(new Error("Not Allowed by CORS"));
    }

    const hostMatches = (base) => hostname === base || hostname.endsWith(`.${base}`);

    // Development hosts
    if (isDevelopment && (hostMatches('localhost') || hostname === '127.0.0.1')) {
      return callback(null, true);
    }

    // Test domains, development only
    if (isDevelopment && hostname.endsWith('.test')) {
      return callback(null, true);
    }

    // First-party platform domains
    if (hostMatches('neobound.ai') || hostMatches('bolcho.ai')) {
      return callback(null, true);
    }

    // Check if origin matches any active agency domain
    try {
      const normalizedOrigin = normalizeDomain(origin);
      if (normalizedOrigin) {
        const agencyDomains = await getAgencyDomains();
        
        // Check if normalized origin matches any agency domain
        if (agencyDomains.includes(normalizedOrigin)) {
          return callback(null, true);
        }

        // Also check if origin matches with protocol (http/https)
        // This handles cases where origin is "http://acme.com" but domain is stored as "acme.com"
        const originWithoutProtocol = normalizedOrigin;
        if (agencyDomains.some(domain => {
          // Check exact match
          if (domain === originWithoutProtocol) return true;
          // Check if origin is a subdomain of agency domain (e.g., www.acme.com matches acme.com)
          if (originWithoutProtocol.endsWith('.' + domain)) return true;
          return false;
        })) {
          return callback(null, true);
        }
      }
    } catch (error) {
      console.error("Error checking agency domain for CORS:", error);
      // On error, deny access for safety
    }

    callback(new Error("Not Allowed by CORS"));
  },
  methods: "GET,HEAD,PUT,PATCH,POST,DELETE", // Allow these methods
  credentials: true,
  optionsSuccessStatus: 200,
};

module.exports = corsOptions;
module.exports.invalidateAgencyDomainsCache = invalidateAgencyDomainsCache;
