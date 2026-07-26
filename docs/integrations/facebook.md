# Facebook Lead Ads

Facebook has **no token-only path** — you must create a Meta app, and it needs a
**public HTTPS URL** (Facebook rejects `localhost` for live apps). For local
testing, expose your backend with a tunnel such as
[`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)
or `ngrok`.

## 1. Create the Meta app

1. At [developers.facebook.com](https://developers.facebook.com/apps/), create an
   app of type **Business**.
2. Add the **Facebook Login for Business** product.
3. Under **Facebook Login for Business → Configurations**, create a configuration
   with the permissions `leads_retrieval`, `pages_show_list`, and
   `pages_manage_metadata`. Note its **Configuration ID**.
4. From **App settings → Basic**, copy the **App ID** and **App Secret**.

## 2. Set your public URL

Start a tunnel to your backend (port 3500) and note the HTTPS URL, e.g.
`https://something.trycloudflare.com`. Then in the Meta app:

- **App Domains**: add the tunnel host.
- **Facebook Login → Valid OAuth Redirect URIs**: add
  `https://<your-tunnel>/api/lead-sources/facebook/callback`.

## 3. Configure the backend `.env`

```
FACEBOOK_APP_ID=...
FACEBOOK_APP_SECRET=...
FACEBOOK_CONFIG_ID=...
FACEBOOK_REDIRECT_URI=https://<your-tunnel>/api/lead-sources/facebook/callback
FACEBOOK_WEBHOOK_VERIFY_TOKEN=<any-random-string-you-choose>
```

Generate the verify token with `openssl rand -hex 24`.

## 4. Set up the webhook (for real-time lead delivery)

In the Meta app under **Webhooks → Page**, subscribe to the `leadgen` field with:

- **Callback URL**: `https://<your-tunnel>/api/lead-sources/facebook/webhook`
- **Verify Token**: the same `FACEBOOK_WEBHOOK_VERIFY_TOKEN` value.

## 5. Connect

Restart the backend, open **Lead Sources → Facebook**, click Connect, and choose
the Page whose lead forms you want to import. New leads then flow in automatically.

> All four `FACEBOOK_*` app values are required — the integration is hidden until
> every one is set.
