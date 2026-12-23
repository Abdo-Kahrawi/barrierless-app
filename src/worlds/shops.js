// What is inside the street's shops: a real, shallow room behind the glass, and a window display
// and back wall that depend on what the shop sells.
import * as THREE from 'three';

const KINDS = {
  bakery: ['Panadería', 'Boulangerie', 'BAKERY'], super: ['Supermercado', 'Supermarché', 'SUPERMARKET', 'Épicerie', 'DELI'],
  fruit: ['Frutería'], cheese: ['Fromagerie'], bikes: ['Taller de Bicis', 'Réparation Vélos', 'BIKE REPAIR'],
  books: ['Librería', 'Librairie', 'BOOKS'], butcher: ['Carnicería', 'Boucherie', 'BUTCHER'],
  flowers: ['Floristería', 'Fleuriste', 'FLOWERS'], hardware: ['Ferretería', 'Quincaillerie', 'HARDWARE'],
  pharmacy: ['Farmacia', 'Pharmacie', 'PHARMACY'], laundry: ['Lavandería', 'Pressing', 'LAUNDRY'],
  tobacco: ['Estanco', 'Tabac — Presse'], shoes: ['Zapatería', 'Chaussures', 'SHOES'], toys: ['Juguetería', 'Jouets', 'TOYS'],
  tapas: ['Bar de Tapas'], cafe: ['Café Bar La Plaza', 'Café des Amis', 'CAFÉ'], optician: ['Óptica', 'Opticien', 'OPTICIAN'],
  icecream: ['Heladería', 'Glacier', 'ICE CREAM'], barber: ['BARBER'],
};
export const kindOf = sign => Object.keys(KINDS).find(k => KINDS[k].includes(sign));

const BRIGHT = ['#d8402f', '#f2b632', '#2f7fc1', '#3f9a4f', '#f4f1e8', '#e8743b', '#7a4aa0'];
// wall colour, floor, counter, and what stands on the shelves at the back: [shape, colours, shelves]
const LOOK = {
  bakery:   ['#f0dcb4', '#b98a5a', '#8a5a32', 'loaf', ['#c98a3f', '#b5702c', '#dca75c'], 4],
  super:    ['#eef1ee', '#c9ccc8', '#1f5f8b', 'box', BRIGHT, 6],
  fruit:    ['#dfe9c8', '#a98f68', '#4a6b2f', 'ball', ['#f08a24', '#d8352c', '#f4cf3a', '#6fae3a', '#6a2f5a'], 4],
  cheese:   ['#efe6cf', '#b59a74', '#2b4a33', 'wheel', ['#f2cf6a', '#e6b84a', '#f6ecd0'], 4],
  bikes:    ['#c9cdd0', '#7d7f80', '#2b2b2b', 'ring', ['#1d1d1d', '#3a3a3a'], 2],
  books:    ['#7a5638', '#6b4a30', '#1d3557', 'book', ['#8a2a22', '#24476b', '#2f5d3a', '#d8b45a', '#e9e0cc', '#5a2f5f'], 6],
  butcher:  ['#f4f4f2', '#b9b4ae', '#e9e9e6', 'ham', ['#a8402f', '#8a2a22', '#c96a52'], 2],
  flowers:  ['#dcebd8', '#9a9080', '#4a6b45', 'bloom', ['#e0527a', '#f4d03f', '#ffffff', '#a05ac0', '#f08a5a'], 3],
  hardware: ['#d8c49a', '#8a8378', '#6b4a1a', 'tool', ['#c0392b', '#2b2b2b', '#e0a52a', '#5f6a70'], 4],
  pharmacy: ['#f7fbf8', '#dfe6e2', '#2f9a5f', 'box', ['#ffffff', '#d5efe0', '#8fd0ae', '#cfe3f2'], 6],
  laundry:  ['#dcecf5', '#c4ccd0', '#3a7aa8', 'washer', ['#ffffff'], 2],
  tobacco:  ['#e9dcc4', '#8a6a4a', '#5a1a1a', 'paper', BRIGHT, 5],
  shoes:    ['#efe4da', '#a8876a', '#3a2a2a', 'shoe', ['#2a1d18', '#7a4526', '#b5302a', '#e9e4da', '#28456b'], 5],
  toys:     ['#ffe9b8', '#e0b98a', '#7a3a6b', 'ball', BRIGHT, 4],
  tapas:    ['#c9824a', '#7a4a30', '#4a1a14', 'bottle', ['#1f4a2c', '#5a1420', '#c9a54a', '#2b2b1d'], 4],
  cafe:     ['#e6d2ae', '#8a5f3e', '#24402b', 'bottle', ['#f4f1ea', '#3b2618', '#1f4a2c', '#c9a54a'], 3],
  optician: ['#eef2f6', '#cfd4d8', '#243552', 'specs', ['#1d1d1d', '#7a3b22', '#8a1c1c', '#28456b'], 5],
  icecream: ['#fde3ec', '#f0e6dc', '#e07aa0', 'scoop', ['#f6b7c8', '#fff3d6', '#7a4a30', '#a8dcc0', '#f7d774'], 3],
  barber:   ['#e9eef2', '#33383d', '#8a1c1c', 'bottle', ['#2b4f8a', '#c0392b', '#e9e9e6'], 2],
};

function rng(seed) { let s = seed | 0; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function backWall(kind, w, q) {
  const [wall, , , shape, colors, rows] = LOOK[kind], S = 90, c = document.createElement('canvas');
  c.width = Math.round(w * S); c.height = Math.round(2.74 * S);
  const x = c.getContext('2d'), W = c.width, H = c.height, pick = () => colors[Math.floor(q() * colors.length)];
  x.fillStyle = wall; x.fillRect(0, 0, W, H);
  if (kind === 'butcher' || kind === 'laundry') { x.strokeStyle = 'rgba(90,110,120,.22)'; x.lineWidth = 1.5; for (let i = 0; i < W; i += 18) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, H); x.stroke(); } for (let j = 0; j < H; j += 18) { x.beginPath(); x.moveTo(0, j); x.lineTo(W, j); x.stroke(); } }
  const top = H * .2, bottom = H * (shape === 'washer' ? .98 : .86), step = (bottom - top) / rows;
  const ell = (cx, cy, a, b) => { x.beginPath(); x.ellipse(cx, cy, a, b, 0, 0, 7); x.fill(); };
  for (let i = 0; i < rows; i++) {
    const y = top + step * (i + 1), h = step * .72;
    if (!['ham', 'washer', 'ring', 'tool'].includes(shape)) { x.fillStyle = 'rgba(70,45,25,.75)'; x.fillRect(10, y, W - 20, 5); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(10, y + 5, W - 20, 6); }
    if (shape === 'ham') { x.fillStyle = '#777'; x.fillRect(10, y - h, W - 20, 4); }
    let run = null, left = 0;
    for (let p = 18; p < W - 30;) {
      if (left-- <= 0) { run = pick(); left = 2 + q() * 5; }
      x.fillStyle = run; let d = 20;
      if (shape === 'loaf') { d = 34; ell(p + 15, y - 9, 16, 9); x.strokeStyle = 'rgba(255,235,190,.6)'; x.lineWidth = 2; for (const k of [-6, 0, 6]) { x.beginPath(); x.moveTo(p + 13 + k, y - 14); x.lineTo(p + 17 + k, y - 6); x.stroke(); } }
      else if (shape === 'box') { d = 13 + q() * 5; const hh = h * (.65 + q() * .3); x.fillRect(p, y - hh, d - 2, hh); x.fillStyle = 'rgba(255,255,255,.55)'; x.fillRect(p + 2, y - hh * .65, d - 6, hh * .25); }
      else if (shape === 'book') { d = 6 + q() * 7; const hh = h * (.7 + q() * .3); x.fillStyle = pick(); x.fillRect(p, y - hh, d - 1, hh); x.fillStyle = 'rgba(255,230,160,.5)'; x.fillRect(p + 1, y - hh * .8, d - 3, 2); }
      else if (shape === 'paper') { d = 32; x.fillStyle = pick(); x.fillRect(p, y - h, 27, h); x.fillStyle = 'rgba(255,255,255,.85)'; x.fillRect(p + 3, y - h + 3, 21, 6); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(p + 4, y - h * .55, 19, h * .4); }
      else if (shape === 'ball') { d = 17; ell(p + 8, y - 8, 8, 8); ell(p + 16, y - 20, 8, 8); }
      else if (shape === 'wheel') { d = 50; ell(p + 22, y - 9, 22, 6); x.fillRect(p, y - 18, 44, 10); x.fillStyle = 'rgba(255,255,255,.35)'; ell(p + 22, y - 18, 22, 5); }
      else if (shape === 'bottle') { d = 17; x.fillRect(p, y - h * .62, 12, h * .62); x.fillRect(p + 4, y - h * .95, 4, h * .4); x.fillStyle = 'rgba(255,248,225,.8)'; x.fillRect(p, y - h * .42, 12, h * .2); }
      else if (shape === 'scoop') { d = 40; x.fillStyle = '#d9a35c'; x.beginPath(); x.moveTo(p + 5, y - 26); x.lineTo(p + 31, y - 26); x.lineTo(p + 18, y); x.fill(); x.fillStyle = pick(); ell(p + 18, y - 32, 14, 12); }
      else if (shape === 'shoe') { d = 44; for (const k of [0, 17]) { ell(p + 9 + k, y - 6, 9, 5); x.fillRect(p + k, y - 14, 7, 13); } }
      else if (shape === 'specs') { d = 48; x.strokeStyle = run; x.lineWidth = 3.5; for (const k of [9, 29]) { x.beginPath(); x.ellipse(p + k, y - 12, 8, 6.5, 0, 0, 7); x.stroke(); } x.beginPath(); x.moveTo(p + 17, y - 13); x.lineTo(p + 21, y - 13); x.stroke(); }
      else if (shape === 'bloom') { d = 30; x.fillStyle = '#4f8a45'; x.fillRect(p + 12, y - 34, 4, 22); ell(p + 14, y - 26, 13, 9); x.fillStyle = run; for (const [a, b] of [[6, 36], [15, 42], [22, 35], [14, 32]]) ell(p + a, y - b, 6, 6); x.fillStyle = '#8d9aa0'; x.fillRect(p + 5, y - 15, 18, 15); }
      else if (shape === 'ham') { d = 44; x.strokeStyle = '#555'; x.lineWidth = 2; x.beginPath(); x.moveTo(p + 15, y - h); x.lineTo(p + 15, y - h * .8); x.stroke(); ell(p + 15, y - h * .4, 13, h * .4); x.fillStyle = 'rgba(255,240,225,.45)'; ell(p + 11, y - h * .4, 4, h * .25); }
      else if (shape === 'washer') { d = 78; x.fillStyle = '#fbfcfc'; x.fillRect(p, y - 74, 70, 74); x.strokeStyle = '#9fb0ba'; x.lineWidth = 2; x.strokeRect(p, y - 74, 70, 74); x.fillStyle = '#7f929c'; ell(p + 35, y - 32, 24, 24); x.fillStyle = '#2f4654'; ell(p + 35, y - 32, 17, 17); x.fillStyle = '#3a7aa8'; x.fillRect(p + 6, y - 69, 24, 7); }
      else if (shape === 'ring') { d = 92; x.strokeStyle = run; x.lineWidth = 6; x.beginPath(); x.arc(p + 40, y - 42, 33, 0, 7); x.stroke(); x.lineWidth = 1; for (let k = 0; k < 8; k++) { x.beginPath(); x.moveTo(p + 40, y - 42); x.lineTo(p + 40 + Math.cos(k * .785) * 33, y - 42 + Math.sin(k * .785) * 33); x.stroke(); } }
      else if (shape === 'tool') { d = 34; x.fillStyle = '#8a5a32'; x.fillRect(p + 11, y - h, 6, h * .9); x.fillStyle = run; if (q() < .5) x.fillRect(p + 2, y - h, 24, 10); else { x.beginPath(); x.moveTo(p, y - h * .4); x.lineTo(p + 28, y - h * .4); x.lineTo(p + 20, y); x.lineTo(p + 8, y); x.fill(); } }
      p += d;
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// All the goods on the street are drawn in a handful of calls: one instanced mesh per basic shape.
const GEO = { box: () => new THREE.BoxGeometry(1, 1, 1), ball: () => new THREE.SphereGeometry(.5, 9, 6), cyl: () => new THREE.CylinderGeometry(.5, .5, 1, 11), cone: () => new THREE.ConeGeometry(.5, 1, 11), ring: () => new THREE.TorusGeometry(.5, .06, 5, 20), fat: () => new THREE.TorusGeometry(.35, .15, 6, 9, 4.2) };

export class Shops {
  constructor(scene) { this.scene = scene; this.goods = {}; this.rooms = []; }
  // a thing in a shop: u along the street, y up, v in from the glass; sizes in the same order
  put(room, geo, u, y, v, su, sy, sv, color, ry = 0, rz = 0) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(room.fx - room.dir * v, y, u),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, room.face, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz))), new THREE.Vector3(su, sy, sv));
    (this.goods[geo] ||= []).push([m, new THREE.Color(color).multiplyScalar(1.45)]);   // (a little brighter: they are seen in the shade, through glass)
  }
  // The room: floor, back and side walls, lights, counter. `bays`: the stretches of window [from, to].
  room({ fx, dir, z0, z1 }, kind, bays, doorZ, depth = 2.4) {
    const [wall, floor, counter] = LOOK[kind], q = rng(Math.round(z0 * 13 + fx * 7 + 1000)), w = z1 - z0 - .3, zc = (z0 + z1) / 2, face = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    const room = { fx, dir, face }, add = (geo, m, v, y, z, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(fx - dir * v, y, z); o.rotation.y = ry; o.receiveShadow = true; this.scene.add(o); return o; };
    const lit = (color, k = .22) => new THREE.MeshStandardMaterial({ color, roughness: .9, emissive: color, emissiveIntensity: k });
    const map = backWall(kind, w, q);
    add(new THREE.PlaneGeometry(w, 2.74), new THREE.MeshStandardMaterial({ map, roughness: .9, emissive: '#fff', emissiveMap: map, emissiveIntensity: .4 }), depth - .03, 1.37, zc, face);
    add(new THREE.BoxGeometry(depth, .02, w), lit(floor, .1), depth / 2, .004, zc);
    add(new THREE.BoxGeometry(depth, .02, w), lit('#f3ead8', .45), depth / 2, 2.73, zc);
    for (const z of [z0 + .075, z1 - .075]) add(new THREE.BoxGeometry(depth, 2.74, .15), lit(wall), depth / 2, 1.37, z);
    for (let z = z0 + 1.2; z < z1 - .6; z += 2) this.put(room, 'cyl', z, 2.69, depth * .55, .3, .05, .3, '#fffbe8');
    // the counter, away from the door
    const far = doorZ < zc ? z1 - 1.7 : z0 + 1.7, cv = depth - .75;
    this.put(room, 'box', far, .5, cv, 2.1, 1, .55, counter); this.put(room, 'box', far, 1.02, cv, 2.2, .05, .65, '#e9dfc9'); this.put(room, 'box', far + .6, 1.16, cv, .32, .24, .3, '#2a2d30');
    for (const [a, b] of bays) if (b - a > .4) this.window(room, kind, a + .08, b - .08, q);
  }
  window(R, kind, a, b, q) {
    const P = (...x) => this.put(R, ...x), pick = c => c[Math.floor(q() * c.length)], col = LOOK[kind][4], w = b - a, mid = (a + b) / 2, Y = .56;
    const along = (d, fn, pad = d / 2) => { const n = Math.max(1, Math.floor((w - 2 * pad) / d) + 1), s = (w - (n - 1) * d) / 2; for (let i = 0; i < n; i++) fn(a + s + i * d, i, n); };
    const base = (color, h = Y) => P('box', mid, h / 2, .38, w, h, .6, color);
    const tier = (y, v, color, d = .26) => P('box', mid, y, v, w, .03, d, color);
    if (kind === 'bakery') {
      base('#a87a4a'); tier(.95, .5, '#8a5a32'); tier(1.32, .56, '#8a5a32');
      along(.3, u => { P('ball', u, Y + .07, .25, .24, .15, .2, pick(col)); P('ball', u + .05, Y + .06, .48, .22, .13, .18, pick(col)); });
      along(.2, u => P('fat', u, 1.0, .5, .17, .15, .17, '#d08a3a', 0, q() * 1)); along(.13, u => P('cyl', u, 1.63, .58, .07, .6, .07, pick(col), 0, (q() - .5) * .16));
    } else if (kind === 'super') {
      base('#d9dcd8'); along(1.15, u => { const c = pick(BRIGHT); for (let k = 0; k < 5; k++) for (let i = 0; i < 5 - k; i++) { P('cyl', u + (i - (4 - k) / 2) * .15, Y + .09 + k * .18, .36, .14, .17, .14, c); P('cyl', u + (i - (4 - k) / 2) * .15, Y + .09 + k * .18, .36, .145, .07, .145, '#f4f1e8'); } }, .5);
      along(1.15, (u, i, n) => { if (i < n - 1) for (let k = 0; k < 4; k++) P('box', u + .575, Y + .13 + k * .26, .42, .24, .25, .14, pick(BRIGHT)); }, .5);
    } else if (kind === 'fruit') {
      base('#7a5a34', .4); along(.56, u => { const c = pick(col); P('box', u, .5, .3, .5, .2, .4, '#c9a066'); P('box', u, .86, .58, .5, .2, .34, '#c9a066'); const d = pick(col);
        for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { P('ball', u - .2 + i * .1, .63 + (j % 2) * .02, .15 + j * .1, .1, .1, .1, c); if (j < 3) P('ball', u - .2 + i * .1, .99 + (i % 2) * .03, .47 + j * .1, .1, .1, .1, d); } }, .27);
      along(.5, u => P('fat', u, 1.75, .4, .24, .3, .3, '#f0cf3a', q(), 2));
    } else if (kind === 'cheese') {
      base('#8a6a45'); tier(1.05, .52, '#8a6a45'); along(.46, (u, i) => { for (let k = 0; k < 1 + i % 3; k++) P('cyl', u, Y + .06 + k * .125, .3, .38, .12, .38, pick(col)); P('cyl', u, 1.12, .52, .28, .11, .28, pick(col)); });
    } else if (kind === 'bikes') {
      base('#4a4d50', .3); along(1.75, u => { const c = pick(['#c0392b', '#2f7fc1', '#2f8a5a', '#e0a52a']);
        for (const s of [-.5, .5]) { P('ring', u + s, .66, .36, .66, .66, .5, '#161616'); P('cyl', u + s, .66, .36, .06, .06, .06, '#bbb'); }
        const tube = (x1, y1, x2, y2, t = .035, cc = c) => P('box', u + (x1 + x2) / 2, (y1 + y2) / 2, .36, Math.hypot(x2 - x1, y2 - y1), t, t, cc, 0, Math.atan2(y2 - y1, x2 - x1));
        tube(-.5, .66, -.05, .64); tube(-.05, .64, .33, 1.08); tube(-.2, 1.08, .33, 1.08); tube(-.05, .64, -.22, 1.15); tube(-.5, .66, -.2, 1.08); tube(.5, .66, .32, 1.2); P('box', u - .23, 1.18, .36, .24, .05, .12, '#1d1d1d'); P('box', u + .34, 1.22, .36, .05, .04, .46, '#1d1d1d'); }, .85);
    } else if (kind === 'books') {
      base('#4a3222'); tier(1.05, .52, '#4a3222'); let u = a + .1; while (u < b - .1) { const t = .025 + q() * .035, h = .2 + q() * .1; P('box', u + t / 2, 1.065 + h / 2, .52, t, h, .18, pick(col)); u += t + .003; }
      along(.32, x => { const c = pick(col); P('box', x, Y + .17, .3, .22, .31, .03, c); P('box', x, Y + .23, .28, .16, .06, .012, '#f4ead0'); P('box', x, Y + .1, .28, .1, .03, .012, '#d8b45a'); });
    } else if (kind === 'butcher') {
      base('#f0f0ee'); P('box', mid, 2.3, .4, w, .03, .03, '#8a8f94'); along(.42, (u, i) => { if (i % 3 < 2) { P('ball', u, 1.86, .4, .2, .62, .2, pick(['#9a3b28', '#b5563c'])); P('cyl', u, 2.2, .4, .05, .2, .05, '#efe3cf'); } else for (let k = 0; k < 5; k++) P('ball', u + (k % 2) * .03, 2.18 - k * .15, .4, .08, .17, .08, '#a03a2a'); });
      along(.5, u => { P('box', u, Y + .02, .34, .44, .03, .36, '#d5dade'); for (let k = 0; k < 3; k++) P('ball', u - .13 + k * .13, Y + .06, .34, .12, .07, .26, pick(['#b8402f', '#c96a52', '#8a2a22'])); });
    } else if (kind === 'flowers') {
      base('#6f7a5f', .3); along(.42, (u, i) => { const v = .28 + (i % 2) * .22, y = .3 + (i % 2) * .3, c = pick(col); if (i % 2) P('box', u, .45, v, .36, .3, .3, '#8a6a45'); P('cyl', u, y + .16, v, .26, .32, .26, '#9aa5aa'); P('ball', u, y + .45, v, .38, .36, .36, '#4f8a45'); for (let k = 0; k < 11; k++) P('ball', u + (q() - .5) * .38, y + .5 + q() * .2, v + (q() - .5) * .3, .1, .09, .1, q() < .8 ? c : '#fff'); });
    } else if (kind === 'hardware') {
      base('#8a8378'); along(1.3, (u, i) => { if (i % 2) { for (const s of [-.17, .17]) P('box', u + s, 1.4, .5, .04, 1.65, .05, '#c9a066'); for (let k = 0; k < 6; k++) P('box', u, .75 + k * .26, .5, .34, .035, .06, '#c9a066'); }
        else for (let k = 0; k < 4; k++) for (let n = 0; n < 4 - k; n++) { const x = u + (n - (3 - k) / 2) * .22; P('cyl', x, Y + .11 + k * .22, .36, .2, .2, .2, '#d5d8da'); P('cyl', x, Y + .11 + k * .22, .36, .205, .12, .205, pick(BRIGHT)); } }, .6);
      along(.33, (u, i) => { P('box', u, 1.95, .62, .035, .36, .03, '#8a5a32'); if (i % 2) P('box', u, 2.12, .62, .18, .06, .05, '#5f6a70'); else P('box', u, 2.16, .62, .1, .14, .04, '#c0392b'); });
    } else if (kind === 'pharmacy') {
      base('#f4faf6'); tier(1.0, .5, '#dfeee6'); along(.24, (u, i) => { const c = pick(['#2f9a5f', '#3f8fc0', '#e8743b', '#8fd0ae']); for (const [y, v] of [[Y, .28], [1.015, .5]]) { P('box', u, y + .11, v, .16, .22, .08, '#fff'); P('box', u, y + .08, v - .045, .15, .06, .01, c); } });
      P('box', mid, 1.85, .4, .5, .16, .06, '#27b063'); P('box', mid, 1.85, .4, .16, .5, .06, '#27b063');
    } else if (kind === 'laundry') {
      along(.72, u => { P('box', u, .48, .5, .66, .94, .6, '#f7f9fa'); P('ring', u, .46, .19, .42, .42, .4, '#8fa2ac'); P('cyl', u, .46, .42, .36, .36, .36, '#2f4654'); P('ball', u, .46, .24, .34, .34, .1, '#3b5666'); P('box', u, .87, .195, .56, .08, .01, '#3a7aa8');
        if (q() < .6) for (let k = 0; k < 3; k++) P('box', u, .98 + k * .07, .5, .4, .06, .3, pick(['#f4f1ea', '#8fc0dc', '#f2c9d0', '#f3e3a8'])); }, .36);
    } else if (kind === 'tobacco') {
      base('#5a3a28'); for (const [y, v] of [[Y, .24], [Y + .36, .4], [Y + .72, .54]]) { tier(y, v, '#5a3a28', .16); along(.27, u => { const c = pick(BRIGHT); P('box', u, y + .17, v, .22, .3, .015, c); P('box', u, y + .27, v - .01, .19, .06, .01, '#fff'); P('box', u, y + .13, v - .01, .15, .13, .01, pick(BRIGHT)); }); }
    } else if (kind === 'shoes') {
      base('#d9c4ae'); tier(1.1, .52, '#b89878'); along(.4, u => { for (const [y, v] of [[Y, .3], [1.115, .5]]) { const c = pick(col), heel = q() < .4; for (const s of [-.055, .055]) { P('ball', u + s, y + .045, v - .04, .09, .08, .24, c); P('box', u + s, y + (heel ? .06 : .07), v + .07, .075, heel ? .1 : .14, .08, c); } } });
    } else if (kind === 'toys') {
      base('#f2b632'); along(.62, (u, i) => { const c = pick(['#a8703a', '#c9955a', '#6b4226']); if (i % 2 === 0) { P('ball', u, Y + .16, .36, .27, .3, .22, c); P('ball', u, Y + .4, .35, .22, .21, .2, c); for (const s of [-1, 1]) { P('ball', u + s * .09, Y + .49, .36, .08, .08, .05, c); P('ball', u + s * .13, Y + .22, .28, .1, .17, .1, c); P('ball', u + s * .09, Y + .05, .24, .11, .1, .2, c); } P('ball', u, Y + .37, .25, .09, .07, .06, '#efd9b4'); }
        else { for (let k = 0; k < 4; k++) P('box', u + (k - 1) * .13 * (k < 3) , Y + .06 + (k === 3) * .12, .3, .11, .11, .11, BRIGHT[(i + k) % 7]); P('ball', u + .05, Y + .4, .52, .3, .3, .3, pick(BRIGHT)); } }, .3);
      along(.75, u => { P('ball', u, 2.05, .45, .22, .28, .22, pick(BRIGHT)); P('box', u, 1.75, .45, .006, .36, .006, '#777'); });
    } else if (kind === 'tapas') {
      base('#5a3020'); P('box', mid, 2.35, .4, w, .03, .03, '#2b2b2b'); along(.5, u => { P('ball', u, 1.95, .4, .2, .6, .18, '#9a4a2a'); P('cyl', u, 2.27, .4, .05, .16, .05, '#2a1a14'); }); along(.2, (u, i) => { const c = pick(col); if (i % 3) { P('cyl', u, Y + .12, .45, .08, .24, .08, c); P('cyl', u, Y + .29, .45, .03, .1, .03, c); } else { P('cyl', u, Y + .01, .3, .2, .02, .2, '#b5643c'); P('ball', u, Y + .05, .3, .13, .07, .13, '#d8a03a'); } });
    } else if (kind === 'cafe') {
      along(1.3, u => { P('cyl', u, .72, .75, .6, .03, .6, '#f1ede4'); P('cyl', u, .36, .75, .05, .7, .05, '#2b2b2b'); P('cyl', u - .12, .77, .7, .08, .07, .08, '#fff'); P('cyl', u + .13, .77, .8, .08, .07, .08, '#fff'); for (const s of [-.55, .55]) { P('box', u + s, .45, .75, .36, .04, .36, '#8a5a32'); P('box', u + s * 1.3, .7, .75, .03, .46, .36, '#8a5a32'); P('box', u + s, .22, .75, .28, .44, .28, '#5b3b26'); } }, .85);
      along(1.3, u => { P('cyl', u, 2.45, .75, .012, .6, .012, '#222'); P('cone', u, 2.1, .75, .34, .22, .34, '#24402b'); P('ball', u, 2.02, .75, .1, .1, .1, '#fff2c4'); }, .85);
    } else if (kind === 'optician') {
      base('#dfe6ec'); for (const [y, v] of [[Y, .26], [Y + .34, .5], [Y + .68, .5]]) { if (y > Y) tier(y, v, '#c2ccd6', .2); along(.34, u => { const c = pick(col); for (const s of [-.065, .065]) P('ring', u + s, y + .1, v, .11, .09, .12, c); P('box', u, y + .11, v, .035, .012, .012, c); P('box', u, y + .03, v + .02, .06, .06, .06, '#f7f9fb'); }); }
    } else if (kind === 'icecream') {
      base('#f7c3d4'); along(.24, u => { P('cyl', u, Y + .03, .3, .2, .06, .3, '#d5dade'); P('ball', u, Y + .09, .3, .19, .14, .28, pick(col)); });
      along(1.5, u => { P('cone', u, 1.3, .5, .34, .7, .34, '#d9a35c', 0, Math.PI); [['#f6b7c8', 1.72, 0], ['#fff3d6', 1.94, .03], ['#7a4a30', 2.13, -.02]].forEach(([c, y, d], k) => P('ball', u + d, y, .5, .42 - k * .06, .34 - k * .04, .42 - k * .06, c)); P('ball', u, 2.31, .5, .08, .08, .08, '#c0202a'); }, .7);
    } else if (kind === 'barber') {
      along(1.4, u => { P('cyl', u, .2, .95, .4, .05, .4, '#c9ccd0'); P('cyl', u, .35, .95, .1, .4, .1, '#c9ccd0'); P('box', u, .58, .95, .5, .12, .5, '#8a1c1c'); P('box', u, .95, 1.17, .46, .65, .1, '#8a1c1c'); }, .8);
      for (let k = 0; k < 8; k++) P('cyl', a + .15, 1 + k * .1, .25, .14, .1, .14, ['#c0392b', '#fff', '#2b4f8a', '#fff'][k % 4]);
    }
  }
  build() {
    for (const [g, list] of Object.entries(this.goods)) {
      const m = new THREE.InstancedMesh(GEO[g](), new THREE.MeshStandardMaterial({ roughness: .65 }), list.length);
      list.forEach(([mat, c], i) => { m.setMatrixAt(i, mat); m.setColorAt(i, c); });
      m.receiveShadow = true; this.scene.add(m);
    }
  }
}
