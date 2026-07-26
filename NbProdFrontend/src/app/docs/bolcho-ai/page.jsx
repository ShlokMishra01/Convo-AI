import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, C, Table, NextUp, BolchoAI } from "@/components/docs/DocsKit"
import { BOLCHO_LINKS } from "@/lib/links"
import Link from "next/link"

export const metadata = {
  title: "Create an agent on Bolcho AI",
  description: "Build the assistant that talks to your leads, and find the two IDs this CRM needs.",
}

export default function BolchoAiPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Getting started"
        title="Create an agent on Bolcho AI"
        intro="The voice on the call is built on Bolcho AI, not here. This page covers what to build there, and exactly which two values to bring back."
      />

      <H2 id="what-is-an-assistant">What an assistant is</H2>
      <P>
        An <strong className="text-foreground">assistant</strong> is the speaking
        half of the product. It holds the script it follows, the voice it speaks
        in, the languages it handles, and the phone number it calls from or
        answers on. It knows how to have one conversation well. It knows nothing
        about your leads, your pipeline or your follow-ups.
      </P>
      <P>
        A <strong className="text-foreground">voice agent</strong> in this CRM is
        that assistant put to work: pointed at a set of leads, given a business
        type, a calling schedule, a set of outcomes and a stack of workflows. One
        assistant, one voice agent — you link them one to one.
      </P>

      <H2 id="division">Who owns what</H2>
      <P>
        When something needs changing, this table tells you which product to open.
      </P>
      <Table
        head={["This lives on Bolcho AI", "This lives in Bolcho CRM"]}
        rows={[
          ["The prompt — what the assistant says and asks", "Which leads it calls, and in what order"],
          ["The voice and language", "The calling window, attempt count and retry ladder"],
          ["The phone number attached to the assistant", "Lead fields, and which of them the call should fill in"],
          ["Your API key", "Call outcomes and what each one means"],
          ["Call model behaviour and latency settings", "Transcripts, outcomes, pipeline and reporting"],
          ["—", "Workflows: WhatsApp, email, SMS, bookings, field updates"],
        ]}
      />
      <P>
        A practical consequence: if the agent is asking the wrong question, fix the
        prompt on Bolcho AI. If the right answer is being captured but nothing
        happens afterwards, fix the outcome or the workflow here.
      </P>

      <H2 id="build">Build the assistant</H2>
      <Steps>
        <Step n="1" title="Sign in to Bolcho AI">
          <p>
            Go to{" "}
            <BolchoAI href={BOLCHO_LINKS.login}>app.bolchoai.in/login</BolchoAI>{" "}
            and sign in. This is a separate product with its own sign-in — your
            Bolcho CRM password does not necessarily apply.
          </p>
        </Step>

        <Step n="2" title="Create an assistant and write its prompt">
          <p>
            Give it a clear name — you will type that same name into this CRM
            later, so keep it recognisable, e.g. “Booking assistant”.
          </p>
          <p>
            Write the prompt around one job. An assistant that books site visits
            should open, qualify, offer slots and confirm. Assistants that try to
            do four unrelated jobs at once tend to do all four badly, and their
            outcomes are harder to act on here.
          </p>
        </Step>

        <Step n="3" title="Pick a voice and language">
          <p>
            Test it out loud before you go further. The voice is the product as far
            as the person answering is concerned, and it is far cheaper to change
            now than after a thousand calls.
          </p>
        </Step>

        <Step n="4" title="Attach a phone number">
          <p>
            An assistant with no number cannot place or receive a call. Attach one
            on Bolcho AI, and match it to how you intend to use the agent: a number
            you will publish and have people ring belongs to an inbound agent; a
            number you dial out from belongs to an outbound one.
          </p>
        </Step>
      </Steps>

      <Note tone="tip" title="Call yourself first">
        Place one test call from Bolcho AI before linking anything here. If the
        assistant sounds wrong on that call, it will sound wrong on every call this
        CRM places — and debugging it there is much faster than debugging it
        through the queue.
      </Note>

      <H2 id="ids">The two IDs you must copy</H2>
      <P>
        Linking an agent here needs exactly two identifiers from Bolcho AI. Both are
        long machine strings — copy them, never retype them.
      </P>

      <H3 id="agent-id">Agent ID</H3>
      <P>
        Open the assistant you just built on Bolcho AI. Its ID is shown on the
        assistant itself — a UUID such as <C>b9d4d8b5-16cd-4b96-af97-1944b8be11bd</C>.
        Copy the whole string. In this CRM it goes into the field labelled{" "}
        <strong className="text-foreground">Agent ID</strong>, and it is also the
        value shown in the Agent ID column of your Voice Agents table.
      </P>

      <H3 id="phone-number-id">Phone number ID</H3>
      <P>
        This is the identifier of the number attached to that assistant — the value
        beginning <C>num_</C>, found with your phone numbers on Bolcho AI. It is
        <em> not</em> the dialable number itself; do not paste{" "}
        <C>+91…</C> here. In this CRM it goes into{" "}
        <strong className="text-foreground">Phone number ID</strong>.
      </P>

      <Table
        head={["Field in this CRM", "Looks like", "Where it comes from"]}
        rows={[
          ["Assistant name", "Booking assistant", "The assistant's name on Bolcho AI, typed to match"],
          ["Agent ID", "a UUID", "The assistant on Bolcho AI"],
          ["Phone number ID", "a UUID", "The number attached to that assistant"],
        ]}
      />

      <Note tone="warning" title="Wrong IDs fail at call time, not at save time">
        The dialog checks that every field is filled in, not that the IDs are real.
        A typo saves happily and then produces calls that never connect. If an
        agent is configured and silent, re-copy both IDs before looking anywhere
        else.
      </Note>

      <H2 id="linking">Linking it here</H2>
      <P>
        With both IDs in hand, open <C>Voice Agents</C> in this CRM and click{" "}
        <strong className="text-foreground">New agent</strong>. Alongside the two
        IDs and the assistant name you will choose an agent name, a{" "}
        <strong className="text-foreground">business type</strong> (which seeds the
        lead fields and outcomes this agent starts with), and a{" "}
        <strong className="text-foreground">direction</strong> — inbound agents
        answer incoming calls, outbound agents call your leads.
      </P>
      <UL>
        <li>Only the workspace owner can create or edit voice agents.</li>
        <li>You need an API key saved before any of them will actually dial.</li>
        <li>
          Deleting a voice agent here does not delete the assistant on Bolcho AI —
          it only unlinks it, and leads assigned to it stop being called.
        </li>
      </UL>
      <P>
        The full walkthrough of that dialog, including what each business type
        brings with it, is in{" "}
        <Link href="/docs/voice-agents" className="font-medium text-foreground underline underline-offset-2">Adding a voice agent</Link>.
      </P>

      <NextUp href="/docs/api-key" label="Your API key" />
    </>
  )
}
