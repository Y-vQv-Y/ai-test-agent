#!/bin/bash
# quick-start.sh — AI Test Agent Quick Start

set -e

CYAN='\033[0;36m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

banner() {
  echo -e "${CYAN}"
  echo "╔══════════════════════════════════════════╗"
  echo "║       AI Test Agent — Quick Start        ║"
  echo "╚══════════════════════════════════════════╝"
  echo -e "${NC}"
}

banner

# 1. Check Node
if ! command -v node &>/dev/null; then
  echo -e "${RED}✗ Node.js not found. Install Node 18+${NC}"
  exit 1
fi
echo -e "${GREEN}✓ Node $(node -v)${NC}"

# 2. Create .env if missing
if [ ! -f .env ]; then
  echo -e "${YELLOW}⚠ No .env found, creating from example...${NC}"
  cp .env.example .env
  echo -e "${YELLOW}  → Please edit .env with your target URL and credentials${NC}"
fi

# 3. Install dependencies
echo -e "\n${CYAN}Installing dependencies...${NC}"
npm install

# 4. Install Playwright browsers
echo -e "\n${CYAN}Installing Playwright browsers...${NC}"
npx playwright install chromium --with-deps 2>/dev/null || npx playwright install chromium

# 5. Create directories
mkdir -p specs reports data/history data/snapshots logs

# 6. Prompt for config
echo ""
echo -e "${CYAN}=== Configuration ===${NC}"
read -p "Target URL (e.g. http://192.168.1.100:8080): " TARGET_URL_INPUT
read -p "Username: " USERNAME_INPUT
read -s -p "Password: " PASSWORD_INPUT
echo ""
read -p "API Base URL (Enter to use ${TARGET_URL_INPUT}/api): " API_BASE_INPUT
API_BASE="${API_BASE_INPUT:-${TARGET_URL_INPUT}/api}"

# Update .env
sed -i.bak "s|TARGET_URL=.*|TARGET_URL=${TARGET_URL_INPUT}|g" .env
sed -i.bak "s|TARGET_USERNAME=.*|TARGET_USERNAME=${USERNAME_INPUT}|g" .env
sed -i.bak "s|TARGET_PASSWORD=.*|TARGET_PASSWORD=${PASSWORD_INPUT}|g" .env
sed -i.bak "s|TARGET_API_BASE_URL=.*|TARGET_API_BASE_URL=${API_BASE}|g" .env
rm -f .env.bak

echo -e "\n${GREEN}✓ Configuration saved to .env${NC}"

# 7. Run mode
echo ""
echo -e "${CYAN}=== Select Run Mode ===${NC}"
echo "  1) Full run (generate + execute + analyze + report)"
echo "  2) Generate test cases only"
echo "  3) Start dashboard only"
echo "  4) Run with custom PRD file"
read -p "Choice [1]: " MODE_CHOICE
MODE_CHOICE="${MODE_CHOICE:-1}"

case "$MODE_CHOICE" in
  1)
    echo -e "\n${CYAN}Starting full agent run...${NC}\n"
    node src/index.js
    ;;
  2)
    echo -e "\n${CYAN}Generating test cases only...${NC}\n"
    node src/index.js --mode generate-only
    ;;
  3)
    echo -e "\n${CYAN}Starting dashboard at http://localhost:3399${NC}\n"
    node src/reporter/dashboard-server.js
    ;;
  4)
    read -p "PRD file path: " PRD_FILE
    echo -e "\n${CYAN}Running with PRD: ${PRD_FILE}${NC}\n"
    node src/index.js --req "${PRD_FILE}"
    ;;
  *)
    echo -e "${RED}Invalid choice${NC}"
    exit 1
    ;;
esac
