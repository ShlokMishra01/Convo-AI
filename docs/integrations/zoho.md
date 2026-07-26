# Zoho CRM

Like HubSpot, Zoho offers a no-server-config path (**Self Client**, per workspace)
and an OAuth-app path (one-click button).

## Option 1 — Self Client (per workspace, no `.env`)

1. Go to the [Zoho API Console](https://api-console.zoho.com/) and create a
   **Self Client**.
2. Note the **Client ID** and **Client Secret**.
3. Generate a **grant token** (code) for the scope `ZohoCRM.modules.ALL` (or at
   least `ZohoCRM.modules.contacts.READ`).
4. In BolchoCRM, open **Lead Sources → Zoho** and enter the Client ID, Client
   Secret, and grant token. BolchoCRM exchanges these for access/refresh tokens
   and refreshes them automatically.

> Zoho grant tokens expire quickly (minutes) — generate it right before pasting.

## Option 2 — OAuth (one-click button)

1. In the Zoho API Console create a **Server-based Application**.
2. Set the authorized redirect URI to:
   ```
   http://localhost:3500/api/integrations/zoho/callback
   ```
3. Put the credentials in your backend `.env`:
   ```
   ZOHO_CLIENT_ID=...
   ZOHO_CLIENT_SECRET=...
   ZOHO_REDIRECT_URI=http://localhost:3500/api/integrations/zoho/callback
   ```
4. Restart the backend.

> Zoho is region-specific (`.com`, `.in`, `.eu`, …). Create the app in the same
> region as your Zoho account, or token exchange will fail.
