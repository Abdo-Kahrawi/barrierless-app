// Barrierless local server: serves the app (never cached) and lets scene characters think with Claude.
//
//   node tools/server.mjs [port]
//
// POST /api/talk  { scene, agent, history, heard, turn }  ->  the character's next move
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

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.argv[2] || process.env.PORT || 5173);
const MODEL = 'claude-opus-5-5';

// .env (KEY=value lines) for ANTHROPIC_API_KEY; never sent anywhere but Anthropic's API.
try {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch {}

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
Pick the gesture that best supports your words: nod (yes / agreeing), shake (no), wave (hello / goodbye), palmNo (no thanks), thumbsUp (great), shrug (I don't know / oh well), beckon (come here), laugh, think, pointSelf (me / my name), welcome (open arms: come in, welcome), none.`;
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

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'POST' && url.pathname === '/api/talk') {
    let raw = ''; for await (const c of req) raw += c;
    const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (!client) return send(503, { offline: true, reason: 'Claude is not set up' });
    try {
      const move = await talk(JSON.parse(raw));
      console.log(`[${JSON.parse(raw).agent}] ${move.say}${move.recast ? `   (recast: ${move.recast})` : ''}${move.done ? '   [done]' : ''}`);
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
