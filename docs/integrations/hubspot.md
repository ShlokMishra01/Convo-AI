# HubSpot

There are two ways to connect HubSpot. The **Private App token** path is simplest
and needs no developer app — good for a single organization. The **OAuth** path
gives a one-click "Connect with HubSpot" button, better if many workspaces connect.

## Option 1 — Private App token (no app, recommended for internal use)

1. In HubSpot, go to **Settings → Integrations → Private Apps → Create a private app**.
2. On the **Scopes** tab, enable at least `crm.objects.contacts.read` (add
   `crm.objects.contacts.write` if you'll push data back).
3. Create the app and copy the **access token** (starts with `pat-`).
4. In BolchoCRM, open **Lead Sources → HubSpot** and paste the token.

No `.env` changes are needed for this path.

## Option 2 — OAuth (one-click button)

1. Create an app in the [HubSpot Developer account](https://developers.hubspot.com/).
2. Set the redirect URL to:
   ```
   http://localhost:3500/api/lead-sources/hubspot/callback
   ```
   (swap in your real domain in production).
3. Copy the app's Client ID and Client Secret into your backend `.env`:
   ```
   HUBSPOT_CLIENT_ID=...
   HUBSPOT_CLIENT_SECRET=...
   HUBSPOT_REDIRECT_URL=http://localhost:3500/api/lead-sources/hubspot/callback
   ```
4. Restart the backend. The "Connect with HubSpot" button now appears.
