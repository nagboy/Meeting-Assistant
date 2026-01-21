/**
 * AudioWorklet Processor for WhisperLive
 * Sends audio as Float32 at 16kHz (what Whisper expects internally)
 */
class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.inputSampleRate = sampleRate; // Browser's native rate (typically 48000)
    this.outputSampleRate = 16000;
    this.ratio = this.inputSampleRate / this.outputSampleRate;
    this.buffer = [];
    this.isFirstChunk = true;

    console.log(`PCMProcessor: ${this.inputSampleRate}Hz -> ${this.outputSampleRate}Hz`);
  }

  // Downsample using simple decimation with low-pass filtering
  downsample(inputSamples) {
    const outputLength = Math.floor(inputSamples.length / this.ratio);
    const output = new Float32Array(outputLength);

    for (let i = 0; i < outputLength; i++) {
      const startIdx = Math.floor(i * this.ratio);
      const endIdx = Math.min(Math.floor((i + 1) * this.ratio), inputSamples.length);

      // Simple averaging (acts as low-pass filter)
      let sum = 0;
      for (let j = startIdx; j < endIdx; j++) {
        sum += inputSamples[j];
      }
      output[i] = sum / (endIdx - startIdx);
    }

    return output;
  }

  // Convert Float32 to Int16 bytes (Little-Endian)
  // This is what WhisperLive expects: raw PCM s16le
  floatToInt16LE(float32Array) {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);

    for (let i = 0; i < float32Array.length; i++) {
      // Clamp and convert
      const sample = Math.max(-1, Math.min(1, float32Array[i]));
      const int16 = Math.round(sample * 32767);
      view.setInt16(i * 2, int16, true); // Little-Endian
    }

    return new Uint8Array(buffer);
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    if (input && input.length > 0 && input[0]) {
      const inputChannel = input[0];

      // Skip silent frames at the very start (before mic is ready)
      if (this.isFirstChunk) {
        let maxAbs = 0;
        for (let i = 0; i < inputChannel.length; i++) {
          maxAbs = Math.max(maxAbs, Math.abs(inputChannel[i]));
        }
        if (maxAbs < 0.001) {
          return true; // Skip this silent chunk
        }
        this.isFirstChunk = false;
        console.log('First non-silent chunk detected, starting to send audio');
      }

      // Accumulate samples
      for (let i = 0; i < inputChannel.length; i++) {
        this.buffer.push(inputChannel[i]);
      }

      // Send chunks of 16000 samples at input rate = 1 second of audio
      // After downsampling: ~5333 samples at 16kHz = ~333ms
      // Whisper works best with at least 1 second of audio
      const chunkSize = 48000; // 1 second at 48kHz

      while (this.buffer.length >= chunkSize) {
        const chunk = new Float32Array(this.buffer.splice(0, chunkSize));
        const downsampled = this.downsample(chunk);
        const pcmBytes = this.floatToInt16LE(downsampled);

        // Log audio level occasionally
        if (Math.random() < 0.1) {
          let maxLevel = 0;
          for (let i = 0; i < downsampled.length; i++) {
            maxLevel = Math.max(maxLevel, Math.abs(downsampled[i]));
          }
          console.log(`Sending ${pcmBytes.length} bytes, max level: ${(maxLevel * 100).toFixed(1)}%`);
        }

        this.port.postMessage({
          type: 'audio',
          data: pcmBytes.buffer
        }, [pcmBytes.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('pcm-processor', PCMProcessor);
