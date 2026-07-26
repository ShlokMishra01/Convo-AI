import {
  DocsHeader, H2, P, UL, Note, C, Table, NextUp,
} from "@/components/docs/DocsKit"

export const metadata = {
  title: "Call settings & retries",
  description: "When calls go out, how often they retry, and when they stop.",
}

export default function CallSettingsDoc() {
  return (
    <>
      <DocsHeader
        eyebrow="Your voice agents"
        title="Call settings & retries"
        intro="Settings governs the whole workspace: when a new lead gets its first call, how many times an unanswered lead is chased, how many lines run at once, and the hours during which any of it is allowed to happen. Changes apply to every outbound voice agent."
      />

      <P>
        Open <C>Settings</C> from the dashboard sidebar. A summary strip at the top
        shows the effective configuration — first call, attempts, window,
        concurrency — and updates as you edit. Nothing is saved until you click{" "}
        <C>Save changes</C> in the bar that appears at the bottom of the screen;{" "}
        <C>Discard</C> puts back what was last saved.
      </P>

      <H2 id="new-lead">New lead added</H2>

      <P>
        What happens the moment a lead enters the system, whether it arrived by CSV
        import, webhook, Facebook form or by hand.
      </P>

      <Table
        head={["Option", "First call goes out"]}
        rows={[
          ["Call immediately (default)", "As soon as the lead is queued."],
          ["Call after 5 mins", "5 minutes later."],
          ["Call after 10 mins", "10 minutes later."],
          ["Call after 30 mins", "30 minutes later."],
          ["Don't do anything", "Never automatically. The lead sits until someone starts a call manually or a workflow does."],
        ]}
      />

      <P>
        A short delay is worth considering if leads arrive from a form where people
        often submit twice, or where you want a WhatsApp message to land first.
      </P>

      <H2 id="attempts">Call attempts</H2>

      <P>
        How many times one lead is called before the CRM gives up. Choose 1, 3, 5,
        6, 7 or 10. When a lead has used all its attempts it is moved to Completed
        with the final outcome <strong>Tried Reaching</strong>, and it leaves the
        calling queue.
      </P>

      <Note tone="info" title="A follow-up does not burn an attempt">
        If a call ends on an outcome flagged <strong>Requires Follow-up</strong>,
        the lead is rescheduled without consuming its last attempt, so an agreed
        callback is never lost to the attempt limit.
      </Note>

      <H2 id="concurrency">Concurrent calls</H2>

      <P>
        How many calls this workspace may have in progress at the same time.
        Defaults to 1. Leads are claimed in batches and the limit is enforced as
        each batch fills, so raising it raises throughput proportionally.
      </P>

      <Note tone="warning" title="Your calling channel has to keep up">
        Telephony is billed and rate-limited by your own provider through Bolcho
        AI. If you set concurrency above what your channel supports, the excess
        calls <strong>fail rather than queue</strong>. Raise this in step with your
        channel's capacity, not ahead of it. The screen warns you as soon as you go
        above 1.
      </Note>

      <H2 id="retries">The retry schedule</H2>

      <P>
        You do not set the gaps between attempts — they are fixed, and the{" "}
        <strong>Retry schedule</strong> timeline on the Settings page draws them
        for you. The first rung is whatever <strong>New lead added</strong> says;
        every rung after that is server-side and identical for everyone:
      </P>

      <Table
        head={["After this attempt", "The next call is placed"]}
        rows={[
          ["1st", "5 minutes later"],
          ["2nd", "3 hours later"],
          ["3rd", "1 day later"],
          ["4th", "1 day later"],
          ["5th", "2 days later"],
          ["6th", "3 days later"],
          ["7th and beyond", "10 minutes later"],
        ]}
      />

      <P>
        <strong>Call attempts decides how many of these rungs actually fire.</strong>{" "}
        The ladder is not a promise of six calls — it is simply the gap that would
        apply if another attempt were allowed. Set attempts to 3 and a lead is
        called immediately, again 5 minutes later, again 3 hours after that, and
        then closed as Tried Reaching. The 1-day and 2-day rungs never happen. Set
        it to 6 and the whole sequence above runs, spanning roughly a week.
      </P>

      <Note tone="warning" title="Two places the on-screen timeline drifts from reality">
        The timeline labels the gap after the 5th attempt “After 3 days”; the
        server actually waits <strong>2 days</strong>. And past 7 attempts the
        timeline keeps saying “After 3 days” while the server drops to a{" "}
        <strong>10-minute</strong> gap — so the 7 and 10 attempt options chase a
        lead far harder at the tail than the screen suggests. Stick to 6 or fewer
        unless you have a reason not to.
      </Note>

      <P>
        A rung is a <em>target</em> time, not a guarantee: the calling window and
        the weekend rule are checked before every call, so an attempt due at 3am is
        held until the window opens.
      </P>

      <H2 id="weekends">Call on weekends &amp; holidays</H2>

      <P>
        On by default, which means calling runs seven days a week. Turn it off and
        any lead due on a <strong>Saturday or Sunday</strong> is pushed to the
        start of the next working day — Monday, at your window start time.
      </P>

      <Note tone="info" title="Weekends only, despite the name">
        The switch is labelled “weekends &amp; holidays”, but the rule the server
        applies is strictly Saturday and Sunday. There is no public-holiday
        calendar, so a national holiday falling midweek is a normal calling day. To
        sit out a specific date you have to hold the leads yourself.
      </Note>

      <H2 id="window">Calling window (Active hours)</H2>

      <P>
        <strong>Start</strong> and <strong>End</strong>, in 15-minute steps. No
        call is placed outside them; a lead that comes due outside the window has
        its next call time moved to the next window opening. Times are in your
        workspace timezone, shown in the section heading and set under
        localization — the default is <C>Asia/Kolkata</C>. The default window is
        09:00–18:00.
      </P>

      <P>
        The end time must be later than the start time; if it is not, the field
        turns red and <C>Save changes</C> is disabled.
      </P>

      <H2 id="notifications">Notifications</H2>

      <P>
        Two switches, both on by default, recording which email updates this
        account wants:
      </P>

      <UL>
        <li>
          <strong>Daily summary</strong> — one email each evening covering the
          day's lead activity.
        </li>
        <li>
          <strong>Lead status updates</strong> — an email whenever a lead moves to
          a new status.
        </li>
      </UL>

      <P>
        These are account-level preferences. Email delivery itself depends on your
        workspace's email provider being connected — see{" "}
        <a href="/docs/integrations" className="font-medium text-foreground underline underline-offset-2">WhatsApp, email &amp; SMS</a>.
      </P>

      <H2 id="dnc">Do Not Call</H2>

      <P>
        The last section on the Settings page lists every number excluded from all
        calling, and lets you bulk-add more from a CSV with a{" "}
        <C>Phone numbers</C> column. It is covered in full on{" "}
        <a href="/docs/importing" className="font-medium text-foreground underline underline-offset-2">Importing &amp; Do Not Call</a>.
      </P>

      <NextUp href="/docs/lead-sources" label="Lead sources" />
    </>
  )
}
