import { DocsHeader, H2, P, UL, Steps, Step, Note, C, Table, NextUp, BolchoAI } from "@/components/docs/DocsKit"
import { BOLCHO_LINKS } from "@/lib/links"
import Link from "next/link"

export const metadata = {
  title: "Your API key",
  description: "Where the calling API key comes from, how to add and replace it, and what breaks without it.",
}

export default function ApiKeyPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Getting started"
        title="Your API key"
        intro="One key authenticates every outbound call your voice agents place. It comes from Bolcho AI, it is saved once, and it is the first thing to check when nothing is dialling."
      />

      <H2 id="what-it-does">What the key is for</H2>
      <P>
        Your workspace brings its own calling credentials. The API key you save
        here is what Bolcho CRM presents when it asks for a call to be placed —
        which is also why the telephony itself is billed by the provider the key
        belongs to, not by your Bolcho CRM plan.
      </P>
      <P>
        There is one key per workspace. It is not per user and not per voice agent
        — every agent you link uses the same key.
      </P>

      <H2 id="get-it">Get it from Bolcho AI</H2>
      <P>
        Sign in to{" "}
        <BolchoAI href={BOLCHO_LINKS.apiKeys}>app.bolchoai.in/login</BolchoAI> and
        copy an API key from your account there. Copy it straight into this CRM —
        do not park it in a chat message or a shared document on the way. It can
        place calls that you pay for.
      </P>

      <H2 id="add-it">Add it in Bolcho CRM</H2>
      <Steps>
        <Step n="1" title="Open Account → API Key">
          <p>
            Go to <C>Account</C> in the dashboard and pick{" "}
            <strong className="text-foreground">API Key</strong> from the settings
            navigation. The section tells you its status straight away:{" "}
            <strong className="text-foreground">Key active</strong>, or{" "}
            <strong className="text-foreground">No key configured</strong> with a
            panel reading “Calling is not enabled yet”.
          </p>
        </Step>

        <Step n="2" title="Paste the key and save">
          <p>
            Paste it into the <strong className="text-foreground">Add key</strong>{" "}
            box and click <strong className="text-foreground">Save key</strong>. The
            field is masked as you type, so paste rather than type and check for
            stray whitespace. You will see a confirmation, and the status flips to
            Key active.
          </p>
        </Step>

        <Step n="3" title="Confirm the checklist step clears">
          <p>
            The <strong className="text-foreground">Finish setting up</strong>{" "}
            checklist on the dashboard has “Add your calling API key” as its first
            required step. Once the key is saved that step ticks off, which is a
            quick confirmation the workspace really did store it.
          </p>
        </Step>
      </Steps>

      <H2 id="last-four">Only the last four characters are ever shown</H2>
      <P>
        After you save it, the full key is never displayed again. The API returns it
        already masked — the screen shows only the last four characters, and the
        complete value is never sent back to the browser. There is no reveal button
        and no copy button, because there is nothing to reveal or copy.
      </P>
      <Note tone="info" title="Keep your own copy">
        If you might need the key elsewhere, store it in your password manager when
        you first create it on Bolcho AI. Losing it here is not a disaster — you
        simply issue a new one and replace it — but you cannot read the old one back
        out of this CRM.
      </Note>

      <H2 id="replace">Replacing the key</H2>
      <P>
        Replacing is the same field, relabelled. When a key is already saved the box
        reads <strong className="text-foreground">Replace key</strong>; paste the
        new value and confirm. Bolcho CRM asks you to confirm first, because the
        switch is immediate.
      </P>
      <UL>
        <li>Calls already in progress are unaffected.</li>
        <li>New calls use the new key straight away.</li>
        <li>
          If the new key is not valid, calling stops until a working one is saved —
          so replace a key during your working hours, not last thing on a Friday.
        </li>
      </UL>
      <P>
        Replace the key if it may have been exposed, if someone with access to it
        leaves, or if your provider rotates credentials. There is no separate
        “delete key” action; you replace it with a good one.
      </P>

      <H2 id="missing">If the key is missing or invalid</H2>
      <P>
        The failure is quiet and total on the outbound side, which is what makes it
        worth recognising.
      </P>
      <Table
        head={["State", "What happens"]}
        rows={[
          ["No key saved", "No outbound calls are placed at all. Agents, leads and settings look completely normal; the queue simply never dials."],
          ["Key saved but invalid", "Calls fail rather than connect. Attempts do not turn into conversations, so nothing reaches the analysis stage."],
          ["Valid key saved", "Agents call inside your calling window, on your retry ladder."],
        ]}
      />
      <P>
        Because unanswered attempts do not count towards the calls-analysed limit on
        your plan, a broken key does not quietly burn your monthly allowance — but
        it does mean an entire day of leads can sit untouched. Check{" "}
        <C>Account → API Key</C> reads{" "}
        <strong className="text-foreground">Key active</strong> before you go
        hunting through call settings.
      </P>

      <H2 id="who-manages">Who can manage it</H2>
      <P>
        The API Key section only appears for the{" "}
        <strong className="text-foreground">workspace owner</strong>. Members do not
        see it and cannot change it — the key can place billable calls, so it stays
        with the person accountable for the account.
      </P>
      <Note tone="warning" title="Some workspaces have key editing locked">
        A platform administrator can lock API key changes for a workspace. When that
        is the case the field is replaced by a notice reading “Your super
        administrator has locked API key changes for this workspace.” Nothing you do
        in the CRM unlocks it — contact them to have the key set or updated.
      </Note>

      <P>
        With the key in place and an assistant built, the remaining step is linking
        it as a voice agent:{" "}
        <Link href="/docs/voice-agents" className="font-medium text-foreground underline underline-offset-2">Adding a voice agent</Link>.
      </P>

      <NextUp href="/docs/voice-agents" label="Adding a voice agent" />
    </>
  )
}
