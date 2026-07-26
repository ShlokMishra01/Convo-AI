import PricingClient from "./PricingClient"
import { pageMeta, softwareAppSchema, faqSchema, breadcrumbSchema, JsonLd } from "@/lib/seo"
import { listPlansForSeo } from "@/lib/planData"

export const metadata = pageMeta({
  title: "Pricing — free plan, then $29",
  description:
    "Bolcho CRM pricing. Start free with 1 voice agent, 1,000 leads and 250 analysed calls a month. Paid plans from $29. Priced on calls analysed, not seats — telephony is billed by your own calling provider.",
  path: "/pricing",
  keywords: ["free CRM pricing", "voice AI CRM pricing", "AI calling software cost"],
})

const FAQS = [
  {
    q: "How much does Bolcho CRM cost?",
    a: "There is a permanently free plan. Paid plans are Starter at $29 a month, Growth at $99 a month and Enterprise at $499 a month. Every plan includes all integrations.",
  },
  {
    q: "What counts as a call analysed?",
    a: "A call counts once it is answered and analysed by the AI. Unanswered attempts and retries do not count against your monthly allowance.",
  },
  {
    q: "Is telephony included in the price?",
    a: "No, and that is deliberate. You bring your own calling API key, so your calling provider bills you for minutes directly at their rate. Bolcho CRM never marks up telephony.",
  },
  {
    q: "What happens if I reach a limit?",
    a: "New records are refused with a clear message and an upgrade prompt. Leads already queued for calling stay queued and resume automatically next month or as soon as you upgrade — nothing is lost.",
  },
]

export default function Page() {
  return (
    <>
      <JsonLd data={softwareAppSchema(listPlansForSeo())} />
      <JsonLd data={faqSchema(FAQS)} />
      <JsonLd data={breadcrumbSchema([{ name: "Home", path: "/" }, { name: "Pricing", path: "/pricing" }])} />
      <PricingClient />
    </>
  )
}
