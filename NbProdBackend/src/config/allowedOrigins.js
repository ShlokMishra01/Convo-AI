/*
 * Browser origins allowed to call the API (CORS).
 *
 * Driven by env so every deployment lists its OWN frontend rather than a
 * hardcoded set of vendor domains:
 *   FRONTEND_URL   — your app's origin, e.g. https://crm.example.com
 *   CORS_ORIGINS   — optional comma-separated list of additional origins
 *
 * In development, localhost origins are always allowed on top of any env values,
 * so a fresh clone works with no config. In production, ONLY the env-listed
 * origins are allowed — set FRONTEND_URL (and CORS_ORIGINS if you have more).
 */
const isProd = process.env.NODE_ENV === 'production';

const fromEnv = [
  process.env.FRONTEND_URL,
  ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : []),
]
  .map((o) => (o || '').trim())
  .filter(Boolean);

const devDefaults = [
  'http://localhost:3000',
  'http://localhost:3001',
  'http://acme.localhost:3000', // sample tenant subdomain for local multi-tenant testing
];

const allowedOrigins = isProd
  ? fromEnv
  : [...new Set([...devDefaults, ...fromEnv])];

module.exports = allowedOrigins;

