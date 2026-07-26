#!/bin/bash

# Bolcho Platform Deployment Script
# This script pulls latest code, updates dependencies, rebuilds, and restarts services

set -e  # Exit on error

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Configuration
PROJECT_DIR="/var/www/bolcho"
BACKEND_DIR="$PROJECT_DIR/NbProdBackend"
FRONTEND_DIR="$PROJECT_DIR/NbProdFrontend"

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}  Bolcho Platform Deployment Script${NC}"
echo -e "${GREEN}========================================${NC}\n"

# Check if running as root or with sudo
if [ "$EUID" -eq 0 ]; then 
   echo -e "${RED}Please don't run this script as root. Use your regular user.${NC}"
   exit 1
fi

# Navigate to project directory
if [ ! -d "$PROJECT_DIR" ]; then
    echo -e "${RED}Error: Project directory not found: $PROJECT_DIR${NC}"
    exit 1
fi

cd "$PROJECT_DIR"

echo -e "${YELLOW}[1/7] Pulling latest code from GitHub...${NC}"

# Check if we're in a git repository
if [ ! -d ".git" ]; then
    echo -e "${RED}Error: Not a git repository${NC}"
    exit 1
fi

# Pull latest changes
git pull
echo -e "${GREEN}✅ Code updated successfully${NC}\n"

# Backend deployment
echo -e "${YELLOW}[2/7] Updating backend dependencies...${NC}"
cd "$BACKEND_DIR"
if [ ! -f "package.json" ]; then
    echo -e "${RED}Error: Backend package.json not found${NC}"
    exit 1
fi

npm install
echo -e "${GREEN}✅ Backend dependencies updated${NC}\n"

# Frontend deployment
echo -e "${YELLOW}[3/7] Updating frontend dependencies...${NC}"
cd "$FRONTEND_DIR"
if [ ! -f "package.json" ]; then
    echo -e "${RED}Error: Frontend package.json not found${NC}"
    exit 1
fi

npm install
echo -e "${GREEN}✅ Frontend dependencies updated${NC}\n"

echo -e "${YELLOW}[4/7] Building frontend...${NC}"
npm run build
echo -e "${GREEN}✅ Frontend built successfully${NC}\n"

# Clean up PM2 processes (remove stopped/errored duplicates)
echo -e "${YELLOW}[5/7] Cleaning up PM2 processes...${NC}"

# Delete all instances by name (handles duplicates and stopped processes)
pm2 delete bolcho-backend 2>/dev/null || true
pm2 delete bolcho-frontend 2>/dev/null || true

# Wait a moment for cleanup
sleep 1

echo -e "${GREEN}✅ Cleaned up old processes${NC}\n"

# Restart PM2 processes
echo -e "${YELLOW}[6/7] Starting PM2 processes...${NC}"

# Start backend
cd "$BACKEND_DIR"
if [ ! -f "index.js" ]; then
    echo -e "${RED}Error: Backend index.js not found${NC}"
    exit 1
fi

pm2 start index.js --name bolcho-backend
echo -e "${GREEN}✅ Backend started${NC}"

# Start frontend
cd "$FRONTEND_DIR"
if [ ! -f "package.json" ]; then
    echo -e "${RED}Error: Frontend package.json not found${NC}"
    exit 1
fi

pm2 start npm --name bolcho-frontend -- start
echo -e "${GREEN}✅ Frontend started${NC}\n"

# Save PM2 configuration
pm2 save

echo ""

# Show status
echo -e "${YELLOW}[7/7] Checking PM2 status...${NC}"
pm2 status

echo -e "\n${GREEN}========================================${NC}"
echo -e "${GREEN}  Deployment completed successfully!${NC}"
echo -e "${GREEN}========================================${NC}\n"

echo -e "View logs with:"
echo -e "  ${YELLOW}pm2 logs bolcho-backend${NC}"
echo -e "  ${YELLOW}pm2 logs bolcho-frontend${NC}"
echo -e "  ${YELLOW}pm2 logs${NC} (for all logs)\n"

