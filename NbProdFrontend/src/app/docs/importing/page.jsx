import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, C, Code, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "Importing leads & Do Not Call",
  description: "Import leads from a CSV, understand how duplicates are handled, and keep numbers off the dialler with the Do Not Call list.",
}

export default function ImportingPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Bringing in leads"
        title="Importing leads & Do Not Call"
        intro="A CSV is the fastest way to get a list in front of a voice agent. This page covers what the file needs to contain, what happens to duplicates, and how to make sure certain numbers are never called."
      />

      <H2 id="import">Importing a CSV</H2>

      <Note tone="warning" title="Pick the voice agent first">
        Choose a voice agent from the selector at the top of the Leads screen{" "}
        <em>before</em> you open the import dialog. Until you do, the dialog shows{" "}
        <strong>Voice Agent Required</strong> and will not let you download a template or import.
      </Note>

      <Steps>
        <Step n="1" title="Open Leads and click Import">
          The <strong>Import Leads</strong> dialog opens on step one,{" "}
          <strong>Upload CSV</strong>.
        </Step>
        <Step n="2" title="Download the sample template">
          Click <strong>Download Sample CSV Template</strong>. This is the important step — the
          template is generated live from the field schema of the agent you selected, so its column
          headers are exactly the ones that agent expects. Fill your data into it rather than
          inventing your own headers.
        </Step>
        <Step n="3" title="Upload the file">
          Drag it onto the drop zone or click <strong>Choose a CSV file to upload</strong>. It must
          be a <C>.csv</C> and under 10 MB.
        </Step>
        <Step n="4" title="Review and import">
          Step two, <strong>Review &amp; Import</strong>, shows how many leads and how many columns
          were found, with a preview of the rows. If a required column is missing or a required cell
          is blank you get told which one before anything is created.
        </Step>
      </Steps>

      <H3 id="columns">What the columns should be</H3>

      <P>
        There is no single fixed column list, because each voice agent has its own field schema. The
        downloaded template is the authority. If an agent has no custom schema, the default headers
        are:
      </P>

      <Table
        head={["Column", "Goes to", "Required"]}
        rows={[
          ["First Name", "firstName", "Yes"],
          ["Last Name", "lastName", "No"],
          ["Email", "email", "Yes"],
          ["Mobile Number", "phone", "Yes"],
          ["City", "city", "No"],
          ["Country", "country", "No"],
          ["Lead Source", "leadSource", "Yes"],
        ]}
      />

      <P>
        Columns you add that the schema does not know about are not rejected — they are stored on the
        lead as-is, so you can carry extra context through without losing it.
      </P>

      <Note tone="info" title="The voice agent is not a column">
        Do not add a Voice Agent or Category column. Even if the file has one it is ignored: every
        lead in the import is assigned to the agent you selected in the dialog. The dialog states
        this outright — <em>Voice Agent will be automatically set to</em> — followed by the agent
        name.
      </Note>

      <H3 id="duplicates">Duplicates</H3>

      <P>
        Leads are deduplicated on the <strong>phone number</strong>, scoped to your workspace and the
        voice agent. Before comparing, numbers are normalised: spaces and punctuation are stripped, a
        leading zero is dropped, and a bare 10-digit Indian number is given a <C>+91</C> prefix. So{" "}
        <C>098765 43210</C>, <C>9876543210</C> and <C>+919876543210</C> are all treated as the same
        person.
      </P>

      <UL>
        <li>An existing phone number under the same voice agent is skipped, not overwritten.</li>
        <li>The same number under a <em>different</em> voice agent is a separate lead — that is deliberate, so one contact can be worked by two campaigns.</li>
        <li>Email is not part of the duplicate check.</li>
        <li>If every row in the file already exists, the import fails with <strong>All leads already exist</strong>.</li>
      </UL>

      <Note tone="warning" title="Check the count after importing">
        The success toast reports the number of rows you uploaded, not the number actually created.
        Rows skipped as duplicates, and rows dropped for an unusable phone number, are not
        subtracted from it. Look at the lead count on the Leads screen to see the real figure.
      </Note>

      <H2 id="do-not-call">The Do Not Call list</H2>

      <P>
        Numbers on this list are never called. It lives under{" "}
        <strong>Settings → Do Not Call</strong>, and applies across every voice agent in the
        workspace.
      </P>

      <H3 id="dnc-import">Importing numbers</H3>

      <P>
        Click <strong>Import CSV</strong> and choose a file with a single column headed exactly{" "}
        <C>Phone numbers</C> — plural, capital P, lower-case n.
      </P>

      <Code label="do-not-call.csv">{`Phone numbers
+919876543210
+919812345678
+919900112233`}</Code>

      <P>
        Bolcho CRM reads the file and shows{" "}
        <em>&ldquo;N numbers ready to import&rdquo;</em>. Click <strong>Add to list</strong> to
        commit, or <strong>Cancel</strong> to back out. The table then lists each number with its
        status and the date it was added.
      </P>

      <Note tone="warning" title="A wrong header fails silently">
        If your column is headed <C>Phone</C> or <C>Mobile Number</C> instead of{" "}
        <C>Phone numbers</C>, the file parses to zero numbers and you get no error — the pending bar
        simply never appears. If nothing happens after choosing a file, check the header first.
      </Note>

      <H3 id="dnc-remove">Taking a number off the list</H3>

      <P>
        Find the row and click <strong>Allow</strong>. A confirmation appears —{" "}
        <em>Allow calls to this number?</em> — explaining that the number will be removed and can be
        called again by campaigns and workflows. Confirm with <strong>Allow calls</strong>. Any lead
        holding that number is un-flagged, put back into the processing stage and returned to the
        calling queue.
      </P>

      <P>
        You can also do this one lead at a time from the Leads table row menu, using{" "}
        <strong>Add to Do Not Call</strong> and <strong>Remove from Do Not Call</strong>.
      </P>

      <H3 id="dnc-behaviour">What happens at call time</H3>

      <P>
        When the queue reaches a lead that is on the list, no call is placed. The lead moves to the{" "}
        <strong>DND</strong> stage, the outcome is recorded as DND, and a system note explains why.
        Because that is a stage change, any workflow you have built on the DND stage will fire — a
        useful place to hang a notification.
      </P>

      <Note tone="warning" title="Match the format you store numbers in">
        Do Not Call entries are matched against a lead&rsquo;s phone number as written, without the
        normalisation used for duplicate checks. If your leads are stored as{" "}
        <C>9876543210</C> and you add <C>+919876543210</C> to the list, the lead will not be flagged.
        Import your Do Not Call numbers in the same format your leads use.
      </Note>

      <NextUp href="/docs/workflows" label="Workflows" />
    </>
  )
}
