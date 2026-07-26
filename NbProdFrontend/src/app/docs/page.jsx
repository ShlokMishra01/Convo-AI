import { DocsHeader, H2, P, UL, Note, C, Table, NextUp, BolchoAI } from "@/components/docs/DocsKit"
import { BOLCHO_LINKS } from "@/lib/links"
import Link from "next/link"

export const metadata = {
  title: "Overview",
  description: "What Bolcho CRM does, how it pairs with Bolcho AI, and where to go next.",
}

export default function DocsOverviewPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Overview"
        title="What Bolcho CRM does"
        intro="Bolcho CRM works your leads over the phone. An AI voice agent calls each one, holds the conversation, and writes back what happened — so your team spends its day on the people worth calling back rather than on the dialling."
      />

      <H2 id="two-products">Two products, one job</H2>
      <P>
        Setting this up means touching two places, and it saves a lot of confusion
        to know which is which from the start.
      </P>
      <UL>
        <li>
          <strong className="text-foreground">Bolcho AI</strong> is where the
          assistant itself is built — what it says, how it sounds, and the phone
          number it calls from. That lives at{" "}
          <BolchoAI href={BOLCHO_LINKS.assistants}>app.bolchoai.in</BolchoAI>.
        </li>
        <li>
          <strong className="text-foreground">Bolcho CRM</strong> — this product —
          is where the operation runs: your leads, who gets called and when, what
          the call was worth, and what happens next.
        </li>
      </UL>
      <P>
        The two are joined by three values you copy across: an{" "}
        <C>Agent ID</C>, a <C>Phone number ID</C>, and an API key. Nothing else
        crosses over.
      </P>

      <Note tone="info" title="Telephony is billed by your provider">
        Your workspace brings its own calling key. Bolcho CRM meters the calls it{" "}
        <em>analyses</em> each month; the minutes themselves are billed where your
        key comes from.
      </Note>

      <H2 id="the-loop">The four-stage loop</H2>
      <P>
        Once it is set up, the product runs the same loop continuously. Everything
        in these docs is a detail of one of these four stages.
      </P>

      <Table
        head={["Stage", "What happens", "Where you control it"]}
        rows={[
          [
            "Leads arrive",
            "A lead is imported by CSV, added by hand, or pushed in from a connected source.",
            "Leads, Lead Sources",
          ],
          [
            "Agents call",
            "The lead is queued for its voice agent and called inside your calling window, retrying on a set ladder until it is reached or attempts run out.",
            "Voice Agents, Call settings",
          ],
          [
            "AI reads the call",
            "Each finished call is transcribed and scored against your outcomes, and the fields you asked for are filled in from what was said.",
            "Outcomes, Call logs",
          ],
          [
            "Workflows fire",
            "An outcome — or a stage change, or a schedule — sets off follow-up: WhatsApp, email, SMS, a booking, a field update.",
            "Workflows, Integrations",
          ],
        ]}
      />

      <P>
        Stages three and four are the reason this is not a dialler. A call that
        ends in <C>Site Visit Booked</C> does not just get a tick — it can send the
        confirmation, write the date onto the lead, and move it down the pipeline
        without anyone opening the record.
      </P>

      <H2 id="vocabulary">Words used throughout</H2>
      <Table
        head={["Term", "Meaning"]}
        rows={[
          ["Workspace", "Your company's account. It holds the leads, agents, settings and team."],
          ["Voice agent", "An assistant from Bolcho AI linked here, with a direction (inbound or outbound) and a business type."],
          ["Business type", "A preset that seeds a new voice agent with the lead fields and call outcomes its industry actually uses. Everything it creates stays editable."],
          ["Outcome", "The verdict on a call — Site Visit Booked, Not Interested, Call Back Later. Outcomes drive workflows."],
          ["Owner / Member", "Owners manage agents, keys and settings. Members work leads."],
          ["Do Not Call", "Numbers that are never dialled again, however they arrive."],
        ]}
      />

      <H2 id="where-next">Where to go next</H2>
      <P>
        If you are setting up for the first time, read these in order. Each one
        assumes the previous is done.
      </P>
      <UL>
        <li>
          <Link href="/docs/quickstart" className="font-medium text-foreground underline underline-offset-2">Quick start</Link>{" "}
          — sign-up to first call, end to end.
        </li>
        <li>
          <Link href="/docs/bolcho-ai" className="font-medium text-foreground underline underline-offset-2">Create an agent on Bolcho AI</Link>{" "}
          — building the assistant and finding its IDs.
        </li>
        <li>
          <Link href="/docs/api-key" className="font-medium text-foreground underline underline-offset-2">Your API key</Link>{" "}
          — without it, no calls are placed.
        </li>
        <li>
          <Link href="/docs/voice-agents" className="font-medium text-foreground underline underline-offset-2">Adding a voice agent</Link>{" "}
          and{" "}
          <Link href="/docs/business-labels" className="font-medium text-foreground underline underline-offset-2">customising labels &amp; fields</Link>.
        </li>
        <li>
          <Link href="/docs/call-settings" className="font-medium text-foreground underline underline-offset-2">Call settings &amp; retries</Link>{" "}
          — the calling window, attempt count and retry ladder.
        </li>
        <li>
          <Link href="/docs/importing" className="font-medium text-foreground underline underline-offset-2">Importing &amp; Do Not Call</Link>{" "}
          and{" "}
          <Link href="/docs/lead-sources" className="font-medium text-foreground underline underline-offset-2">lead sources</Link>.
        </li>
        <li>
          <Link href="/docs/workflows" className="font-medium text-foreground underline underline-offset-2">Workflows</Link>,{" "}
          <Link href="/docs/integrations" className="font-medium text-foreground underline underline-offset-2">WhatsApp, email &amp; SMS</Link>, and{" "}
          <Link href="/docs/calendar" className="font-medium text-foreground underline underline-offset-2">calendar &amp; bookings</Link>.
        </li>
        <li>
          <Link href="/docs/team" className="font-medium text-foreground underline underline-offset-2">Team &amp; roles</Link>{" "}
          and{" "}
          <Link href="/docs/plans" className="font-medium text-foreground underline underline-offset-2">plans &amp; limits</Link>.
        </li>
      </UL>

      <NextUp href="/docs/quickstart" label="Quick start" />
    </>
  )
}
