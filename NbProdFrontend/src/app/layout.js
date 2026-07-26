import { Inter } from "next/font/google"
import "./globals.css"
import Providers from "./providers"
import { SITE_NAME, SITE_URL, CORE_TERMS, organizationSchema, JsonLd } from "@/lib/seo"
import { APP_TAGLINE } from "@/lib/brand"

// Neutral, brand-configurable title used across the app shell.
const SITE_TITLE = `${SITE_NAME} — ${APP_TAGLINE}`

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["300", "400", "500", "600", "700", "800"],
  display: "swap",
})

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
    "A CRM built for AI voice agents. Leads arrive, your agents call them, outcomes come back automatically — with workflows, industry templates and WhatsApp, email and SMS follow-up.",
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
    description: "Run AI voice agents on your own pipeline. Bring your own calling key.",
    images: [{ url: "/bolcho-crm.png", width: 540, height: 196, alt: SITE_NAME }],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: "Run AI voice agents on your own pipeline. Bring your own calling key.",
    images: ["/bolcho-crm.png"],
  },
  icons: { icon: "/favicon.ico" },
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
      <body className={`${inter.variable} font-sans antialiased`} suppressHydrationWarning>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
