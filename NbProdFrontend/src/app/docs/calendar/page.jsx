import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, C, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "Calendar & bookings",
  description: "Connect Google Calendar so a voice agent can book meetings on the call, and track them on the Bookings screen.",
}

export default function CalendarPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Acting on results"
        title="Calendar & bookings"
        intro="When a call ends with the customer agreeing to a time, a workflow can put that meeting straight into your Google Calendar — with the invite sent and the meeting link created — before anyone has hung up."
      />

      <H2 id="connect">Connecting Google Calendar</H2>

      <Steps>
        <Step n="1" title="Open Integrations and filter to Calendar">
          The <strong>Google Calendar</strong> tile is marked <em>Available</em>.
        </Step>
        <Step n="2" title="Click Connect">
          You are sent to Google&rsquo;s consent screen. Sign in with the account whose calendar
          should hold the bookings, and grant access.
        </Step>
        <Step n="3" title="Confirm">
          You come back to Integrations with{" "}
          <em>Google Calendar connected successfully</em> and the tile now showing{" "}
          <strong>Connected</strong>. Events are created on that account&rsquo;s primary calendar.
        </Step>
      </Steps>

      <Note tone="info" title="Calendar connections have no Test Connection">
        Unlike messaging providers, a connected calendar only offers <strong>Disconnect</strong> in
        its menu. To verify it works, run a workflow and check the calendar.
      </Note>

      <Note tone="warning" title="Cal.com does not work">
        Cal.com appears on the Calendar filter but is disabled — its tile shows{" "}
        <strong>Soon</strong> and cannot be clicked. The adapter behind it is a placeholder: asking
        it to create an event raises <em>Cal.com integration is not yet available</em>. Google
        Calendar is the only working option.
      </Note>

      <H2 id="template">Setting up a booking template</H2>

      <P>
        A calendar template holds the shape of the meeting so the workflow does not have to. Create
        one from the Integrations screen, under calendar templates.
      </P>

      <Table
        head={["Field", "What it does"]}
        rows={[
          ["Template Name", "For you — e.g. \"Restaurant Booking\". Required."],
          ["Voice Agent", "Which agent's calls this template applies to. Required."],
          ["Event Title", "The calendar event title. Supports variables, e.g. Meeting with {{lead.firstName}}. Required."],
          ["Event Keyword/Tag", "Prefixed to the title so bookings are identifiable in a busy calendar. Defaults to [BOOKING]."],
          ["Event Description", "The body of the calendar event. Supports variables."],
          ["Duration (minutes)", "How long to block out. Defaults to 60."],
          ["Start Time Field", "Which piece of data captured on the call holds the agreed time. Defaults to call_later_datetime."],
        ]}
      />

      <P>
        Two switches decide who hears about it. <strong>Send meeting link</strong> creates a Google
        Meet link on the event. <strong>Internal booking</strong> makes it a private block on your
        own calendar — no attendee is added and the customer gets no invite. Leave it off and the
        lead&rsquo;s email address is invited.
      </P>

      <H3 id="start-time">Where the time comes from</H3>

      <P>
        The Start Time Field is the part people get wrong. During a call, your assistant captures
        structured data — including, if you have configured it, the date and time the customer
        agreed to. The template reads that field. It must resolve to a real date and time, or the
        action fails with an error naming the field it tried and listing what data the call did
        capture, which is usually enough to spot the mismatch.
      </P>

      <Note tone="tip" title="Check the field name matches your assistant">
        The default, <C>call_later_datetime</C>, only works if your assistant on Bolcho AI actually
        captures a field by that name. If your assistant calls it something else, put that name in
        Start Time Field.
      </Note>

      <H2 id="workflow">Booking from a workflow</H2>

      <Steps>
        <Step n="1" title="Trigger on the right outcome">
          Build a workflow with a <strong>Call Outcome</strong> trigger set to the outcome that
          means a meeting was agreed.
        </Step>
        <Step n="2" title="Add Create Calendar Event">
          Drag it onto the canvas. Choose your connected Google Calendar as the provider — this is
          required, the action fails without it — and select the calendar template.
        </Step>
        <Step n="3" title="Override anything you need to">
          The action can override the template&rsquo;s title, description, duration, attendee email
          and both switches. Anything left alone comes from the template.
        </Step>
        <Step n="4" title="Publish and test">
          Run one real call through it and check both the calendar and the workflow&rsquo;s
          execution history.
        </Step>
      </Steps>

      <P>
        When the event is created, the booking is also recorded on the lead, which is what puts it on
        the Bookings screen.
      </P>

      <H2 id="bookings">The Bookings screen</H2>

      <P>
        Open <strong>Bookings</strong> from the sidebar. It lists every lead that has a booked
        meeting, newest commitments first, under the heading{" "}
        <strong>Booked meetings</strong>.
      </P>

      <UL>
        <li>Each row shows the lead, the meeting date and time, and the voice agent it came from.</li>
        <li>Rows are marked by status, so upcoming and past meetings are distinguishable at a glance.</li>
        <li>Expand a row to see the structured data the call captured alongside the booking.</li>
        <li>Search by name, email or phone; filter by date range and by voice agent.</li>
        <li>A calendar view sits alongside the list for the same period.</li>
      </UL>

      <Note tone="info" title="Bookings comes from workflow runs">
        A meeting only appears here if a Create Calendar Event action ran successfully for that lead.
        An outcome that means &ldquo;interested, book later&rdquo; with no workflow behind it shows
        up in your call logs but not on Bookings.
      </Note>

      <NextUp href="/docs/team" label="Team & roles" />
    </>
  )
}
