import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, C, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "Workflows",
  description: "Build automations that fire when a lead arrives, changes stage, or a call ends with a particular outcome.",
}

export default function WorkflowsPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Acting on results"
        title="Workflows"
        intro="A workflow watches for something happening to a lead and then does something about it — sends a WhatsApp message, books a meeting, moves the lead, calls your own API. You build one by dragging a trigger and some actions onto a canvas and joining them up."
      />

      <P>
        Open <strong>Workflows</strong> from the sidebar and click to create one. Every workflow
        belongs to a single voice agent, so it only ever sees that agent&rsquo;s leads. A workflow
        starts as a draft and does nothing until you publish it.
      </P>

      <H2 id="triggers">Triggers — what starts a workflow</H2>

      <P>
        The builder sidebar offers six triggers. <strong>Three of them actually fire.</strong> This
        matters more than anything else on this page, so it is worth being blunt about:
      </P>

      <Table
        head={["Trigger", "Fires?", "What it means"]}
        rows={[
          ["Call Outcome", "Yes", "A call finished and was analysed into one of the outcomes you chose. This is the trigger most workflows use."],
          ["Lead Stage Change", "Yes", "A lead moved into a stage you named — including the automatic moves into processing and into DND."],
          ["Lead Created", "Yes", "A new lead was added. You can narrow it to particular lead sources."],
          ["Lead Updated", "No", "Selectable in the builder, but nothing in the product fires it. A workflow built on it will never run."],
          ["Time Based", "No", "There is no scheduler behind it. It will never run."],
          ["Manual", "No", "There is no button anywhere that triggers a workflow by hand. It will never run."],
        ]}
      />

      <Note tone="warning" title="Do not build on the last three">
        Lead Updated, Time Based and Manual exist in the data model and appear in the builder, but no
        part of the system raises them. A workflow using one of them will save, publish and sit there
        showing zero executions forever. Until that changes, build everything on Call Outcome, Lead
        Stage Change or Lead Created.
      </Note>

      <H3 id="outcome-trigger">Narrowing a trigger</H3>

      <UL>
        <li><strong>Call Outcome</strong> — pick one or more outcomes. The workflow fires only for those.</li>
        <li><strong>Lead Stage Change</strong> — pick the stage the lead is moving <em>into</em>.</li>
        <li><strong>Lead Created</strong> — optionally pick lead sources, so a workflow can react to webhook leads but not CSV imports.</li>
      </UL>

      <Note tone="info" title="Unanswered calls can trigger too">
        When a call is not picked up and a retry is scheduled, the corresponding outcome still fires
        a Call Outcome workflow. That is how you send a &ldquo;sorry we missed you&rdquo; WhatsApp
        without waiting for the retry ladder to finish.
      </Note>

      <H2 id="actions">Actions — what the workflow does</H2>

      <P>
        Drag actions onto the canvas in the order you want them run. If one action fails, the rest
        still run.
      </P>

      <Table
        head={["Action", "What it does"]}
        rows={[
          ["Send Email", "Sends through your connected email provider using a template. Goes to the lead's email unless you supply a specific address; CC, BCC and Reply-To are available."],
          ["Send SMS", "Sends a message through your SMS provider. The message body supports variables such as {{lead.firstName}}."],
          ["Send WhatsApp", "Sends an approved template through your WhatsApp provider, with the template parameters you map."],
          ["Create Calendar Event", "Books a meeting in your connected Google Calendar. See the Calendar page for detail."],
          ["Update Lead", "Sets, appends to, or increments a field on the lead."],
          ["Add Tag / Remove Tag", "Adds or removes a tag."],
          ["Change Stage", "Moves the lead to a stage and sub-stage."],
          ["Add Note", "Writes a note onto the lead's timeline, marked as system-generated."],
          ["Webhook", "Calls your own API. POST, GET, PUT or PATCH, with custom headers and Bearer, Basic or API-key auth. The body supports variables. Fails if the endpoint does not return a success status."],
          ["Wait", "Pauses before the next action. Capped at five minutes — longer values are truncated."],
          ["Condition", "Branches: evaluates conditions, then runs one set of actions or another."],
        ]}
      />

      <Note tone="warning" title="Create Task is not implemented">
        <C>create_task</C> exists in the data model and has an icon, but there is no code behind it.
        If a workflow reaches a Create Task action it throws{" "}
        <em>Unknown action type</em>, the action is recorded as failed, and the workflow carries on
        to the next one. Use <strong>Add Note</strong> instead.
      </Note>

      <H2 id="conditions">Conditions</H2>

      <P>
        Conditions decide whether the workflow proceeds after the trigger. Each one compares a field
        on the lead against a value.
      </P>

      <Table
        head={["Operator", "Passes when"]}
        rows={[
          ["equals / not equals", "The values match, or do not."],
          ["contains / not contains", "The field contains the text, or does not."],
          ["greater than / less than", "Numeric comparison."],
          ["is empty / is not empty", "The field has no value, or has one."],
          ["in / not in", "The value is one of a comma-separated list, or is not."],
        ]}
      />

      <P>
        Conditions joined with <strong>AND</strong> must all pass. An <strong>OR</strong> starts a
        new group — the workflow proceeds if any complete group passes. If no conditions are set, it
        always proceeds.
      </P>

      <P>
        Individual actions can carry their own conditions too, so one workflow can send a WhatsApp to
        some leads and an email to others.
      </P>

      <H2 id="gating">Safety settings</H2>

      <P>
        Four settings guard against a workflow doing something you would regret. They are stored per
        workflow and enforced before the workflow runs.
      </P>

      <Table
        head={["Setting", "Default", "Effect"]}
        rows={[
          ["Exclude Do Not Call", "On", "A lead in the DND stage is skipped entirely — no messages, no calls, nothing."],
          ["Business hours only", "Off", "Runs only between 9am and 6pm in the workflow's timezone (Asia/Kolkata unless changed). Outside that window the run is skipped, not queued."],
          ["Max executions per lead", "Unlimited", "Once a lead has been through this workflow this many times, it stops. Protects against loops."],
          ["Cooldown", "None", "A minimum gap, in seconds, between two runs of this workflow for the same lead."],
        ]}
      />

      <Note tone="warning" title="These are not editable from the builder yet">
        The engine reads and honours all four, but the workflow builder has no controls for them, so
        every workflow currently runs on the defaults above: Do Not Call leads are excluded, and
        there is no business-hours limit, execution cap or cooldown. If you need one of those, ask
        support to set it on the workflow directly.
      </Note>

      <H2 id="publishing">Publishing and checking</H2>

      <Steps>
        <Step n="1" title="Build it, then publish">
          A workflow only runs once it is published and active. Editing a live workflow keeps it
          running but marks it as having unpublished changes — republish for those to take effect.
        </Step>
        <Step n="2" title="Watch the execution history">
          Each workflow records every run: which lead, whether the conditions passed, and the result
          of each action with its error if it failed.
        </Step>
        <Step n="3" title="Read the counters">
          The workflow list shows total triggers alongside successful and failed executions. A
          workflow with zero triggers after real activity is a sign the trigger never fires —
          check it is not one of the three that do nothing.
        </Step>
      </Steps>

      <Note tone="tip" title="A good first workflow">
        Trigger on the Call Outcome for a positive result, one action: Send WhatsApp with your
        follow-up template. Publish it, run a handful of calls, then look at the execution history
        before you build anything more elaborate.
      </Note>

      <NextUp href="/docs/integrations" label="WhatsApp, email & SMS" />
    </>
  )
}
