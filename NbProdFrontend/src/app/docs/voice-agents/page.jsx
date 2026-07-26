import {
  DocsHeader, H2, P, UL, Steps, Step, Note, C, Table, NextUp, BolchoAI,
} from "@/components/docs/DocsKit"
import { BOLCHO_LINKS } from "@/lib/links"

export const metadata = {
  title: "Adding a voice agent",
  description: "Link an assistant built on Bolcho AI to this CRM, and point leads at it.",
}

export default function VoiceAgentsDoc() {
  return (
    <>
      <DocsHeader
        eyebrow="Your voice agents"
        title="Adding a voice agent"
        intro="A voice agent is an assistant you built on Bolcho AI paired with a phone number, wrapped in a calling pipeline. This page walks the New agent dialog field by field, then covers editing, deleting, and how leads end up with one agent rather than another."
      />

      <P>
        Open <C>Voice Agents</C> in the dashboard sidebar and click{" "}
        <C>New agent</C>. Only the workspace <strong>Owner</strong> can create or
        change voice agents — Members see a read-only dashboard instead.
      </P>

      <Note tone="tip" title="Build the assistant first">
        The prompt, the voice and the phone number all live on{" "}
        <BolchoAI href={BOLCHO_LINKS.assistants}>Bolcho AI</BolchoAI>. This dialog
        only links what is already there, so create the assistant and attach a
        number before you start — two of the six fields are IDs you copy from it.
      </Note>

      <H2 id="fields">The New agent dialog</H2>

      <Table
        head={["Field", "What to put in it"]}
        rows={[
          ["Agent name", "How your team refers to this agent — “Demo booking”, “Site visits”. It labels the agent everywhere in the CRM and is the name you search by."],
          ["Business type", "The industry preset that seeds this agent's lead fields and call outcomes. The hint under the dropdown previews the fields you'd get. Defaults to General Sales."],
          ["Direction", "Inbound (answers incoming calls) or Outbound (calls your leads)."],
          ["Assistant name", "The assistant's name as it appears on Bolcho AI. Shown in the agent list so you can tell two similar agents apart."],
          ["Agent ID", "The assistant's ID, copied from Bolcho AI. A UUID — this is what actually places the call."],
          ["Phone number ID", "The ID of the number attached to that assistant on Bolcho AI. Looks like num_…"],
        ]}
      />

      <P>
        Every field is required. If one is empty the dialog refuses with{" "}
        <em>“Fill in every field to create the agent”</em> rather than creating a
        half-linked agent.
      </P>

      <H2 id="direction">Inbound and outbound</H2>

      <P>
        Direction decides who dials. An <strong>outbound</strong> agent works
        through the leads assigned to it — it picks them off the queue, calls them,
        retries them on the schedule in <C>Settings</C>, and stops when it reaches
        an outcome or runs out of attempts. An <strong>inbound</strong> agent sits
        on its number and answers whoever rings in; there is no queue and no retry
        ladder, because the caller started the conversation.
      </P>

      <P>
        Everything else behaves the same for both: the same field schema, the same
        outcomes, the same call log. Most workspaces run one of each on separate
        numbers.
      </P>

      <H2 id="editing">Editing an agent</H2>

      <Steps>
        <Step n="1" title="Click the pencil on the agent's row">
          The <strong>Edit Voice Agent</strong> dialog opens with the current
          values filled in.
        </Step>
        <Step n="2" title="Change the name, direction or IDs">
          You can edit the agent name, direction, assistant name, Agent ID and
          Phone number ID. Swapping the Agent ID re-points the agent at a
          different assistant on Bolcho AI without disturbing its leads, fields
          or outcomes.
        </Step>
        <Step n="3" title="Save">
          Click <C>Update Category</C>. Changes take effect on the next call
          placed; a call already in flight finishes on the old assistant.
        </Step>
      </Steps>

      <Note tone="warning" title="Business type is set once">
        The edit dialog has no Business type field. The preset only runs when the
        agent is created — after that it has done its job, and the fields and
        outcomes it produced are yours to edit directly. To reshape an existing
        agent, use the gear icon (<C>Configure</C>) rather than looking for the
        preset again.
      </Note>

      <H2 id="deleting">Deleting an agent</H2>

      <P>
        Tick the checkbox at the left of one or more rows and a{" "}
        <C>Delete</C> button appears at the top right. Confirm in the dialog.
        Deletion cannot be undone, and leads already assigned to that agent stay
        in the CRM but are no longer called by it.
      </P>

      <H2 id="assignment">How leads reach an agent</H2>

      <P>
        Every lead belongs to exactly one voice agent. That is what determines
        which assistant calls it, which fields it stores, and which outcomes it can
        end on. There are three ways a lead gets one:
      </P>

      <UL>
        <li>
          <strong>The picker on the Leads page.</strong> The dropdown at the top of{" "}
          <C>Leads</C> selects the agent you are working in. Leads you add by hand
          or import from CSV are assigned to whichever agent is selected — the CSV
          has no agent column, so check the picker before you import. Your choice
          is remembered per workspace.
        </li>
        <li>
          <strong>Lead sources.</strong> Each webhook endpoint, Facebook form
          connection and HubSpot sync is bound to one voice agent when you create
          it. Leads arriving through that source land on that agent automatically.
        </li>
        <li>
          <strong>Workflows.</strong> A workflow acting on a lead works within the
          agent that lead already belongs to.
        </li>
      </UL>

      <P>
        If you have no agents yet, the Leads page tells you so and blocks importing
        — create the agent first, then bring in the leads.
      </P>

      <NextUp href="/docs/business-labels" label="Customising labels & fields" />
    </>
  )
}
