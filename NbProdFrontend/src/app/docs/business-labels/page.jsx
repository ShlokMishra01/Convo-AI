import {
  DocsHeader, H2, H3, P, Steps, Step, Note, C, Table, NextUp,
} from "@/components/docs/DocsKit"

export const metadata = {
  title: "Customising labels & fields",
  description: "Industry presets, the field editor, and what a call variable does.",
}

export default function BusinessLabelsDoc() {
  return (
    <>
      <DocsHeader
        eyebrow="Your voice agents"
        title="Customising labels & fields"
        intro="A property developer and a diagnostics lab do not capture the same things about a lead. Picking a business type when you create a voice agent seeds it with fields and outcomes that fit your industry; the field editor lets you reshape them afterwards. This is how you make the CRM yours."
      />

      <H2 id="presets">What the business type does</H2>

      <P>
        The <C>Business type</C> dropdown in the New agent dialog is an industry
        preset. When the agent is created, the preset writes two things for that
        agent: a <strong>lead field schema</strong> and a set of{" "}
        <strong>call outcomes</strong>. Nothing is locked — a preset is a starting
        point that saves you an hour of schema editing, not a mould.
      </P>

      <P>
        Every preset includes the same four base fields, then adds its own on top:
      </P>

      <Table
        head={["Base field", "Type", "Required"]}
        rows={[
          [<C key="a">firstName</C>, "text", "No"],
          [<C key="b">lastName</C>, "text", "No"],
          [<C key="c">phone</C>, "phone", "Yes"],
          [<C key="d">email</C>, "email", "No"],
        ]}
      />

      <H2 id="the-eight">The eight presets</H2>

      <P>
        Fields marked <strong>·call</strong> are set as call variables — the agent
        can use their value while it is on the phone. See{" "}
        <a href="#call-variables" className="font-medium text-foreground underline underline-offset-2">call variables</a>{" "}
        below.
      </P>

      <Table
        head={["Preset", "Fields it adds", "Outcomes it adds"]}
        rows={[
          [
            "Real Estate",
            "Budget (number ·call), Property Type (select ·call — Apartment, Villa, Plot, Commercial), Configuration (select — 1/2/3/4+ BHK), Preferred Location (text ·call), Possession Timeline (select — Ready to move, Within 6 months, 6-12 months, Over a year), Site Visit Date (datetime)",
            "Site Visit Booked, Budget Mismatch, Already Bought",
          ],
          [
            "Education & Coaching",
            "Course of Interest (text ·call), Highest Qualification (text), Preferred Mode (select — Online, Offline, Hybrid), Intake (text), Counselling Slot (datetime)",
            "Counselling Booked, Admission Confirmed, Fee Concern",
          ],
          [
            "Healthcare & Clinics",
            "Department (text ·call), Preferred Doctor (text), Appointment (datetime), Visit Type (select — First visit, Follow-up, Diagnostic)",
            "Appointment Booked, Rescheduled, Already Treated",
          ],
          [
            "Insurance",
            "Policy Type (select ·call — Health, Life, Motor, Travel, Home), Has Existing Policy (boolean), Renewal Date (date ·call), Sum Assured (number)",
            "Quote Requested, Renewal Confirmed, Already Covered",
          ],
          [
            "Loans & Financial Services",
            "Loan Type (select ·call — Personal, Home, Business, Vehicle, Education), Amount Required (number ·call), Monthly Income (number), Employment (select — Salaried, Self-employed, Business owner)",
            "Eligible & Interested, Documents Pending, Not Eligible",
          ],
          [
            "Automotive",
            "Model of Interest (text ·call), Fuel Type (select — Petrol, Diesel, CNG, Electric, Hybrid), Test Drive (datetime), Has Exchange Vehicle (boolean)",
            "Test Drive Booked, Booking Confirmed, Bought Elsewhere",
          ],
          [
            "E-commerce & D2C",
            "Order ID (text ·call), Order Value (number ·call), Payment Mode (select — Prepaid, Cash on delivery), Delivery Pincode (text)",
            "Order Confirmed, Order Cancelled, Address Updated",
          ],
          [
            "General Sales",
            "Company (text ·call), Requirement (textarea ·call), Meeting Time (datetime)",
            "Meeting Booked, Qualified",
          ],
        ]}
      />

      <P>
        On top of its own outcomes, every preset also gets four that mean the same
        thing in any industry: <strong>Call Back Later</strong>,{" "}
        <strong>Not Interested</strong>, <strong>Do Not Call</strong> and{" "}
        <strong>Tried Reaching</strong>. Those are covered on the{" "}
        <a href="/docs/outcomes" className="font-medium text-foreground underline underline-offset-2">outcomes page</a>.
      </P>

      <Note tone="warning" title="You pick the business type once">
        The preset runs at creation and never again. The Edit dialog has no
        Business type field, and changing it is not the way to adjust an existing
        agent — edit its fields directly, as below. If you picked the wrong preset
        on an agent with no leads yet, deleting it and creating a new one is the
        quickest fix.
      </Note>

      <H2 id="editing-fields">Changing the fields afterwards</H2>

      <Steps>
        <Step n="1" title="Open Configure">
          On <C>Voice Agents</C>, click the gear icon on the agent's row. The{" "}
          <strong>Configure</strong> dialog opens with three tabs: Field Schema,
          Structured Data and Outcomes.
        </Step>
        <Step n="2" title="Turn off “Use default field schema”">
          If the switch at the top of <strong>Field Schema</strong> is on, the
          agent is using the platform's generic fields. Turn it off to see and edit
          the agent's own list — the one your preset seeded.
        </Step>
        <Step n="3" title="Add, edit or remove fields">
          <C>Add Field</C> opens a small form: Display Name, Field Name, Field
          Type, Order, and three switches — Required, Visible, Call Variable. The
          pencil on any row edits it; the bin removes it. Order is editable inline
          and controls the order fields appear in.
        </Step>
        <Step n="4" title="Save Field Schema">
          Nothing is written until you click <C>Save Field Schema</C> at the bottom
          of the tab. Each tab saves separately.
        </Step>
      </Steps>

      <P>
        Four fields are locked and show a padlock: <C>currentStatus</C>,{" "}
        <C>finalOutcome</C>, <C>leadStage</C> and <C>attempt</C>. The CRM writes
        these itself as calls happen, so they cannot be renamed, retyped or
        deleted.
      </P>

      <H3 id="names">Display name vs field name</H3>

      <P>
        <strong>Display Name</strong> is what your team reads — “Preferred
        Location”. <strong>Field Name</strong> is the key the data is stored under
        and what webhooks and CSV imports match on — <C>preferredLocation</C>.
        Change the display name freely; changing a field name on an agent that
        already has leads means existing values no longer line up with the new key.
      </P>

      <H2 id="types">Field types</H2>

      <Table
        head={["Type", "Use it for"]}
        rows={[
          ["Text", "Free text of any kind — a name, a city, a model."],
          ["Email", "An email address."],
          ["Phone", "A phone number."],
          ["Number", "A numeric value — budget, order value, income."],
          ["Date", "A calendar day with no time — a renewal date."],
          ["Date & Time", "A specific moment — an appointment or site visit slot."],
          ["Select", "One choice from a fixed list."],
          ["Multi-Select", "Several choices from a fixed list."],
          ["Textarea", "Longer free text — a requirement or a note."],
          ["Boolean", "A yes/no answer — “Has exchange vehicle”."],
          ["Greet", "A greeting passed to the assistant at the start of the call. Leave the Custom Value empty and it generates a time-based greeting automatically."],
        ]}
      />

      <H2 id="call-variables">What “Call Variable” means</H2>

      <P>
        Switching <strong>Call Variable</strong> on for a field makes that lead's
        value available to the assistant during the call. This is how the agent
        knows it is ringing someone who enquired about a 3 BHK in Whitefield with a
        budget of 90 lakh, rather than reading a generic script at everyone.
      </P>

      <P>
        Reference the field in your assistant's prompt on Bolcho AI by its{" "}
        <strong>Field Name</strong>. Only fields with the switch on are sent, which
        keeps the assistant's context tight — mark the handful it genuinely needs
        to open the conversation, not the whole record.
      </P>

      <P>
        The optional <strong>Custom Value</strong> box appears once the switch is
        on. Leave it empty and the agent gets the lead's actual value; fill it in
        and every call gets that fixed value instead, which is useful for something
        constant like a branch name.
      </P>

      <Note tone="info" title="Call variables go in, structured data comes out">
        Call variables are what the agent <em>knows</em> before it dials. The{" "}
        <strong>Structured Data</strong> tab is the opposite direction: fields the
        agent should <em>collect</em> during the conversation and hand back
        afterwards. Every agent starts with three built-in reschedule fields
        (<C>call_later_datetime</C>, <C>call_later_time_expression</C>,{" "}
        <C>call_later_time</C>) so a “call me Tuesday” always lands somewhere.
      </Note>

      <NextUp href="/docs/outcomes" label="Configuring call outcomes" />
    </>
  )
}
