/*
 * Configurable branding for the app shell.
 *
 * All values come from NEXT_PUBLIC_* env vars so a self-hoster can rename the
 * product without touching code. The DEFAULTS are deliberately neutral — the
 * open-source build ships as a generic "Voice CRM", not anyone's brand.
 *
 * NEXT_PUBLIC_* is inlined at build time, so set these before `npm run build`
 * (or as Docker build args) for a production image.
 */

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Conversation Agent";

export const APP_TAGLINE =
  process.env.NEXT_PUBLIC_APP_TAGLINE || "Turn conversations into clear next steps";

// Footer line ("Powered by …"). Empty by default so the OSS build claims nothing.
export const APP_FOOTER = process.env.NEXT_PUBLIC_APP_FOOTER || "";

/*
 * The marketing landing page at "/" is for a hosted commercial site only.
 * Off by default, so a self-hosted instance sends "/" straight to the app
 * (sign-in) the way self-hosted software normally does. Set
 * NEXT_PUBLIC_MARKETING_SITE=true to show it.
 */
export const SHOW_MARKETING = process.env.NEXT_PUBLIC_MARKETING_SITE === "true";
