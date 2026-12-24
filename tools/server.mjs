// Barrierless local server: serves the app (never cached) and lets scene characters think with Claude.
//
//   node tools/server.mjs [port]
//
// POST /api/talk  { scene, agent, history, heard, turn }  ->  the character's next move
// POST /api/family { scene, group, ask, history, notes, heard }  ->  who answers, what they say, what the learner meant
// POST /api/voice { scene, who, text }  ->  sound of a line that was not recorded (AI replies, the learner's name)
// The character's brief lives in the scene file (scenes/<scene>.json -> "agents"), so prompts stay on this machine.
// Credentials: `ant auth login` (browser sign-in) or ANTHROPIC_API_KEY in .env. Without them the
// app falls back to the scene's scripted lines.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';
import { loadEnv, liveSpeech, fileFor, MODEL as VOICE_MODEL } from './eleven.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.argv[2] || process.env.PORT || 5173);
const MODEL = 'claude-opus-5-5';
const GROUP_MODEL = 'claude-sonnet-5-6';      // several people sharing one mind (scene file: agents.<name>.people)

loadEnv();      // .env: ANTHROPIC_API_KEY, ELEVENLABS_API_KEY; each only ever sent to its own service

let client = null;
try { client = new Anthropic(); } catch (e) { console.log('Claude is not set up yet:', e.message); }

const GESTURES = ['none', 'nod', 'shake', 'wave', 'palmNo', 'thumbsUp', 'shrug', 'beckon', 'laugh', 'think', 'pointSelf', 'welcome'];

const Move = z.object({
  say: z.string().describe('Exactly what you say out loud, in the target language only.'),
  gesture: z.enum(GESTURES).describe('One gesture that helps the learner understand what you say.'),
  understood: z.boolean().describe('Whether you could tell what the learner meant.'),
  recast: z.string().nullable().describe('If the learner made a mistake or used another language: the correct target-language form of what they meant, which your line models. Otherwise null.'),
  goals_done: z.array(z.string()).describe('Ids of all scene goals reached so far, including earlier turns.'),
  done: z.boolean().describe('True when every goal is reached (or the turn limit is near) and your line closes the exchange.'),
});

function systemPrompt(def, a) {
  return `You are ${a.name}, a character in an immersive language-learning scene. ${a.persona}

## The scene
${a.situation}

## Who you are talking to
A beginner learning ${def.languageName || 'the language'} (${def.level || 'complete beginner, A0–A1'}). They have no translations and no explanations in this app: they learn only from what you say, how you say it and your gestures, the way a child learns. Their words reach you through speech recognition, so expect misheard or missing words and use the alternatives to guess what they really said.

## How you speak
- Only ${def.languageName || 'the target language'}, never any other language, even if the learner uses another language.
- Short: one or two short sentences, at most about 12 words. Everyday, high-frequency words; natural spoken ${def.languageName || 'language'}, not textbook phrasing.
- Warm and patient, like a real person in this situation. React to what they actually said.
- Reuse their words when they are right, so they hear them again.

## When they make a mistake
Never say they made a mistake, never explain grammar, never correct them openly. Instead, reply naturally with the correct form of what they meant, often as a light check-back question with rising intonation, then carry on. Example: they say "Je suis bon" meaning they are fine; you say "Ah, tu vas bien ? Super !" If they use a word from another language or a word that does not exist, take your best guess at what they meant and say it correctly as a question. If you really cannot tell, ask a simpler question, for example offering two choices, and use a gesture.

## If they ask you something
Answer in character, briefly and simply, then steer gently back to the scene's goals. Stay inside the situation and its topic.

## Goals for this exchange
${a.goals.map(g => `- ${g.id}: ${g.text}`).join('\n')}
Move toward the next unreached goal one step at a time. Ask for only one thing per line.
When all goals are reached, set done to true and close the exchange this way: ${a.wrapUp}

## Gestures
Pick the gesture that best supports your words: nod (yes / agreeing), shake (no), wave (goodbye, or hello from far off; never to someone standing right in front of you, as at a door), palmNo (no thanks), thumbsUp (great), shrug (I don't know / oh well), beckon (come here), laugh, think, pointSelf (me / my name), welcome (open arms: come in, welcome), none.`;
}

function learnerTurn(h, turn, max) {
  const alts = (h.alts || []).filter(x => x && x !== h.text);
  const heard = h.text ? `"${h.text}"` : '(nothing: they stayed silent or the microphone caught nothing)';
  return `The learner says: ${heard}${alts.length ? `\nOther possible hearings: ${alts.map(x => `"${x}"`).join(', ')}` : ''}\n(turn ${turn} of at most ${max})`;
}

async function talk(body) {
  const def = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenes', path.basename(body.scene) + '.json'), 'utf8'));
  const a = def.agents?.[body.agent];
  if (!a) throw Object.assign(new Error('unknown agent'), { status: 400 });
  const max = a.maxTurns || 8;
  const messages = [{ role: 'user', content: `(The scene begins. ${a.start || ''})` }];
  for (const t of body.history || []) {
    if (t.role === 'character') messages.push({ role: 'assistant', content: JSON.stringify({ say: t.text, gesture: t.gesture || 'none' }) });
    else messages.push({ role: 'user', content: learnerTurn(t, t.turn || 1, max) });
  }
  messages.push({ role: 'user', content: learnerTurn(body.heard || {}, body.turn || 1, max) });

  const res = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Move) },
    cache_control: { type: 'ephemeral' },
    system: systemPrompt(def, a),
    messages,
  });
  if (res.stop_reason === 'refusal' || !res.parsed_output) throw Object.assign(new Error('no usable reply'), { status: 502 });
  return res.parsed_output;
}

// ---------- a whole family (or any group) sharing one model ----------
// Each person has a small memory of their own: `memory` in the scene file, plus what they learned about the learner
// while talking (`notes`, kept by the app during the scene). One call per turn decides who answers.
function groupPrompt(def, g) {
  const people = Object.entries(g.people).map(([id, p]) => `### ${p.name} (id: ${id})\n${p.persona}\nKnows:\n${p.memory.map(m => `- ${m}`).join('\n')}`).join('\n\n');
  return `You play the people in an immersive language-learning scene. Each has their own character and their own memory. You decide who answers the learner and what they say.

## The scene
${g.situation}

## What is around you
${g.around.map(x => `- ${x}`).join('\n')}

## The people
${people}

## The learner
A beginner in ${def.languageName} (${def.level}). The app has no translations: they learn only from what people say and do, the way a child does. Their words come through speech recognition, so expect misheard, missing or broken words, and words from other languages. Work out what they meant from the situation, not from the exact words.

## Each turn
The lesson has just asked the learner a question. You get that question, the answers the lesson can continue with, and what the learner said. Decide:
- choice: the lesson answer that matches what they meant, even if they said it badly, described it ("the sweet thing") or used another language. Use "none" if they did not answer the question: they asked something, said something else, or you cannot tell.
- say: one line from one person, or null.
  - When choice is an answer and they said it well enough, use null: the lesson has its own line for that.
  - When choice is an answer but their words were wrong or in another language, one very short line that says it correctly in a natural reply ("¡Ah, quieres churros!"). Do not hand anything over or promise anything: the lesson does that next.
  - When they asked or said something as well, or instead, answer it. If choice is "none", end by leading back to the lesson's question.
- who: the person who would naturally answer: whoever was spoken to, or whoever knows. Vary it.
- remember: something about the learner worth remembering (their name, what they like, where they are from), as a short English note, and who heard it. Otherwise null.

## How people speak
- Only ${def.languageName}, whatever language the learner uses.
- One or two short sentences, at most 12 words in all. Everyday words, the ones in the scene where possible.
- Never say or hint that the learner made a mistake.
- True to that person's character and memory. If nobody knows, say so simply, in character. Use what they remember about the learner when it fits.
- Say "¿Cómo estás?", never "¿Qué tal?".
- You may put one fitting emoji after a key word. Gestures should help the learner understand.
- Stay a family at breakfast: keep everything suitable for a child at the table.`;
}

async function family(body) {
  const def = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenes', path.basename(body.scene) + '.json'), 'utf8'));
  const g = def.agents?.[body.group];
  if (!g?.people) throw Object.assign(new Error('unknown group'), { status: 400 });
  const ids = Object.keys(g.people), { ask } = body, choices = Object.keys(ask.choices);
  const Turn = z.object({
    choice: z.enum([...choices, 'none']),
    who: z.enum(ids),
    say: z.string().nullable(),
    gesture: z.enum(GESTURES),
    remember: z.object({ who: z.enum(ids), note: z.string() }).nullable(),
  });
  const notes = ids.map(id => [id, (body.notes?.[id] || []).slice(-6)]).filter(([, n]) => n.length);
  const alts = (body.heard.alts || []).filter(x => x && x !== body.heard.text);
  const turn = `${notes.length ? `What they remember about the learner:\n${notes.map(([id, n]) => `${g.people[id].name}: ${n.join('; ')}`).join('\n')}\n\n` : ''}Said at the table so far:
${(body.history || []).slice(-14).map(t => `${g.people[t.who]?.name || 'Learner'}: ${t.text}`).join('\n')}

The lesson's question, asked by ${g.people[ask.who]?.name || ask.who}: "${ask.text}"
Answers the lesson can continue with:
${Object.entries(ask.choices).map(([k, m]) => `- ${k}: ${m}`).join('\n')}

The learner says: "${body.heard.text}"${alts.length ? `\nOther possible hearings: ${alts.map(x => `"${x}"`).join(', ')}` : ''}`;
  const res = await client.beta.messages.parse({
    model: GROUP_MODEL,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Turn) },
    system: [{ type: 'text', text: groupPrompt(def, g), cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: turn }],
  }, { timeout: 9000, maxRetries: 0 });                                 // a person waits for this: better the lesson's own line than a long silence
  if (res.stop_reason !== 'end_turn' || !res.parsed_output) throw Object.assign(new Error(`no usable reply (${res.stop_reason})`), { status: 502 });
  return res.parsed_output;
}

// A line spoken on the spot with the character's ElevenLabs voice. Kept in audio/live (not in git), so the same line is paid for once.
async function voice(body) {
  if (!process.env.ELEVENLABS_API_KEY) throw Object.assign(new Error('ElevenLabs is not set up'), { status: 503 });
  const def = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenes', path.basename(String(body.scene)) + '.json'), 'utf8'));
  const actor = Object.hasOwn(def.actors, body.who) && def.actors[body.who], text = String(body.text || '').trim();
  if (!actor?.eleven || !text || text.length > 250) throw Object.assign(new Error('no voice for this line'), { status: 400 });
  const dir = path.join(ROOT, 'audio/live'), file = path.join(dir, fileFor(body.who, actor, text, VOICE_MODEL).replace('.mp3', '.wav'));
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const wav = await liveSpeech(actor, text);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, wav);
  return wav;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.txt': 'text/plain' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  // only the app itself may ask: another website open in the browser must not spend your credits
  if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) { res.writeHead(403); return res.end(); }
  if (req.method === 'POST' && url.pathname === '/api/voice') {
    try {
      let raw = ''; for await (const c of req) raw += c;
      const wav = await voice(JSON.parse(raw));
      res.writeHead(200, { 'Content-Type': 'audio/wav' }); return res.end(wav);
    } catch (e) {
      console.log('voice failed:', e.message);
      const code = [400, 503].includes(e.status) && !e.message.startsWith('ElevenLabs 4') ? e.status : [401, 402, 403, 429].includes(e.status) ? 503 : 502;
      res.writeHead(code); return res.end();
    }
  }
  const think = { '/api/talk': talk, '/api/family': family }[url.pathname];
  if (req.method === 'POST' && think) {
    let raw = ''; for await (const c of req) raw += c;
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (!client) return send(503, { offline: true, reason: 'Claude is not set up' });
    try {
      const body = JSON.parse(raw), t0 = Date.now(), move = await think(body);
      console.log(`[${move.who || body.agent}] ${move.say ?? `(${move.choice})`} ${((Date.now() - t0) / 1000).toFixed(1)}s${move.recast ? `   (recast: ${move.recast})` : ''}${move.done ? '   [done]' : ''}`);
      return send(200, move);
    } catch (e) {
      if (e instanceof Anthropic.AuthenticationError) return send(503, { offline: true, reason: 'Claude sign-in or key missing or expired' });
      if (e instanceof Anthropic.RateLimitError) return send(503, { offline: true, reason: 'rate limited' });
      if (e instanceof Anthropic.APIError) { console.log('Claude API error', e.status, e.message); return send(503, { offline: true, reason: `API error ${e.status}` }); }
      console.log('talk failed:', e.message);
      return send(e.status || 500, { offline: true, reason: e.message });
    }
  }
  // static files
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT) || file.includes(`${path.sep}node_modules${path.sep}`) || path.basename(file).startsWith('.')) { res.writeHead(404); return res.end(); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Barrierless running at http://localhost:${PORT}  (Ctrl+C to stop)`));
