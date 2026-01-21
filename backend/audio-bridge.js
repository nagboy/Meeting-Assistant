/**
 * Audio Bridge - Captures microphone and sends to WhisperLive
 *
 * This script:
 * 1. Captures audio from system microphone
 * 2. Sends audio chunks to WhisperLive server
 * 3. Receives transcriptions and forwards to our backend
 *
 * Usage: node audio-bridge.js
 *
 * Requires: npm install mic ws dotenv
 */

import Mic from 'mic';
import WebSocket from 'ws';
import dotenv from 'dotenv';

dotenv.config();

const WHISPER_SERVER = process.env.WHISPER_SERVER || 'ws://localhost:9090';
const BACKEND_SERVER = process.env.BACKEND_SERVER || 'ws://localhost:3001/ws';

let backendWs = null;
let whisperWs = null;
let micInstance = null;

// Connect to our backend
function connectToBackend() {
  console.log(`Connecting to backend at ${BACKEND_SERVER}...`);

  backendWs = new WebSocket(BACKEND_SERVER);

  backendWs.on('open', () => {
    console.log('✓ Connected to backend server');
    connectToWhisper();
  });

  backendWs.on('message', (data) => {
    const msg = JSON.parse(data);
    if (msg.type === 'answer') {
      console.log('\n💬 SVAR:', msg.answer, '\n');
    }
  });

  backendWs.on('close', () => {
    console.log('Disconnected from backend, reconnecting in 3s...');
    setTimeout(connectToBackend, 3000);
  });

  backendWs.on('error', (err) => {
    console.error('Backend error:', err.message);
  });
}

// Connect to WhisperLive and stream audio
function connectToWhisper() {
  console.log(`Connecting to WhisperLive at ${WHISPER_SERVER}...`);

  whisperWs = new WebSocket(WHISPER_SERVER);

  whisperWs.on('open', () => {
    console.log('✓ Connected to WhisperLive server');

    // Send configuration
    const config = {
      uid: 'meeting-assistant-' + Date.now(),
      language: 'no',
      task: 'transcribe',
      model: 'small',  // Use 'large-v3' for better accuracy
      use_vad: true
    };
    whisperWs.send(JSON.stringify(config));
    console.log('✓ Sent config:', config);

    // Start microphone after connection
    startMicrophone();
  });

  whisperWs.on('message', (data) => {
    try {
      const message = JSON.parse(data.toString());

      // Log all messages for debugging
      console.log('WhisperLive message:', JSON.stringify(message).substring(0, 200));

      // Handle different message formats from WhisperLive
      let text = null;

      if (message.segments && message.segments.length > 0) {
        // Get the last segment's text
        const lastSegment = message.segments[message.segments.length - 1];
        text = lastSegment.text;
      } else if (message.text) {
        text = message.text;
      } else if (message.message) {
        // Status message
        console.log('WhisperLive status:', message.message);
        return;
      }

      if (text && text.trim()) {
        console.log('📝 Transcription:', text.trim());

        if (backendWs && backendWs.readyState === WebSocket.OPEN) {
          backendWs.send(JSON.stringify({
            type: 'transcription',
            text: text.trim()
          }));
        }
      }
    } catch (error) {
      // Binary data or parse error - ignore
    }
  });

  whisperWs.on('close', () => {
    console.log('Disconnected from WhisperLive');
    stopMicrophone();
  });

  whisperWs.on('error', (err) => {
    console.error('WhisperLive error:', err.message);
  });
}

// Start microphone capture
function startMicrophone() {
  console.log('🎤 Starting microphone...');

  micInstance = Mic({
    rate: '16000',
    channels: '1',
    bitwidth: '16',
    encoding: 'signed-integer',
    endian: 'little',
    device: 'default'
  });

  const micInputStream = micInstance.getAudioStream();

  micInputStream.on('data', (data) => {
    if (whisperWs && whisperWs.readyState === WebSocket.OPEN) {
      // Send raw PCM audio to WhisperLive
      whisperWs.send(data);
    }
  });

  micInputStream.on('error', (err) => {
    console.error('Microphone error:', err);
  });

  micInstance.start();
  console.log('✓ Microphone started - speak now!');
  console.log('');
  console.log('Press Ctrl+C to stop');
}

function stopMicrophone() {
  if (micInstance) {
    micInstance.stop();
    console.log('Microphone stopped');
  }
}

// Handle exit
process.on('SIGINT', () => {
  console.log('\nShutting down...');
  stopMicrophone();
  if (whisperWs) whisperWs.close();
  if (backendWs) backendWs.close();
  process.exit();
});

// Start
console.log('=== Audio Bridge for Meeting Assistant ===\n');
connectToBackend();
