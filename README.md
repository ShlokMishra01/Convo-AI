# Conversation Agent

Conversation Agent turns meeting transcripts and recordings into organized conversation history, contact context, and reviewable next actions. It is self-hosted and provider-neutral at its core.

The product supports transcript paste and audio upload today. Audio is transcribed with Groq Whisper; conversation analysis uses Groq first and Gemini as a fallback. Suggested internal tasks stay inside the workspace. Emails and calendar events are proposals that require a human approval step before execution.

## Product flow

1. A signed-in workspace member imports a transcript or audio recording and confirms they are authorized to submit it.
2. The backend stores a private conversation record before processing. Audio is stored outside the public static directory with a configurable retention period.
3. Audio imports are transcribed with Groq. The agent analyzes the transcript, checks identity claims against quoted evidence, and uses up to five earlier conversations for that contact as context.
4. Identified people are matched within the current workspace. A valid phone may also create a legacy CRM lead, but imported leads are marked complete so they are not automatically called.
5. The agent creates internal tasks and external proposals. External proposals remain pending until a person approves them; execution has a second explicit step and is idempotently claimed to avoid concurrent duplicate sends.

## Repository map

```text
NbProdFrontend/                 Next.js app and authenticated workspace UI
  src/app/dashboard/conversations  Import, history, transcript, analysis, and action review
  src/app/dashboard/contacts       Workspace contact list
  src/app/dashboard/actions       Workspace action center
  src/app/allutils/lib/api.js      Axios API client with JWT and FormData handling
NbProdBackend/                  Express API and MongoDB models
  index.js                       Middleware, routes, database readiness, server startup
  src/routes/v1/conversationAgentRoutes.js
  src/controllers/conversationAgentController.js
  src/services/conversationAgentService.js
  src/services/aiProvider.js      Groq analysis/transcription and Gemini fallback
  src/models/conversationModel.js
  src/models/conversationContactModel.js
  src/models/conversationActionModel.js
  src/utils/tenantScope.js        JWT-derived workspace access rules
  storage/conversations/         Private audio by default (not served as static files)
```

The older CRM, lead-source, calendar, and calling routes remain in the repository for existing installations. They are not the primary product navigation. Automatic outbound calling is disabled unless `AUTO_DIAL_ENABLED=true` is explicitly set.

## Run locally

Requirements: Node.js 20+, MongoDB 7+, and npm.

1. Create a local MongoDB data directory and start MongoDB on `127.0.0.1:27017`.
2. Copy `NbProdBackend/.env.example` to `NbProdBackend/.env`. Set a MongoDB URI, different random `ACCESS_TOKEN` and `REFRESH_TOKEN` values, and a stable 32-character `ENCRYPTION_KEY`.
3. Add a server-side `GROQ_API_KEY`; optionally add `GEMINI_API_KEY` for fallback. Never put either key in a `NEXT_PUBLIC_*` variable or commit `.env`.
4. Install and start the backend:

   ```powershell
   cd NbProdBackend
   npm install
   npm run dev
   ```

5. In another terminal, configure `NbProdFrontend/.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:3500`, then install and start it:

   ```powershell
   cd NbProdFrontend
   npm install
   npm run dev
   ```

6. Open `http://localhost:3000`, create an account, sign in, then open **Conversations**. The **Run sample** button exercises the synthetic demo transcript without consuming an AI key.

MongoDB and app ports can be changed through `MONGODB_URI`, `PORT`, `BACKEND_URL`, `FRONTEND_URL`, and `NEXT_PUBLIC_API_URL`. CORS permits the configured frontend origin and localhost during development.

## Conversation API

All workspace routes below require the normal bearer JWT. Tenant ownership is derived from the verified token, never from a workspace ID supplied by the browser.

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/conversations` | Import transcript or multipart audio; requires `consentConfirmed=true` |
| `GET` | `/api/conversations` | List workspace conversations (transcripts omitted from list response) |
| `GET` | `/api/conversations/:id` | Read one conversation and its transcript/analysis |
| `GET` | `/api/conversations/:id/audio` | Read private audio with workspace authorization |
| `DELETE` | `/api/conversations/:id` | Delete conversation, its actions, and its private audio |
| `GET` | `/api/conversations/contacts` | List contacts created from conversation history |
| `GET` | `/api/conversations/actions` | List workspace tasks and approval proposals |
| `PATCH` | `/api/conversations/actions/:id` | Complete tasks, approve/reject proposals, or execute an approved email |
| `POST` | `/api/integrations/google-meet/sync` | Manually import available Meet transcripts after OAuth and user authorization |

`POST /api/conversations` accepts JSON or multipart form data. Useful JSON fields are `transcript`, `title`, `source`, `sourceLabel`, `participants`, `startedAt`, `durationSeconds`, `externalConversationId`, `idempotencyKey`, `consentConfirmed`, and `sourceMetadata`. Audio uploads use an `audio` file field; accepted formats are flac, mp3, mp4, mpeg, mpga, m4a, ogg, wav, and webm, up to 25 MB. Repeated external IDs and idempotency keys return the original record rather than duplicating it.

An import may return `202` with a persisted record and `processingStatus: "failed"` if the AI provider is unavailable. The failure is shown in the UI; the source is retained for investigation rather than reporting a fabricated success.

## AI and execution configuration

`GROQ_API_KEY` powers Whisper transcription and primary analysis. `GEMINI_API_KEY` is the analysis fallback. Workspace keys configured in the existing account settings take precedence and are encrypted at rest. The model names can be changed with `GROQ_ANALYSIS_MODEL`, `GROQ_TRANSCRIPTION_MODEL`, and `GEMINI_ANALYSIS_MODEL`.

`CONVERSATION_RETENTION_DAYS` defaults to 90 (configurable from 1 to 3650 days). Expired conversations, related action records, and stored audio are removed by the backend cleanup task. `CONVERSATION_STORAGE_DIR` can point to a private mounted volume.

Email sending needs `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, and optionally `SMTP_FROM`. The AI proposal is editable by the user, requires approval, then requires a separate **Send approved email** action. Calendar proposals remain safely queued until a real calendar account integration is connected; the API reports that missing connection instead of claiming an event was created.

## Integration boundaries

- **Google Meet:** the Integrations page can reauthorize the existing Google account with the Meet read-only scope and manually sync completed conference records, transcript entries, and participants from the last 30 days. The user must affirm authorization before sync. This is a manual sync; automatic completed-meeting notifications and Meet recording downloads are not implemented. Google transcript availability depends on the meeting and account settings, and transcript entries are available for a limited period.
- **Zoom:** automatic transcript/recording ingestion is not implemented yet. A real deployment needs a Zoom OAuth app, cloud-recording/transcript permissions, a reachable webhook URL, signature validation, and transcript retrieval. Use universal import until that adapter is configured.
- **WhatsApp Business Calling:** the platform exposes call signaling and real-time media negotiation, but this app does not yet consume the live media feed or receive recordings. Personal WhatsApp audio is never captured. Use universal import for an authorized transcript or recording supplied by an approved calling stack.
- **PBX and telephony:** universal transcript/audio import works; provider-specific signed webhook adapters are not implemented yet.

The existing integrations section is available for legacy email, messaging, calendar, and lead-source connectors. Provider SDK calls and tokens stay on the backend. An existing Google Calendar connection alone is not enough; reauthorize it through the new Integrations page to grant Meet read access.

## Security and operations

- Conversation, contact, and action records are scoped by `agencyId`; regular users see their own records, while workspace managers can see their workspace.
- JWT claims determine the acting user and workspace. Client-supplied IDs do not widen access.
- Private audio is not served from `/uploads` or another public static route. Use the authenticated audio endpoint.
- The demo uses synthetic content. Real imports require an explicit authorization confirmation.
- Keep `.env` files, provider keys, SMTP passwords, and signing keys out of source control and client bundles. Rotate any key that was pasted into a chat or otherwise exposed.
- Back up MongoDB and the private audio storage volume together. Retention deletes expire records and their audio; it does not replace a backup policy.
- Outbound voice dialing is disabled by default. Enabling `AUTO_DIAL_ENABLED=true` opts back into the legacy calling scheduler.

## Verification

The frontend is Next.js 15 and the backend is Express 4 with Mongoose 8. Run `npm run build` in `NbProdFrontend` to verify the production bundle. Backend files use CommonJS and can be syntax checked with `node --check <file>`.

## License

This repository is licensed under AGPL-3.0-only. See [LICENSE](LICENSE).
