import { SITE_URL } from "@/lib/seo"

/**
 * Sitemap.
 *
 * Public, indexable routes only. Everything behind auth (/dashboard,
 * /super-admin, /partner) is deliberately absent — those pages are not
 * crawlable and listing them wastes crawl budget on redirects to /login.
 */
const DOCS = [
  "", "/quickstart", "/bolcho-ai", "/api-key", "/voice-agents", "/business-labels",
  "/outcomes", "/call-settings", "/lead-sources", "/importing", "/workflows",
  "/integrations", "/calendar", "/team", "/plans",
]

export default function sitemap() {
  const now = new Date()
  return [
    { url: SITE_URL, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/pricing`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/register`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/login`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
    ...DOCS.map((slug) => ({
      url: `${SITE_URL}/docs${slug}`,
      lastModified: now,
      changeFrequency: "monthly",
      // The overview is the docs hub; the rest are long-tail entry points.
      priority: slug === "" ? 0.8 : 0.7,
    })),
  ]
}
