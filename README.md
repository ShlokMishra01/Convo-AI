<p align="center">
  <img src="docs/assets/convo-ai-banner.svg" alt="Convo AI - Talk. Understand. Act." width="100%">
</p>

# Convo AI

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-20+-339933.svg)](https://nodejs.org/)
[![Next.js](https://img.shields.io/badge/Next.js-15-000000.svg)](https://nextjs.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7-47A248.svg)](https://www.mongodb.com/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED.svg)](https://docs.docker.com/compose/)

Convo AI is a self-hosted conversation and voice CRM for turning calls, leads, meetings, and customer interactions into structured data and next actions.

## Overview

The platform combines a Next.js web application, an Express and MongoDB API, and a Manifest V3 Google Meet companion extension.

Its implementation includes lead and contact management, conversation intelligence, call workflows, calendar scheduling, lead-source integrations, workflows, analytics, agency and partner administration, and workspace configuration.

## Key Features

- Lead, contact, pipeline, category, list, and outcome management
- Conversation uploads, summaries, audio processing, and conversation-based actions
- Call logs, call configuration, analytics, usage, and billing-related views
- Google Meet tab-audio capture with consent-controlled, batch transcription
- Google, HubSpot, Zoho, Facebook Lead Ads, email, WhatsApp, webhook, and calendar integrations
- Workflow configuration, templates, media management, and dashboard settings
- Super-admin, agency, partner, role, domain, and workspace controls
- REST API health reporting and MongoDB-backed queue support

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | Next.js 15, React 18, JavaScript, Tailwind CSS |
| Backend | Node.js, Express |
| Database | MongoDB with Mongoose |
| Other services | Redis/Bull for optional queues, Agenda with MongoDB by default |
| Data and UI | TanStack React Query, Zustand, Radix UI, Recharts, FullCalendar |
| Browser extension | Chrome Manifest V3 |
| Containers | Docker, Docker Compose |

- **Frontend:** Next.js 15, React 18, JavaScript, Tailwind CSS
- **Backend:** Node.js, Express
- **Database:** MongoDB with Mongoose
- **Other services:** Redis/Bull for optional queues, Agenda with MongoDB by default
- **Languages:** JavaScript and SQL

## Architecture

```text
Browser / Chrome Extension
          |
          v
Next.js Frontend (port 3000)
          |
          v
Express REST API (port 3500)
          |
          v
MongoDB (port 27017)
```

The browser extension sends authenticated conversation and audio requests to the backend. The frontend communicates with the backend through `NEXT_PUBLIC_API_URL`. Backend secrets and provider credentials remain server-side in environment variables or encrypted workspace configuration.

## Repository Structure

```text
.
|-- NbProdBackend/
|   |-- index.js
|   |-- src/
|   |   |-- controllers/
|   |   |-- models/
|   |   |-- routes/v1/
|   |   |-- services/
|   |   |-- providers/
|   |   |-- middlewares/
|   |   `-- config/
|   |-- scripts/
|   `-- tests/
|-- NbProdFrontend/
|   |-- src/app/
|   |-- src/components/
|   |-- src/contexts/
|   |-- src/hooks/
|   `-- public/
|-- NbProdExtension/meet-companion/
|-- docs/
|   |-- assets/
|   `-- integrations/
|-- docker-compose.yml
|-- deploy.sh
`-- scripts/
```

## Backend

The backend is an Express application in [NbProdBackend](NbProdBackend/) with route modules mounted under `/auth`, `/lead`, `/calls`, `/api`, `/super-admin`, and `/api/integrations`.

The API exposes health checks at:

- `GET /` for a basic running status
- `GET /api/health` for API and MongoDB status

The backend package provides:

| Command | Purpose |
|---|---|
| `npm run dev` | Start with Nodemon |
| `npm start` | Start `index.js` |
| `npm test` | Run Node test files |
| `npm run seed` | Seed test data |
| `npm run seed:agencies` | Seed agency data |
| `npm run seed:all` | Seed the combined test dataset |

## Frontend

The frontend is a Next.js 15 application in [NbProdFrontend](NbProdFrontend/).

It provides dashboards for leads, conversations, call intelligence, calendar, workflows, integrations, billing views, administration, and partner management.

| Command | Purpose |
|---|---|
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |
| `npm run lint` | Run the configured lint script |

## Google Meet Extension

The Chrome extension is located in [NbProdExtension/meet-companion](NbProdExtension/meet-companion/).

It uses Manifest V3, tab audio capture, user consent, and 30-second MediaRecorder batches. The extension uploads chunks to the backend for transcription and conversation processing. Audio capture does not start automatically.

For installation and behavior, see [the extension README](NbProdExtension/meet-companion/README.md).

## Prerequisites

- Node.js 20 or later
- npm
- MongoDB 7 or a compatible hosted MongoDB deployment
- Docker and Docker Compose for the containerized setup
- Chrome for the optional Google Meet companion extension

## Docker Setup

Copy the backend environment template:

```bash
cp NbProdBackend/.env.example NbProdBackend/.env
```

Set the required values, at minimum:

```text
MONGODB_URI
ACCESS_TOKEN
REFRESH_TOKEN
ENCRYPTION_KEY
PORT
BACKEND_URL
FRONTEND_URL
NODE_ENV
```

Start the complete local stack:

```bash
docker compose up --build
```

The Compose configuration serves:

| Service | URL |
|---|---|
| Frontend | `http://localhost:3000` |
| Backend | `http://localhost:3500` |
| MongoDB | `mongodb://localhost:27017/bolchocrm` |

MongoDB data is stored in the `mongo-data` Docker volume.

To stop the stack:

```bash
docker compose down
```

## Local Development

Start MongoDB locally or provide a hosted `MONGODB_URI`.

Terminal 1:

```bash
cd NbProdBackend
npm install
cp .env.example .env
npm run dev
```

Terminal 2:

```bash
cd NbProdFrontend
npm install
npm run dev
```

For the frontend, copy [NbProdFrontend/.env.example](NbProdFrontend/.env.example) to `.env.local` if an environment override is needed.

The default local service URLs are:

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:3500`

## Environment Variables

Backend configuration is documented in [NbProdBackend/.env.example](NbProdBackend/.env.example). Keep `.env` files out of version control.

| Category | Examples |
|---|---|
| Required server settings | `MONGODB_URI`, `ACCESS_TOKEN`, `REFRESH_TOKEN`, `ENCRYPTION_KEY`, `PORT`, `BACKEND_URL`, `FRONTEND_URL`, `NODE_ENV` |
| Script credentials | `SUPER_ADMIN_PASSWORD`, `AGENCY_OWNER_PASSWORD`, `SEED_PASSWORD`, `BOLCHO_TOKEN` |
| AI analysis | `GROQ_API_KEY`, `GEMINI_API_KEY`, `GROQ_ANALYSIS_MODEL`, `GEMINI_ANALYSIS_MODEL`, `GROQ_TRANSCRIPTION_MODEL` |
| Calling | `CALL_PROVIDER`, `VOLA_TOKEN`, `MAX_CALLS_PER_TICK`, `AUTO_DIAL_ENABLED` |
| Integrations | HubSpot, Zoho, Facebook, Google, AWS S3, SMTP, Razorpay, Redis, and Gupshup variable groups |

The integration setup guides are in [docs/integrations](docs/integrations/).

Only `NEXT_PUBLIC_*` values belong in the frontend. Public values must not contain secrets.

## Testing

Run the backend test suite:

```bash
cd NbProdBackend
npm test
```

Run a frontend production build:

```bash
cd NbProdFrontend
npm run build
```

The backend test suite uses Node's built-in test runner and is stored in [NbProdBackend/tests](NbProdBackend/tests/).

Seed scripts require their documented environment values rather than fixed development passwords.

## Deployment

For Docker deployments, configure production URLs in `NbProdBackend/.env` and the frontend build arguments in `docker-compose.yml`, then rebuild:

```bash
docker compose build
docker compose up -d
```

The repository includes [deploy.sh](deploy.sh) for a Linux host. It assumes the project is located at `/var/www/bolcho`, uses PM2 process names `bolcho-backend` and `bolcho-frontend`, and runs `npm install` plus `npm run build`. Review and adapt the paths and process names before running it on a server.

Frontend `NEXT_PUBLIC_*` variables are compiled at build time. Rebuild the frontend after changing its public API or site URL.

## Security

- Never commit `.env`, private keys, credentials, access tokens, or provider secrets
- Generate distinct random JWT secrets and a stable 32-character encryption key
- Rotate any credential that has already been exposed
- Use HTTPS and explicit CORS origins in production
- Configure OAuth redirect URLs to match deployed domains
- Review integration webhook signatures and provider secret validation before enabling integrations
- Keep MongoDB and Redis ports restricted outside local development
- Use strong, unique credentials for seed and administrative scripts

## Contributing

1. Create a focused branch from `main`.
2. Keep backend, frontend, extension, documentation, and configuration changes scoped.
3. Add or update tests for behavior that changes.
4. Run the relevant test suite or production build.
5. Review the diff for secrets and generated build artifacts.
6. Open a pull request with setup and verification details.

## License

Convo AI is licensed under the [GNU Affero General Public License v3.0](LICENSE).
