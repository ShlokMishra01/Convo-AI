import "./globals.css"
import Providers from "./providers"
import { SITE_NAME, SITE_URL, CORE_TERMS, organizationSchema, JsonLd } from "@/lib/seo"
import { APP_TAGLINE } from "@/lib/brand"

// Neutral, brand-configurable title used across the app shell.
const SITE_TITLE = `${SITE_NAME} — ${APP_TAGLINE}`

/*
 * This file is a SERVER component on purpose.
 *
 * It used to be `"use client"` with a hardcoded `<title>Bolcho CRM</title>` in
 * the head, which meant Next's metadata API did nothing for the whole site: no
 * per-page titles, no canonical URLs, no Open Graph, no Twitter cards. All the
 * client-side providers now live in ./providers.jsx so this can stay a server
 * component and export real metadata.
 */
export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    // Child pages set their own title; this frames it.
    template: `%s — ${SITE_NAME}`,
  },
  description:
    "Import meeting transcripts and recordings, organize conversations into contact history, and review AI suggested follow-up tasks before they are acted on.",
  keywords: CORE_TERMS.join(", "),
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  alternates: { canonical: SITE_URL },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: SITE_TITLE,
    description: "Turn transcripts and recordings into organized contact history and reviewable next steps.",
    images: [{ url: "/icon.png", alt: SITE_NAME }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: "Turn transcripts and recordings into organized contact history and reviewable next steps.",
    images: ["/icon.png"],
  },
  category: "business",
}

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#ffffff",
}

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Site-wide organisation identity, for the knowledge panel. */}
        <JsonLd data={organizationSchema()} />
      </head>
      <body className="font-sans antialiased" suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
