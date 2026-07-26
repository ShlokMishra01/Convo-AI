import { redirect } from "next/navigation"
import HomeClient from "./HomeClient"
import { pageMeta, softwareAppSchema, faqSchema, JsonLd } from "@/lib/seo"
import { listPlansForSeo } from "@/lib/planData"
import { SHOW_MARKETING } from "@/lib/brand"

/*
 * Server wrapper. The page itself is interactive (industry switcher, animated
 * retry ladder) so it stays a client component — but metadata and JSON-LD can
 * only be emitted from a server component, so they live here.
 */
export const metadata = pageMeta({
  title: "Free CRM for AI voice agents",
  description:
    "Bolcho CRM is a free CRM built for AI voice agents. Leads arrive from webhooks, Meta Lead Ads or HubSpot; your agents call them; outcomes, transcripts and follow-up workflows happen automatically. Bring your own calling key.",
  path: "/",
  keywords: ["free voice AI CRM", "AI calling software India", "voice agent lead management"],
})

/* Answers to what people actually type into search, in Google's FAQ format. */
const FAQS = [
  {
    q: "Is Bolcho CRM really free?",
    a: "Yes. The Free plan includes one voice agent, 1,000 leads, 250 analysed calls a month and every integration, with no credit card required. You bring your own calling API key, so your calling provider bills you for telephony directly.",
  },
  {
    q: "What is a voice AI CRM?",
    a: "A voice AI CRM is a customer relationship manager built around AI agents that place and answer phone calls. Instead of a human working a list, an AI voice agent calls each lead, and the CRM records the outcome, transcript and structured data from every conversation.",
  },
  {
    q: "Do I need my own AI calling provider?",
    a: "Yes. You build the assistant — its prompt, voice and phone number — on the Bolcho AI platform, then link it to Bolcho CRM using its Agent ID and Phone number ID. Telephony is billed by your provider, never marked up by us.",
  },
  {
    q: "Which lead sources can connect to Bolcho CRM?",
    a: "Custom webhooks with optional HMAC signing, Meta (Facebook) Lead Ads, HubSpot with two-way sync, Zoho, and CSV import.",
  },
  {
    q: "Can it send WhatsApp or email follow-ups after a call?",
    a: "Yes. Workflows trigger on a call outcome or stage change and can send WhatsApp via AiSensy, Gupshup, Interakt, Wati, 360dialog or Twilio; email via Mailchimp, SendGrid, Resend, Postmark, Mailgun or MailerLite; SMS via Twilio, MessageBird, Vonage or Plivo; or book a Google Calendar event.",
  },
]

export default function Page() {
  // Self-hosted builds don't ship the marketing site — send "/" to the app.
  if (!SHOW_MARKETING) redirect("/login")

  return (
    <>
      <JsonLd data={softwareAppSchema(listPlansForSeo())} />
      <JsonLd data={faqSchema(FAQS)} />
      <HomeClient />
    </>
  )
}
