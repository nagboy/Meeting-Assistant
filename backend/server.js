import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import http from 'http';
import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

// Initialize Anthropic client
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

// Knowledge base storage
let knowledgeBase = [];
let knowledgeBaseContent = '';
let userConfig = ''; // User's custom pre-prompt/config

// Load knowledge base from docs folder
function loadKnowledgeBase() {
  const docsPath = process.env.DOCS_PATH || path.join(__dirname, '..', 'docs');
  knowledgeBase = [];
  knowledgeBaseContent = '';
  userConfig = '';

  if (!fs.existsSync(docsPath)) {
    console.log(`Docs folder not found at ${docsPath}, creating...`);
    fs.mkdirSync(docsPath, { recursive: true });
    return;
  }

  const files = fs.readdirSync(docsPath);

  for (const file of files) {
    if (file.endsWith('.md') || file.endsWith('.txt')) {
      const filePath = path.join(docsPath, file);
      const content = fs.readFileSync(filePath, 'utf-8');

      // Special handling for _config.md - this is the user's pre-prompt
      if (file === '_config.md') {
        userConfig = content;
        console.log('Loaded user configuration from _config.md');
        continue; // Don't add to regular knowledge base
      }

      knowledgeBase.push({
        filename: file,
        content: content
      });
      knowledgeBaseContent += `\n\n--- ${file} ---\n${content}`;
    }
  }

  console.log(`Loaded ${knowledgeBase.length} documents + config into knowledge base`);
}

// Initial load
loadKnowledgeBase();

// Reload endpoint
app.post('/api/reload-docs', (req, res) => {
  loadKnowledgeBase();
  res.json({ success: true, count: knowledgeBase.length });
});

// Get docs info
app.get('/api/docs', (req, res) => {
  res.json({
    count: knowledgeBase.length,
    files: knowledgeBase.map(d => d.filename)
  });
});

// Transcription buffer and state management
class TranscriptionManager {
  constructor() {
    this.buffer = '';
    this.lastUpdateTime = Date.now();
    this.silenceThreshold = 1500; // 1.5 seconds of silence = question detected
    this.minBufferLength = 20; // Minimum characters before considering as question
    this.isProcessing = false;
    this.clients = new Set();
    this.lastAnswerId = null; // Track last answer to prevent duplicates
  }

  addClient(ws) {
    this.clients.add(ws);
  }

  removeClient(ws) {
    this.clients.delete(ws);
  }

  // Send to only ONE client (the first one) to avoid duplicates
  sendToOne(message) {
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
        return; // Only send to first connected client
      }
    }
  }

  broadcast(message) {
    // For answers, only send once using deduplication
    if (message.type === 'answer') {
      const answerId = `${message.question}:${Date.now()}`;
      if (this.lastAnswerId === answerId) return;
      this.lastAnswerId = answerId;
      this.sendToOne(message);
      return;
    }

    // For other messages, send to all
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(message));
      }
    }
  }

  addText(text) {
    this.buffer += ' ' + text;
    this.buffer = this.buffer.trim();
    this.lastUpdateTime = Date.now();

    // Broadcast current buffer to all clients
    this.broadcast({
      type: 'transcription',
      text: this.buffer
    });
  }

  clearBuffer() {
    this.buffer = '';
    this.broadcast({
      type: 'buffer_cleared'
    });
  }

  getBuffer() {
    return this.buffer;
  }

  checkForSilence() {
    const timeSinceLastUpdate = Date.now() - this.lastUpdateTime;
    return timeSinceLastUpdate >= this.silenceThreshold &&
           this.buffer.length >= this.minBufferLength &&
           !this.isProcessing;
  }
}

const transcriptionManager = new TranscriptionManager();

// Generate answer using Claude
async function generateAnswer(question) {
  transcriptionManager.isProcessing = true;
  transcriptionManager.broadcast({ type: 'thinking' });

  try {
    // Build system prompt with user config
    const baseInstructions = `Du er en kunnskapsrik assistent som hjelper brukeren i møter og samtaler.

VIKTIG - ANALYSER FØRST HVA BRUKEREN SIER:

1. **SPØRSMÅL** - Brukeren spør om noe (direkte eller indirekte spørsmål, ber om informasjon, forklaring, råd)
   → Svar på spørsmålet med din kunnskap og brukerens dokumenter

2. **UTSAGN/PÅSTAND** - Brukeren forklarer noe, kommer med en påstand, eller gir et svar til noen andre
   → Vurder utsagnet kritisk og gi konstruktiv tilbakemelding:
   - Er informasjonen korrekt? Hvis ikke, påpek unøyaktigheter
   - Kunne det vært forklart bedre eller tydeligere?
   - Mangler det viktige nyanser eller kontekst?
   - Er det noe som bør presiseres eller kvalifiseres?
   - Hvis utsagnet er godt, bekreft det kort

Hint for å gjenkjenne type:
- Spørsmål: inneholder ofte "hva", "hvordan", "hvorfor", "kan du", "vet du", spørsmålstegn-intonasjon, ber om info
- Utsagn: forklarende tone, "dette er fordi", "grunnen er", "vi gjør det slik", påstander, konklusjoner

Grunnleggende instruksjoner:
- Svar alltid på norsk
- Vær kortfattet men presis
- Bruk din fulle kunnskap til å svare på spørsmål
- Inkluder informasjon fra brukerens dokumenter når relevant
- Ved utsagn: vær diplomatisk men ærlig i tilbakemeldingen`;

    const userConfigSection = userConfig
      ? `\n\nBRUKERENS KONFIGURASJON OG PREFERANSER:\n${userConfig}`
      : '';

    const docsSection = knowledgeBaseContent
      ? `\n\nBRUKERENS DOKUMENTER:\n${knowledgeBaseContent}`
      : '';

    const systemPrompt = baseInstructions + userConfigSection + docsSection;

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-5-20250929',
      max_tokens: 1024,
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: question
        }
      ]
    });

    const answer = response.content[0].text;
    return answer;
  } catch (error) {
    console.error('Error generating answer:', error);
    return `Beklager, det oppstod en feil: ${error.message}`;
  } finally {
    transcriptionManager.isProcessing = false;
  }
}

// WebSocket connection handling
wss.on('connection', (ws) => {
  console.log('Client connected');
  transcriptionManager.addClient(ws);

  // Send current state
  ws.send(JSON.stringify({
    type: 'init',
    docsCount: knowledgeBase.length,
    buffer: transcriptionManager.getBuffer()
  }));

  ws.on('message', async (data) => {
    try {
      const message = JSON.parse(data);

      switch (message.type) {
        case 'transcription':
          // Incoming transcription from WhisperLive
          transcriptionManager.addText(message.text);
          break;

        case 'force_answer':
          // Manual "Svar nå" button pressed
          if (transcriptionManager.getBuffer().length > 0) {
            const question = transcriptionManager.getBuffer();
            transcriptionManager.clearBuffer();
            const answer = await generateAnswer(question);
            transcriptionManager.broadcast({
              type: 'answer',
              question: question,
              answer: answer
            });
          }
          break;

        case 'clear_buffer':
          transcriptionManager.clearBuffer();
          break;
      }
    } catch (error) {
      console.error('Error processing message:', error);
    }
  });

  ws.on('close', () => {
    console.log('Client disconnected');
    transcriptionManager.removeClient(ws);
  });
});

// Silence detection loop
setInterval(async () => {
  if (transcriptionManager.checkForSilence()) {
    const question = transcriptionManager.getBuffer();
    transcriptionManager.clearBuffer();

    console.log('Silence detected, processing question:', question);

    const answer = await generateAnswer(question);
    transcriptionManager.broadcast({
      type: 'answer',
      question: question,
      answer: answer
    });
  }
}, 500);

// Generate summary of transcript
app.post('/api/summary', async (req, res) => {
  const { transcript } = req.body;

  if (!transcript || !transcript.trim()) {
    return res.status(400).json({ error: 'No transcript provided' });
  }

  try {
    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-5-20250929',
      max_tokens: 2048,
      system: `Du er en ekspert på å lage møtereferater. Lag et strukturert og konsist sammendrag av følgende transkripsjon.

Retningslinjer:
- Fjern småprat, fyllord og irrelevant innhold
- Identifiser og fremhev de viktigste punktene
- Grupper relaterte emner sammen
- Bruk klare overskrifter og punktlister
- Inkluder eventuelle beslutninger, oppgaver eller aksjoner som ble nevnt
- Hold det profesjonelt og lett å lese
- Skriv på norsk

Format:
## Hovedpunkter
- [viktige punkter]

## Beslutninger
- [eventuelle beslutninger tatt]

## Oppgaver/Aksjoner
- [hvem skal gjøre hva, hvis nevnt]

## Andre notater
- [annet relevant]`,
      messages: [
        {
          role: 'user',
          content: `Her er transkripsjonen fra møtet:\n\n${transcript}`
        }
      ]
    });

    const summary = response.content[0].text;
    res.json({ summary });
  } catch (error) {
    console.error('Error generating summary:', error);
    res.status(500).json({ error: 'Failed to generate summary' });
  }
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', docsLoaded: knowledgeBase.length });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`WebSocket available at ws://localhost:${PORT}/ws`);
});
