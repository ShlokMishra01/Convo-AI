# Google (Sign-in & Calendar)

Google powers optional social sign-in and calendar-based meeting booking. Both use
OAuth clients you create in Google Cloud.

## 1. Create OAuth credentials

1. In the [Google Cloud Console](https://console.cloud.google.com/), create (or
   pick) a project.
2. Configure the **OAuth consent screen** (External is fine for testing; add your
   own account as a test user).
3. Under **APIs & Services → Credentials**, create an **OAuth client ID** of type
   **Web application**.
4. Add these authorized redirect URIs (swap in your domain in production):
   ```
   http://localhost:3500/api/auth/google/callback
   http://localhost:3500/api/calendar/google/callback
   ```
5. For calendar features, also enable the **Google Calendar API** for the project.

## 2. Configure the backend `.env`

```
# Sign-in
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URL=http://localhost:3500/api/auth/google/callback

# Calendar (can reuse the same OAuth client or a separate one)
GOOGLE_CALENDAR_CLIENT_ID=...
GOOGLE_CALENDAR_CLIENT_SECRET=...
GOOGLE_CALENDAR_REDIRECT_URL=http://localhost:3500/api/calendar/google/callback
```

Restart the backend to apply.
