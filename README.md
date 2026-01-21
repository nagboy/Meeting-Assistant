# Møteassistent

Sanntids møteassistent som lytter, transkriberer norsk tale, og gir intelligente svar basert på dine dokumenter og Claude sin kunnskap.

## Funksjoner

- 🎙️ **Live transkripsjon** av norsk tale (Web Speech API)
- 🤖 **Intelligent assistent** med Claude Sonnet 4.5
- 📚 **Kunnskapsbase** fra dine .md/.txt filer
- ⚡ **Automatisk respons** etter 1.5 sek stillhet
- 📝 **Full transkripsjon** med sammendrag-generering
- 🔍 **Spørsmål/påstand-deteksjon** - gir svar eller korrigering

## Hurtigstart

### 1. Klon og installer

```bash
git clone https://github.com/nagboy/Meeting-Assistant.git
cd Meeting-Assistant

# Backend
cd backend
npm install
cp .env.example .env
# Rediger .env og legg til din ANTHROPIC_API_KEY

# Frontend
cd ../frontend
npm install
```

### 2. Legg til dokumenter (valgfritt)

```bash
# Legg .md og .txt filer i docs/ mappen
cp dine-dokumenter.md docs/
```

### 3. Konfigurer assistenten (valgfritt)

Rediger `docs/_config.md` for å tilpasse hvordan Claude svarer:
- Kontekst og rolle
- Målgruppe for svarene
- Tone og stil
- Spesielle instruksjoner

### 4. Start

```bash
# Fra prosjektmappen
./start.sh
```

Eller manuelt i to terminaler:

```bash
# Terminal 1 - Backend
cd backend && npm start

# Terminal 2 - Frontend
cd frontend && npm run dev
```

Åpne http://localhost:3000

## Bruk

1. **Klikk mikrofon-knappen** for å starte opptak
2. **Snakk på norsk** - teksten vises i sanntid
3. **Vent 1.5 sek** eller klikk "Svar nå" for respons
4. Bytt til **📝 Transkripsjon** for full logg
5. Klikk **✨ Sammendrag** for møtereferat

## Filstruktur

```
meeting-assistant/
├── backend/
│   ├── server.js       # Express + WebSocket + Claude API
│   ├── .env            # API-nøkkel
│   └── package.json
├── frontend/
│   ├── src/App.jsx     # React-app
│   └── package.json
├── docs/               # Dine dokumenter
│   ├── _config.md      # Assistent-konfigurasjon
│   └── *.md/*.txt      # Kunnskapsbase
├── start.sh            # Start begge servere
└── README.md
```

## Konfigurasjon

### Backend (.env)

```
ANTHROPIC_API_KEY=sk-ant-...   # Din Anthropic API-nøkkel (påkrevd)
PORT=3001                       # Backend port
DOCS_PATH=../docs               # Sti til dokumenter
```

### Assistent (docs/_config.md)

```markdown
## Kontekst
Du er en rådgiver for...

## Målgruppe
Svarene er myntet på...

## Prioriteringer
1. Vær konkret
2. ...
```

## Nettleser-støtte

- ✅ Safari (anbefalt)
- ✅ Chrome
- ⚠️ Firefox (begrenset Web Speech API-støtte)

**Tips:** I Safari kan du gi permanent mikrofontilgang via Innstillinger → Nettsteder → Mikrofon → localhost:3000 → "Tillat"

## API

### REST
- `GET /api/health` - Helsesjekk
- `GET /api/docs` - Liste dokumenter
- `POST /api/reload-docs` - Last dokumenter på nytt
- `POST /api/summary` - Generer møtesammendrag

### WebSocket (/ws)
- `transcription` - Ny tale
- `force_answer` - Trigger svar
- `clear_buffer` - Tøm buffer
