#!/bin/bash

# Møteassistent - Start script
# Starter både backend og frontend

echo "🚀 Starter Møteassistent..."
echo ""

# Farger
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Finn script-mappen
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

# Funksjon for å stoppe alt ved Ctrl+C
cleanup() {
    echo ""
    echo "🛑 Stopper servere..."
    kill $BACKEND_PID 2>/dev/null
    kill $FRONTEND_PID 2>/dev/null
    exit 0
}

trap cleanup SIGINT SIGTERM

# Start backend
echo -e "${BLUE}[Backend]${NC} Starter på port 3001..."
cd "$SCRIPT_DIR/backend"
npm start &
BACKEND_PID=$!

# Vent litt på at backend skal starte
sleep 2

# Start frontend
echo -e "${GREEN}[Frontend]${NC} Starter på port 3000..."
cd "$SCRIPT_DIR/frontend"
npm run dev &
FRONTEND_PID=$!

echo ""
echo "✅ Møteassistent kjører!"
echo ""
echo "   Frontend: http://localhost:3000"
echo "   Backend:  http://localhost:3001"
echo ""
echo "   Trykk Ctrl+C for å stoppe"
echo ""

# Vent på begge prosessene
wait
