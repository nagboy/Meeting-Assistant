# Møteassistent

Sanntids "second opinion"-verktøy som lytter til møter, transkriberer norsk tale, og gir kontekstuelle svar basert på dine dokumenter.

```
┌─────────────────────────────────────────────────────┐
│  MacBook ved siden av møtet                         │
│                                                     │
│  ┌──────────────┐    ┌──────────────────────────┐  │
│  │ WhisperLive  │───▶│ Claude API               │  │
│  │ (norsk tale) │    │ + dine dokumenter        │  │
│  │              │    │ = sanntids "second opinion"│ │
│  └──────────────┘    └──────────────────────────┘  │
│         ▲                       │                   │
│         │                       ▼                   │
│    [mikrofon]           [tekst på skjermen]        │
└─────────────────────────────────────────────────────┘
```

## Funksjoner

- **Live transkripsjon** av norsk tale via WhisperLive
- **Automatisk spørsmålsdeteksjon** basert på pauser (2.5 sekunder stillhet)
- **"Svar nå"-knapp** for umiddelbar respons
- **Knowledge base** fra dine .md/.txt filer
- **Kjører lokalt** på localhost:3000

## Hurtigstart

### 1. Sett opp API-nøkkel

```bash
cd meeting-assistant/backend
cp .env.example .env
# Rediger .env og legg til din ANTHROPIC_API_KEY
```

### 2. Legg til dokumenter

Legg dine .md og .txt filer i `docs/` mappen:

```bash
mkdir -p docs
# Kopier dine dokumenter hit
```

### 3. Start uten Docker (anbefalt for utvikling)

**Terminal 1 - Backend:**
```bash
cd backend
npm install
npm run dev
```

**Terminal 2 - Frontend:**
```bash
cd frontend
npm install
npm run dev
```

**Terminal 3 - WhisperLive (krever GPU for god ytelse):**
```bash
# Alternativ A: Docker (anbefalt)
docker run -p 9090:9090 --gpus all collabora/whisperlive

# Alternativ B: Lokal installasjon
# Se https://github.com/collabora/WhisperLive
```

**Terminal 4 - Whisper-klient:**
```bash
cd backend
node whisper-client.js
```

Åpne http://localhost:3000 i nettleseren.

### 4. Start med Docker Compose

```bash
# Sett ANTHROPIC_API_KEY
export ANTHROPIC_API_KEY=din-nøkkel

# Start alt
docker-compose up
```

## Arkitektur

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│  Mikrofon   │────▶│ WhisperLive │────▶│   Backend   │
│             │     │   :9090     │     │   :3001     │
└─────────────┘     └─────────────┘     └──────┬──────┘
                                               │
                    ┌─────────────┐            │
                    │  Frontend   │◀───────────┘
                    │   :3000     │
                    └─────────────┘
                           │
                           ▼
                    ┌─────────────┐
                    │   Claude    │
                    │    API      │
                    └─────────────┘
```

## Konfigurasjon

### Backend (.env)

```
ANTHROPIC_API_KEY=sk-ant-...   # Din Anthropic API-nøkkel
PORT=3001                       # Backend port
DOCS_PATH=../docs               # Sti til dokumenter
```

### Whisper-klient (.env)

```
WHISPER_SERVER=ws://localhost:9090  # WhisperLive server
BACKEND_SERVER=ws://localhost:3001/ws  # Backend WebSocket
```

### Pause-deteksjon

I `backend/server.js` kan du justere:

```javascript
this.silenceThreshold = 2500;  // 2.5 sek stillhet = spørsmål
this.minBufferLength = 20;     // Min tegn før spørsmål vurderes
```

## Uten GPU / WhisperLive

Hvis du ikke har GPU, kan du:

1. **Bruke OpenAI Whisper API** (cloud-basert)
2. **Kjøre WhisperLive på CPU** (tregt, men fungerer)
3. **Manuell input** - skriv spørsmål direkte i frontend

## Filstruktur

```
meeting-assistant/
├── backend/
│   ├── server.js          # Express + WebSocket server
│   ├── whisper-client.js  # WhisperLive klient
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx        # Hovedkomponent
│   │   └── main.jsx
│   └── package.json
├── docs/                   # Dine dokumenter (.md, .txt)
├── docker-compose.yml
└── README.md
```

## API Endepunkter

### REST

- `GET /api/health` - Helsesjekk
- `GET /api/docs` - Liste lastede dokumenter
- `POST /api/reload-docs` - Last dokumenter på nytt

### WebSocket (/ws)

**Innkommende meldinger:**
- `{ type: 'transcription', text: '...' }` - Ny transkripsjon
- `{ type: 'force_answer' }` - Trigger umiddelbart svar
- `{ type: 'clear_buffer' }` - Tøm transkripsjonsbuffer

**Utgående meldinger:**
- `{ type: 'init', docsCount, buffer }` - Initialstatus
- `{ type: 'transcription', text }` - Oppdatert buffer
- `{ type: 'thinking' }` - Claude prosesserer
- `{ type: 'answer', question, answer }` - Svar fra Claude

## Tips

1. **Plasser MacBook nær taleren** for bedre lydkvalitet
2. **Bruk ekstern mikrofon** for støyete omgivelser
3. **Hold dokumentene oppdatert** - bruk `/api/reload-docs` etter endringer
4. **Test først** med kort setninger før møtet
