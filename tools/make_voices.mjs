// Records every scripted line of a scene with ElevenLabs, so the characters sound human.
//
//   1. Put your key in barrierless-app/.env:   ELEVENLABS_API_KEY=...
//   2. node tools/make_voices.mjs desayuno --dry     what it would record, and how many characters that uses
//      node tools/make_voices.mjs desayuno           record it (or several scenes, or: all)
//
// Output: audio/<scene>/*.mp3 + manifest.json. Lines already recorded are skipped, so after editing
// a scene, running it again only pays for new or changed lines. Each actor's voice is its "eleven" voice id
// in the scene file. Lines with {name} are spoken live instead (tools/server.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { speakable } from '../src/voice.js';
import { ROOT, loadEnv, speech, fileFor, MODEL, ACTED } from './eleven.mjs';

loadEnv();
const args = process.argv.slice(2), dry = args.includes('--dry');
let names = args.filter(a => !a.startsWith('--'));
if (names[0] === 'all') names = fs.readdirSync(path.join(ROOT, 'scenes')).filter(f => f.endsWith('.json') && f !== 'catalog.json').map(f => f.slice(0, -5));
if (!names.length) { console.error('Which scene? e.g. node tools/make_voices.mjs desayuno'); process.exit(1); }
if (!dry && !process.env.ELEVENLABS_API_KEY) { console.error('Missing ELEVENLABS_API_KEY (put it in .env)'); process.exit(1); }

for (const name of names) {
  const scene = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenes', `${name}.json`), 'utf8'));
  // every line anybody says, wherever it is: said, asked, background chatter, the opening of a conversation.
  // Without emoji (they are only shown on screen), keyed the way the app looks them up.
  const lines = new Map();
  (function walk(x) {
    if (Array.isArray(x)) return x.forEach(walk);
    if (!x || typeof x !== 'object') return;
    if (x.who in scene.actors) for (const t of [x.text, x.retryText, x.opening, x.ask, x.again, x.retry]) if (typeof t === 'string' && !/\{(name|me)\}/.test(t) && speakable(t)) lines.set(`${x.who}|${speakable(t)}`, { who: x.who, text: speakable(t), tone: x.tone });
    Object.values(x).forEach(walk);
  })(scene.steps);
  for (const [who, all] of Object.entries(scene.lines || {})) for (const t of all) lines.set(`${who}|${speakable(t)}`, { who, text: speakable(t) });      // put together while playing

  const dir = path.join(ROOT, 'audio', name), mf = path.join(dir, 'manifest.json');
  const manifest = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {}, todo = [], mute = new Set();
  for (const [key, l] of lines) {
    const actor = scene.actors[l.who];
    if (!actor.eleven) { mute.add(l.who); continue; }
    const file = l.tone ? fileFor(l.who, actor, `[${l.tone}] ${l.text}`, ACTED) : fileFor(l.who, actor, l.text, MODEL);
    if (manifest[key] !== file || !fs.existsSync(path.join(dir, file))) todo.push({ key, file, actor, ...l });
  }
  if (mute.size) console.warn(`${name}: no "eleven" voice for ${[...mute].join(', ')}`);
  console.log(`${name}: ${lines.size} lines, ${todo.length} to record (${todo.reduce((n, l) => n + l.text.length, 0)} characters)`);
  if (dry || !todo.length) continue;
  fs.mkdirSync(dir, { recursive: true });
  let failed = null;
  await Promise.all([0, 1, 2].map(async () => {
    for (let l; !failed && (l = todo.shift());) {
      try {
        fs.writeFileSync(path.join(dir, l.file), await speech(l.actor, l.text, MODEL, undefined, undefined, l.tone));
        manifest[l.key] = l.file; fs.writeFileSync(mf, JSON.stringify(manifest, null, 2));
        console.log(`  ✓ ${l.who}: ${l.text}`);
      } catch (e) { failed = e; console.error(`  ✗ ${l.who}: "${l.text}"  ${e.message}`); }
    }
  }));
  if (failed) { process.exitCode = 1; break; }                          // what was recorded is kept; running it again carries on from here
}
