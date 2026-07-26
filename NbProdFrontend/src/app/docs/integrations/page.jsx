import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, C, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "WhatsApp, email & SMS",
  description: "Connect a messaging provider so your workflows can follow up by WhatsApp, email or SMS.",
}

export default function IntegrationsPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Acting on results"
        title="WhatsApp, email & SMS"
        intro="Bolcho CRM does not send messages itself — it sends them through your account with a provider you already use, so your sender identity, your templates and your deliverability stay yours. Connect a provider once, then any workflow can use it."
      />

      <P>
        Open <strong>Integrations</strong> from the sidebar. The header reads{" "}
        <em>Connect communication providers</em> with a count of how many you have connected, and a
        filter row across the top: <strong>All</strong>, <strong>Email</strong>,{" "}
        <strong>WhatsApp</strong>, <strong>SMS</strong>, <strong>Calendar</strong>.
      </P>

      <H2 id="providers">Which providers are supported</H2>

      <Table
        head={["Channel", "Providers"]}
        rows={[
          ["WhatsApp", "AiSensy, Gupshup, Interakt, Wati, 360dialog, Twilio WhatsApp"],
          ["Email", "Mailchimp, SendGrid, Resend, Postmark, Mailgun, MailerLite"],
          ["SMS", "Twilio, MessageBird, Vonage, Plivo"],
          ["Calendar", "Google Calendar"],
        ]}
      />

      <P>
        All of these have working send code behind them. What each one needs from you:
      </P>

      <Table
        head={["Provider", "Credentials it asks for"]}
        rows={[
          ["AiSensy", "API Key"],
          ["Gupshup", "API Key, App Name, Source Phone Number"],
          ["Interakt", "API Key"],
          ["Wati", "API Endpoint URL, API Key"],
          ["360dialog", "API Key"],
          ["Twilio WhatsApp", "Account SID, Auth Token, From Phone Number"],
          ["Mailchimp", "API Key, Server Prefix"],
          ["SendGrid", "API Key, Default From Email"],
          ["Resend", "API Key, Default From Email"],
          ["Postmark", "API Key, Default From Email"],
          ["Mailgun", "API Key, Domain, Default From Email"],
          ["MailerLite", "API Key"],
          ["Twilio", "Account SID, Auth Token, From Phone Number"],
          ["MessageBird", "API Key, Originator"],
          ["Vonage", "API Key, API Secret, From Name/Number"],
          ["Plivo", "Auth ID, Auth Token, Source Number"],
        ]}
      />

      <Note tone="warning" title="Only three tiles have a live Connect button">
        On the Integrations grid, only <strong>Mailchimp</strong>, <strong>AiSensy</strong> and{" "}
        <strong>Google Calendar</strong> show <em>Available</em>. Every other tile shows a{" "}
        <em>Soon</em> badge and a greyed-out button, even though the provider works. The workaround
        is below — the connect dialog itself supports all sixteen.
      </Note>

      <H2 id="connecting">Connecting a provider</H2>

      <Steps>
        <Step n="1" title="Open the connect dialog">
          Click <strong>Connect</strong> on the Mailchimp or AiSensy tile. The dialog opens on its
          last step, <strong>Configure</strong>, pre-filled with that provider.
        </Step>
        <Step n="2" title="If you wanted a different provider, click Back">
          That takes you to the <strong>Provider</strong> step, where every provider for the chosen
          channel is listed. Pick the one you actually want. Use <strong>Back</strong> once more to
          change the channel from the <strong>Type</strong> step.
        </Step>
        <Step n="3" title="Paste your credentials">
          Take them from the provider&rsquo;s own dashboard — the dialog links to each
          provider&rsquo;s documentation next to the field. Give the connection a display name so you
          can tell two accounts apart.
        </Step>
        <Step n="4" title="Set it as the default, if it is">
          Tick <strong>Set as default provider</strong>. Workflow actions that do not name a specific
          provider use the default for that channel, so it is worth having one per channel.
        </Step>
        <Step n="5" title="Test the connection">
          Once connected, open the provider&rsquo;s menu and choose{" "}
          <strong>Test Connection</strong>. You get{" "}
          <em>Connection test successful</em> or <em>Connection test failed</em> immediately. Do this
          before you rely on it in a workflow.
        </Step>
      </Steps>

      <P>
        Credentials are encrypted at rest. Removing a provider is{" "}
        <strong>Disconnect</strong> from the same menu, which deletes the stored connection.
      </P>

      <H2 id="templates">Templates</H2>

      <P>
        Messages are sent from templates, not free text — that is a requirement of WhatsApp in
        particular, and good practice everywhere else.
      </P>

      <H3 id="template-sync">Pulling templates in</H3>

      <P>
        Open <strong>Templates</strong> from the sidebar and click{" "}
        <strong>Sync All Templates</strong>. Bolcho CRM asks every connected provider for its
        templates and stores them locally. The list is tabbed by{" "}
        <strong>All / Email / WhatsApp / SMS</strong>, and each WhatsApp template shows its approval
        state from the provider — <strong>Approved</strong>, <strong>Pending</strong> or{" "}
        <strong>Rejected</strong>. You can only reliably send an approved one.
      </P>

      <Note tone="info" title="Templates are authored at the provider, not here">
        There is no template composer in Bolcho CRM and no way to submit a WhatsApp template for
        approval from it. Write and get your templates approved in AiSensy, Gupshup, Wati or
        wherever, then sync. You can add a manual entry with a template name and reference content,
        but that only points at a template that already exists on the provider&rsquo;s side.
      </Note>

      <H2 id="using">Using a provider in a workflow</H2>

      <Steps>
        <Step n="1" title="Add the send action">
          In the workflow builder, drag <strong>Send WhatsApp</strong>,{" "}
          <strong>Send Email</strong> or <strong>Send SMS</strong> onto the canvas after your
          trigger.
        </Step>
        <Step n="2" title="Choose the provider and template">
          Leave the provider unset to use the channel default, or name a specific one. Then pick the
          synced template.
        </Step>
        <Step n="3" title="Fill in the variables">
          Template parameters are mapped to lead fields. Use{" "}
          <C>{"{{lead.firstName}}"}</C>, <C>{"{{lead.phone}}"}</C> and the like; user fields work the
          same way, as <C>{"{{user.firstName}}"}</C>. Anything that does not resolve comes out empty
          rather than breaking the send.
        </Step>
        <Step n="4" title="Override the recipient if you need to">
          By default the message goes to the lead&rsquo;s own phone or email. Every send action lets
          you supply a fixed address instead — that is how you build an internal alert to your sales
          team rather than a message to the customer.
        </Step>
      </Steps>

      <H3 id="troubleshooting">When a send fails</H3>

      <UL>
        <li>Open the workflow&rsquo;s execution history — each failed action carries the provider&rsquo;s error message.</li>
        <li><strong>No default provider configured</strong> means the action did not name a provider and none is marked default for that channel.</li>
        <li>A WhatsApp send that fails on the template is almost always a template that is not approved, or parameters that do not match the number the template expects.</li>
        <li>An email that sends but never arrives is usually an unverified sender domain at the provider.</li>
      </UL>

      <NextUp href="/docs/calendar" label="Calendar & bookings" />
    </>
  )
}
