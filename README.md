# Convo AI

<p align="center">
  <img src="docs/assets/convo-ai-banner.png" alt="Convo AI — Talk. Understand. Act." width="100%" />
</p>

<p align="center">
  <strong>Talk. Understand. Act.</strong>
  <br />
  An AI-powered voice and conversation CRM platform.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Platform-Web%20Application-white?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/Backend-Node.js%20%7C%20Express-white?style=flat-square" alt="Backend" />
  <img src="https://img.shields.io/badge/Frontend-Next.js-white?style=flat-square" alt="Frontend" />
  <img src="https://img.shields.io/badge/Database-MongoDB-white?style=flat-square" alt="Database" />
  <img src="https://img.shields.io/badge/License-AGPL--3.0-white?style=flat-square" alt="License" />
</p>

---

## Overview

Convo AI is a full-stack voice and conversation CRM platform designed to help businesses manage customer interactions, understand conversations, organize leads, and automate follow-up activities from a centralized workspace.

It brings conversation intelligence and customer relationship management together in one platform. Users can manage contacts, handle inbound and outbound call workflows, analyze conversations using AI, monitor performance through analytics, schedule meetings, and connect external business tools.

The platform is designed around a simple workflow:

**Capture → Understand → Organize → Act**

## Key Features

### 1. AI-Powered Conversation Intelligence

- AI-assisted analysis of calls, meetings, and customer conversations.
- Conversation summaries and structured insights.
- Identification of customer intent, interest, objections, and discussion points.
- Conversation history and contextual information.
- Actionable insights to support better follow-ups and decision-making.

### 2. Lead and Contact Management

- Centralized contact and lead management.
- Organize customer information and interaction history.
- Track prospects and opportunities through the pipeline.
- Manage customer relationships across conversations.
- Maintain a structured view of recent and ongoing interactions.

### 3. Call Management

- Support for inbound and outbound call workflows.
- Manage call records and interaction history.
- Connect call activity with relevant contacts and leads.
- Organize call-related information in a centralized workspace.

### 4. Google Meet Companion

- Browser extension for Google Meet.
- Companion functionality for meeting-related workflows.
- Connect meeting experiences with the broader Convo AI platform.

### 5. Integrations

Convo AI is designed to connect with commonly used business platforms and communication tools.

- Google services
- Email
- WhatsApp
- HubSpot
- Zoho
- Facebook

Integration availability and configuration depend on the relevant provider credentials and permissions.

### 6. Calendar and Scheduling

- Calendar-related workflows.
- Meeting scheduling and organization.
- Meeting templates.
- Connect conversations with scheduled activities and follow-ups.

### 7. Analytics and Reporting

- Conversation and workspace analytics.
- Usage tracking.
- Performance reporting.
- Lead and pipeline insights.
- Centralized visibility into business activity.

### 8. Workspace and Access Management

- Workspace-based organization.
- Agency and partner management.
- Role-based access management.
- Structured user and workspace operations.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 |
| Backend | Node.js, Express.js |
| Database | MongoDB |
| API Architecture | REST APIs |
| Authentication | JWT-based authentication |
| Browser Extension | JavaScript / Browser Extension APIs |
| Containerization | Docker, Docker Compose |
| AI Capabilities | AI provider integrations |
| Development Runtime | Node.js 20+ |

## Project Structure

```text
Convo-AI/
│
├── NbProdBackend/
│   ├── controllers/
│   ├── models/
│   ├── routes/
│   ├── services/
│   ├── middleware/
│   ├── config/
│   └── package.json
│
├── NbProdFrontend/
│   ├── app/
│   ├── components/
│   ├── hooks/
│   ├── lib/
│   ├── public/
│   └── package.json
│
├── NbProdExtension/
│   └── Google Meet companion extension
│
├── docs/
│   └── integrations/
│
├── scripts/
│
├── docker-compose.yml
├── deploy.sh
└── README.md
