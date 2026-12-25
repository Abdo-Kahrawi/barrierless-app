// Barrierless standards check: does a scene meet STANDARDS.md?
//
//   node tools/check.mjs                 every scene
//   node tools/check.mjs desayuno hola   just these
//   node tools/check.mjs --script        only the script rules (instant, no Chrome)
//   node tools/check.mjs --verbose       also print the raw measurements
//
// 1. Script rules: the scene only uses people, things and actions that exist, and follows the teaching rules.
// 2. Motion rules: headless Chrome plays the whole scene (tools/play.html) once per way of answering,
//    once in silence and once with a replay, and measures twitches, hands inside things, and so on.
// FAIL breaks a standard (exit code 1). WARN needs a person's judgement.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const LIMITS = JSON.parse(read('tools/limits.json'));
const args = process.argv.slice(2), flag = f => args.includes(f);
const names = args.filter(a => !a.startsWith('--'));
const scenes = names.length ? names : fs.readdirSync(path.join(ROOT, 'scenes')).filter(f => f.endsWith('.json') && f !== 'catalog.json').map(f => f.slice(0, -5));

// ---------- 1. script rules ----------
const director = read('src/director.js');
const STEPS = new Set([...director.matchAll(/^  (?:async )?do_(\w+)\(/gm)].map(m => m[1]));
const GESTURES = new Set([...read('src/human.js').matchAll(/case '(\w+)':/g)].map(m => m[1]));
const WORLD_FILES = { home: ['home'], living: ['living'], forest: ['forest'], street: ['street', 'shops'], paris: ['street', 'shops'], madrid: ['street', 'shops'] };
const plain = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const has = (hay, w) => ` ${hay} `.includes(` ${w} `);
const EMOJI = /\p{Extended_Pictographic}|\u20E3/u;

// Every step in playing order, going into parallel, parts, branches and offline conversations.
function* walk(steps) {
  for (const s of steps || []) {
    yield s;
    yield* walk(s.steps);
    for (const b of Object.values(s.branches || {})) yield* walk(b.steps);
    if (s.offline) { for (const b of Object.values(s.offline.branches || {})) yield* walk(b.steps); }
    yield* walk(s.then);
  }
}

function checkScript(name, def) {
  const fail = [], warn = [];
  const world = def.world || 'forest';
  if (!WORLD_FILES[world]) { fail.push(`unknown place "${world}"`); return { fail, warn }; }
  const src = WORLD_FILES[world].map(f => read(`src/worlds/${f}.js`)).join('\n');
  const inWorld = n => new RegExp(`['"\`]${n}['"\`]|\\b${n}:|objects\\.${n}\\b|\\b${n}\\b\\s*[,}]`).test(src);
  const known = t => t == null || Array.isArray(t) || t === 'you' || t in def.actors || inWorld(t);
  for (const [id, a] of Object.entries(def.actors)) {
    if (a.avatar && !fs.existsSync(path.join(ROOT, 'assets/rocketbox', a.avatar))) fail.push(`${id}: avatar ${a.avatar} is not in assets/rocketbox`);
    if (a.type !== 'squirrel' && !a.avatar) fail.push(`${id}: no avatar (people are Rocketbox avatars)`);
  }
  const used = Object.values(def.actors).filter(a => a.avatar).map(a => a.avatar);
  for (const a of new Set(used)) if (used.filter(x => x === a).length > 1) fail.push(`two people share the avatar ${a}`);

  let heard = '', lines = 0, asks = 0;
  for (const [who, all] of Object.entries(def.lines || {})) {             // lines put together while playing (totals, numbers)
    if (!(who in def.actors)) fail.push(`lines for "${who}", who is not in the scene`);
    for (const t of all) if (plain(t).split(' ').filter(Boolean).length > LIMITS.wordsPerLine) fail.push(`"${t}": more than ${LIMITS.wordsPerLine} words`);
  }
  const steps = [...walk(def.steps)];
  for (const s of steps) {
    const at = `${s.do}${s.who ? ' ' + s.who : ''}${s.text ? ` "${s.text}"` : ''}`;
    if (!STEPS.has(s.do)) { fail.push(`${at}: no such action`); continue; }
    for (const k of ['who', 'a', 'b', 'from']) if (typeof s[k] === 'string' && !(s[k] in def.actors) && !(s.do === 'handshake' && s[k] === 'you' && def.you) && !(s.do === 'call' && s[k] === 'you')) fail.push(`${at}: nobody called "${s[k]}"`);
    for (const p of s.people || []) if (!(p in def.actors)) fail.push(`${at}: nobody called "${p}"`);
    for (const k of ['face', 'target', 'object', 'dip', 'to', 'look', 'point']) if (!(k === 'to' && /phone/i.test(s.do)) && !known(s[k])) fail.push(`${at}: "${s[k]}" does not exist in ${world}`);
    for (const c of s.carry || []) if (!known(c)) fail.push(`${at}: "${c}" does not exist in ${world}`);
    if (s.label && s.label.target !== 'treeApples' && !known(s.label.target)) fail.push(`${at}: label on "${s.label.target}", which does not exist`);
    for (const g of [s.gesture, s.retryGesture, s.openingGesture, s.do === 'gesture' ? s.name : null]) if (g && !GESTURES.has(g)) fail.push(`${at}: no gesture "${g}"`);

    for (const text of [s.text, s.retryText, s.opening].filter(Boolean)) {
      const n = plain(text).split(' ').filter(Boolean).length;
      if (n > LIMITS.wordsPerLine) fail.push(`${at}: ${n} words; at most ${LIMITS.wordsPerLine} in a line`);
      for (const p of LIMITS.avoid[(def.lang || 'en').slice(0, 2)] || []) if (has(plain(text), plain(p.phrase))) fail.push(`${at}: say "${p.use}", never "${p.phrase}" (one phrase per idea)`);
    }
    if (s.label && !EMOJI.test(s.label.word || '') && (def.lang || '').startsWith('es')) warn.push(`label "${s.label.word}" has no emoji`);
    if (s.do === 'fingerQuiz' || s.do === 'countThings') asks++;
    if (s.do === 'ask' || s.do === 'converse') {
      asks++;
      const branches = s.branches || s.offline?.branches || {};
      if (s.do === 'ask' && !s.retryText) fail.push(`${at}: no retryText (an easier second try)`);
      const fb = s.fallback || s.offline?.fallback;
      if (!fb || !branches[fb]) fail.push(`${at}: no fallback for a learner who stays silent`);
      const now = `${heard} ${plain(s.text || s.opening || '')} ${plain(s.retryText || '')}`;
      for (const w of Object.values(branches).flatMap(b => b.match || [])) if (w !== '\\p{L}+' && /[\\{}+*]/.test(w)) fail.push(`${at}: the answer pattern "${w}" never matches (answers are compared as plain words)`);
      const answers = Object.values(branches).flatMap(b => b.match || []).map(plain);
      if (answers.length && !answers.some(w => w && (w === 'p l' || has(now, w)))) fail.push(`${at}: the learner has not heard any of the answers yet`);
      if (asks === 1 && lines < LIMITS.linesBeforeFirstQuestion) warn.push(`${at}: the learner speaks after only ${lines} line(s) of watching`);
    }
    if (s.text) { heard += ' ' + plain(s.text); lines++; }
    for (const d of [...(s.digits?.map ? s.digits : []), ...(s.groups || [])]) heard += ' ' + plain(d.text);
  }
  if (!asks) fail.push('the learner never gets a turn to speak');
  if (def.steps.at(-1)?.do !== 'end') fail.push('the last step must be "end"');
  if (!steps.some(s => s.do === 'part')) warn.push('no "part": the learner cannot watch anything again');
  return { fail: [...new Set(fail)], warn: [...new Set(warn)] };
}

// ---------- 2. motion rules ----------
// Sets of answers that between them go down every branch of every question, nested ones included.
function answerPaths(steps) {
  let all = [[]];
  for (const s of steps || []) {
    const q = s.do === 'ask' ? s : s.do === 'converse' ? s.offline : null;
    let here = null;
    const turns = { tell: 4, fingerQuiz: s.rounds || 3, countThings: s.rounds || 3 }[s.do];      // numbers that change every time: "=" is the right one, whatever it is
    if (turns) here = [Array(turns).fill('='), ...(s.do === 'tell' ? [] : [Array(turns).fill(['hola', '=']).flat()])];
    else if (s.steps) here = answerPaths(s.steps);
    else if (q) here = Object.values(q.branches).flatMap(b => {
      const w = b.match[0];           // a branch with no words is for silence: say nothing, every time they ask
      const said = w ? [w.includes('\\p{L}') ? 'Abdo' : w] : Array(s.do === 'ask' ? (s.retries ?? 1) + 1 : 1).fill('');
      return answerPaths(b.steps).map(rest => [...said, ...rest]);
    });
    if (!here || (here.length === 1 && !here[0].length)) continue;
    all = Array.from({ length: Math.max(all.length, here.length) }, (_, i) => [...all[i % all.length], ...here[i % here.length]]);
  }
  return all;
}

function runsFor(name, def) {
  const paths = [...new Set(answerPaths(def.steps).map(p => p.join(',').replace(/,+$/, '')))].filter(Boolean);
  const runs = paths.map(p => ({ name, label: `answers: ${p}`, answers: p }));
  runs.push({ name, label: 'silent learner', answers: ',,,,,,,,,,,,' });
  if ([...walk(def.steps)].some(s => s.do === 'part')) {
    const parts = [...walk(def.steps)].filter(s => s.do === 'part').length;                       // (a long scene: every other part again, in two runs)
    if (parts <= 4) runs.push({ name, label: 'watched again', answers: paths[0], replays: '1,0,1,0,1,0,1,0' });
    else for (const [i, label] of ['watched again (parts 1, 3, 5)', 'watched again (parts 2, 4, 6)'].entries()) {
      let k = 0;                                                      // (a part watched again is answered again)
      const answers = def.steps.flatMap(s => { const said = answerPaths([s])[0]; return s.do === 'part' && k++ % 2 === i ? [...said, ...said] : said; }).join(',');
      runs.push({ name, label, answers, replays: Array.from({ length: parts }, (_, n) => n % 2 === i ? '1,0' : '0').join(',') });
    }
  }
  return runs;
}

function judge(log) {
  const fail = [], warn = [], L = log.split('\n');
  if (!L[0].startsWith('RESULT finished')) fail.push(L[0].startsWith('RESULT') ? `the scene does not finish: ${L[0]}` : `the scene did not run: ${log.slice(0, 300)}`);
  else if (!L.some(l => l === 'END CARD')) fail.push('the scene never reaches the end card');
  for (const l of L) {
    if (l.startsWith('POP ')) (+l.match(/ (\d+)mm/)[1] >= LIMITS.twitchMm ? fail : warn).push(`twitch: ${l.slice(4)}`);
    if (l.startsWith('HIT ')) for (const m of l.matchAll(/(([\d.]+)-([\d.]+)s) ([\d.]+)cm(?: <([^>]*)>)?/g)) if (+m[4] > LIMITS.handInsideCm || (+m[4] > LIMITS.handGrazeCm && m[3] - m[2] > LIMITS.handGrazeSeconds)) fail.push(`hand inside something: ${l.slice(4).split(':')[0]}, ${m[4]} cm at ${m[1]} (during: ${m[5]})`);
    if (l.startsWith('BUMP ')) for (const m of l.slice(5).split(' | ')) { const cm = +(m.match(/: (\d+)cm/)?.[1] || 0); if (m.includes(' wall ')) fail.push(`walks through a wall: ${m.split(':')[0]}`); else if (cm > LIMITS.bumpCm) fail.push(`walks through an obstacle: ${m}`); }
    if (l.startsWith('SUNK ')) fail.push(`sinks into the table: ${l.slice(5)}`);
    if (l.startsWith('THRU ')) for (const m of l.slice(5).split(' | ')) { const cm = +(m.match(/: (-?[\d.]+)cm/)?.[1] || 0); if (cm > LIMITS.hugInsideCm) fail.push(`an arm goes through the person being hugged: ${m}`); }
    if (l.startsWith('KNOCKS ')) for (const m of l.slice(7).split(' | ')) { const cm = +(m.match(/(-?[\d.]+)cm/)?.[1] || 0); if (Math.abs(cm) > LIMITS.knockGapCm) fail.push(`a knock that misses the door (- short of it, + through it): ${m}`); }
    if (l.startsWith('TAPS ')) for (const m of l.slice(5).split(' | ')) { const cm = +(m.match(/: ([\d.]+)cm/)?.[1] || 0); if (cm > LIMITS.tapGapCm) fail.push(`counting with a finger that doesn't reach it: ${m}`); }
    if (l.startsWith('FLICKER ') && !l.endsWith(' none')) for (const m of l.slice(8).split(' | ')) fail.push(`two surfaces in the same place flicker: ${m}`);
    if (l.startsWith('INHEAD ')) for (const m of l.slice(7).split(' | ')) { const cm = +(m.match(/: (-?[\d.]+)cm/)?.[1] || 0); if (cm > LIMITS.phoneInHeadCm) fail.push(`a phone goes into the head: ${m}`); }
    if (l.startsWith('SHINS ')) for (const m of l.slice(6).split(' | ')) if (+(m.match(/: (-?[\d.]+)cm/)?.[1] || 0) > LIMITS.shinInSeatCm) fail.push(`a leg goes into the seat: ${m}`);
    if (l.startsWith('INHAND ')) for (const m of l.slice(7).split(' | ')) if (+(m.match(/: ([\d.]+)mm/)?.[1] || 0) > LIMITS.fingerInPhoneMm) fail.push(`fingers go into the phone: ${m}`);
    if (l.startsWith('EYES ')) for (const m of l.slice(5).split(' | ')) if (+(m.match(/: (\d+)@/)?.[1] || 0) > LIMITS.typingLookDeg) fail.push(`someone typing on a phone does not look at it (degrees off): ${m}`);
    if (l.startsWith('EAR ')) for (const m of l.slice(4).split(' | ')) if (+(m.match(/: (\d+)@/)?.[1] || 0) > 0) fail.push(`on a call without the phone at the ear: ${m}`);
    if (l.startsWith('PALMS ')) for (const m of l.slice(6).split(' | ')) { const cm = +(m.match(/skin (-?[\d.]+)cm/)?.[1] || 0); if (cm > LIMITS.palmGapCm) fail.push(`palms do not meet in a handshake: ${m}`); }
    if (l.startsWith('MISS ')) for (const m of l.slice(5).split(' | ')) { const cm = +(m.match(/: ([\d.]+)cm/)?.[1] || 0); if (cm > LIMITS.missCm) fail.push(`hand does not reach what it holds: ${m}`); }
    if (l.startsWith('BACK ')) for (const m of l.slice(5).split(' | ')) { const x = m.match(/^(\S+) max: (-?\d+)$/); if (x && +x[2] > LIMITS.backDeg) fail.push(`${x[1]} slumps over the table: ${x[2]}° (at most ${LIMITS.backDeg}°)`); }
  }
  return { fail, warn };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const serve = () => new Promise(ok => {
  const srv = http.createServer((q, r) => {
    const f = path.join(ROOT, path.normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)));
    if (!f.startsWith(ROOT + path.sep) || path.basename(f).startsWith('.')) { r.writeHead(404); return r.end(); }
    fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); });
  }).listen(0, '127.0.0.1', () => ok(srv));
});

async function openChrome() {
  const bin = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(b => b && fs.existsSync(b));
  if (!bin) throw new Error('Google Chrome not found (set CHROME=/path/to/chrome)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'barrierless-check-'));
  const proc = spawn(bin, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((ok, no) => {
    let buf = ''; const late = setTimeout(() => no(new Error('Chrome did not start')), 20000);
    proc.stderr.on('data', c => { buf += c; const m = buf.match(/127\.0\.0\.1:(\d+)/); if (m) { clearTimeout(late); ok(m[1]); } });
    proc.on('exit', () => no(new Error('Chrome closed early')));
  });
  return { port, close: () => new Promise(ok => { proc.removeAllListeners('exit'); proc.stderr.destroy(); proc.on('exit', () => { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); ok(); }); proc.kill(); }) };
}

async function play(chrome, base, run) {
  const url = `${base}/tools/play.html?scene=${run.name}&answers=${encodeURIComponent(run.answers)}&replays=${run.replays || ''}`;
  const tab = await fetch(`http://127.0.0.1:${chrome.port}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' }).then(r => r.json());
  const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = {}, errors = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) wait[m.id]?.(m.result); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
  const send = (method, params = {}) => new Promise(ok => { wait[++id] = ok; ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  const t0 = Date.now();
  let log = '';
  while (Date.now() - t0 < LIMITS.runTimeoutSeconds * 1000) {
    const r = await send('Runtime.evaluate', { expression: `document.title === 'done' ? document.getElementById('log').textContent : ''`, returnByValue: true });
    if ((log = r?.result?.value || '') || errors.length) break;
    await new Promise(ok => setTimeout(ok, 250));
  }
  ws.close(); await fetch(`http://127.0.0.1:${chrome.port}/json/close/${tab.id}`).catch(() => {});
  return { log: log || `no result after ${Math.round((Date.now() - t0) / 1000)} s ${errors.join(' ')}`, errors, seconds: (Date.now() - t0) / 1000 };
}

// ---------- run ----------
const report = Object.fromEntries(scenes.map(n => [n, { fail: [], warn: [], runs: [] }])), queue = [], seen = {};
for (const n of scenes) {
  try {
    const def = JSON.parse(read(`scenes/${n}.json`)), r = checkScript(n, def);
    report[n].fail.push(...r.fail); report[n].warn.push(...r.warn); queue.push(...runsFor(n, def));
  } catch (e) { report[n].fail.push(`cannot read the scene: ${e.message}`); }
}
if (!flag('--script') && queue.length) {
  const srv = await serve(), chrome = await openChrome();
  try {
    const workers = Math.max(1, Math.min(6, Math.floor(os.cpus().length / 2)));
    await Promise.all(Array.from({ length: workers }, async () => {
      for (let run; (run = queue.shift());) {
        const r = await play(chrome, `http://127.0.0.1:${srv.address().port}`, run), j = judge(r.log);
        for (const e of r.errors) j.fail.push(`error while playing: ${e.split('\n')[0]}`);
        report[run.name].runs.push(`${run.label} (${r.seconds.toFixed(0)}s)`);
        for (const kind of ['fail', 'warn']) for (const x of j[kind]) {      // the same thing in several runs is listed once
          const key = x.replace(/[\d.]+-?[\d.]*(s|mm| ?cm)/g, '').trim(), old = (seen[run.name + kind] ||= new Map()).get(key);
          if (old) old.runs.add(run.label); else seen[run.name + kind].set(key, { x, runs: new Set([run.label]), label: run.label });
        }
        if (flag('--verbose')) console.log(`--- ${run.name}, ${run.label}: ${run.answers}\n${r.log.split('\n').filter(l => /^(RESULT|POP|HIT|MISS|SUNK|BUMP|BACK|TAPS|FLICKER|INHEAD|THRU|PALMS|KNOCKS)/.test(l)).join('\n')}`);
      }
    }));
  } finally { srv.close(); srv.closeAllConnections?.(); await chrome.close(); }
}
for (const n of scenes) for (const kind of ['fail', 'warn']) for (const e of seen[n + kind]?.values() || []) report[n][kind].push(`${e.x}  [${e.runs.size} of ${report[n].runs.length} runs, e.g. ${e.label}]`);
let bad = 0;
for (const [n, r] of Object.entries(report)) {
  if (r.fail.length) bad++;
  console.log(`\n${r.fail.length ? 'FAIL' : 'PASS'}  ${n}   ${r.runs.length ? `played ${r.runs.length} ways` : 'script only, motion not checked'}`);
  for (const f of r.fail) console.log(`  FAIL ${f}`);
  for (const w of r.warn) console.log(`  warn ${w}`);
}
process.exitCode = bad ? 1 : 0;
