import Link from "next/link"
import { DocsHeader, H2, H3, P, UL, Note, C, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "Plans & limits",
  description: "What each plan includes, how calls analysed are metered, and what happens when you hit a cap.",
}

export default function PlansPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Workspace"
        title="Plans & limits"
        intro="Every workspace sits on one of four plans. The number that actually moves is calls analysed per month — everything else is a generous ceiling you are unlikely to touch."
      />

      <H2 id="plans">The four plans</H2>

      <Table
        head={["", "Free", "Starter", "Growth", "Enterprise"]}
        rows={[
          ["Price per month", "$0", "$29", "$99", "$499"],
          ["Calls analysed per month", "250", "2,000", "8,000", "50,000"],
          ["Voice agents", "1", "3", "10", "Unlimited"],
          ["Leads stored", "1,000", "10,000", "50,000", "300,000"],
          ["Workflows", "1", "5", "Unlimited", "Unlimited"],
          ["Team members", "1", "3", "10", "Unlimited"],
        ]}
      />

      <P>
        Every plan includes every integration — all eight industry templates, all four lead sources,
        and all the WhatsApp, email and SMS providers. Nothing is locked behind a tier.{" "}
        <Link href="/pricing" className="font-medium text-foreground underline underline-offset-2">
          See the pricing page
        </Link>{" "}
        for the current details.
      </P>

      <H2 id="metering">How calls are metered</H2>

      <P>
        A <strong>call analysed</strong> is a call that connected, ran, and came back through the
        analysis pass that produces its outcome, summary and structured data. That analysis is the
        real cost the platform carries, which is why it is what gets counted.
      </P>

      <Note tone="tip" title="Unanswered attempts do not count">
        A number that rings out, is busy, or is switched off costs you nothing against your plan. If
        your retry ladder makes four attempts and the fourth one connects, that is one call analysed,
        not four. A campaign with poor pick-up rates burns far less of your allowance than the
        attempt count suggests.
      </Note>

      <P>
        The counter resets at the start of each calendar month, in UTC. There is nothing to
        press — a new month simply reads as zero.
      </P>

      <Note tone="info" title="Telephony is billed separately">
        Your plan covers the CRM and the analysis. The calls themselves go through your own calling
        key, so your telephony provider bills you for the minutes directly. Within the workspace,
        those minutes are drawn from each user&rsquo;s credit balance — see{" "}
        <Link href="/docs/team" className="font-medium text-foreground underline underline-offset-2">
          Team &amp; roles
        </Link>
        .
      </Note>

      <H2 id="hitting">What happens when you hit a limit</H2>

      <H3 id="hard-limits">Voice agents, leads, workflows and team members</H3>

      <P>
        These block the moment you try to go over. The action is refused with a message naming your
        plan and its cap — for example{" "}
        <em>&ldquo;Your Free plan allows 1 voice agents. Upgrade to add more.&rdquo;</em> Nothing is
        lost; you just cannot create the extra thing until you upgrade.
      </P>

      <P>
        On a bulk CSV import the message tells you how much room is left, so you can trim the file
        rather than guess: it names the limit, what you already hold, and how many more you can add.
        Either way the whole import is refused rather than partially applied.
      </P>

      <H3 id="call-limit">The calls-analysed cap</H3>

      <P>
        This one behaves differently, and deliberately so. When a workspace reaches its monthly cap,
        leads waiting in the calling queue are <strong>held, not dropped</strong>:
      </P>

      <UL>
        <li>The lead stays in the queue with its status still pending.</li>
        <li>Its sub-stage is set to <C>Monthly call limit reached</C>, so you can see exactly why it is not moving.</li>
        <li>The queue re-checks every hour.</li>
        <li>When the month rolls over — or as soon as you upgrade — calling resumes on its own within the hour. Nothing needs to be re-imported or re-queued.</li>
      </UL>

      <P>
        The check happens <em>before</em> the call is placed, not after, so you never pay your
        telephony provider for a call whose analysis your plan cannot cover.
      </P>

      <Note tone="warning" title="There is no usage meter in the interface yet">
        Nothing in the app currently shows how close you are to your monthly cap. The first sign is
        either a refusal when you create something, or a calling queue that has quietly stopped
        moving with <C>Monthly call limit reached</C> against its leads. If a campaign stalls for no
        obvious reason, check that sub-stage first.
      </Note>

      <H2 id="changing">Changing plan</H2>

      <P>
        Self-service billing is switched off. The Billing screen says so directly and points you at
        the Users page for credits and at support for everything else. To move between plans, or to
        add credits to your workspace pool, talk to us through{" "}
        <strong>Get help</strong> in the sidebar.
      </P>

      <P>
        An upgrade takes effect against the current month straight away — the monthly counter is
        compared against your new plan&rsquo;s cap, so held leads start moving again on the next
        hourly check rather than waiting for the next month.
      </P>

      <NextUp href="/docs/quickstart" label="Quick start" />
    </>
  )
}
