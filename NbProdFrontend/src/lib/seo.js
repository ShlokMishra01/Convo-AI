/**
 * SEO configuration.
 *
 * `NEXT_PUBLIC_SITE_URL` must be set in production — canonical URLs, Open Graph
 * images and the sitemap are all absolute, and a wrong origin here silently
 * points search engines at the wrong host.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")

// Product name — configurable so the open-source build isn't hardwired to a brand.
export const SITE_NAME = process.env.NEXT_PUBLIC_APP_NAME || "Voice CRM"

/**
 * The phrases this product should actually be found for. Kept here rather than
 * scattered through pages so the vocabulary stays consistent — and so it is
 * obvious what we are claiming to be.
 */
export const CORE_TERMS = [
  "voice AI CRM",
  "AI calling CRM",
  "free CRM for sales teams",
  "AI voice agent CRM",
  "outbound calling software",
  "lead management for voice agents",
  "AI cold calling software",
  "CRM with AI phone calls",
]

/** Build a page's metadata with canonical URL and social cards filled in. */
export function pageMeta({ title, description, path = "/", keywords = [], noIndex = false }) {
  const url = `${SITE_URL}${path}`
  return {
    title,
    description,
    keywords: [...CORE_TERMS, ...keywords].join(", "),
    alternates: { canonical: url },
    robots: noIndex
      ? { index: false, follow: false }
      : { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      url,
      title,
      description,
      images: [{ url: `${SITE_URL}/bolcho-crm.png`, width: 540, height: 196, alt: SITE_NAME }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${SITE_URL}/bolcho-crm.png`],
    },
  }
}

/**
 * Structured data. Google uses these to build rich results — the pricing table
 * and the FAQ accordion in search listings both come from here.
 */
export const softwareAppSchema = (plans = []) => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: SITE_NAME,
  applicationCategory: "BusinessApplication",
  applicationSubCategory: "CRM",
  operatingSystem: "Web",
  url: SITE_URL,
  description:
    "A CRM built for teams running AI voice agents. Leads arrive, agents call them, outcomes come back — with workflows, industry templates and WhatsApp, email and SMS follow-up.",
  offers: plans.map((p) => ({
    "@type": "Offer",
    name: p.name,
    price: String(p.priceUsd),
    priceCurrency: "USD",
    category: p.priceUsd === 0 ? "Free" : "Subscription",
    url: `${SITE_URL}/pricing`,
  })),
  featureList: [
    "AI voice agents for inbound and outbound calls",
    "Automatic call analysis and outcome detection",
    "Industry-specific lead fields and outcomes",
    "Webhook, Meta Lead Ads and HubSpot lead sources",
    "WhatsApp, email and SMS follow-up workflows",
    "Do Not Call list and calling window controls",
  ],
})

export const organizationSchema = () => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Bolcho",
  url: SITE_URL,
  logo: `${SITE_URL}/bolcho-crm.png`,
  sameAs: ["https://app.bolchoai.in"],
})

export const faqSchema = (faqs) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({
    "@type": "Question",
    name: f.q,
    acceptedAnswer: { "@type": "Answer", text: f.a },
  })),
})

export const breadcrumbSchema = (items) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((it, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: it.name,
    item: `${SITE_URL}${it.path}`,
  })),
})

/** Renders a JSON-LD block. Next injects this into the document as-is. */
export function JsonLd({ data }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  )
}
