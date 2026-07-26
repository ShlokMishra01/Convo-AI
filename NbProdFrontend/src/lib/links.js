/**
 * External destinations.
 *
 * The voice assistant itself — its prompt, voice and phone number — is built on
 * the Bolcho AI platform. This CRM consumes it: a voice agent here is an
 * assistant ID plus a phone number ID from there, wrapped in a pipeline.
 *
 * Kept in one place so the domain is changed once, not hunted through the app.
 */
export const BOLCHO_APP_URL = "https://app.bolchoai.in/login"

/** Deep links, for when we can point at the exact screen someone needs. */
export const BOLCHO_LINKS = {
  login: BOLCHO_APP_URL,
  // These fall back to the login page, which redirects once authenticated.
  assistants: BOLCHO_APP_URL,
  phoneNumbers: BOLCHO_APP_URL,
  apiKeys: BOLCHO_APP_URL,
}
