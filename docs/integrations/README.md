# Connecting integrations

BolchoCRM pulls leads from external platforms. Because you self-host, **you create
your own developer app on each platform** and paste the credentials into your
backend `.env` (or, for some, directly into the CRM UI). If you don't configure an
integration, it simply won't appear in the app — nothing breaks.

| Integration | Guide | Needs a developer app? |
|-------------|-------|------------------------|
| HubSpot | [hubspot.md](hubspot.md) | Optional — a Private App token works with no app |
| Zoho | [zoho.md](zoho.md) | Optional — a per-workspace Self Client works with no server config |
| Facebook Lead Ads | [facebook.md](facebook.md) | Yes — a Meta app + a public HTTPS URL |
| Google (sign-in, calendar) | [google.md](google.md) | Yes — a Google Cloud OAuth client |

After setting credentials, restart the backend so it picks up the new `.env` values.
