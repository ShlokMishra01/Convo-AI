# Convo AI

Convo AI is a full-stack voice and conversation CRM platform for managing leads, calls, conversations, calendars, integrations, analytics, and automated follow-up workflows.

## Features

- AI-assisted call and conversation analysis
- Lead, contact, and pipeline management
- Inbound and outbound call workflows
- Google Meet companion extension
- Email, WhatsApp, HubSpot, Zoho, Facebook, and Google integrations
- Calendar scheduling and meeting templates
- Workspace, agency, partner, and role management
- Analytics, usage tracking, and reporting

## Project Structure

```text
.
|-- NbProdBackend/       Express API, services, models, and integration logic
|-- NbProdFrontend/      Next.js web application
|-- NbProdExtension/     Browser extension for Google Meet
|-- docs/                Integration and setup documentation
|-- scripts/             Release and maintenance scripts
|-- docker-compose.yml   Local MongoDB, backend, and frontend stack
`-- deploy.sh            Deployment helper
```

## Requirements

- Node.js 20 or later
- MongoDB
- Docker and Docker Compose for the containerized setup

## Quick Start with Docker

1. Copy the backend environment template:

   ```bash
   cp NbProdBackend/.env.example NbProdBackend/.env
   ```

2. Update the required values in `NbProdBackend/.env`.

3. Start the stack:

   ```bash
   docker compose up --build
   ```

4. Open `http://localhost:3000`.

The API runs on `http://localhost:3500`.

## Local Development

Install and run the backend:

```bash
cd NbProdBackend
npm install
npm run dev
```

Install and run the frontend in a separate terminal:

```bash
cd NbProdFrontend
npm install
npm run dev
```

Copy `NbProdBackend/.env.example` to `NbProdBackend/.env` and configure MongoDB plus any integrations before starting the backend.

## Testing

Run backend tests:

```bash
cd NbProdBackend
npm test
```

Run a frontend production build:

```bash
cd NbProdFrontend
npm run build
```

## Configuration

Backend configuration is documented in `NbProdBackend/.env.example`.

Integration setup guides are available in `docs/integrations/`.

## License

This project is licensed under the GNU Affero General Public License v3.0. See `LICENSE`.
