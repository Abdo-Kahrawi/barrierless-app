// The forest: ground, path, trees, and the apple tree with its named apples.
import * as THREE from 'three';
import { makeApple, mat } from './actors.js';

// Small seeded random so the forest looks the same every visit.
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shadows(obj, cast = true) {
  obj.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = true; } });
  return obj;
}

function pineTree(rand) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.15, .22, 1.4, 6), mat(0x6b4226));
  trunk.position.y = .7; g.add(trunk);
  const green = mat(new THREE.Color().setHSL(.33 + rand() * .05, .45, .22 + rand() * .08));
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.5 - i * .4, 1.8, 7), green);
    cone.position.y = 1.7 + i * 1.0; g.add(cone);
  }
  return g;
}

function roundTree(rand) {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.18, .26, 2.2, 6), mat(0x7a5232));
  trunk.position.y = 1.1; g.add(trunk);
  const green = mat(new THREE.Color().setHSL(.25 + rand() * .07, .45, .3 + rand() * .1));
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4 + rand() * .5, 0), green);
  top.position.y = 3; g.add(top);
  return g;
}

export function buildWorld(scene) {
  scene.background = new THREE.Color(0xa8d8ea);
  scene.fog = new THREE.Fog(0xa8d8ea, 18, 65);

  scene.add(new THREE.HemisphereLight(0xe6f6ff, 0x4d6b3a, 1.2));
  const sun = new THREE.DirectionalLight(0xfff0d0, 2.0);
  sun.position.set(14, 22, 16);
  sun.target.position.set(0, 0, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -25, right: 25, top: 30, bottom: -30, near: 1, far: 80 });
  sun.shadow.bias = -0.0005;
  scene.add(sun, sun.target);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), mat(0x6aa84f));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  const path = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 44), mat(0xc2a272));
  path.rotation.x = -Math.PI / 2; path.position.set(0, .01, 18); path.receiveShadow = true; scene.add(path);

  const clearing = new THREE.Mesh(new THREE.CircleGeometry(6.5, 28), mat(0x7cbb5c));
  clearing.rotation.x = -Math.PI / 2; clearing.position.set(2.5, .012, 1.5); clearing.receiveShadow = true; scene.add(clearing);

  // Forest around the path
  const rand = rng(7);
  for (let i = 0; i < 170; i++) {
    const x = (rand() - .5) * 90, z = -40 + rand() * 90;
    if (Math.abs(x) < 3.6 && z > -4) continue;          // keep the path clear
    if (Math.hypot(x - 2.5, z - 1.5) < 7.5) continue;    // keep the clearing clear
    const t = rand() < .55 ? pineTree(rand) : roundTree(rand);
    t.position.set(x, 0, z);
    t.scale.setScalar(.8 + rand() * .7);
    t.rotation.y = rand() * Math.PI * 2;
    shadows(t, Math.abs(x) < 18);
    scene.add(t);
  }

  // Bushes, rocks and flowers for colour
  for (let i = 0; i < 60; i++) {
    const x = (rand() - .5) * 40, z = -10 + rand() * 50;
    if (Math.abs(x) < 2) continue;
    const isRock = rand() < .35;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(isRock ? .3 + rand() * .3 : .45 + rand() * .4, 0),
      isRock ? mat(0x8d8d8d) : mat(0x4f8f3a));
    m.position.set(x, isRock ? .15 : .3, z); m.scale.y = .7;
    scene.add(shadows(m));
  }
  const flowerGeo = new THREE.SphereGeometry(.06, 6, 4);
  const colors = [0xffffff, 0xffd166, 0xef476f, 0xb185db];
  for (let i = 0; i < 140; i++) {
    const x = (rand() - .5) * 30, z = -8 + rand() * 45;
    if (Math.abs(x) < 1.5) continue;
    const f = new THREE.Mesh(flowerGeo, mat(colors[i % colors.length]));
    f.position.set(x, .06, z); scene.add(f);
  }

  // The apple tree
  const appleTree = new THREE.Group();
  appleTree.position.set(3.2, 0, 0);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.22, .32, 2.6, 7), mat(0x6b4226));
  trunk.position.y = 1.3; appleTree.add(trunk);
  const canopy = new THREE.Group();
  canopy.position.y = 3.6;
  const leaf = mat(0x4f9a3a);
  const blob = (r, x, y, z) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), leaf);
    m.position.set(x, y, z); m.scale.y = .85; canopy.add(m);
  };
  blob(1.6, 0, 0, 0); blob(1.0, 1.1, .3, .4); blob(1.0, -1.0, .2, -.4); blob(.9, .2, .9, -.6);
  appleTree.add(canopy);
  shadows(appleTree);
  scene.add(appleTree);

  const treeApples = [];
  const addApple = (worldPos) => {
    const a = makeApple();
    appleTree.add(a);
    a.position.copy(worldPos).sub(appleTree.position);
    treeApples.push(a);
    return a;
  };
  // decoration apples on the surface of the canopy
  const r2 = rng(11);
  for (let i = 0; i < 26; i++) {
    const d = new THREE.Vector3(r2() - .5, r2() * 1.2 - .45, r2() - .5).normalize();
    addApple(new THREE.Vector3(3.2 + d.x * 1.62, 3.6 + d.y * 1.36, d.z * 1.62));
  }
  // named apples the story uses
  const objects = {
    fallen: addApple(new THREE.Vector3(2.2, 2.6, 1.1)),
    leoApple: addApple(new THREE.Vector3(4.1, 2.15, 1.1)),
    miaApple: addApple(new THREE.Vector3(2.25, 2.15, .55)),
  };

  return { appleTree, canopy, objects, treeApples,
    canopyCenter: new THREE.Vector3(3.2, 3.4, 0) };
}
