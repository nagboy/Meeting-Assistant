/**
 * WhisperLive Client
 *
 * This script connects to a WhisperLive server and forwards
 * transcriptions to our backend server.
 *
 * Usage: node whisper-client.js
 */

import WebSocket from 'ws';
import dotenv from 'dotenv';

dotenv.config();

const WHISPER_SERVER = process.env.WHISPER_SERVER || 'ws://localhost:9090';
const BACKEND_SERVER = process.env.BACKEND_SERVER || 'ws://localhost:3001/ws';

let backendWs = null;
let whisperWs = null;

// Connect to our backend
function connectToBackend() {
  console.log(`Connecting to backend at ${BACKEND_SERVER}...`);

  backendWs = new WebSocket(BACKEND_SERVER);

  backendWs.on('open', () => {
    console.log('Connected to backend server');
    // Now connect to WhisperLive
    connectToWhisper();
  });

  backendWs.on('close', () => {
    console.log('Disconnected from backend, reconnecting in 3s...');
    setTimeout(connectToBackend, 3000);
  });

  backendWs.on('error', (err) => {
    console.error('Backend connection error:', err.message);
  });
}

// Connect to WhisperLive server
function connectToWhisper() {
  console.log(`Connecting to WhisperLive at ${WHISPER_SERVER}...`);

  whisperWs = new WebSocket(WHISPER_SERVER);

  whisperWs.on('open', () => {
    console.log('Connected to WhisperLive server');

    // Send configuration for Norwegian language
    whisperWs.send(JSON.stringify({
      uid: 'meeting-assistant',
      language: 'no', // Norwegian
      task: 'transcribe',
      model: 'large-v3', // Best for Norwegian
      use_vad: true
    }));
  });

  whisperWs.on('message', (data) => {
    try {
      const message = JSON.parse(data);

      // WhisperLive sends transcription segments
      if (message.segments) {
        for (const segment of message.segments) {
          if (segment.text && segment.text.trim()) {
            // Forward to our backend
            if (backendWs && backendWs.readyState === WebSocket.OPEN) {
              backendWs.send(JSON.stringify({
                type: 'transcription',
                text: segment.text.trim()
              }));
              console.log('Transcription:', segment.text.trim());
            }
          }
        }
      }

      // Handle final transcription
      if (message.text && message.text.trim()) {
        if (backendWs && backendWs.readyState === WebSocket.OPEN) {
          backendWs.send(JSON.stringify({
            type: 'transcription',
            text: message.text.trim()
          }));
          console.log('Transcription:', message.text.trim());
        }
      }
    } catch (error) {
      // Might be binary audio data, ignore
    }
  });

  whisperWs.on('close', () => {
    console.log('Disconnected from WhisperLive, reconnecting in 3s...');
    setTimeout(connectToWhisper, 3000);
  });

  whisperWs.on('error', (err) => {
    console.error('WhisperLive connection error:', err.message);
  });
}

// Start connection
connectToBackend();

console.log('WhisperLive client started');
console.log('Press Ctrl+C to stop');
