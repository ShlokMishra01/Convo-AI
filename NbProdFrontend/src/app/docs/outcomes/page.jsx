import {
  DocsHeader, H2, H3, P, Steps, Step, Note, C, Code, Table, NextUp,
} from "@/components/docs/DocsKit"

export const metadata = {
  title: "Configuring call outcomes",
  description: "What an outcome is, the flags it carries, and how the AI picks one.",
}

export default function OutcomesDoc() {
  return (
    <>
      <DocsHeader
        eyebrow="Your voice agents"
        title="Configuring call outcomes"
        intro="An outcome is the verdict on a call — Site Visit Booked, Not Interested, Call Back Later. It is the single most consequential thing the CRM records, because four behaviour flags on each outcome decide whether the lead is done, retried, never called again, or counted as a win."
      />

      <H2 id="what">What an outcome is</H2>

      <P>
        Every completed call is classified into exactly one outcome. An outcome has
        a display name your team reads, an internal name the system matches on, a
        colour, a description, and four switches. The switches are the part that
        does work — the name is just a label.
      </P>

      <Table
        head={["Flag", "What it does"]}
        rows={[
          ["Marks as Completed", "The lead is finished. Its stage moves to Completed and it stops being called, whatever attempts remain."],
          ["Marks as Do Not Call", "The lead is flagged Do Not Call and excluded from all future calling. Use it only for people who asked not to be contacted."],
          ["Requires Follow-up", "The lead stays in the queue with the sub-stage “Follow Up Required” and is rescheduled — at the time the caller gave, if the agent captured one, otherwise on the standard retry ladder."],
          ["Counts as Qualified", "Purely a metric. This outcome is counted in the dashboard's qualified/success figures. It changes no calling behaviour at all."],
        ]}
      />

      <Note tone="info" title="Completed and Requires Follow-up together">
        If both are on, the lead is marked completed but its sub-stage records{" "}
        <em>“Completed - Follow Up Required”</em>, so a human can pick it up
        without the agent calling again.
      </Note>

      <H2 id="mapping">How a call gets an outcome</H2>

      <P>
        When a call ends, the CRM builds a prompt from this agent's outcome list —
        each outcome's display name followed by its description — and asks the
        model to pick one. The model returns the exact display name, plus a
        summary, a sentiment analysis and any structured data it collected:
      </P>

      <Code label="What the analysis returns">{`{
  "successEvaluation": "Site Visit Booked",
  "summary": "Discussed 3 BHK inventory in Whitefield…",
  "analysis": {
    "sentiment": "positive",
    "buyerIntent": "high",
    "keyPoints": ["Budget confirmed at 90L"],
    "concerns": [],
    "nextSteps": "Confirm Saturday 11am slot"
  },
  "structuredData": { "siteVisitDate": "2026-07-25T11:00:00+05:30" }
}`}</Code>

      <P>
        That name is matched back to your outcome, and its flags are applied to the
        lead. If nothing matches, the call falls through to a neutral{" "}
        <strong>Other</strong> with all flags off — the lead is closed out without
        being marked completed, DND or qualified.
      </P>

      <Note tone="tip" title="The description is what makes this work">
        The model has nothing to go on but the description you wrote. “Customer
        explicitly says not interested, is angry or hostile, or clearly rejects the
        offer” classifies reliably. A blank description leaves the model guessing
        from the name alone. Write descriptions in terms of what the{" "}
        <em>caller said</em>, and make sure no two outcomes could both be true.
      </Note>

      <H2 id="defaults">The default outcomes</H2>

      <P>
        An agent with no outcomes of its own falls back to the platform's system
        outcomes. These are also the vocabulary your custom set should stay close
        to — the retry ladder and the dashboard both understand them.
      </P>

      <Table
        head={["Outcome", "Completed", "Do Not Call", "Follow-up", "Qualified"]}
        rows={[
          ["Meeting Booked", "—", "—", "—", "Yes"],
          ["Qualified", "—", "—", "—", "Yes"],
          ["Call Back Later", "—", "—", "Yes", "—"],
          ["Not Interested", "Yes", "—", "—", "—"],
          ["Rejected", "Yes", "—", "—", "—"],
          ["Already Purchased", "Yes", "—", "—", "—"],
          ["Junk Lead", "Yes", "—", "—", "—"],
          ["DND", "Yes", "Yes", "—", "—"],
          ["Tried Reaching", "—", "—", "Yes", "—"],
          ["WhatsApp Details", "—", "—", "—", "Yes"],
          ["Category Mismatch", "Yes", "—", "—", "—"],
          ["Payment Link", "—", "—", "—", "Yes"],
          ["Partial Qualification", "—", "—", "Yes", "—"],
          ["Other", "—", "—", "—", "—"],
        ]}
      />

      <P>
        If you created the agent with a business type, it already has a tighter
        list instead: the preset's own outcomes plus four universal ones —{" "}
        <strong>Call Back Later</strong> (follow-up),{" "}
        <strong>Not Interested</strong> (completed),{" "}
        <strong>Do Not Call</strong> (completed + DND) and{" "}
        <strong>Tried Reaching</strong> (completed). Shorter lists classify more
        accurately than long ones, so prefer trimming to adding.
      </P>

      <H2 id="editing">Adding and editing outcomes</H2>

      <Steps>
        <Step n="1" title="Open the Outcomes tab">
          On <C>Voice Agents</C>, click the gear icon on the agent's row, then the{" "}
          <strong>Outcomes</strong> tab. Outcomes are per agent — your inbound
          support agent and your outbound sales agent can have completely different
          sets.
        </Step>
        <Step n="2" title="Turn off “Use default outcomes”">
          While the switch is on, the agent uses the system list and the editor is
          hidden. Turn it off to edit this agent's own outcomes.
        </Step>
        <Step n="3" title="Add or edit an outcome">
          <C>Add Outcome</C> asks for an Internal Name (lowercase with
          underscores, e.g. <C>meeting_booked</C>), a Display Name, a colour, an
          order, the <strong>Description for AI</strong>, and the four flags. The
          pencil edits an existing row; the bin removes it. Colour and order are
          also editable inline from the list.
        </Step>
        <Step n="4" title="Save Outcomes">
          Click <C>Save Outcomes</C>. You need at least one outcome — saving an
          empty list is refused, and so is any outcome missing a name.
        </Step>
      </Steps>

      <H3 id="reschedule">Reschedule time fields</H3>

      <P>
        Switch <strong>Requires Follow-up</strong> on and an extra section appears:{" "}
        <strong>Reschedule Time Fields</strong>. These name the structured-data
        fields that hold the time the caller asked for, checked in order. By
        default the three built-in ones are offered —{" "}
        <C>call_later_datetime</C>, <C>call_later_time_expression</C> and{" "}
        <C>call_later_time</C>. If you defined your own date fields on the{" "}
        <strong>Structured Data</strong> tab, those appear here instead.
      </P>

      <P>
        If none of them yields a usable time, the lead simply falls back to the
        next rung of the standard retry ladder.
      </P>

      <Note tone="warning" title="The two kinds of flag behave differently over time">
        <strong>Marks as Completed</strong>, <strong>Marks as Do Not Call</strong>{" "}
        and <strong>Requires Follow-up</strong> are applied at the moment a call is
        analysed — changing them today does not revisit leads that already closed.{" "}
        <strong>Counts as Qualified</strong> is read fresh every time the dashboard
        loads, so switching it on immediately changes your historical numbers too.
      </Note>

      <NextUp href="/docs/call-settings" label="Call settings & retries" />
    </>
  )
}
