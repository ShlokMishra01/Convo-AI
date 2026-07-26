# BolchoCRM frontend — Next.js 15 app.
FROM node:20-alpine

WORKDIR /app

# Install dependencies first for better layer caching.
COPY package*.json ./
RUN npm ci

# Public runtime config must be present at BUILD time (Next bakes NEXT_PUBLIC_*
# into the bundle). Passed as a build arg; defaults to empty, in which case the
# app falls back to http://localhost:3500 — correct for the local Compose stack.
ARG NEXT_PUBLIC_API_URL=
ARG NEXT_PUBLIC_SITE_URL=
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL

# App source, then a production build.
COPY . .
RUN npm run build

EXPOSE 3000

CMD ["npm", "start"]
