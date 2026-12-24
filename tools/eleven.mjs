// ElevenLabs speech, shared by make_voices.mjs (recorded lines) and server.mjs (lines made up on the spot).
// The key stays on this machine: ELEVENLABS_API_KEY in .env.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function loadEnv() {
  try {
    for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}
// One model for recorded and live lines. (eleven_flash_v2_5 is no quicker here, and now and then leaves 2 to 3 s of silence inside a line.)
export const MODEL = 'eleven_multilingual_v2';

// A little slower than normal speech: the listener is a beginner. An actor can have its own "speed" (0.7 to 1.2).
export const speedOf = actor => Math.min(1.2, Math.max(.7, actor.speed ?? .9));
export const fileFor = (who, actor, text, model) => `${who}-${createHash('sha1').update([actor.eleven, model, speedOf(actor), text].join('|')).digest('hex').slice(0, 12)}.mp3`;

// A line said in a particular way ("tone": "gasps, panicked, in a hurry" on its step) needs the model that takes directions.
export const ACTED = 'eleven_v3';
export async function speech(actor, text, model = MODEL, format = 'mp3_44100_128', tries = 3, tone = null) {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${actor.eleven}?output_format=${format}`, {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(tone ? { text: `[${tone.split(/,\s*(?=gasps|sighs|laughs)|(?<=gasps|sighs|laughs),\s*/).join('] [')}] ${text}`, model_id: ACTED, voice_settings: { stability: .5 } } : { text, model_id: model,
      voice_settings: { stability: .45, similarity_boost: .8, style: .3, use_speaker_boost: true, speed: speedOf(actor) } }),
  });
  // 409: the voice is still being set up for its first use; 429: too many at once. Both pass in a moment.
  if ([409, 429].includes(res.status) && tries > 0) {
    await new Promise(r => setTimeout(r, 1500 * (4 - tries)));
    return speech(actor, text, model, format, tries - 1, tone);
  }
  if (!res.ok) throw Object.assign(new Error(`ElevenLabs ${res.status}: ${(await res.text()).slice(0, 300)}`), { status: res.status });
  return Buffer.from(await res.arrayBuffer());
}

// Speech made on the spot, as a WAV with no long silence in it: a pause over .4 s is cut to .3 s, so
// "¡Encantada, Omar! ¡Pasa, pasa!" always comes out as one reply, in step with the mouth.
const RATE = 24000, STEP = RATE / 50, QUIET = 500;
export async function liveSpeech(actor, text) {
  const raw = await speech(actor, text, MODEL, `pcm_${RATE}`), pcm = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + (raw.length & ~1)));
  const keep = tidy(pcm), data = Buffer.concat(keep.map(p => Buffer.from(p.buffer, p.byteOffset, p.byteLength))), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
export function tidy(pcm) {
  const out = []; let from = 0, quiet = -1;                             // quiet: where the current silence began
  const cut = (a, b, lead, tail) => { out.push(pcm.subarray(from, a + lead)); from = b - tail; };
  for (let i = 0; i < pcm.length; i += STEP) {
    let peak = 0; for (let j = i; j < Math.min(i + STEP, pcm.length); j++) peak = Math.max(peak, Math.abs(pcm[j]));
    if (peak < QUIET) { if (quiet < 0) quiet = i; continue; }
    if (quiet === 0 && i > 5 * STEP) from = i - 3 * STEP;               // silence before the first word
    else if (quiet > 0 && i - quiet > 20 * STEP) cut(quiet, i, 10 * STEP, 5 * STEP);
    quiet = -1;
  }
  out.push(pcm.subarray(from, quiet > 0 ? Math.min(pcm.length, quiet + 10 * STEP) : pcm.length));
  return out;
}
