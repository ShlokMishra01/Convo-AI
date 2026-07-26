import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, C, Code, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "Lead sources",
  description: "Connect a webhook, Meta Lead Ads, HubSpot or Zoho so leads arrive in Bolcho CRM automatically.",
}

export default function LeadSourcesPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Bringing in leads"
        title="Connecting lead sources"
        intro="A lead source is a live connection that drops new leads into a voice agent without anyone touching a spreadsheet. Open Lead Sources from the sidebar — you get a grid of providers grouped into CRM, Ads, Marketplace and Custom, with a badge on each showing whether it is connected."
      />

      <P>
        Four sources are built today: <strong>Webhook</strong>, <strong>Meta (Facebook) Lead
        Ads</strong>, <strong>HubSpot</strong> and <strong>Zoho CRM</strong>. The other tiles in the
        grid — Salesforce, Google Ads, IndiaMART, JustDial, REST API — are marked{" "}
        <strong>Coming Soon</strong> and cannot be clicked.
      </P>

      <Note tone="tip" title="IndiaMART and JustDial today">
        Both platforms can post to a URL. Use the Webhook source and paste the generated URL into
        them — that is exactly what the Webhook screen suggests you do.
      </Note>

      <P>
        Whichever source you use, every incoming lead is checked for duplicates first. If a lead with
        the same phone number already exists under the same voice agent, it is counted as a duplicate
        and skipped rather than created twice.
      </P>

      <H2 id="webhook">Webhook</H2>

      <P>
        A webhook gives you a unique URL. Anything that can send an HTTP POST — Zapier, Make, a
        website form, IndiaMART, your own backend — can push leads into Bolcho CRM through it. You
        can create as many endpoints as you like; one per source is the tidiest arrangement.
      </P>

      <Steps>
        <Step n="1" title="Open Lead Sources → Webhook, then click New Webhook">
          The Custom Webhooks screen lists your existing endpoints with counts for ingested,
          duplicates and failed.
        </Step>
        <Step n="2" title="Name it">
          Something you will recognise later — &ldquo;IndiaMart Leads&rdquo;, &ldquo;Website form&rdquo;.
        </Step>
        <Step n="3" title="Choose which voice agent the leads go to">
          As soon as you pick one, the dialog shows <strong>Fields your tool must send</strong> —
          the live field schema for that agent, split into Required and Optional, with the exact
          JSON key name and an example value for each. Send those key names and no mapping setup is
          needed.
        </Step>
        <Step n="4" title="Say how your tool sends the data">
          Three shapes are supported. <strong>Single lead</strong> puts one lead directly in the
          body — pick this if unsure. <strong>Lead inside a wrapper</strong> is for tools that nest
          it under a key such as <C>data</C>; you type that key name. <strong>Multiple leads at
          once</strong> is for a list under a key such as <C>leads</C>.
        </Step>
        <Step n="5" title="Copy the URL and the signing secret">
          Both appear once, on the success screen. The secret is never shown again — save it before
          you close the dialog. If you lose it, use <strong>Regenerate Secret</strong> from the
          endpoint&rsquo;s menu and update your tool.
        </Step>
      </Steps>

      <H3 id="webhook-payload">What to send</H3>

      <P>
        POST JSON to the URL. <C>phone</C> is the only field that is genuinely mandatory —
        a lead without one is rejected. A typical single-lead body looks like this:
      </P>

      <Code label="POST /api/lead-sources/webhook/ingest/&lt;token&gt;">{`{
  "firstName": "Priya",
  "lastName": "Sharma",
  "phone": "9876543210",
  "email": "priya@example.com",
  "city": "Pune",
  "leadSource": "Website form"
}`}</Code>

      <P>
        The endpoint replies immediately with <C>{`{ "status": "received" }`}</C> and processes the
        leads in the background, because most sending tools time out quickly. To see what actually
        happened, open <strong>View Logs</strong> on the endpoint card.
      </P>

      <Note tone="info" title="Test before you go live">
        <strong>Test Payload</strong> on the endpoint menu runs a dry run: it pushes your JSON
        through the same mapping pipeline and shows you field by field what it resolved to, without
        creating a lead.
      </Note>

      <H3 id="webhook-signature">Signing requests</H3>

      <P>
        Signature checking is <strong>on by default</strong>. Your tool computes an HMAC-SHA256 of
        the exact request body using the secret, and sends it in the{" "}
        <C>x-webhook-signature</C> header as <C>sha256=&lt;hex&gt;</C>. A request with no signature
        is rejected with a message telling you to either sign it or turn the requirement off.
      </P>

      <Code label="Node.js">{`const crypto = require("crypto");

const secret = "YOUR_WEBHOOK_SECRET";
const body = JSON.stringify({ firstName: "Priya", phone: "9876543210" });

const sig = "sha256=" + crypto
  .createHmac("sha256", secret)
  .update(body)
  .digest("hex");

fetch(WEBHOOK_URL, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "X-Webhook-Signature": sig,
  },
  body,
});`}</Code>

      <P>
        The endpoint card carries a <strong>How to sign requests</strong> panel with the same snippet
        in Node.js, Python and cURL, pre-filled with your URL — hand it to whoever is wiring up the
        sending side. If your tool cannot sign requests at all, switch{" "}
        <strong>Require signature</strong> off on the endpoint. The badge changes from{" "}
        <strong>Enforced</strong> to <strong>Optional</strong>, which is fine for testing but worth
        turning back on for production.
      </P>

      <Table
        head={["Limit", "Behaviour"]}
        rows={[
          ["Rate", "60 requests per minute per endpoint. Over that returns HTTP 429."],
          ["Paused endpoint", "Returns HTTP 403 — leads are rejected, not held."],
          ["Deleted endpoint", "Returns HTTP 404. Leads already imported are untouched."],
        ]}
      />

      <H2 id="meta">Meta (Facebook) Lead Ads</H2>

      <P>
        This pulls leads straight out of your Facebook lead gen forms. Open{" "}
        <strong>Lead Sources → Facebook Lead Ads</strong> and click{" "}
        <strong>Connect with Facebook</strong>. You sign in with Facebook and grant access to the
        Pages whose forms you want to read — that is the whole connection step.
      </P>

      <P>
        Once connected you add one or more <strong>sync configurations</strong>. Each one answers
        four questions:
      </P>

      <UL>
        <li><strong>Facebook Page</strong> — which Page the form lives on.</li>
        <li><strong>Lead Gen Form</strong> — which form on that Page.</li>
        <li><strong>Target Voice Agent</strong> — where the leads land.</li>
        <li>
          <strong>Map Facebook Fields → CRM Fields</strong> — the form&rsquo;s questions on the left,
          your agent&rsquo;s fields on the right. Map at minimum the phone number.
        </li>
      </UL>

      <P>
        Then pick a <strong>Sync Mode</strong>: <em>Manual — sync only when I click</em>, or{" "}
        <em>Polling — sync automatically</em> with a <strong>Polling Interval</strong> in minutes
        (5 to 1440; 5 minutes is the sensible floor). Each config keeps its own counts and its own
        log, reachable from the config&rsquo;s menu.
      </P>

      <Note tone="warning" title="One form, one config">
        A sync config is tied to a single form. If you run five lead ads with five different forms,
        add five configs — they can all point at the same voice agent.
      </Note>

      <H2 id="hubspot">HubSpot</H2>

      <P>
        HubSpot is the deepest of the four: it pulls contacts in <em>and</em> pushes call results
        back. Open <strong>Lead Sources → HubSpot</strong>, click Connect, and authorise through
        HubSpot&rsquo;s OAuth screen. You are returned to Bolcho CRM with a{" "}
        <strong>HubSpot connected!</strong> confirmation.
      </P>

      <H3 id="hubspot-pull">Pulling contacts in</H3>

      <P>Add a sync config and work through the two steps:</P>

      <Steps>
        <Step n="1" title="Pick the source">
          <strong>Contact List</strong> lets you search and choose a specific HubSpot list.{" "}
          <strong>All Contacts</strong> takes everything. You get a preview of real rows before you
          commit.
        </Step>
        <Step n="2" title="Map and configure">
          Choose <strong>Assign to Voice Agent</strong>, give the config a name, then map HubSpot
          properties onto your agent&rsquo;s fields. Under <strong>Sync Settings</strong> set{" "}
          <strong>Sync Mode</strong> to Manual or Auto-Polling (with a{" "}
          <strong>Polling Interval</strong> in minutes), and toggle{" "}
          <strong>Skip duplicate phone numbers</strong> and{" "}
          <strong>Auto-add to calling queue</strong>.
        </Step>
      </Steps>

      <P>
        You can also add filters so only contacts matching a condition are pulled — useful when you
        want a slice of a large list rather than the whole thing.
      </P>

      <H3 id="hubspot-push">Pushing call results back</H3>

      <P>
        Turn on <strong>Enable Push-Back</strong> and after each analysed call Bolcho CRM writes
        back to the matching HubSpot contact. Each section is independent — one failing does not
        block the others.
      </P>

      <Table
        head={["Section", "What it writes to HubSpot"]}
        rows={[
          ["Outcome Sync", "Sets a HubSpot contact property you name to the call outcome."],
          ["Lifecycle Stage Sync", "Moves the contact's lifecycle stage based on the outcome."],
          ["Call Activity Sync", "Logs the AI call on the contact timeline. Optionally include the summary, the transcript and the recording URL."],
          ["Field Push Mapping", "Pushes structured data captured on the call into HubSpot properties."],
          ["Deal Creation", "Creates a deal on the outcomes you list, in the pipeline and stage you choose, using a deal name template."],
          ["List Management", "Adds or removes the contact from HubSpot lists depending on the outcome."],
        ]}
      />

      <Note tone="info" title="Push-back is per sync config">
        It only runs for leads that came in through that HubSpot config. A lead imported from CSV
        has nothing in HubSpot to write back to.
      </Note>

      <H2 id="zoho">Zoho CRM</H2>

      <P>
        Zoho connects through OAuth from its own screen at{" "}
        <strong>Integrations → Zoho CRM</strong>, where you click Connect, authorise, and can then
        turn syncing on or off and review the leads it pulled.
      </P>

      <Note tone="warning" title="Zoho sits outside the Lead Sources grid">
        On the Lead Sources screen the Zoho CRM tile is marked <strong>Coming Soon</strong> and is
        not clickable — the working Zoho screen is the older one under Integrations. It also does not
        use the sync-config, field-mapping and logging machinery the other three sources share.
        Treat it as usable but rough, and prefer a Webhook if you want full control over mapping.
      </Note>

      <H2 id="checking">Checking that leads arrived</H2>

      <UL>
        <li>Each connection card shows counts: ingested, duplicates and failed.</li>
        <li><strong>View Logs</strong> on any endpoint or sync config opens a run-by-run history.</li>
        <li>A failed run puts the error message directly on the card.</li>
        <li>The leads themselves show up under Leads, filtered to the voice agent you targeted.</li>
      </UL>

      <NextUp href="/docs/importing" label="Importing leads & Do Not Call" />
    </>
  )
}
