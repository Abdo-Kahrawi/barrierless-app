// The García family's living room: oak floor, tall balcony windows, a sofa, two armchairs, a little table,
// a television, a bookcase and, over it all, a brass chandelier (una lámpara de araña) with six lights to count.
import * as THREE from 'three';
import { painting, SIZE as ART } from './paintings.js';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...extra });
function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
  return t;
}
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const shadows = o => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

// Room: x -3..3, z -2.1..2.6, 2.9 m high. The sofa stands against the back wall, the television on the left.
const ROOM = { x0: -3, x1: 3, z0: -2.1, z1: 2.6, h: 2.9 };
const SEAT = .45;                                       // height of a cushion you sit on

export function buildLiving(scene) {
  scene.background = new THREE.Color('#efe6d6');
  scene.fog = null;
  const r = rng(11), objects = {}, V = THREE.Vector3;
  const at = (o, x, y, z, parent = scene) => { o.position.set(x, y, z); parent.add(shadows(o)); return o; };
  const box = (sx, sy, sz, x, y, z, m, parent = scene) => at(new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m), x, y, z, parent);
  // a cushion: a box with soft, rounded edges
  const soft = (sx, sy, sz, x, y, z, m, parent = scene, puff = .045) => {
    const g = new THREE.BoxGeometry(sx, sy, sz, 10, 5, 10), p = g.attributes.position, c = new V(), R = Math.min(puff, sx / 2, sy / 2, sz / 2);
    for (let i = 0; i < p.count; i++) {
      c.fromBufferAttribute(p, i);
      const q = new V(THREE.MathUtils.clamp(c.x, -sx / 2 + R, sx / 2 - R), THREE.MathUtils.clamp(c.y, -sy / 2 + R, sy / 2 - R), THREE.MathUtils.clamp(c.z, -sz / 2 + R, sz / 2 - R)), d = c.clone().sub(q);
      if (d.lengthSq() > 1e-9) c.copy(q).addScaledVector(d.normalize(), R);
      p.setXYZ(i, c.x, c.y, c.z);
    }
    g.computeVertexNormals();
    return at(new THREE.Mesh(g, m), x, y, z, parent);
  };

  // ---- light: afternoon sun through the balcony windows, a soft fill, and the chandelier
  scene.add(new THREE.HemisphereLight('#fff6ea', '#9a7a5c', 1.35));
  const sun = new THREE.DirectionalLight('#ffeed2', 2.2);
  sun.position.set(-6, 4.6, .6); sun.target.position.set(0, 0, -.6);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .5, far: 20 });
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .02;
  scene.add(sun, sun.target);
  const face = new THREE.PointLight('#ffe9cc', 2.2, 5, 1.5); face.position.set(.9, 1.9, .3); scene.add(face);      // light from your side, on whoever sits on the sofa

  // ---- floor: oak boards, and a rug
  const oak = canvasTex(512, 512, (ctx, W, H) => {
    ctx.fillStyle = '#b98654'; ctx.fillRect(0, 0, W, H);
    const n = 8, w = W / n;                                             // planks along the room, their ends staggered
    for (let i = 0; i < n; i++) for (const k of [0, 1]) {
      const y0 = ((i * 187) % H) + k * H / 2, col = `hsl(${27 + r() * 6}, ${42 + r() * 12}%, ${48 + r() * 9}%)`, grain = Array.from({ length: 9 }, () => [r() * w, .04 + r() * .07]);
      for (const y of [y0, y0 - H]) { ctx.fillStyle = col; ctx.fillRect(i * w, y, w - 1.2, H / 2 - 1.2); for (const [x, o] of grain) { ctx.fillStyle = `rgba(80,45,20,${o})`; ctx.fillRect(i * w + x, y, 1.6, H / 2 - 1.2); } }
    }
  }, [3, 2.4]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 4.7), new THREE.MeshStandardMaterial({ map: oak, roughness: .5 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0, .25); floor.receiveShadow = true; scene.add(floor);
  const rugT = canvasTex(512, 360, (ctx, W, H) => {
    ctx.fillStyle = '#9c3f35'; ctx.fillRect(0, 0, W, H); ctx.strokeStyle = '#ecd9b4'; ctx.lineWidth = 7; ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.strokeStyle = '#2f4a5e'; ctx.lineWidth = 12; ctx.strokeRect(38, 38, W - 76, H - 76);
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { ctx.save(); ctx.translate(86 + i * 68, 84 + j * 64); ctx.rotate(Math.PI / 4); ctx.fillStyle = (i + j) % 2 ? '#ecd9b4' : '#d79a3e'; ctx.fillRect(-15, -15, 30, 30); ctx.fillStyle = '#2f4a5e'; ctx.fillRect(-6, -6, 12, 12); ctx.restore(); }
  });
  const rug = new THREE.Mesh(new THREE.BoxGeometry(2.7, .012, 1.8), new THREE.MeshStandardMaterial({ map: rugT, roughness: 1 })); at(rug, -.1, .006, -.2);

  // ---- walls: warm white, a dado rail, skirting, a cornice
  const wall = std('#f4ecdd', { roughness: .95 }), lower = std('#7f9a93', { roughness: .85 }), trim = std('#fbf7ee', { roughness: .5 });
  const flat = (w, h, x, y, z, ry, m) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); p.position.set(x, y, z); p.rotation.y = ry; p.receiveShadow = true; scene.add(p); return p; };
  flat(6, 2.9, 0, 1.45, ROOM.z0, 0, wall); flat(6, .9, 0, .45, ROOM.z0 + .004, 0, lower);
  flat(6, 2.9, 0, 1.45, ROOM.z1, Math.PI, wall); flat(6, .9, 0, .45, ROOM.z1 - .004, Math.PI, lower);
  flat(4.7, 2.9, ROOM.x1, 1.45, .25, -Math.PI / 2, wall); flat(4.7, .9, ROOM.x1 - .004, .45, .25, -Math.PI / 2, lower);
  for (const z of [ROOM.z0 + .015, ROOM.z1 - .015]) { box(6, .1, .03, 0, .05, z, trim); box(6, .045, .03, 0, .92, z, trim); box(6, .09, .07, 0, 2.85, z, trim); }
  for (const x of [ROOM.x0 + .015, ROOM.x1 - .015]) box(.07, .09, 4.7, x, 2.85, .25, trim);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(6, 4.7), std('#fbf7ef', { emissive: '#fff3df', emissiveIntensity: .12 })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, 2.9, .25); scene.add(ceil);

  // ---- left wall: two balcony windows with sheer curtains, the television between them and you
  const wins = [[-1.75, -.75], [1.35, 2.35]], y1 = 2.5;
  const seg = (za, zb, ya, yb) => { flat(zb - za, yb - ya, ROOM.x0, (ya + yb) / 2, (za + zb) / 2, Math.PI / 2, wall); if (ya === 0 && yb > .9) flat(zb - za, .9, ROOM.x0 + .004, .45, (za + zb) / 2, Math.PI / 2, lower); };
  seg(ROOM.z0, wins[0][0], 0, 2.9); seg(wins[0][1], wins[1][0], 0, 2.9); seg(wins[1][1], ROOM.z1, 0, 2.9);
  const street = canvasTex(256, 512, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#a9d3f0'); g.addColorStop(.5, '#dcecf5'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#e2b679'; ctx.fillRect(0, 150, W, H); ctx.fillStyle = '#a5532f'; ctx.fillRect(0, 138, W, 16);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const x = 22 + i * 82, y = 180 + j * 112; ctx.fillStyle = '#fbf5e8'; ctx.fillRect(x - 5, y - 5, 54, 82); ctx.fillStyle = '#3d5a6c'; ctx.fillRect(x, y, 44, 72); ctx.fillStyle = '#2d2d2d'; ctx.fillRect(x - 8, y + 48, 60, 3); for (let b = 0; b < 8; b++) ctx.fillRect(x - 6 + b * 8, y + 48, 2, 28); ctx.fillStyle = ['#d8434e', '#e58bb0', '#e8a33a'][i]; for (let b = 0; b < 6; b++) { ctx.beginPath(); ctx.arc(x - 2 + b * 10, y + 47, 5, 0, 7); ctx.fill(); } }
  });
  const sheer = new THREE.MeshStandardMaterial({ color: '#fffaf0', transparent: true, opacity: .55, roughness: 1, side: THREE.DoubleSide, emissive: '#fff4dc', emissiveIntensity: .25, depthWrite: false });
  const curtains = [];
  for (const [a, b] of wins) {
    const w = b - a, m = (a + b) / 2;
    const view = new THREE.Mesh(new THREE.PlaneGeometry(w + 1.6, 3.4), new THREE.MeshBasicMaterial({ map: street })); view.position.set(ROOM.x0 - .9, 1.5, m); view.rotation.y = Math.PI / 2; scene.add(view);
    flat(w, 2.9 - y1, ROOM.x0, (2.9 + y1) / 2, m, Math.PI / 2, wall);
    for (const z of [a, b, m]) box(.09, y1, z === m ? .05 : .08, ROOM.x0, y1 / 2, z, trim);
    for (const y of [.04, 1.05, y1]) box(.09, .07, w, ROOM.x0, y, m, trim);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(.014, .014, w + .5, 10), std('#b08d3c', { metalness: .9, roughness: .3 })); rail.rotation.x = Math.PI / 2; at(rail, ROOM.x0 + .12, 2.62, m);
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(.42, 2.56, 24, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 75) * .022);
      g.computeVertexNormals();
      const c = new THREE.Mesh(g, sheer); c.rotation.y = Math.PI / 2; c.position.set(ROOM.x0 + .12, 1.33, m + s * (w / 2 + .02)); scene.add(c); curtains.push(c);
    }
  }
  const dark = std('#4b3423', { roughness: .5 }), black = std('#121315', { roughness: .25 }), brass = std('#c79a3e', { metalness: .95, roughness: .25 });
  const tvZ = .35;
  const stand = new THREE.Group(); scene.add(stand); objects.mueble = stand;
  box(.4, .42, 1.5, ROOM.x0 + .24, .27, tvZ, dark, stand); for (const s of [-1, 0, 1]) box(.012, .32, .46, ROOM.x0 + .445, .27, tvZ + s * .49, std('#5d422d', { roughness: .5 }));
  for (const s of [-1, 1]) box(.05, .06, .05, ROOM.x0 + .24, .03, tvZ + s * .68, brass);
  const tv = new THREE.Group(); tv.position.set(ROOM.x0 + .22, .86, tvZ); scene.add(tv);
  box(.035, .68, 1.18, 0, .06, 0, black, tv); box(.16, .02, .4, 0, -.37, 0, black, tv); box(.03, .1, .08, 0, -.32, 0, black, tv);
  const count = {}, glowing = {};                                       // what can be counted: count.libros = { n, names }
  const names = (stem, n) => Array.from({ length: n }, (_, k) => `${stem}${k + 1}`);
  const pitch = document.createElement('canvas'); pitch.width = 768; pitch.height = 432;      // a football match is on: a few big players, running about
  const pitchT = new THREE.CanvasTexture(pitch); pitchT.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.12, .62), new THREE.MeshBasicMaterial({ map: pitchT })); screen.rotation.y = Math.PI / 2; screen.position.set(.019, .06, 0); tv.add(screen); objects.tele = tv;
  const players = names('jugador', 10).map((name, k) => { const o = new THREE.Object3D(); tv.add(o); objects[name] = o; o.userData.glow = v => { glowing[name] = v; }; return { name, o, k }; });
  let spots = [], playing = 0;
  const drawMatch = time => {
    const ctx = pitch.getContext('2d'), W = 768, H = 432;
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#3f9448' : '#48a352'; ctx.fillRect(i * W / 8, 0, W / 8, H); }
    ctx.strokeStyle = '#dff0df'; ctx.lineWidth = 4; ctx.strokeRect(20, 20, W - 40, H - 40); ctx.beginPath(); ctx.moveTo(W / 2, 20); ctx.lineTo(W / 2, H - 20); ctx.stroke(); ctx.beginPath(); ctx.arc(W / 2, H / 2, 62, 0, 7); ctx.stroke();
    for (const p of players.slice(0, playing)) {
      const [cx, cy] = spots[p.k], x = cx + Math.sin(time * .9 + p.k * 2.1) * 20, y = cy + Math.cos(time * .7 + p.k * 1.3) * 9, run = Math.sin(time * 9 + p.k * 2) * 11, g = glowing[p.name] || 0;
      if (g > .02) { ctx.fillStyle = `rgba(255,214,90,${g * .85})`; ctx.beginPath(); ctx.arc(x, y - 6, 52, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x, y + 38, 22, 6, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = '#d9a07c'; ctx.lineWidth = 8; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x - 5, y + 12); ctx.lineTo(x - 5 + run, y + 35); ctx.moveTo(x + 5, y + 12); ctx.lineTo(x + 5 - run, y + 35); ctx.stroke();
      ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(x - 11, y - 12); ctx.lineTo(x - 20, y + 4 + run / 2); ctx.moveTo(x + 11, y - 12); ctx.lineTo(x + 20, y + 4 - run / 2); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(x - 11, y + 4, 22, 13); ctx.fillStyle = p.k % 2 ? '#d62f3a' : '#2451b5'; ctx.fillRect(x - 13, y - 20, 26, 27);
      ctx.fillStyle = '#d9a07c'; ctx.beginPath(); ctx.arc(x, y - 31, 11, 0, 7); ctx.fill(); ctx.fillStyle = '#3a2618'; ctx.beginPath(); ctx.arc(x, y - 34, 11, Math.PI, 0); ctx.fill();
      p.o.position.set(.03, .06 + (.5 - (y - 40) / H) * .62, (.5 - x / W) * 1.12);
    }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(W / 2 + Math.sin(time * .8) * 90, H / 2 + 66 + Math.cos(time * 1.1) * 14, 7, 0, 7); ctx.fill();
    pitchT.needsUpdate = true;
  };
  // Lights up while it is counted: every surface of it glows for a moment.
  const glows = (o, color = '#ffc94d') => {
    const own = new Map(); o.traverse(m => { if (m.isMesh && m.material.emissive) { if (!own.has(m.material)) own.set(m.material, m.material.clone()); m.material = own.get(m.material); } });
    const all = [...own.values()].map(m => [m, m.emissive.clone(), m.emissiveIntensity]), c = new THREE.Color(color);
    o.userData.glow = k => { for (const [m, e, x] of all) { m.emissive.copy(e).lerp(c, Math.min(1, k * 1.5)); m.emissiveIntensity = x + (.75 - x) * k; } };
    return o;
  };

  // ---- the sofa, against the back wall, with cushions; two armchairs
  const teal = std('#2f6f73', { roughness: .95 }), tealDark = std('#28595d', { roughness: .95 }), legs = std('#6b4a30', { roughness: .5 });
  const sofa = new THREE.Group(); sofa.position.set(0, 0, -1.5); scene.add(sofa);
  box(2.3, .2, .82, 0, .2, -.04, tealDark, sofa);
  for (const s of [-1, 0, 1]) soft(.655, .17, .7, s * .66, SEAT - .085, .03, teal, sofa);
  for (const s of [-1, 0, 1]) { const c = soft(.65, .46, .17, s * .66, .66, -.31, teal, sofa); c.rotation.x = -.14; }
  soft(2.3, .8, .16, 0, .5, -.43, tealDark, sofa); for (const s of [-1, 1]) soft(.17, .5, .86, s * 1.075, .37, -.02, tealDark, sofa);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(.05, .1, .05, sx * 1.05, .05, sz * .34 - .04, legs, sofa);
  for (const [x, col, rz] of [[.86, '#d9a13b', .16], [.55, '#c4553f', -.1]]) { const c = soft(.4, .4, .13, x, .66, -.16, std(col, { roughness: 1 }), sofa, .06); c.rotation.set(-.3, 0, rz); }
  const armchair = (x, z, yaw) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = yaw; scene.add(g);
    const m = std('#c98a3a', { roughness: .95 }), d = std('#b3772d', { roughness: .95 });
    box(.74, .2, .7, 0, .2, 0, d, g); soft(.52, .17, .6, 0, SEAT - .085, .05, m, g); soft(.74, .72, .16, 0, .56, -.32, d, g); for (const s of [-1, 1]) soft(.13, .42, .68, s * .32, .38, .02, d, g);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(.045, .1, .045, sx * .31, .05, sz * .29, legs, g);
    return g;
  };
  // yours, drawn up close to the sofa: the learner sits in it (their eyes, seated: 1.17 m up, a little forward of its middle)
  const YOU = { x: .74, z: -.44, yaw: -2.15 }; objects.sillon1 = armchair(YOU.x, YOU.z, YOU.yaw);
  const DAD = { x: -1.95, z: -.55, yaw: 1.15 }; objects.sillon2 = armchair(DAD.x, DAD.z, DAD.yaw); objects.sofa = sofa;
  // a small round table at the father's right hand, with his coins on it
  const side = new THREE.Group(), df = new V(Math.sin(DAD.yaw), 0, Math.cos(DAD.yaw)), dl = new V(Math.cos(DAD.yaw), 0, -Math.sin(DAD.yaw)), SIDE_H = .6;
  side.position.set(DAD.x, 0, DAD.z).addScaledVector(df, .36).addScaledVector(dl, -.5); scene.add(side); objects.mesita = side;
  at(new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, .025, 32), legs), 0, SIDE_H - .0125, 0, side); at(new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, SIDE_H - .03, 12), legs), 0, SIDE_H / 2, 0, side); at(new THREE.Mesh(new THREE.CylinderGeometry(.12, .14, .02, 28), legs), 0, .01, 0, side);
  const silver = std('#e6e9ec', { metalness: .3, roughness: .35 }), gold = std('#eab73c', { metalness: .3, roughness: .35 });
  names('moneda', 8).forEach((name, k) => {                              // one-euro coins, in two rows
    const c = new THREE.Group(), y = SIDE_H + .003; at(new THREE.Mesh(new THREE.CylinderGeometry(.0165, .0165, .005, 28), gold), 0, 0, 0, c); at(new THREE.Mesh(new THREE.CylinderGeometry(.011, .011, .0056, 24), silver), 0, 0, 0, c);
    c.position.copy(side.position).addScaledVector(dl, .085 - (k % 4) * .052).addScaledVector(df, -.055 + Math.floor(k / 4) * .062).setY(y); scene.add(c); objects[name] = glows(c, '#ffb300');
  });

  // ---- the little table, with a plant, magazines and the remote control
  const T = { x: -.35, z: -.12, w: .95, d: .5, h: .4 };
  const mesa = new THREE.Group(); scene.add(mesa); objects.mesa = mesa;
  box(T.w, .035, T.d, T.x, T.h - .018, T.z, std('#ece8e1', { roughness: .15 }), mesa);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.013, .013, T.h - .035, 10), brass); at(l, T.x + sx * (T.w / 2 - .06), (T.h - .035) / 2, T.z + sz * (T.d / 2 - .06), mesa); }
  const mags = [['#c0392b', 0], ['#2f4a5e', .14]]; mags.forEach(([c, ry], i) => { const m = box(.2, .008, .27, T.x + .25, T.h + .004 + i * .008, T.z, std(c, { roughness: .4 })); m.rotation.y = .3 + ry; });
  const remote = box(.045, .016, .16, T.x - .05, T.h + .008, T.z + .1, black); remote.rotation.y = 1.1;
  const plant = (x, y, z, size, potColor) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.5 * size, .38 * size, .55 * size, 20), std(potColor, { roughness: .6 })); at(pot, x, y + .275 * size, z);
    const leaf = new THREE.SphereGeometry(1, 8, 6);
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, up = .5 + r() * 1.5, out = (.2 + r() * .55), l = new THREE.Mesh(leaf, std(['#3f7d45', '#54924f', '#2f6638'][i % 3], { roughness: .7 })); l.scale.set(.1 * size, .3 * size, .035 * size); l.position.set(x + Math.cos(a) * out * size, y + (.55 + up * .62) * size, z + Math.sin(a) * out * size); l.rotation.set(Math.sin(a) * .8, -a, -Math.cos(a) * .8); scene.add(shadows(l)); }
  };
  plant(T.x - .3, T.h, T.z - .06, .16, '#e9e2d4'); plant(-2.62, 0, 1.42, .42, '#c0653f'); plant(2.55, 0, -1.6, .55, '#5c7d86');

  // ---- back wall: a big painting over the sofa, small frames, a bookcase to the right
  const art = canvasTex(640, 400, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#f2c14e'); g.addColorStop(.55, '#f3dfb4'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#4f8fa3'; ctx.fillRect(0, H * .55, W, H); ctx.fillStyle = '#e8eef0'; for (let i = 0; i < 40; i++) ctx.fillRect(r() * W, H * .56 + r() * H * .42, 26 + r() * 30, 2);
    for (const [x, s, c] of [[150, 1, '#c4553f'], [360, 1.4, '#f7f3ea'], [530, .8, '#2f4a5e']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, H * .62); ctx.lineTo(x, H * .62 - 110 * s); ctx.lineTo(x + 62 * s, H * .62); ctx.fill(); ctx.fillStyle = '#6b4a30'; ctx.fillRect(x - 34 * s, H * .63, 110 * s, 13 * s); }
  });
  box(1.22, .8, .03, -.15, 1.72, ROOM.z0 + .02, dark); const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.14, .72), new THREE.MeshStandardMaterial({ map: art, roughness: .8 })); pic.position.set(-.15, 1.72, ROOM.z0 + .037); scene.add(pic);
  const big = new THREE.Object3D(); big.position.set(-.15, 1.72, ROOM.z0 + .05); scene.add(big); objects.cuadro1 = big;
  { const m = pic.material; big.userData.glow = k => { m.emissive.set('#ffc94d'); m.emissiveIntensity = k * .5; }; }
  // small oil paintings: some hang there always, some come and go
  [[-1.35, 1.94, 'casa'], [-1.35, 1.49, 'bici'], [-.98, 1.94, 'jesus'], [-.98, 1.49, 'libro'], [.78, 1.99, 'fruta']].forEach(([x, y, what], k) => {
    const f = new THREE.Group(); f.position.set(x, y, ROOM.z0); scene.add(f);
    box(.33, .4, .022, 0, 0, .016, k % 2 ? dark : brass, f); box(.29, .36, .026, 0, 0, .016, std('#efe6d2'), f);
    const d = new THREE.Mesh(new THREE.PlaneGeometry(.262, .3255), new THREE.MeshStandardMaterial({ map: canvasTex(...ART, ctx => painting(what, ctx, k + 3)), roughness: .55 })); d.position.z = .031; f.add(d); objects[`cuadro${k + 2}`] = glows(f);
  });
  // a wall shelf with a few big books
  const board = new THREE.Group(); board.position.set(.93, 1.42, ROOM.z0 + .11); scene.add(board); objects.estante = board;
  box(.62, .025, .2, 0, 0, 0, dark, board); for (const x of [-.22, .22]) box(.02, .07, .14, x, -.045, -.02, dark, board);
  names('libro', 10).forEach((name, k) => {
    const h = .2 + [.03, 0, .05, .015, .04, .005, .03, .05, .01, .035][k], b = new THREE.Group(); b.position.set(-.27 + k * .058, .0125 + h / 2, 0); board.add(b);
    box(.044, h, .15, 0, 0, 0, std(['#c0392b', '#2f6fa5', '#e0a92e', '#3f8d4f', '#7d4a86', '#e07a3a', '#2f4a5e', '#d8567a', '#4aa3a0', '#8a5a35'][k], { roughness: .6 }), b); box(.0445, .012, .1505, 0, h * .3, 0, std('#f4e7c5'), b); objects[name] = glows(b, '#ffe08a');
  });
  // the calendar: today has a ring round it, and the party is some days away
  const cal = document.createElement('canvas'); cal.width = 384; cal.height = 480; const calT = new THREE.CanvasTexture(cal); calT.colorSpace = THREE.SRGBColorSpace; calT.anisotropy = 8;
  const CAL = { x: -1.85, y: 1.5, w: .52, h: .65 }, sheet = new THREE.Mesh(new THREE.PlaneGeometry(CAL.w, CAL.h), new THREE.MeshStandardMaterial({ map: calT, roughness: .9 })); sheet.position.set(CAL.x, CAL.y, ROOM.z0 + .02); scene.add(sheet); objects.calendario = sheet;
  box(CAL.w + .01, .03, .02, CAL.x, CAL.y + CAL.h / 2, ROOM.z0 + .014, std('#8f2f2b')); 
  const MONTHS = [['ENERO', 31], ['MARZO', 31], ['ABRIL', 30], ['MAYO', 31], ['JUNIO', 30], ['JULIO', 31], ['SEPTIEMBRE', 30], ['OCTUBRE', 31], ['NOVIEMBRE', 30]];
  const EVENTS = { fiesta: ['🎉', '#b63a34'], cumple: ['🎂', '#2f6fa5'], viaje: ['✈️', '#2a8f80'], partido: ['⚽', '#7d4a86'] };      // what they are counting the days to
  let month = { name: 'JUNIO', days: 30, first: 2 }, event = 'fiesta';                        // first: the weekday it starts on, 0 = Monday
  const cell = d => [30 + ((d - 1 + month.first) % 7) * 54 - 27 + 27, 128 + Math.floor((d - 1 + month.first) / 7) * 66];       // top left corner of day d
  const days = names('dia', 8).map(name => { const o = new THREE.Object3D(); scene.add(o); objects[name] = o; o.userData.glow = v => { glowing[name] = v; calDirty = true; }; return o; });
  let calDirty = true, today = 9;
  const drawCal = () => {
    const ctx = cal.getContext('2d'); calDirty = false; ctx.fillStyle = '#fffdf6'; ctx.fillRect(0, 0, 384, 480); ctx.fillStyle = EVENTS[event][1]; ctx.fillRect(0, 0, 384, 74);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.font = 'bold 40px Georgia, serif'; ctx.fillText(month.name, 192, 39);
    ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#7a6a58'; 'LMXJVSD'.split('').forEach((c, i) => ctx.fillText(c, 57 - 27 + i * 54, 103));
    for (let d = 1; d <= month.days; d++) {
      const [x0, y0] = cell(d), x = x0, y = y0 + 33, k = d - today, party = k === count.dias.n, g = k > 0 && k <= count.dias.n ? glowing[`dia${k}`] || 0 : 0;
      if (g > .02) { ctx.fillStyle = `rgba(255,196,60,${g})`; ctx.beginPath(); ctx.arc(x, y, 27, 0, 7); ctx.fill(); }
      if (party) { ctx.fillStyle = '#ffe9a8'; ctx.fillRect(x - 26, y - 31, 52, 64); ctx.strokeStyle = EVENTS[event][1]; ctx.lineWidth = 4; ctx.strokeRect(x - 26, y - 31, 52, 64); }
      ctx.fillStyle = k < 0 ? '#c9bfae' : '#33291f'; ctx.font = 'bold 27px sans-serif'; ctx.fillText(d, x, party ? y - 16 : y);
      if (k < 0) { ctx.strokeStyle = '#d3a6a0'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 15, y + 15); ctx.lineTo(x + 15, y - 15); ctx.stroke(); }
      if (!k) { ctx.strokeStyle = '#2f6fa5'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(x, y, 24, 0, 7); ctx.stroke(); }
      if (party) { ctx.font = '40px sans-serif'; ctx.fillText(EVENTS[event][0], x, y + 17); }
    }
    calT.needsUpdate = true;
  };
  // new amounts to count (when the room is built, and each time a part is watched again)
  const some = (a, b, not) => { let n; do n = a + Math.floor(Math.random() * (b - a + 1)); while (n === not); return n; };
  const set = (kind, stem, n) => { count[kind] = { n, names: names(stem, n) }; };
  // other coins on the table; another month with another special day in it
  const renew = (kind, what) => {
    if (kind === 'jugadores') set('jugadores', 'jugador', playing = some(4, 10, count.jugadores?.n));
    if (kind === 'monedas') { set('monedas', 'moneda', some(4, 8, count.monedas?.n)); for (let k = 1; k <= 8; k++) objects[`moneda${k}`].visible = k <= count.monedas.n; }
    if (kind === 'dias') {
      set('dias', 'dia', some(4, 8, count.dias?.n)); today = 6 + Math.floor(Math.random() * 10);
      if (what !== null) {
        const m = MONTHS.filter(x => x[0] !== month.name)[Math.floor(Math.random() * (MONTHS.length - 1))]; month = { name: m[0], days: m[1], first: Math.floor(Math.random() * 5) };
        const other = Object.keys(EVENTS).filter(k => k !== 'fiesta' && k !== event); event = what || other[Math.floor(Math.random() * other.length)];
      }
      count.dias.kind = event; days.forEach((o, k) => { const [x, y] = cell(today + k + 1); o.position.set(CAL.x + (x / 384 - .5) * CAL.w, CAL.y + (.5 - (y + 33) / 480) * CAL.h, ROOM.z0 + .022); }); calDirty = true;
    }
  };
  const shuffle = first => {
    // what hangs or stands in the room stays as it was when we came in: nothing appears or goes while we are here
    if (first) set('cuadros', 'cuadro', 6);
    if (first) set('libros', 'libro', some(4, 10)); for (let k = 1; k <= 10; k++) objects[`libro${k}`].visible = k <= count.libros.n;
    renew('monedas'); renew('dias', first ? null : 'fiesta');
    set('jugadores', 'jugador', playing = some(4, 7, count.jugadores?.n));      // (few enough for the father to count aloud)
    spots = Array.from({ length: 10 }, (_, k) => [90 + (k % 5) * 147, k < 5 ? 125 : 310]).map(p => [p, Math.random()]).sort((a, b) => a[1] - b[1]).map(p => p[0]);
    count.luces = { n: 6, names: LUCES };
    count.muebles = { n: 7, names: ['sofa', 'sillon1', 'sillon2', 'mesa', 'mesita', 'mueble', 'libreria'] };
  };
  const shelf = new THREE.Group(); shelf.position.set(1.75, 0, ROOM.z0 + .2); scene.add(shelf); objects.libreria = shelf;
  box(.03, 2.1, .32, -.45, 1.05, 0, dark, shelf); box(.03, 2.1, .32, .45, 1.05, 0, dark, shelf); box(.9, 2.1, .02, 0, 1.05, -.15, dark, shelf);
  for (let i = 0; i < 6; i++) {
    const y = .06 + i * .405; box(.87, .025, .3, 0, y, -.004, dark, shelf); if (i === 5) break;
    let nth = 0; for (let x = -.42; x < .3 + r() * .1;) { const w = .02 + r() * .025, h = .2 + r() * .12; const b = box(w, h, .2, x + w / 2, y + .013 + h / 2, -.03 + (nth++ % 4) * .006, std(['#8f2f2b', '#2f4a5e', '#d9a13b', '#3f7d45', '#ece3d0', '#6d4a73', '#c4693f'][Math.floor(r() * 7)], { roughness: .7 }), shelf); if (r() < .06) b.rotation.z = -.12; x += w + .002; }
  }
  // the door you came in by, on the right
  box(.05, 2.12, .95, ROOM.x1 - .02, 1.06, 1.5, trim); for (const y of [.55, 1.5]) box(.06, .72, .62, ROOM.x1 - .03, y, 1.5, std('#efe9dc', { roughness: .5 }));
  at(new THREE.Mesh(new THREE.SphereGeometry(.032, 14, 10), brass), ROOM.x1 - .09, 1.02, 1.14);

  // ---- the chandelier: a brass stem and six curling arms, a candle light on each, strings of crystal
  const lamp = new THREE.Group(); lamp.position.set(-.15, 2.12, -.35); scene.add(lamp); objects.lampara = lamp;
  const LUCES = ['luz1', 'luz2', 'luz3', 'luz4', 'luz5', 'luz6'], LIGHTS = LUCES.length, R = .36, glass = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: .03, transparent: true, opacity: .62, envMapIntensity: 1, emissive: '#ffe7bd', emissiveIntensity: .22 });
  const lathe = new THREE.Mesh(new THREE.LatheGeometry([[0, -.2], [.025, -.185], [.05, -.15], [.03, -.11], [.018, -.07], [.055, -.03], [.07, 0], [.05, .035], [.018, .07], [.014, .16], [.034, .19], [.016, .22], [.009, .3]].map(p => new THREE.Vector2(...p)), 24), brass); lamp.add(lathe);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.007, .007, .46, 8), brass); rod.position.y = .53; lamp.add(rod);
  const rose = new THREE.Mesh(new THREE.CylinderGeometry(.09, .05, .03, 24), brass); rose.position.y = .765; lamp.add(rose);
  const bead = new THREE.OctahedronGeometry(.0105), drop = new THREE.OctahedronGeometry(.019), crystals = [];
  const lights = [];
  for (let i = 0; i < LIGHTS; i++) {
    const a = (i + .5) / LIGHTS * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), P = (d, y) => new V(c * d, y, s * d);
    const arm = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([P(.04, 0), P(.13, -.09), P(.26, -.1), P(R, 0), P(R, .035)]), 28, .008, 8), brass); lamp.add(arm);
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(.04, .016, .016, 20), brass); dish.position.copy(P(R, .04)); lamp.add(dish);
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, .085, 14), std('#fbf6e8', { roughness: .5 })); candle.position.copy(P(R, .09)); lamp.add(candle);
    const bulbM = new THREE.MeshStandardMaterial({ color: '#fff2d6', emissive: '#ffcf7d', emissiveIntensity: 1.7 });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.02, 16, 12), bulbM); bulb.scale.y = 1.6; bulb.position.copy(P(R, .162)); lamp.add(bulb);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 64, ctx => { const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,226,160,.75)'); g.addColorStop(1, 'rgba(255,214,130,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64); }), transparent: true, depthWrite: false })); halo.scale.setScalar(.16); bulb.add(halo); halo.scale.y = .1;
    bulb.userData.glow = k => { bulbM.emissiveIntensity = 1.7 + k * 3; halo.scale.set(.16 + k * .22, (.16 + k * .22) / 1.6, 1); };      // (counted aloud: this one lights up)
    objects[LUCES[i]] = bulb; lights.push(bulb);
    const hang = (p, geo) => { const m = new THREE.Mesh(geo, glass); m.position.copy(p); m.scale.y = 1.5; lamp.add(m); crystals.push(m); };
    hang(P(R, -.005), drop); hang(P(.26, -.135), drop);
    const n = P(R, .03), q = new V(Math.cos(a + Math.PI * 2 / LIGHTS) * R, .03, Math.sin(a + Math.PI * 2 / LIGHTS) * R), top = new V(0, .2, 0);
    for (let k = 1; k < 9; k++) { const u = k / 9, p1 = n.clone().lerp(q, u); p1.y -= Math.sin(u * Math.PI) * .09; hang(p1, bead); const p2 = top.clone().lerp(n, u); p2.y -= Math.sin(u * Math.PI) * .07; hang(p2, bead); }
  }
  lamp.traverse(m => { if (m.isMesh) m.castShadow = false; });
  const glow = new THREE.PointLight('#ffd699', 5, 6, 1.6); glow.position.set(-.15, 2.05, -.35); scene.add(glow);

  // ---- Diego's phone, lying on the arm of the sofa (long side along z, screen up)
  const phone = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(.07, .008, .145), std('#2b3a67', { roughness: .35 })); phone.add(body);
  const app = canvasTex(140, 290, (ctx, W, H) => { ctx.fillStyle = '#101418'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#e9f5ee'; ctx.fillRect(6, 8, W - 12, H - 16); ctx.fillStyle = '#2a9d8f'; ctx.fillRect(6, 8, W - 12, 44); for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(34 + i % 3 * 36, 104 + Math.floor(i / 3) * 40, 13, 0, 7); ctx.fillStyle = '#c9dfd6'; ctx.fill(); } ctx.beginPath(); ctx.arc(W / 2, 244, 16, 0, 7); ctx.fillStyle = '#35b45a'; ctx.fill(); });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(.063, .135), new THREE.MeshStandardMaterial({ map: app, emissive: '#ffffff', emissiveMap: app, emissiveIntensity: .45, roughness: .15 })); scr.rotation.x = -Math.PI / 2; scr.position.y = .0045; phone.add(scr);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(.006, .006, .002, 16), black); for (const dz of [0, .016]) { const l = lens.clone(); l.position.set(.02, -.0045, -.056 + dz); phone.add(l); }
  const PHONE_YAW = .25;                                              // face down: the palm takes it by its back, and turning the hand over shows the screen
  shadows(phone); phone.position.set(-1.04, .625, -1.22); phone.rotation.set(Math.PI, PHONE_YAW, 0); scene.add(phone); objects.movil = phone;

  for (const n of ['sofa', 'sillon1', 'sillon2', 'mesa', 'mesita', 'mueble', 'libreria']) glows(objects[n]);
  shuffle(true); drawMatch(0); drawCal();

  // ---- where Diego sits: at the left end of the sofa, turned a little toward your armchair. The backs of the knees are
  // just past the front edge, so the shins hang free of the cushion (the more they turn, the further forward they sit)
  const yaw = .25, hip = new V(-.56, 0, -1.315), f = new V(Math.sin(yaw), 0, Math.cos(yaw)), left = new V(Math.cos(yaw), 0, -Math.sin(yaw));
  const lap = side => hip.clone().addScaledVector(f, .27).addScaledVector(left, side * .085).setY(SEAT + .125);
  const dad = new V(DAD.x, 0, DAD.z).addScaledVector(df, .11), dadLap = sgn => dad.clone().addScaledVector(df, .36).addScaledVector(dl, sgn * .1).setY(SEAT + .15);
  const seats = { sofa: { at: hip.toArray(), yaw, rest: { L: lap(1), R: lap(-1) } }, sillon: { at: dad.toArray(), yaw: DAD.yaw, rest: { L: dadLap(1), R: dadLap(-1) } } };

  return {
    // the fronts of the seats: shins hang in front of them (half width, how far forward, the seat's top)
    seatFronts: [{ o: sofa, hw: 1.16, z: .38, top: SEAT }, ...[objects.sillon1, objects.sillon2].map(o => ({ o, hw: .37, z: .355, top: SEAT }))],
    objects, seats, obstacles: [], ambience: 'home', count, shuffle: () => shuffle(), renew,
    targets: {
      lampara: () => lamp.getWorldPosition(new V()),
      tele: () => tv.getWorldPosition(new V()),
      sofa: () => new V(0, .6, -1.5), sillon1: () => new V(YOU.x, .6, YOU.z), sillon2: () => new V(DAD.x, .6, DAD.z), mesa: () => new V(T.x, .45, T.z), mesita: () => side.position.clone().setY(SIDE_H),
      mueble: () => new V(ROOM.x0 + .3, .45, tvZ), libreria: () => new V(1.75, 1.3, ROOM.z0 + .3), cuadros: () => new V(-.6, 1.75, ROOM.z0), libros: () => new V(.93, 1.72, ROOM.z0 + .1), monedas: () => side.position.clone().setY(SIDE_H + .02),
      muebles: () => new V(-.2, 1.0, -.6), calendario: () => new V(CAL.x, CAL.y, ROOM.z0),
    },
    update(time) {
      if (time - (this.drawn ?? -1) > .08 || time < this.drawn) { this.drawn = time; drawMatch(time); }
      if (calDirty) drawCal();
      for (const [i, c] of curtains.entries()) c.position.x = ROOM.x0 + .12 + Math.sin(time * .7 + i) * .006;
      for (const [i, m] of crystals.entries()) m.rotation.y = Math.sin(time * .6 + i * 1.7) * .5;
    },
  };
}
