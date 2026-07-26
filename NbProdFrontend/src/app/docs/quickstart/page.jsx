import { DocsHeader, H2, P, UL, Steps, Step, Note, C, Table, NextUp, BolchoAI } from "@/components/docs/DocsKit"
import { BOLCHO_LINKS } from "@/lib/links"
import Link from "next/link"

export const metadata = {
  title: "Quick start",
  description: "From signing up to your first AI call, in seven steps.",
}

export default function QuickstartPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Getting started"
        title="Quick start"
        intro="Seven steps from a new workspace to your first live call. Budget about half an hour, most of it spent writing the assistant's script on Bolcho AI."
      />

      <Note tone="tip" title="The dashboard tracks this for you">
        After you sign in, a <strong className="text-foreground">Finish setting up</strong>{" "}
        checklist sits at the top of the dashboard. It marks off three required
        steps — API key, voice agent, first leads — and disappears once they are
        done. Two optional steps, connecting a lead source and inviting your team,
        never block you.
      </Note>

      <H2 id="steps">The path</H2>
      <Steps>
        <Step n="1" title="Create your workspace">
          <p>
            Sign up from{" "}
            <Link href="/register" className="font-medium text-foreground underline underline-offset-2">Start free</Link>.
            The account you create is the workspace{" "}
            <strong className="text-foreground">owner</strong> — only an owner can
            add voice agents, set the API key and change call settings. Colleagues
            you invite later join as members and work leads.
          </p>
        </Step>

        <Step n="2" title="Get your API key from Bolcho AI">
          <p>
            Sign in to{" "}
            <BolchoAI href={BOLCHO_LINKS.apiKeys}>Bolcho AI</BolchoAI> and copy an
            API key from your account there. Back here, go to{" "}
            <C>Account → API Key</C>, paste it, and save.
          </p>
          <p>
            Do this before anything else. Without a valid key your agents are
            configured but silent — no outbound call is placed.{" "}
            <Link href="/docs/api-key" className="font-medium text-foreground underline underline-offset-2">Full detail on the key</Link>.
          </p>
        </Step>

        <Step n="3" title="Build the assistant on Bolcho AI">
          <p>
            An assistant is the thing that actually talks: its prompt, its voice,
            and the phone number attached to it. All of that is authored on{" "}
            <BolchoAI href={BOLCHO_LINKS.assistants}>Bolcho AI</BolchoAI>, not
            here. Write the script, pick the voice, attach a number, and note down
            two values it gives you — the{" "}
            <strong className="text-foreground">Agent ID</strong> and the{" "}
            <strong className="text-foreground">Phone number ID</strong>.
          </p>
          <p>
            <Link href="/docs/bolcho-ai" className="font-medium text-foreground underline underline-offset-2">Step-by-step, including where those IDs appear</Link>.
          </p>
        </Step>

        <Step n="4" title="Link it here as a voice agent">
          <p>
            Open <C>Voice Agents</C> and click{" "}
            <strong className="text-foreground">New agent</strong>. The dialog asks
            for six things:
          </p>
        </Step>
      </Steps>

      <Table
        head={["Field", "What to enter"]}
        rows={[
          ["Agent name", "How your team refers to it, e.g. “Demo booking”."],
          ["Business type", "The industry preset that seeds this agent's lead fields and call outcomes."],
          ["Direction", "Inbound answers incoming calls; outbound calls your leads."],
          ["Assistant name", "The assistant's name exactly as it is on Bolcho AI."],
          ["Agent ID", "Copied from your assistant on Bolcho AI."],
          ["Phone number ID", "The number attached to that assistant on Bolcho AI."],
        ]}
      />

      <P>
        All six are required — the dialog will not save a partial agent.{" "}
        <strong className="text-foreground">Business type</strong> is the one worth
        pausing on: choose <C>Real Estate</C> and the agent starts with fields like
        Budget, Property Type and Site Visit Date, and outcomes like{" "}
        <C>Site Visit Booked</C> and <C>Budget Mismatch</C>. There are eight presets
        — Real Estate, Education &amp; Coaching, Healthcare &amp; Clinics,
        Insurance, Loans &amp; Financial Services, Automotive, E-commerce &amp; D2C,
        and General Sales. A preset is only a starting point; every field and
        outcome it creates stays editable afterwards.
      </P>

      <Steps>
        <Step n="5" title="Add your first leads">
          <p>
            Go to <C>Leads</C> and either import a CSV or add one lead by hand. A
            phone number is the only required field. Assign each lead to the voice
            agent that should call it.
          </p>
          <p>
            Start with a handful you are happy to have called — including your own
            number — rather than the whole list. Once the loop is working, connect a
            lead source so leads arrive on their own.
          </p>
        </Step>

        <Step n="6" title="Confirm the calling window">
          <p>
            Open <C>Configurations</C> and check the{" "}
            <strong className="text-foreground">Calling window</strong>. Active
            hours default to <C>09:00</C>–<C>18:00</C> in your workspace timezone,
            and calls are only placed inside them — outside, leads wait in the
            queue. This is the single most common reason a first test appears to do
            nothing.
          </p>
          <p>
            While you are here, glance at{" "}
            <strong className="text-foreground">New lead added</strong> (default:
            call immediately),{" "}
            <strong className="text-foreground">Call attempts</strong> (default: 6),
            and{" "}
            <strong className="text-foreground">Concurrent calls</strong> (default:
            1). If New lead added is set to{" "}
            <C>Don&apos;t do anything</C>, nothing is dialled automatically at all.
          </p>
        </Step>

        <Step n="7" title="Watch it call">
          <p>
            With a key saved, an agent linked, leads loaded and the clock inside
            your window, the first attempt goes out. Follow it in{" "}
            <C>Call Logs</C>: you will see the call appear, then — once it ends —
            the transcript, the outcome the AI settled on, and any fields it filled
            in from the conversation.
          </p>
          <p>
            If the lead does not answer, the retry ladder takes over: after 5
            minutes, after 3 hours, next day, the following day, then every 3 days,
            up to your attempt limit.
          </p>
        </Step>
      </Steps>

      <Note tone="warning" title="Nothing is happening?">
        Work down in this order — it is almost always one of these.
        <UL>
          <li>No API key saved, or the saved key is invalid.</li>
          <li>The current time is outside your active hours.</li>
          <li><C>New lead added</C> is set to <C>Don&apos;t do anything</C>.</li>
          <li>Weekend or holiday, with <C>Call on weekends &amp; holidays</C> off.</li>
          <li>The lead has no voice agent assigned, or its agent is inbound.</li>
          <li>The number is on the Do Not Call list.</li>
        </UL>
      </Note>

      <H2 id="after">Once the first call lands</H2>
      <P>
        The setup work that pays off next is teaching the agent your vocabulary and
        acting on results automatically:{" "}
        <Link href="/docs/outcomes" className="font-medium text-foreground underline underline-offset-2">tighten your outcomes</Link>,
        then{" "}
        <Link href="/docs/workflows" className="font-medium text-foreground underline underline-offset-2">build a workflow</Link>{" "}
        so a booked call sends its own confirmation.
      </P>

      <NextUp href="/docs/bolcho-ai" label="Create an agent on Bolcho AI" />
    </>
  )
}
