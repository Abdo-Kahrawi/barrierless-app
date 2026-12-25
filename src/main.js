import * as THREE from 'three';
import { buildForest } from './worlds/forest.js';
import { buildStreet } from './worlds/street.js';
import { buildHome } from './worlds/home.js';
import { buildLiving } from './worlds/living.js';
import { Squirrel } from './actors.js';
import { Person } from './person.js';
import { Everyday } from './everyday.js';
import { Human } from './human.js';
import { Director } from './director.js';
import { Voice } from './voice.js';
import { Ambience } from './audio.js';
import { UI } from './ui.js';

const params = new URLSearchParams(location.search);
const autoAnswers = params.get('answers');               // test hook: ?answers=yes,apple
// in test runs (slow software rendering) allow big frame steps so the story keeps real-time pace
const MAX_DT = autoAnswers ? .3 : .05;
const WORLDS = { forest: buildForest, street: buildStreet, paris: s => buildStreet(s, { style: 'paris' }), madrid: s => buildStreet(s, { style: 'madrid' }), home: buildHome, living: buildLiving };

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

let scene = new THREE.Scene();      // replaced by each scene load
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .05, 400);
const ui = new UI(camera);
const audio = new Ambience();
const voice = new Voice(audio);
let current = null;   // { name, def, world, actors, director }
let loading = null;

// Each load builds into its own THREE.Scene and only the newest one is shown. (Hovering over the
// cards loads previews; two loads sharing one scene used to mix their worlds and people together.)
let loadToken = 0;
function loadScene(name) {
  if (loading?.name === name) return loading.promise;
  const token = ++loadToken;
  const promise = (async () => {
    const def = await fetch(`./scenes/${name}.json`).then(r => r.json());
    const sc = new THREE.Scene();
    const world = WORLDS[def.world || 'forest'](sc);
    const actors = {};
    for (const [id, a] of Object.entries(def.actors)) {
      const actor = a.type === 'squirrel' ? new Squirrel()
        : a.avatar ? await Everyday.create({ ...a, name: id })
        : a.type === 'human' ? await Human.create({ ...a, name: id })
        : new Person({ ...a, name: id });
      const seat = a.seat && world.seats?.[a.seat];         // sitting at the table from the start
      actor.group.position.set(...(seat ? seat.at : a.at));
      actor.setYaw(seat ? seat.yaw : ((a.yaw || 0) * Math.PI) / 180);
      if (seat && actor.sit) { actor.sit(true, seat.rest); actor.seatW = 1; }
      sc.add(actor.group);
      if (seat && actor.sit) for (let i = 0; i < 60; i++) actor.update(1 / 30, 0);     // settled in the chair, hands on the table, before we see them
      actors[id] = actor;
    }
    if (token !== loadToken) return;     // a newer load started meanwhile: drop this one
    scene = sc;
    scene.add(camera);   // things the learner is handed ride along with the camera
    voice.loadClips(name);
    voice.lang = def.lang || 'en-US';
    const director = new Director({ scene, camera, world, actors, ui, voice, audio, sceneName: name });
    if (def.you) director.me = await Everyday.arm(def.you);      // the learner's own arm, for a handshake
    if (token !== loadToken) return;
    director.placeCamera(def.camera);
    // everything on the graphics card before it is needed, or the first seconds stutter
    await renderer.compileAsync(sc, camera).catch(() => {});
    if (token !== loadToken) return;
    current = { name, def, world, actors, director };
    window.__app = current;
    document.querySelectorAll('[data-scene]').forEach(b => b.classList.toggle('selected', b.dataset.scene === name));
  })();
  loading = { name, promise };
  return promise;
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), MAX_DT);
  if (!current) return;
  const { director, world, actors } = current;
  director.update(dt);
  world.update(director.time, dt);
  for (const a of Object.values(actors)) a.update(dt, director.time);
  ui.update();
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

if (autoAnswers) {
  const queue = autoAnswers.split(',');
  ui.phoneKey = (s, want) => new Promise(r => setTimeout(() => r(want), 500));
  ui.typeAnswer = () => new Promise(r => setTimeout(() => { const x = queue.shift() || ''; r(x === '=' ? current.director.right : x); }, 500));
}

// Light music on the home page only; it fades out as a scene begins. Browsers allow sound only after
// the first click or key press on the page, so it starts then if it can't start at once.
const music = new Audio('./audio/music/home.m4a'); music.loop = true; music.volume = .22;
let atHome = !autoAnswers;
const playMusic = () => { if (atHome) music.play().catch(() => {}); };
for (const e of ['pointerdown', 'keydown']) addEventListener(e, playMusic, { once: true });
playMusic();
function endMusic() {
  atHome = false;
  const v = music.volume, t0 = performance.now();
  const id = setInterval(() => { const k = (performance.now() - t0) / 1200; music.volume = Math.max(0, v * (1 - k)); if (k >= 1) { clearInterval(id); music.pause(); } }, 40);
}

// The scene shows once it runs smoothly: every picture has arrived and is on the graphics card (also what no one sees
// yet), and a few frames in a row were quick. Never waits longer than 3.5 seconds.
async function settled() {
  const frame = () => new Promise(r => requestAnimationFrame(r)), t0 = performance.now(), sent = new Set(), late = s => performance.now() - t0 > s * 1000;
  for (let left = 1; left && !late(2.5);) {
    left = 0; let some = 0;
    scene.traverse(o => { for (const m of [o.material].flat()) if (m) for (const k of ['map', 'normalMap', 'emissiveMap', 'alphaMap']) {
      const t = m[k]; if (!t || sent.has(t)) continue;
      const i = t.image; if (!i || i.complete === false || !(i.width || i.videoWidth)) { left++; continue; }
      if (some++ < 6) { renderer.initTexture(t); sent.add(t); } else left++;
    } });
    await frame();
  }
  for (let quick = 0, was = performance.now(); quick < 6 && !late(3.5);) { await frame(); const now = performance.now(); quick = now - was < 45 ? quick + 1 : 0; was = now; }
}

async function start(name) {
  audio.start();                       // must happen inside the click, before any await
  await loadScene(name);
  if (current?.name !== name) { loading = null; await loadScene(name); }   // a hover preview replaced it
  endMusic();
  audio.setKind(current.world.ambience || 'forest');
  if (autoAnswers) voice.mode = 'type';   // test run: no microphone
  else await voice.init();
  current.director.prepareNames(current.def.steps);
  await Promise.all([voice.ready(), settled()]);
  document.getElementById('start').classList.add('hidden');
  current.director.startExtras(current.def.actors);
  await current.director.run(current.def.steps);
}

// Start card: languages -> levels -> situations (scenes/catalog.json).
const catalog = await fetch('./scenes/catalog.json').then(r => r.json());
function showLanguage(lang) {
  localStorage.setItem('barrierless.lang', lang.id);
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('active', b.dataset.lang === lang.id));
  const box = document.getElementById('levels');
  box.innerHTML = '';
  for (const level of lang.levels) {
    const sec = document.createElement('section'); sec.className = 'level';
    sec.innerHTML = `<h3>${level.title}</h3><div class="situations"></div>`;
    for (const sit of level.situations) {
      const b = document.createElement('button');
      b.className = 'scene-btn'; b.dataset.scene = sit.scene; b.style.setProperty('--c', lang.color);
      b.innerHTML = `<span class="scene-word">${sit.title}</span><span class="scene-place">${sit.place}</span>`;
      b.onclick = () => start(sit.scene);
      b.onmouseenter = () => loadScene(sit.scene);   // preview the world behind the card
      if (current?.name === sit.scene) b.classList.add('selected');
      sec.querySelector('.situations').appendChild(b);
    }
    box.appendChild(sec);
  }
}
const langBar = document.getElementById('langs');
for (const lang of catalog.languages) {
  const b = document.createElement('button');
  b.className = 'lang-btn'; b.dataset.lang = lang.id; b.textContent = lang.name; b.style.setProperty('--c', lang.color);
  b.onclick = () => showLanguage(lang);
  langBar.appendChild(b);
}
const langOf = scene => catalog.languages.find(l => l.levels.some(v => v.situations.some(x => x.scene === scene)));
const savedLang = catalog.languages.find(l => l.id === localStorage.getItem('barrierless.lang'));
showLanguage((params.get('scene') && langOf(params.get('scene'))) || savedLang || catalog.languages[0]);

document.getElementById('again-btn').onclick = () => location.reload();

const first = params.get('scene') || document.querySelector('.scene-btn')?.dataset.scene || 'hello';
await loadScene(first);
if (autoAnswers) setTimeout(() => start(first), 300);
