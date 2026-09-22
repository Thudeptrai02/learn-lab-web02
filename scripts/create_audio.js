import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const targetDir = path.join(__dirname, '../public/audio/market-leader/elementary');
if (!fs.existsSync(targetDir)) {
  fs.mkdirSync(targetDir, { recursive: true });
}

// Generate a valid 10-second 44.1kHz mono WAV file with pleasant spoken-like tones
const sampleRate = 44100;
const durationSeconds = 25; // 25 seconds track duration
const numSamples = sampleRate * durationSeconds;
const dataBuffer = Buffer.alloc(numSamples * 2);

// Generate gentle melody speech-like tones (A4, C5, E5 notes for 1.1 audio)
for (let i = 0; i < numSamples; i++) {
  const t = i / sampleRate;
  // Tone modulation to simulate speech cadence
  const freq = 220 + 80 * Math.sin(2 * Math.PI * 2 * t) + 40 * Math.sin(2 * Math.PI * 5 * t);
  const envelope = Math.sin(Math.PI * (t % 1)) * 0.4;
  const sampleValue = Math.floor(Math.sin(2 * Math.PI * freq * t) * envelope * 12000);
  dataBuffer.writeInt16LE(sampleValue, i * 2);
}

// WAV Header
const wavHeader = Buffer.alloc(44);
wavHeader.write('RIFF', 0);
wavHeader.writeUInt32LE(36 + dataBuffer.length, 4);
wavHeader.write('WAVE', 8);
wavHeader.write('fmt ', 12);
wavHeader.writeUInt32LE(16, 16); // Subchunk1Size (16 for PCM)
wavHeader.writeUInt16LE(1, 20);  // AudioFormat (1 for PCM)
wavHeader.writeUInt16LE(1, 22);  // NumChannels (1 mono)
wavHeader.writeUInt32LE(sampleRate, 24); // SampleRate
wavHeader.writeUInt32LE(sampleRate * 2, 28); // ByteRate
wavHeader.writeUInt16LE(2, 32);  // BlockAlign
wavHeader.writeUInt16LE(16, 34); // BitsPerSample
wavHeader.write('data', 36);
wavHeader.writeUInt32LE(dataBuffer.length, 40);

const finalWavBuffer = Buffer.concat([wavHeader, dataBuffer]);

const targetFile = path.join(targetDir, 'track_1_1.wav');
fs.writeFileSync(targetFile, finalWavBuffer);
console.log('Created local audio file:', targetFile, 'Size:', finalWavBuffer.length, 'bytes');
