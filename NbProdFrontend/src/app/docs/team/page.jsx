import { DocsHeader, H2, H3, P, UL, Steps, Step, Note, Table, NextUp } from "@/components/docs/DocsKit"

export const metadata = {
  title: "Team & roles",
  description: "Add teammates to your workspace, understand what Owners and Members can each do, and allocate calling credits.",
}

export default function TeamPage() {
  return (
    <>
      <DocsHeader
        eyebrow="Workspace"
        title="Team & roles"
        intro="Everyone who can sign in to your workspace is listed on the Users screen. There are two roles — Owner and Member — and the difference is simple: the Owner runs the workspace, Members work the leads in it."
      />

      <H2 id="roles">Owner and Member</H2>

      <Table
        head={["", "Owner", "Member"]}
        rows={[
          ["See and work leads", "Yes", "Yes"],
          ["Make and review calls", "Yes", "Yes"],
          ["Create and edit voice agents", "Yes", "No"],
          ["Change call settings, outcomes and labels", "Yes", "No"],
          ["Connect lead sources and messaging providers", "Yes", "No"],
          ["Build workflows", "Yes", "No"],
          ["Add, edit, deactivate or remove users", "Yes", "No"],
          ["Allocate credits", "Yes", "No"],
          ["Manage the API key and the plan", "Yes", "No"],
        ]}
      />

      <P>
        The role descriptions in the product put it the same way: an Owner has{" "}
        <em>full access — billing, API key, team and all leads</em>, while a Member{" "}
        <em>works their own leads; cannot change workspace settings</em>.
      </P>

      <Note tone="info" title="One Owner per workspace">
        The Owner is whoever created the workspace. There is no role picker when you add someone, so
        every user you add is a Member — you cannot promote a second Owner from the interface, and
        the Owner cannot be deactivated or deleted.
      </Note>

      <H2 id="adding">Adding a teammate</H2>

      <P>
        Open <strong>Users</strong> from the sidebar. You see everyone who can sign in, with their
        role, credits, status and the date they were added. Click{" "}
        <strong>Invite user</strong>.
      </P>

      <Note tone="warning" title="It is not an email invitation">
        Despite the button&rsquo;s wording, nothing is emailed. You fill in a form that creates the
        account, including a <strong>Temporary password</strong> — and then you pass that password to
        your teammate yourself, over whatever channel you trust. They can change it from their
        account page once they are in. Do not put it in a group chat.
      </Note>

      <Steps>
        <Step n="1" title="Fill in who they are">
          First name, last name and email address are all required. The email is what they will sign
          in with.
        </Step>
        <Step n="2" title="Set a temporary password">
          At least six characters. Share it with them directly.
        </Step>
        <Step n="3" title="Set their rate per minute">
          This is how many credits a minute of connected call time costs for this user. It cannot be
          set below your workspace rate.
        </Step>
        <Step n="4" title="Adjust the optional settings">
          Company name, time zone, date and time format, currency and language all default to the
          workspace setting. Two switches control whether this user sees total cost and average price
          per call — leave them off if you would rather your team not see spend.
        </Step>
        <Step n="5" title="Create the user">
          They can sign in immediately. They start with <strong>zero credits</strong>, so they cannot
          make calls until you allocate some.
        </Step>
      </Steps>

      <H2 id="credits">Credits</H2>

      <P>
        Credits are the workspace&rsquo;s calling balance, and they are held in a pool the Owner
        distributes. The strip at the top of the Users screen shows{" "}
        <strong>Your credits</strong> — available to allocate — and{" "}
        <strong>Allocated to team</strong> across all users.
      </P>

      <Steps>
        <Step n="1" title="Open the user's row menu and choose Allocate credits">
          If your pool is empty the item reads <strong>No credits to allocate</strong> instead.
        </Step>
        <Step n="2" title="Enter an amount">
          The dialog shows your pool and their current balance side by side. You cannot transfer more
          than you hold.
        </Step>
        <Step n="3" title="Transfer">
          The credits leave your pool immediately and land on theirs.
        </Step>
      </Steps>

      <P>
        Credits are consumed at that user&rsquo;s rate per minute for connected call time. This is
        separate from your plan&rsquo;s monthly cap on calls analysed — both apply.
      </P>

      <Note tone="warning" title="Deleting a user does not return their credits">
        Whatever balance they are holding is gone, and it is not reversible. Move their credits back
        is not an option in the interface — so before deleting someone, consider{" "}
        <strong>Deactivate user</strong> instead, which blocks sign-in but keeps the account.
      </Note>

      <H3 id="managing">Managing existing users</H3>

      <UL>
        <li><strong>Edit user</strong> — change their details and rate.</li>
        <li><strong>Deactivate user</strong> — they can no longer sign in; the account and its history remain. <strong>Activate user</strong> reverses it.</li>
        <li><strong>Delete user</strong> — removes the account permanently.</li>
      </UL>

      <P>
        These three do not appear on the Owner&rsquo;s own row, which is deliberate — a workspace
        cannot be left without an Owner.
      </P>

      <H2 id="seats">Seats and your plan</H2>

      <P>
        The number of people who can be in a workspace is a plan limit. Free allows one, Starter
        three, Growth ten, and Enterprise is unlimited. Try to add someone beyond your cap and the
        creation is refused with a message naming your plan and its seat limit.
      </P>

      <NextUp href="/docs/plans" label="Plans & limits" />
    </>
  )
}
