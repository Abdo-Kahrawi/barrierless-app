import * as THREE from 'three';
import { buildForest } from './worlds/forest.js';
import { buildStreet } from './worlds/street.js';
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
const WORLDS = { forest: buildForest, street: buildStreet, paris: s => buildStreet(s, { style: 'paris' }), madrid: s => buildStreet(s, { style: 'madrid' }) };

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .05, 400);
const ui = new UI(camera);
const audio = new Ambience();
const voice = new Voice(audio);
let current = null;   // { name, def, world, actors, director }
let loading = null;

function loadScene(name) {
  if (loading?.name === name) return loading.promise;
  const promise = (async () => {
    const def = await fetch(`./scenes/${name}.json`).then(r => r.json());
    scene.clear();
    scene.add(camera);   // things the learner is handed ride along with the camera
    const world = WORLDS[def.world || 'forest'](scene);
    const actors = {};
    for (const [id, a] of Object.entries(def.actors)) {
      const actor = a.type === 'squirrel' ? new Squirrel()
        : a.avatar ? await Everyday.create({ ...a, name: id })
        : a.type === 'human' ? await Human.create({ ...a, name: id })
        : new Person({ ...a, name: id });
      actor.group.position.set(...a.at);
      actor.setYaw(((a.yaw || 0) * Math.PI) / 180);
      scene.add(actor.group);
      actors[id] = actor;
    }
    voice.loadClips(name);
    voice.lang = def.lang || 'en-US';
    const director = new Director({ scene, camera, world, actors, ui, voice, audio, sceneName: name });
    director.placeCamera(def.camera);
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
  ui.typeAnswer = () => new Promise(r => setTimeout(() => r(queue.shift() || ''), 500));
}

async function start(name) {
  audio.start();                       // must happen inside the click, before any await
  await loadScene(name);
  audio.setKind(current.world.ambience || 'forest');
  if (autoAnswers) voice.mode = 'type';   // test run: no microphone
  else await voice.init();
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
