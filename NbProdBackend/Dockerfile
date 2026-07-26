# BolchoCRM backend — Express + Mongoose API and call scheduler.
FROM node:20-alpine

WORKDIR /app

# Install dependencies first for better layer caching.
COPY package*.json ./
RUN npm ci --omit=dev

# App source.
COPY . .

EXPOSE 3500

CMD ["node", "index.js"]
