import { SITE_URL } from "@/lib/seo"

/**
 * robots.txt
 *
 * Authenticated areas are disallowed: they redirect to /login, so crawling them
 * produces nothing but duplicate login pages and burns crawl budget.
 */
export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/dashboard", "/super-admin", "/partner", "/api/"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
