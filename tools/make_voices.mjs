// Renders every spoken line of a scene with ElevenLabs, so the characters sound human.
//
//   1. Put your key in barrierless-app/.env:   ELEVENLABS_API_KEY=sk_...
//   2. Run:  node tools/make_voices.mjs            (or: node tools/make_voices.mjs apple)
//
// Output: audio/<scene>/*.mp3 + manifest.json. Lines already rendered are skipped,
// so after editing a scene, re-running only pays for new or changed lines.
// Each actor's ElevenLabs voice is the "eleven" voice id in the scene file.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { speakable } from '../src/voice.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const sceneName = process.argv[2] || 'apple';

// tiny .env reader
const envFile = join(root, '.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error('Missing ELEVENLABS_API_KEY (put it in .env)'); process.exit(1); }
const MODEL = process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2';

const scene = JSON.parse(readFileSync(join(root, 'scenes', `${sceneName}.json`), 'utf8'));

// Collect every line: say steps, plus ask steps' question and retry line, at any depth.
const lines = new Map();
// recorded without emoji (they are only shown on screen), keyed the same way the app looks them up
const add = (who, text) => { text = text && speakable(text); if (text) lines.set(`${who}|${text}`, { who, text }); };
(function walk(steps) {
  for (const s of steps || []) {
    if (s.do === 'say') add(s.who, s.text);
    if (s.do === 'ask') { add(s.who, s.text); add(s.who, s.retryText); }
    walk(s.steps);
    for (const b of Object.values(s.branches || {})) walk(b.steps);
  }
})(scene.steps);

const outDir = join(root, 'audio', sceneName);
mkdirSync(outDir, { recursive: true });
const manifestPath = join(outDir, 'manifest.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};

let made = 0;
for (const [key, { who, text }] of lines) {
  const voiceId = scene.actors[who]?.eleven;
  if (!voiceId) { console.warn(`skip (no "eleven" voice for ${who}): ${text}`); continue; }
  const file = `${who}-${createHash('sha1').update(voiceId + text).digest('hex').slice(0, 10)}.mp3`;
  if (manifest[key] === file && existsSync(join(outDir, file))) continue;

  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
    body: JSON.stringify({ text, model_id: MODEL,
      voice_settings: { stability: 0.4, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true } }),
  });
  if (!res.ok) { console.error(`ElevenLabs error ${res.status} for "${text}": ${await res.text()}`); process.exit(1); }
  writeFileSync(join(outDir, file), Buffer.from(await res.arrayBuffer()));
  manifest[key] = file;
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  made++;
  console.log(`✓ ${who}: ${text}`);
}
console.log(`${made} new line(s) rendered, ${lines.size} total in "${sceneName}".`);
