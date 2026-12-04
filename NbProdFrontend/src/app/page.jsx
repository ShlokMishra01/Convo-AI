import { redirect } from "next/navigation"
import HomeClient from "./HomeClient"
import { pageMeta, softwareAppSchema, faqSchema, JsonLd } from "@/lib/seo"
import { SHOW_MARKETING } from "@/lib/brand"

/*
 * Server wrapper. The page itself is interactive (industry switcher, animated
 * retry ladder) so it stays a client component — but metadata and JSON-LD can
 * only be emitted from a server component, so they live here.
 */
export const metadata = pageMeta({
  title: "Conversation-to-action agent",
  description:
    "Turn authorized business conversations into contact history, evidence-backed insights, and reviewable next actions.",
  path: "/",
  keywords: ["conversation intelligence", "meeting transcript analysis", "AI follow-up assistant"],
})

/* Answers to what people actually type into search, in Google's FAQ format. */
const FAQS = [
  {
    q: "What does Conversation Agent do?",
    a: "It processes authorized transcripts and recordings, organizes the interaction under a contact, and creates reviewable internal tasks and external action proposals.",
  },
  {
    q: "Can I use it without connecting a meeting platform?",
    a: "Yes. Paste a transcript or upload an authorized audio recording. Google Meet sync is optional; Zoom and provider-specific telephony adapters are not yet connected.",
  },
  {
    q: "Does the agent send messages automatically?",
    a: "No. It creates internal tasks and drafts. A person must approve an email or calendar proposal, then explicitly execute it.",
  },
  {
    q: "Where are recordings stored?",
    a: "Uploaded audio is stored privately outside public static paths and removed according to the configured retention period.",
  },
  {
    q: "Does it identify speakers?",
    a: "It uses participant identity supplied by a connected platform. Audio transcription currently records speech timestamps; it does not invent speaker labels when diarization is unavailable.",
  },
]

export default function Page() {
  // Self-hosted builds don't ship the marketing site — send "/" to the app.
  if (!SHOW_MARKETING) redirect("/login")

  return (
    <>
      <JsonLd data={softwareAppSchema([])} />
      <JsonLd data={faqSchema(FAQS)} />
      <HomeClient />
    </>
  )
}
