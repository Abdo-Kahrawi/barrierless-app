import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Person, Squirrel } from './actors.js';
import { Director } from './director.js';
import { Voice } from './voice.js';
import { Ambience } from './audio.js';
import { UI } from './ui.js';

const SCENE_FILE = new URLSearchParams(location.search).get('scene') || 'apple';

const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, .05, 200);
scene.add(camera); // so things the learner is handed can ride along with the camera

const world = buildWorld(scene);
const def = await fetch(`./scenes/${SCENE_FILE}.json`).then(r => r.json());

const actors = {};
for (const [name, a] of Object.entries(def.actors)) {
  const actor = a.type === 'squirrel' ? new Squirrel() : new Person({ ...a, name });
  actor.group.position.set(...a.at);
  actor.setYaw(((a.yaw || 0) * Math.PI) / 180);
  scene.add(actor.group);
  actors[name] = actor;
}

const ui = new UI(camera);
const audio = new Ambience();
const voice = new Voice(audio);
voice.loadClips(SCENE_FILE);
const director = new Director({ scene, camera, world, actors, ui, voice, audio });
director.placeCamera(def.camera);

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), .05);
  director.update(dt);
  for (const a of Object.values(actors)) a.update(dt, director.time);
  ui.update();
  renderer.render(scene, camera);
});

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Test hook: ?answers=yes,apple plays the scene with typed answers given automatically.
const autoAnswers = new URLSearchParams(location.search).get('answers');
if (autoAnswers) {
  const queue = autoAnswers.split(',');
  ui.typeAnswer = () => new Promise(r => setTimeout(() => r(queue.shift() || ''), 500));
}

document.getElementById('start-btn').onclick = async () => {
  audio.start();
  if (autoAnswers) voice.mode = 'type';   // test run: no microphone
  else await voice.init();
  document.getElementById('start').classList.add('hidden');
  await director.run(def.steps);
};
if (autoAnswers) setTimeout(() => document.getElementById('start-btn').click(), 300);
document.getElementById('again-btn').onclick = () => location.reload();
