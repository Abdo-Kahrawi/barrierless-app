// A city street: shopfronts and apartment buildings, sidewalks, a road with traffic,
// lamps, trees, benches, and the family house whose front door opens.
//
// Layout (metres): the street runs along z. Learner's sidewalk x 2..5, road x -5..2
// (sunk 15 cm below the kerb), far sidewalk x -8..-5. Building fronts at x = 5 and x = -8.
import * as THREE from 'three';
import { sky, HORIZON } from './forest.js';
import { Shops, kindOf } from './shops.js';

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .85, ...extra });
const ROAD_Y = -.15;
const HOUSE = { z0: -1, z1: 7, doorZ: 3, front: 5, num: '12' };
// the neighbours at number 11, just before it along the pavement (someone visits them first)
const HOUSE11 = { z0: 7, z1: 15, doorZ: 11, front: 5, num: '11', tint: true };
const HOUSES_Z = [HOUSE.z0, HOUSE11.z1];
let PARIS = false;   // set by buildStreet: European old-town street (Paris or Madrid) instead of a generic city
let SHOPS = null;    // the rooms and goods behind the shop windows (see shops.js)
let SPAIN = false;   // Madrid variant: warm stucco, terracotta roofs, Spanish signs

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}

function noiseFill(ctx, w, h, base, amount, r) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 30; i++) {
    ctx.fillStyle = `rgba(${r() < .5 ? '0,0,0' : '255,255,255'},${r() * amount})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
  }
}

const brickTex = (color, r) => canvasTex(256, 256, (ctx, w, h) => {
  ctx.fillStyle = '#cfc6b8'; ctx.fillRect(0, 0, w, h);            // mortar
  const c = new THREE.Color(color);
  for (let row = 0; row < 16; row++) {
    for (let col = -1; col < 5; col++) {
      const x = col * 64 + (row % 2) * 32, y = row * 16;
      const k = .85 + r() * .25;
      ctx.fillStyle = `rgb(${c.r * 255 * k | 0},${c.g * 255 * k | 0},${c.b * 255 * k | 0})`;
      ctx.fillRect(x + 2, y + 2, 60, 12);
    }
  }
});

// A facade painted on a canvas: floors of windows, and a shop on the ground floor.
function facadeTex(w, h, opts, r) {
  const S = 48;   // pixels per metre
  return canvasTex(Math.round(w * S), Math.round(h * S), (ctx, W, H) => {
    noiseFill(ctx, W, H, opts.wall, .06, r);
    if (opts.brick) {
      ctx.strokeStyle = 'rgba(0,0,0,.08)';
      for (let y = 0; y < H; y += 6) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    }
    if (opts.paris && !SPAIN) {
      // limestone blocks
      ctx.strokeStyle = 'rgba(120,105,80,.18)'; ctx.lineWidth = 1;
      for (let y = 0; y < H; y += 24) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      for (let y = 0; y < H; y += 24) for (let x = (y / 24 % 2) * 40; x < W; x += 80) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 24); ctx.stroke(); }
    }
    const floors = Math.floor((h - 3.6) / 3);
    const cols = Math.max(2, Math.floor(w / 2.4));
    const gap = w / cols;
    for (let f = 0; f < floors; f++) {
      const yTop = H - (3.9 + f * 3 + 2.4) * S;          // window top
      // floor band
      ctx.fillStyle = 'rgba(0,0,0,.07)'; ctx.fillRect(0, H - (3.6 + f * 3) * S - 4, W, 6);
      for (let c = 0; c < cols; c++) {
        const x = (c * gap + gap / 2 - .6) * S, ww = 1.2 * S, wh = (opts.paris ? 2.2 : 1.6) * S;
        if (opts.paris) {   // carved stone surround and keystone
          ctx.fillStyle = 'rgba(255,250,235,.55)'; ctx.fillRect(x - 10, yTop - 16, ww + 20, 10);
          ctx.fillRect(x + ww / 2 - 7, yTop - 22, 14, 18);
        }
        ctx.fillStyle = opts.trim; ctx.fillRect(x - 6, yTop - 6, ww + 12, wh + 14);      // frame
        const lit = r() < .18;
        const g = ctx.createLinearGradient(x, yTop, x + ww, yTop + wh);
        g.addColorStop(0, lit ? '#f3d89a' : '#4d6478'); g.addColorStop(1, lit ? '#c99a52' : '#1e2a36');
        ctx.fillStyle = g; ctx.fillRect(x, yTop, ww, wh);
        if (r() < .5) {                                   // curtains
          ctx.fillStyle = ['#e8dcc8', '#c9a27e', '#9fb3c8', '#d8c3d8'][Math.floor(r() * 4)];
          ctx.fillRect(x, yTop, ww * .28, wh); ctx.fillRect(x + ww * .72, yTop, ww * .28, wh);
        }
        ctx.fillStyle = opts.trim; ctx.fillRect(x + ww / 2 - 2, yTop, 4, wh); ctx.fillRect(x, yTop + wh * .38, ww, 4);
        ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x - 8, yTop + wh + 8, ww + 16, 6);   // sill shadow
        if (opts.paris) {   // wrought-iron railing across the lower part of the window
          const ry = yTop + wh - .95 * S;
          ctx.strokeStyle = '#1c1c1c'; ctx.lineWidth = 3;
          ctx.strokeRect(x - 4, ry, ww + 8, .95 * S);
          ctx.lineWidth = 1.5;
          for (let i = 0; i <= 8; i++) { const bx = x - 4 + i * (ww + 8) / 8; ctx.beginPath(); ctx.moveTo(bx, ry); ctx.lineTo(bx, ry + .95 * S); ctx.stroke(); }
          for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.arc(x + (i + .5) * ww / 4, ry + .3 * S, 7, 0, Math.PI * 2); ctx.stroke(); }
        }
      }
    }
    // cornice
    ctx.fillStyle = opts.trim; ctx.fillRect(0, 0, W, 14);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 14, W, 5);
    // ground floor: a warmly lit shop interior, seen through the 3D glass front (see shopfront)
    const gy = H - 3.6 * S;
    const inside = ctx.createLinearGradient(0, gy, 0, H);
    inside.addColorStop(0, '#f6e3bf'); inside.addColorStop(.45, '#d9b98a'); inside.addColorStop(1, '#6b5038');
    ctx.fillStyle = inside; ctx.fillRect(0, gy, W, 3.6 * S);
    ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.fillRect(0, gy + S * 2.6, W, 4);               // back-wall skirting
    for (let x = S * .8; x < W; x += S * 2.2) {                                             // ceiling lights
      const g = ctx.createRadialGradient(x, gy + S * .95, 2, x, gy + S * .95, S * .9);
      g.addColorStop(0, 'rgba(255,245,215,.95)'); g.addColorStop(1, 'rgba(255,240,200,0)');
      ctx.fillStyle = g; ctx.fillRect(x - S, gy + S * .4, S * 2, S * 1.4);
    }
    for (let shelf = 0; shelf < 5; shelf++) {                                               // shelves with small goods
      const sy = gy + S * (1.25 + shelf * .3);
      ctx.fillStyle = 'rgba(90,65,40,.85)'; ctx.fillRect(S * .2, sy, W - S * .4, 2);
      for (let x = S * .25; x < W - S * .3;) {
        const ww = 3 + r() * 5, hh = 3 + r() * 5;
        if (r() < .15) { x += ww + 4; continue; }                                         // a gap on the shelf
        ctx.fillStyle = `hsl(${opts.hue ?? (r() * 360)},${15 + r() * 25}%,${45 + r() * 30}%)`;
        ctx.fillRect(x, sy - hh, ww, hh);
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x + 1, sy - hh * .6, ww - 2, 1);   // label
        x += ww + 1;
      }
    }
    ctx.fillStyle = '#5a4130'; ctx.fillRect(W * .55, H - S * 1.0, W * .35, S * 1.0);       // counter
    ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.fillRect(W * .55, H - S * 1.0, W * .35, 5);
  });
}

function building(scene, { x0, x1, z0, z1, h, side }, r, opts) {
  const w = z1 - z0, d = x1 - x0;
  const front = facadeTex(w, h, opts, r);
  const plain = std(opts.wall, { roughness: .95 });
  const frontM = new THREE.MeshStandardMaterial({ map: front, roughness: .9 });
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  const mats = side === 'right' ? [plain, frontM, plain, plain, plain, plain] : [frontM, plain, plain, plain, plain, plain];
  // A shop has a real room behind its glass, so there the solid part of the building starts above the
  // window (B); below it there is only the block behind the room.
  const kind = opts.sign && kindOf(opts.sign), B = kind ? 2.74 : 0, depth = opts.enter ? 4 : 2.4;
  const m = new THREE.Mesh(new THREE.BoxGeometry(d, h - B, w), mats);
  front.repeat.set(1, (h - B) / h); front.offset.set(0, B / h);
  if (kind) {
    const back = new THREE.Mesh(new THREE.BoxGeometry(d - depth, B, w), plain);
    back.position.set((x0 + x1) / 2 + (side === 'right' ? depth : -depth) / 2, B / 2, (z0 + z1) / 2); back.castShadow = true; scene.add(back);
  }
  if (side === 'right') front.repeat.x = -1, front.offset.x = 1;   // read left-to-right from the street
  m.position.set((x0 + x1) / 2, (h + B) / 2, (z0 + z1) / 2);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  // 3D details: cornice, awning over the shop
  const fx = side === 'right' ? x0 : x1, dir = side === 'right' ? -1 : 1;
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(.5, .35, w - .04), std(opts.trim));
  cornice.position.set(fx + dir * .2, h - .2, (z0 + z1) / 2); cornice.castShadow = true; scene.add(cornice);
  if (opts.paris) parisTop(scene, { fx, dir, z0, z1, h, w }, r);
  const door = opts.sign && shopfront(scene, { fx, dir, z0, z1 }, opts, r, kind, depth);
  if (opts.awning) {
    const aw = canvasTex(64, 16, (ctx, W, H) => {
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#f5f1e6' : opts.awning; ctx.fillRect(i * 8, 0, 8, H); }
    }, [w / 1.2, 1]);
    // above the sign board and its cornice (top at 3.54 m), so the shop's name is never hidden
    const a = new THREE.Mesh(new THREE.BoxGeometry(1.4, .05, w - 1), new THREE.MeshStandardMaterial({ map: aw, roughness: .9 }));
    a.position.set(fx + dir * .66, 3.8, (z0 + z1) / 2); a.rotation.z = dir * .3; a.castShadow = true; scene.add(a);
  }
  return door;
}

// Haussmann details: continuous balconies on the 2nd and top floors, a grey zinc mansard roof with dormers and chimneys.
const zinc = () => std('#7d848c', { roughness: .55, metalness: .35 });
const iron = () => std('#161616', { roughness: .5, metalness: .6 });
function parisTop(scene, { fx, dir, z0, z1, h, w }, r) {
  const floors = Math.floor((h - 3.6) / 3);
  const zc = (z0 + z1) / 2;
  for (const f of [1, floors - 1]) {
    if (f < 1) continue;
    const y = 3.6 + f * 3 + .05;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(.7, .14, w - .2), std('#e9e0cc'));
    slab.position.set(fx + dir * .35, y, zc); slab.castShadow = true; scene.add(slab);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.04, .05, w - .3), iron());
    rail.position.set(fx + dir * .68, y + .95, zc); scene.add(rail);
    const bars = canvasTex(64, 64, (ctx, W, H) => {
      ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#111'; ctx.lineWidth = 3;
      for (let x = 4; x < W; x += 12) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      ctx.beginPath(); ctx.arc(W / 2, H * .35, 14, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, H - 3); ctx.lineTo(W, H - 3); ctx.stroke();
    }, [(w - .3) / .9, 1]);
    const grille = new THREE.Mesh(new THREE.PlaneGeometry(w - .3, .9),
      new THREE.MeshStandardMaterial({ map: bars, transparent: true, alphaTest: .4, side: THREE.DoubleSide, roughness: .5 }));
    grille.rotation.y = Math.PI / 2; grille.position.set(fx + dir * .68, y + .5, zc); scene.add(grille);
  }
  if (SPAIN) {   // low terracotta tile roof with deep eaves
    const tiles = canvasTex(64, 64, (ctx, W, Hh) => {
      ctx.fillStyle = '#b5562f'; ctx.fillRect(0, 0, W, Hh);
      for (let x = 0; x < W; x += 8) { ctx.fillStyle = x % 16 ? 'rgba(0,0,0,.18)' : 'rgba(255,220,180,.12)'; ctx.fillRect(x, 0, 4, Hh); }
      for (let y = 0; y < Hh; y += 16) { ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, y, W, 2); }
    }, [w / 2, 3]);
    const roofM = new THREE.MeshStandardMaterial({ map: tiles, roughness: .85 });
    const slopeR = new THREE.Mesh(new THREE.BoxGeometry(5.4, .12, w + .4), roofM);
    slopeR.position.set(fx - dir * 2.3, h + .85, zc); slopeR.rotation.z = dir * .33; slopeR.castShadow = true; scene.add(slopeR);
    const eave = new THREE.Mesh(new THREE.BoxGeometry(.5, .18, w + .3), std('#efe7d6'));
    eave.position.set(fx + dir * .12, h - .05, zc); scene.add(eave);
    return;
  }
  // mansard: a steep zinc slope set back from the facade, with dormer windows
  const mh = 2.6, slope = 1.25;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(.12, 2.9, w - .03), zinc());
  roof.position.set(fx - dir * .45, h + 1.25, zc); roof.rotation.z = dir * -(Math.PI / 2 - slope); roof.castShadow = true; scene.add(roof);
  const top = new THREE.Mesh(new THREE.BoxGeometry(5, .2, w - .06), zinc()); top.position.set(fx - dir * 3.4, h + mh, zc); scene.add(top);
  const back = new THREE.Mesh(new THREE.BoxGeometry(4.2, mh, w - .02), zinc()); back.position.set(fx - dir * 3.0, h + mh / 2, zc); scene.add(back);
  const cols = Math.max(2, Math.floor(w / 2.4)), gap = w / cols;
  for (let c = 0; c < cols; c++) {
    const z = z0 + gap * (c + .5);
    const dormer = new THREE.Mesh(new THREE.BoxGeometry(.9, 1.4, 1.0), std('#ece3d0'));
    dormer.position.set(fx - dir * .55, h + 1.0, z); dormer.castShadow = true; scene.add(dormer);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(.02, .9, .62), std('#33414d', { roughness: .1, metalness: .4 }));
    glass.position.set(fx - dir * .09, h + .95, z); scene.add(glass);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(.75, .5, 4), zinc());
    cap.rotation.y = Math.PI / 4; cap.position.set(fx - dir * .55, h + 1.95, z); scene.add(cap);
  }
  for (let i = 0; i < Math.ceil(w / 6); i++) {
    const ch = new THREE.Mesh(new THREE.BoxGeometry(.8, 1.3, 1.6), std('#d8cdb7'));
    ch.position.set(fx - dir * 4.2, h + mh + .6, z0 + 1.2 + i * 6 + r() * 2); ch.castShadow = true; scene.add(ch);
    for (let j = 0; j < 3; j++) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(.09, .11, .45, 10), std('#b5643c'));
      pot.position.set(ch.position.x, ch.position.y + .85, ch.position.z - .5 + j * .5); scene.add(pot);
    }
  }
}

// Paris street furniture
function parisLamp(scene, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const green = std(SPAIN ? '#151515' : '#1f3027', { metalness: .5, roughness: .45 });
  const base = new THREE.Mesh(new THREE.CylinderGeometry(.16, .22, .6, 12), green); base.position.y = .3; g.add(base);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.05, .08, 3.6, 10), green); pole.position.y = 2.2; g.add(pole);
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(.22, .14, .5, 6), std('#fff4d6', { emissive: '#ffe0a0', emissiveIntensity: .9, transparent: true, opacity: .9 }));
  lantern.position.y = 4.25; g.add(lantern);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(.3, .28, 6), green); hat.position.y = 4.62; g.add(hat);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(.05, 8, 6), green); finial.position.y = 4.8; g.add(finial);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
}
function morrisColumn(scene, x, z, r) {
  const g = new THREE.Group(); g.position.set(x, 0, z);
  const green = std('#1f3a2c', { metalness: .3, roughness: .5 });
  const posters = canvasTex(512, 256, (ctx, W, H) => {
    ctx.fillStyle = '#efe6cf'; ctx.fillRect(0, 0, W, H);
    const titles = ['THÉÂTRE', 'CONCERT', 'EXPOSITION', 'CINÉMA', 'OPÉRA', 'FESTIVAL'];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = ['#c0392b', '#2c3e50', '#d4a017', '#16a085', '#8e44ad', '#e67e22'][i];
      ctx.fillRect(i * 85 + 4, 10, 78, H - 20);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Georgia'; ctx.textAlign = 'center';
      ctx.fillText(titles[i], i * 85 + 43, 40);
      ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(i * 85 + 14, 60, 58, 120 * (.5 + r() * .5));
    }
  });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, 2.6, 28), new THREE.MeshStandardMaterial({ map: posters, roughness: .85 }));
  body.position.y = 1.5; g.add(body);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(.7, .72, .2, 28), green); foot.position.y = .1; g.add(foot);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(.72, .66, .25, 28), green); ring.position.y = 2.9; g.add(ring);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(.68, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), green); dome.position.y = 3.0; dome.scale.y = .7; g.add(dome);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), green); knob.position.y = 3.55; g.add(knob);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
}
function bollard(scene, x, z) {
  const b = new THREE.Mesh(new THREE.CylinderGeometry(.06, .07, .9, 10), std('#4a2c22', { metalness: .4, roughness: .5 }));
  b.position.set(x, .45, z); b.castShadow = true; scene.add(b);
}
// Café tables along the wall, each with a chair at either end facing it. A set is 1.75 m long
// (table .6, chairs drawn up just clear of it), so 2.1 m apart leaves room to walk between sets.
const TERRACE_Z = [28.4, 30.5, 32.6];
function cafeTerrace(scene, r) {
  r();   // (there used to be one more table: keeps the rest of the street as it was)
  const wicker = std('#b98d55', { roughness: .8 }), metal = std('#2b2b2b', { metalness: .6, roughness: .4 });
  const marble = std('#f1ede4', { roughness: .3 }), r2 = rng(5);
  for (const z of TERRACE_Z) {
    const t = new THREE.Group(); t.position.set(4.35, 0, z);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(.3, .3, .03, 20), marble); top.position.y = .72; t.add(top);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(.025, .025, .7, 8), metal); leg.position.y = .36; t.add(leg);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(.18, .2, .03, 12), metal); foot.position.y = .02; t.add(foot);
    if (r() < .6) { const cup = new THREE.Mesh(new THREE.CylinderGeometry(.04, .03, .06, 10), std('#fff')); cup.position.set(.08, .77, 0); t.add(cup); }
    for (const s of [-1, 1]) {   // two bistro chairs facing each other across the table, not quite square to it
      const c = new THREE.Group(); c.position.set(0, 0, s * .62); c.rotation.y = (s > 0 ? Math.PI : 0) + (r2() - .5) * .3;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(.4, .05, .4), wicker); seat.position.y = .46; c.add(seat);
      const back = new THREE.Mesh(new THREE.BoxGeometry(.4, .4, .04), wicker); back.position.set(0, .7, -.2); c.add(back);
      for (const [lx, lz] of [[-.17, -.17], [.17, -.17], [-.17, .17], [.17, .17]]) {
        const l = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, .46, 6), metal); l.position.set(lx, .23, lz); c.add(l);
      }
      t.add(c);
    }
    t.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(t);
  }
}
function streetPlaque(scene, x, z, text) {
  const t = SPAIN ? canvasTex(256, 128, (ctx, W, H) => {   // painted ceramic tile, Madrid style
    ctx.fillStyle = '#f6f0e1'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1f4f8f'; ctx.lineWidth = 10; ctx.strokeRect(5, 5, W - 10, H - 10);
    ctx.strokeStyle = '#d4a017'; ctx.lineWidth = 3; ctx.strokeRect(14, 14, W - 28, H - 28);
    ctx.fillStyle = '#1f4f8f'; ctx.textAlign = 'center'; ctx.font = 'italic 16px Georgia'; ctx.fillText('Calle de', W / 2, 46);
    ctx.font = 'bold 26px Georgia'; ctx.fillText(text, W / 2, 84);
  }) : canvasTex(256, 96, (ctx, W, H) => {
    ctx.fillStyle = '#1d4f91'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#2f8f5b'; ctx.lineWidth = 8; ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(14, 14, W - 28, H - 28);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '14px Arial'; ctx.fillText('6e Arr.', W / 2, 32);
    ctx.font = 'bold 26px Arial'; ctx.fillText(text, W / 2, 66);
  });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(.9, SPAIN ? .45 : .34), new THREE.MeshStandardMaterial({ map: t, roughness: .3 }));
  p.rotation.y = -Math.PI / 2; p.position.set(x - .02, 3.3, z); scene.add(p);
}

// A soft sky-and-street reflection for paint and glass (equirectangular; three.js prefilters it).
let ENV = null;
function envMap() {
  if (ENV) return ENV;
  ENV = canvasTex(512, 256, (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#7fa8d6'); g.addColorStop(.42, '#e6eef4'); g.addColorStop(.5, '#bfb6a6'); g.addColorStop(1, '#4a4743');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let x = 0; x < W; x += 14 + Math.random() * 20) {                  // building silhouettes along the horizon
      const h = 20 + Math.random() * 45;
      ctx.fillStyle = `rgba(${200 + Math.random() * 40},${180 + Math.random() * 40},${150 + Math.random() * 40},.9)`;
      ctx.fillRect(x, H * .5 - h, 12 + Math.random() * 16, h);
    }
  });
  ENV.mapping = THREE.EquirectangularReflectionMapping;
  return ENV;
}

// Wooden shopfront: pilasters, a sign board, a low bulkhead, real glass and a door.
function shopfront(scene, { fx, dir, z0, z1 }, opts, r, kind, depth) {
  const w = z1 - z0, zc = (z0 + z1) / 2, out = x => fx + dir * x;
  const paint = std(opts.shopColor, { roughness: .55 });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  const face = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  // sign board with the shop's name
  const signT = canvasTex(1024, 96, (ctx, W, H) => {
    ctx.fillStyle = opts.signBg || opts.shopColor; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#c9a54a'; ctx.lineWidth = 4; ctx.strokeRect(8, 8, W - 16, H - 16);
    ctx.fillStyle = opts.signFg || '#e8c66a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const size = Math.min(60, (W - 60) / Math.max(4, opts.sign.length) * 1.7);
    ctx.font = `${opts.paris ? 'italic ' : ''}bold ${size}px Georgia, serif`;
    ctx.fillText(opts.sign, W / 2, H / 2 + 3);
  });
  add(new THREE.BoxGeometry(.16, .72, w - .3), paint, out(.1), 3.12, zc);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w - .5, 7.5), .58), new THREE.MeshStandardMaterial({ map: signT, roughness: .5 }));
  sign.rotation.y = face; sign.position.set(out(.185), 3.12, zc); scene.add(sign);
  add(new THREE.BoxGeometry(.24, .08, w - .2), paint, out(.14), 3.5, zc);                  // cornice over the sign
  // pilasters at both ends and either side of the door
  const doorZ = z0 + w * (.18 + r() * .12);
  for (const z of [z0 + .22, z1 - .22, doorZ - .62, doorZ + .62]) {
    add(new THREE.BoxGeometry(.18, 2.75, .26), paint, out(.09), 1.375, z);
    add(new THREE.BoxGeometry(.24, .1, .32), paint, out(.12), 2.78, z);
  }
  // glass with a low bulkhead under it (both sides of the door)
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#cfdde4', roughness: .03, metalness: .1, transparent: true, opacity: .16,
    envMap: envMap(), envMapIntensity: 1.4 });
  const bays = [[z0 + .35, doorZ - .75], [doorZ + .75, z1 - .35]];
  if (kind) SHOPS.room({ fx, dir, z0, z1 }, kind, bays, doorZ, depth);
  for (const [a, b] of bays) {
    if (b - a < .4) continue;
    add(new THREE.BoxGeometry(.2, .55, b - a), paint, out(.08), .275, (a + b) / 2);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(b - a, 2.15), glassM);
    g.rotation.y = face; g.position.set(out(.04), 1.65, (a + b) / 2); scene.add(g);
    add(new THREE.BoxGeometry(.05, 2.15, .04), paint, out(.05), 1.65, (a + b) / 2);       // mullion
    add(new THREE.BoxGeometry(.06, .04, b - a), paint, out(.05), 2.2, (a + b) / 2);       // transom bar
  }
  // the door: a wooden frame round a tall pane, a brass handle, set back a little; it swings inward
  const hinge = new THREE.Group(); hinge.position.set(out(-.12), 0, doorZ - .49); scene.add(hinge);
  const part = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; hinge.add(o); return o; };
  part(new THREE.BoxGeometry(.06, .8, .98), paint, 0, .42, .49);
  part(new THREE.BoxGeometry(.06, .16, .98), paint, 0, 2.27, .49);
  for (const z of [.07, .91]) part(new THREE.BoxGeometry(.06, 2.33, .14), paint, 0, 1.185, z);
  part(new THREE.PlaneGeometry(.72, 1.4), glassM, 0, 1.5, .49).rotation.y = face;
  for (const s of [-1, 1]) part(new THREE.SphereGeometry(.035, 10, 8), std('#c9a54a', { metalness: .9, roughness: .25 }), s * .06, 1.05, .9);
  add(new THREE.BoxGeometry(.1, .42, 1.0), paint, out(-.1), 2.56, doorZ);                 // panel over the door
  add(new THREE.BoxGeometry(.3, .03, 1.1), std('#3a3a3a'), out(-.02), .003, doorZ);      // step
  return { z: doorZ, angle: 0, set(a) { this.angle = a; hinge.rotation.y = -dir * a; } };
}

function profile(pts) {
  const sh = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
  return sh;
}
function sideExtrude(pts, width, bevel = .06) {
  const geo = new THREE.ExtrudeGeometry(profile(pts), { depth: width, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel * 1.2, bevelSegments: 3, curveSegments: 6 });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);          // profile x (length) -> z, extrusion -> x (width)
  geo.computeVertexNormals();
  return geo;
}
// Car body types. Side profile in metres along the car (+ = front): h = half length, w = width,
// lift = extra ground clearance, belt = window line, nose/tail = bonnet and boot height,
// cab = [rear base, rear roof, front roof, windscreen base], roof = roof height, wr = wheel radius, wb = axles.
const CAR_MODELS = {
  sedan:  { h: 2.12, w: 1.62, lift: 0,   belt: .95, nose: .8,  tail: .86, cab: [-1.22, -.92, .38, 1.2],  roof: 1.38, wr: .34, wb: [-1.33, 1.3] },
  hatch:  { h: 1.95, w: 1.62, lift: 0,   belt: .95, nose: .8,  tail: .98, cab: [-1.85, -1.7, .3, 1.1],   roof: 1.42, wr: .33, wb: [-1.25, 1.2] },
  city:   { h: 1.7,  w: 1.55, lift: 0,   belt: .93, nose: .82, tail: 1.0, cab: [-1.62, -1.5, .32, .92],  roof: 1.5,  wr: .3,  wb: [-1.1, 1.05] },
  estate: { h: 2.25, w: 1.66, lift: 0,   belt: .96, nose: .8,  tail: .98, cab: [-2.15, -2.0, .35, 1.2],  roof: 1.43, wr: .34, wb: [-1.42, 1.36] },
  suv:    { h: 2.25, w: 1.82, lift: .16, belt: 1.15, nose: 1.0, tail: 1.13, cab: [-2.1, -1.95, .45, 1.32], roof: 1.74, wr: .4,  wb: [-1.4, 1.42] },
  van:    { h: 2.4,  w: 1.86, lift: .08, belt: 1.05, nose: .97, tail: 1.1, cab: [-2.38, -2.37, 1.0, 1.72], roof: 2.0,  wr: .36, wb: [-1.55, 1.62] },
};
const CAR_MIX = ['city', 'city', 'hatch', 'hatch', 'hatch', 'sedan', 'sedan', 'estate', 'suv', 'suv', 'van'];
const CAR_GEO = {};
function carGeo(key) {
  if (CAR_GEO[key]) return CAR_GEO[key];
  const M = CAR_MODELS[key], { h, lift: L, belt: b, cab: c, roof: R } = M;
  return CAR_GEO[key] = {
    body: sideExtrude([[-h + .03, .3 + L], [-h - .03, .58 + L], [-h + .05, M.tail], [c[0] - .02, b], [c[3] - .02, b + .02],
      [h - .12, M.nose], [h + .03, .58 + L], [h - .02, .3 + L]], M.w),
    cabin: sideExtrude([[c[0], b - .05], [c[1], R], [c[2], R + .02], [c[3], b - .03]], M.w - .18, .04),
    roof: sideExtrude([[c[1] + .03, R - .05], [c[1] + .06, R + .02], [c[2] - .03, R + .04], [c[2] + .02, R - .03]], M.w - .24, .03),
  };
}
export function makeCar(color, r, model) {
  const key = model || CAR_MIX[Math.floor(r() * CAR_MIX.length)];
  const M = CAR_MODELS[key], G = carGeo(key), h = M.h, hw = M.w / 2, L = M.lift;
  const g = new THREE.Group();
  const env = envMap();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: .32, metalness: .55, clearcoat: 1, clearcoatRoughness: .08, envMap: env, envMapIntensity: 1.1 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#18222a', roughness: .04, metalness: .8, envMap: env, envMapIntensity: 1.6 });
  const plastic = std('#1c1c1e', { roughness: .7 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#d8d8d8', metalness: 1, roughness: .18, envMap: env });
  const add = (geo, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  add(G.body, paint); add(G.cabin, glass); add(G.roof, paint);
  const pillarZ = key === 'van' ? .45 : (M.cab[1] + M.cab[2]) / 2 - .15;
  const doorY = (M.belt + .3 + L) / 2 + .05;
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(.03, M.roof - M.belt, .09), paint, s * (hw - .06), (M.roof + M.belt) / 2, pillarZ);   // B-pillar
    add(new THREE.BoxGeometry(.012, M.belt - .4 - L, .012), plastic, s * (hw + .065), doorY, pillarZ);             // door seams
    add(new THREE.BoxGeometry(.012, M.belt - .4 - L, .012), plastic, s * (hw + .065), doorY, M.cab[3] - .25);
    add(new THREE.BoxGeometry(.02, .03, .14), chrome, s * (hw + .07), M.belt - .09, pillarZ + .45);              // door handles
    if (key !== 'city') add(new THREE.BoxGeometry(.02, .03, .14), chrome, s * (hw + .07), M.belt - .09, pillarZ - .5);
    const mirror = add(new THREE.BoxGeometry(.2, .1, .1), paint, s * (hw + .11), M.belt + .05, M.cab[3] - .25);
    mirror.rotation.y = s * .2;
    add(new THREE.BoxGeometry(.02, .1, 2 * h - .6), plastic, s * (hw + .07), .42 + L, 0);                         // side skirt
  }
  if (key === 'suv') for (const s of [-1, 1]) add(new THREE.BoxGeometry(.04, .04, 1.9), chrome, s * (hw - .2), M.roof + .08, -.6);   // roof rails
  // bumpers, grille, lights, number plates (EU style)
  add(new THREE.BoxGeometry(M.w + .1, .2, .12), plastic, 0, .4 + L, h + .01);
  add(new THREE.BoxGeometry(M.w + .1, .2, .12), plastic, 0, .4 + L, -h - .01);
  add(new THREE.BoxGeometry(.8, .14, .04), plastic, 0, .62 + L, h + .03);
  const lightM = new THREE.MeshPhysicalMaterial({ color: '#f4f4ef', emissive: '#fff6d8', emissiveIntensity: .35, roughness: .05, envMap: env });
  const tailM = std('#a3101a', { emissive: '#6b0a10', emissiveIntensity: .7, roughness: .2 });
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(.36, .1, .06), lightM, s * (hw - .22), .7 + L, h).rotation.y = s * -.15;
    add(new THREE.BoxGeometry(.3, key === 'van' || key === 'estate' ? .3 : .12, .06), tailM, s * (hw - .2), (M.tail + .62 + L) / 2, -h);
  }
  const plateT = canvasTex(128, 28, (ctx, W, H) => {
    ctx.fillStyle = '#f7f7f2'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#1f4fa8'; ctx.fillRect(0, 0, 14, H);
    ctx.fillStyle = '#111'; ctx.font = 'bold 18px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const L3 = () => 'BCDFGHJKLMNPRSTVWXYZ'[Math.floor(r() * 20)];
    ctx.fillText(`${Math.floor(r() * 9000 + 1000)} ${L3()}${L3()}${L3()}`, W / 2 + 6, H / 2 + 1);
  });
  const plateM = new THREE.MeshStandardMaterial({ map: plateT, roughness: .4 });
  for (const z of [h + .08, -h - .08]) { const p = add(new THREE.PlaneGeometry(.52, .11), plateM, 0, .42 + L, z); if (z < 0) p.rotation.y = Math.PI; }
  // taxi roof light on some saloons and estates
  if ((key === 'sedan' || key === 'estate') && r() < .25) {
    const t = canvasTex(128, 32, (ctx, W, H) => { ctx.fillStyle = '#fbf6e0'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#111'; ctx.font = 'bold 22px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TAXI', W / 2, H / 2 + 1); });
    const sign = add(new THREE.BoxGeometry(.5, .13, .16), new THREE.MeshStandardMaterial({ map: t, emissive: '#fff3c0', emissiveIntensity: .25 }), 0, M.roof + .1, (M.cab[1] + M.cab[2]) / 2);
    sign.rotation.y = Math.PI / 2;
  }
  // wheels: tyre, alloy rim with spokes
  const ws = M.wr / .34;
  CAR_GEO.tyre ??= new THREE.TorusGeometry(.25, .09, 12, 28).rotateY(Math.PI / 2);
  CAR_GEO.rim ??= new THREE.CylinderGeometry(.2, .2, .2, 24).rotateZ(Math.PI / 2);
  const tyreM = std('#141414', { roughness: .92 }), rimM = new THREE.MeshStandardMaterial({ color: r() < .3 ? '#2a2b2e' : '#b9bcc0', metalness: .9, roughness: .3, envMap: env });
  const spokes = 5 + Math.floor(r() * 3);
  for (const s of [-1, 1]) for (const z of M.wb) {
    add(CAR_GEO.tyre, tyreM, s * (hw - .01), M.wr, z).scale.setScalar(ws);
    add(CAR_GEO.rim, rimM, s * (hw - .01), M.wr, z).scale.setScalar(ws);
    for (let k = 0; k < spokes; k++) {
      const sp = add(new THREE.BoxGeometry(.02, .36 * ws, .05), rimM, s * (hw + .095), M.wr, z);
      sp.rotation.x = k * Math.PI * 2 / spokes;
    }
    add(new THREE.CylinderGeometry(M.wr + .08, M.wr + .08, .26, 20, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2),
      std('#0d0d0d', { side: THREE.DoubleSide }), s * (hw - .03), M.wr + .02, z);                                   // wheel arch shadow
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function lamp(scene, x, z, dir) {
  if (PARIS) return parisLamp(scene, x, z);
  const metal = std('#2c3136', { metalness: .6, roughness: .45 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.06, .09, 4.6, 10), metal); pole.position.set(x, 2.3, z);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, 1.1, 8), metal);
  arm.rotation.z = Math.PI / 2; arm.position.set(x + dir * .5, 4.5, z);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(.12, .28, .25, 14), metal); head.position.set(x + dir * 1.0, 4.42, z);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.13, 12, 8), std('#fff6d8', { emissive: '#ffe7a8', emissiveIntensity: 1.2 }));
  bulb.position.set(x + dir * 1.0, 4.3, z);
  for (const m of [pole, arm, head]) m.castShadow = true;
  scene.add(pole, arm, head, bulb);
}

function streetTree(scene, x, z, r) {
  const t = new THREE.Group(); t.position.set(x, 0, z);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.1, .15, 3, 8), std('#5d4330')); trunk.position.y = 1.5; t.add(trunk);
  const leaf = std(new THREE.Color().setHSL(.27 + r() * .05, .45, .3), { roughness: .95 });
  for (let i = 0; i < 5; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(.9 + r() * .4, 2), leaf);
    b.position.set((r() - .5) * 1.2, 3.6 + r() * 1.0, (r() - .5) * 1.2); b.scale.y = .85; t.add(b);
  }
  const grate = new THREE.Mesh(new THREE.BoxGeometry(.98, .02, .98), std('#2a2a2a', { metalness: .5 })); grate.position.y = .002;   // clear of the kerb: level with it, the two flicker
  t.add(grate);
  t.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(t);
}

function bench(scene, x, z, rotY) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY;
  const wood = std('#8a5a32'), metal = std('#2a2d30', { metalness: .6, roughness: .4 });
  for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.6, .04, .12), wood); s.position.set(0, .45, -.15 + i * .14); g.add(s); }
  for (let i = 0; i < 2; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(1.6, .12, .04), wood); s.position.set(0, .62 + i * .16, -.25); s.rotation.x = -.15; g.add(s); }
  for (const sx of [-.7, .7]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.05, .45, .45), metal); l.position.set(sx, .22, -.05); g.add(l); }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
}

// A family house: brick, a recessed front door that swings open onto a warm hallway.
// spec: { z0, z1, doorZ, front, num, tint } (tint: the neighbours' house, in other colours)
function house(scene, spec = HOUSE) {
  const r = rng(spec.tint ? 78 : 77);
  const { z0, z1, doorZ, front } = spec;
  const H = 9.5, doorW = 1.05, doorH = 2.25, depth = .35;
  const bt = SPAIN ? canvasTex(256, 256, (ctx, W, Hh) => noiseFill(ctx, W, Hh, spec.tint ? '#ecd2a8' : '#dcae6a', .07, r))
  : PARIS ? canvasTex(256, 256, (ctx, W, Hh) => {
    noiseFill(ctx, W, Hh, spec.tint ? '#d6cbb0' : '#e4d9c2', .05, r);
    ctx.strokeStyle = 'rgba(120,105,80,.22)';
    for (let y = 0; y < Hh; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); for (let x = (y / 32 % 2) * 64; x < W; x += 128) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 32); ctx.stroke(); } }
  }) : brickTex(spec.tint ? '#8a5a40' : '#9b4a36', r);
  const brick = (w, h) => {
    const t = bt.clone(); t.needsUpdate = true; t.repeat.set(w / 2, h / 2);
    return new THREE.MeshStandardMaterial({ map: t, roughness: .95 });
  };
  const box = (x0, x1, y0, y1, za, zb, m) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, zb - za), m);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (za + zb) / 2);
    mesh.castShadow = mesh.receiveShadow = true; scene.add(mesh); return mesh;
  };
  const dz0 = doorZ - doorW / 2, dz1 = doorZ + doorW / 2;
  // facade around the doorway: it meets the door frame (.12 wide), so nothing inside shows past a closed door
  const fr = .12;
  box(front, front + depth, 0, H, z0, dz0 - fr, brick(dz0 - fr - z0, H));
  box(front, front + depth, 0, H, dz1 + fr, z1, brick(z1 - dz1 - fr, H));
  box(front, front + depth, doorH + .35, H, dz0 - fr, dz1 + fr, brick(1.5, H - doorH));
  // the rest of the house, leaving a hallway (doorZ ± 1.4, x up to 9) behind the door
  const ha = doorZ - 1.4, hb = doorZ + 1.4;
  const back = std(SPAIN ? (spec.tint ? '#e2c69c' : '#d3a462') : PARIS ? '#d9ceb6' : '#8a4a38');
  box(front + depth, 15, 0, H, z0, ha, back);
  box(front + depth, 15, 0, H, hb, z1, back);
  box(9, 15, 0, H, ha, hb, back);
  box(front + depth, 9, 3, H, ha, hb, back);
  // hallway inside: wooden floor, cream walls, a picture, warm light
  const cream = std('#efe3cc', { roughness: .9, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.8), std('#9b6b43', { roughness: .6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(7.1, .005, doorZ); scene.add(floor);
  for (const z of [ha + .02, hb - .02]) { const wall = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3), cream); wall.position.set(7.1, 1.5, z); scene.add(wall); }
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3), cream); backWall.rotation.y = -Math.PI / 2; backWall.position.set(8.98, 1.5, doorZ); scene.add(backWall);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.8), cream); ceil.rotation.x = Math.PI / 2; ceil.position.set(7.1, 2.99, doorZ); scene.add(ceil);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(.04, .6, .8), std('#3b2a1a')); frame.position.set(8.95, 1.7, doorZ); scene.add(frame);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(.68, .48), std(spec.tint ? '#b8866f' : '#6f9bb8')); art.rotation.y = -Math.PI / 2; art.position.set(8.92, 1.7, doorZ); scene.add(art);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.1), std('#8c2f39')); rug.rotation.x = -Math.PI / 2; rug.position.set(7, .01, doorZ); scene.add(rug);
  const warm = new THREE.PointLight('#ffcf8a', 6, 7, 1.6); warm.position.set(7.2, 2.6, doorZ); scene.add(warm);
  const shade = new THREE.Mesh(new THREE.SphereGeometry(.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std('#f2e2bf', { emissive: '#ffd58a', emissiveIntensity: .8, side: THREE.DoubleSide }));
  shade.position.set(7.2, 2.75, doorZ); shade.rotation.x = Math.PI; scene.add(shade);
  // the hall lamp is behind whoever opens: this soft light on their face comes up with the opening door
  const greet = new THREE.PointLight('#ffeedb', 0, 3.2, 1.6); greet.position.set(front - .45, 1.95, doorZ); scene.add(greet);

  // door frame, door (pivots on its hinge), handle, transom window
  const trim = std('#f1ece2', { roughness: .6 });
  box(front - .05, front + depth, 0, doorH + .12, dz0 - .12, dz0, trim);
  box(front - .05, front + depth, 0, doorH + .12, dz1, dz1 + .12, trim);
  box(front - .05, front + depth, doorH, doorH + .12, dz0 - .12, dz1 + .12, trim);
  const transom = new THREE.Mesh(new THREE.BoxGeometry(.04, .23, doorW + 2 * fr), new THREE.MeshPhysicalMaterial({ color: '#ffe3a8', emissive: '#ffcf8a', emissiveIntensity: .6, roughness: .1 }));
  transom.position.set(front + .2, doorH + .235, doorZ); scene.add(transom);
  const hinge = new THREE.Group(); hinge.position.set(front + depth - .05, 0, dz0); scene.add(hinge);
  const doorM = std(spec.tint ? (SPAIN ? '#2f5a3a' : PARIS ? '#6b1e2a' : '#2a3550') : SPAIN ? '#5a3a1e' : PARIS ? '#1e3a5f' : '#1f4d3a', { roughness: .45 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(.06, doorH, doorW), doorM);
  door.position.set(0, doorH / 2, doorW / 2); door.castShadow = true; hinge.add(door);
  for (const [y, hgt] of [[.55, .7], [1.5, .9]]) for (const zz of [.27, .78]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(.02, hgt, .36), doorM);
    panel.position.set(-.035, y, zz); hinge.add(panel);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 10), std('#c9a54a', { metalness: .9, roughness: .25 }));
  knob.position.set(-.07, 1.0, doorW - .12); hinge.add(knob);
  const knocker = new THREE.Mesh(new THREE.TorusGeometry(.06, .012, 8, 16), std('#c9a54a', { metalness: .9, roughness: .25 }));
  knocker.rotation.y = Math.PI / 2; knocker.position.set(-.05, 1.5, doorW / 2); hinge.add(knocker);
  // number plate, wall lamps, plant pots, doormat, windows with flower boxes
  const plate = canvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = SPAIN ? '#f6f0e1' : PARIS ? '#1d4f91' : '#1f4d3a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = SPAIN ? '#1f4f8f' : PARIS ? '#ffffff' : '#f1e6c8';
    if (SPAIN) { ctx.strokeStyle = '#1f4f8f'; ctx.lineWidth = 6; ctx.strokeRect(4, 4, w - 8, h - 8); }
    else if (PARIS) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.strokeRect(5, 5, w - 10, h - 10); }
    ctx.font = 'bold 44px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(spec.num, w / 2, h / 2 + 2);
  });
  const num = new THREE.Mesh(new THREE.PlaneGeometry(.48, .24), new THREE.MeshStandardMaterial({ map: plate, emissive: '#ffffff', emissiveIntensity: .15, emissiveMap: plate }));
  num.rotation.y = -Math.PI / 2; num.position.set(front - .01, 1.9, dz1 + .45); scene.add(num);
  for (const z of [dz0 - .45, dz1 + .45]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(.14, .3, .14), std('#222', { metalness: .6 })); l.position.set(front - .08, 2.35, z); scene.add(l);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(.1, .22, .1), std('#fff1c8', { emissive: '#ffd98a', emissiveIntensity: 1 })); glow.position.copy(l.position); scene.add(glow);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(.22, .16, .45, 16), std('#5a5f66', { roughness: .7 })); pot.position.set(front - .35, .22, z - Math.sign(z - doorZ) * .1); scene.add(pot);
    const plant = new THREE.Mesh(new THREE.IcosahedronGeometry(.3, 2), std('#3f7a34')); plant.position.set(pot.position.x, .62, pot.position.z); plant.scale.y = 1.3; scene.add(plant);
    pot.castShadow = plant.castShadow = true;
  }
  const mat = new THREE.Mesh(new THREE.BoxGeometry(.6, .02, .9), std('#7a5a35', { roughness: 1 })); mat.position.set(front - .35, .01, doorZ); scene.add(mat);
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#2d3d4a', roughness: .08, metalness: .3 });
  for (let fl = 0; fl < 3; fl++) for (const z of fl === 0 ? [z0 + 1.3, z1 - 1.3] : [z0 + 1.3, doorZ, z1 - 1.3]) {
    const y = fl === 0 ? 1.3 : 1.3 + fl * 3;
    box(front - .06, front + .02, y - .1, y + 1.7, z - .7, z + .7, trim);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(.02, 1.55, 1.25), glassM); pane.position.set(front - .07, y + .75, z); scene.add(pane);
    const mull = new THREE.Mesh(new THREE.BoxGeometry(.03, 1.57, .05), trim); mull.position.set(front - .09, y + .75, z); scene.add(mull);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(.2, .06, 1.6), trim); sill.position.set(front - .12, y - .12, z); scene.add(sill);
    if (fl > 0) {
      const fb = new THREE.Mesh(new THREE.BoxGeometry(.25, .2, 1.3), std('#5b3b26')); fb.position.set(front - .2, y - .02, z); scene.add(fb);
      for (let i = 0; i < 6; i++) {
        const fl2 = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), std(['#e94f64', '#f7c948', '#ffffff'][i % 3]));
        fl2.position.set(front - .2, y + .14, z - .5 + i * .2); scene.add(fl2);
      }
    }
  }
  const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(.5, .4, z1 - z0 + .2), trim); roofTrim.position.set(front - .1, H - .2, (z0 + z1) / 2); scene.add(roofTrim);

  return {
    angle: 0,
    set(a) { this.angle = a; hinge.rotation.y = a; greet.intensity = 2.2 * Math.min(1, Math.abs(a) / 1.2); },
  };
}

export function buildStreet(scene, { style } = {}) {
  PARIS = style === 'paris' || style === 'madrid';
  SPAIN = style === 'madrid';
  const fogColor = SPAIN ? HORIZON.clone() : new THREE.Color(PARIS ? '#d9dde0' : '#cdd9e0');
  scene.fog = new THREE.Fog(fogColor, 35, 120);
  scene.background = fogColor;
  const sunDir = new THREE.Vector3(-14, 18, 10);
  sky(scene, sunDir);
  scene.add(new THREE.HemisphereLight('#dfeeff', '#6b6258', 1.4));
  const sun = new THREE.DirectionalLight('#fff1dc', 3.0);
  sun.position.copy(sunDir).normalize().multiplyScalar(50).add(new THREE.Vector3(0, 0, 15));
  sun.target.position.set(0, 0, 15);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 40, bottom: -40, near: 1, far: 140 });
  sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);
  const r = rng(31);

  // ground: road, kerbs, sidewalks
  const asphalt = canvasTex(256, 256, (ctx, w, h) => noiseFill(ctx, w, h, '#3b3d40', .12, r), [4, 40]);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(7, 200), new THREE.MeshStandardMaterial({ map: asphalt, roughness: .95 }));
  road.rotation.x = -Math.PI / 2; road.position.set(-1.5, ROAD_Y, 15); road.receiveShadow = true; scene.add(road);
  const paving = canvasTex(256, 256, (ctx, w, h) => {
    noiseFill(ctx, w, h, '#b9b4ab', .08, r);        // (kept so the street's random layout stays the same; painted over)
    // Slabs that differ a little in shade, with soft stains and soft joints. No pixel-sized specks:
    // those sparkle as you walk, and the pavement seems to twitch.
    const q = rng(7);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const l = 69 + q() * 4; ctx.fillStyle = `hsl(38,9%,${l}%)`; ctx.fillRect(i * 64, j * 64, 64, 64);
      for (let n = 0; n < 3; n++) {
        const x = i * 64 + 18 + q() * 28, y = j * 64 + 18 + q() * 28, g = ctx.createRadialGradient(x, y, 0, x, y, 18);
        g.addColorStop(0, `rgba(${q() < .5 ? '70,62,52' : '255,250,240'},.07)`); g.addColorStop(1, 'rgba(128,120,110,0)');
        ctx.fillStyle = g; ctx.fillRect(x - 18, y - 18, 36, 36);
      }
    }
    for (const [lw, al] of [[5, .08], [3, .14], [1.6, .16]]) {
      ctx.strokeStyle = `rgba(60,55,50,${al})`; ctx.lineWidth = lw;
      for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke(); }
    }
  }, [1.5, 100]);
  for (const [x, w] of [[3.5, 3], [-6.5, 3]]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w, .3, 200), new THREE.MeshStandardMaterial({ map: paving, roughness: .9 }));
    sw.position.set(x, -.15, 15); sw.receiveShadow = true; scene.add(sw);
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(.18, .32, 199.9), std('#9a958c'));
    kerb.position.set(x > 0 ? 2.05 : -5.05, -.14, 15); kerb.receiveShadow = true; scene.add(kerb);
  }
  // lane markings and a zebra crossing
  for (let z = -80; z < 110; z += 6) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(.12, 3), std('#f2efe6', { roughness: .7 }));
    dash.rotation.x = -Math.PI / 2; dash.position.set(-2.2, ROAD_Y + .012, z); scene.add(dash);
  }
  for (let i = 0; i < 9; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.55, 3.2), std('#f4f1ea', { roughness: .7 }));
    stripe.rotation.x = -Math.PI / 2; stripe.rotation.z = Math.PI / 2; stripe.position.set(-4.5 + i * .8, ROAD_Y + .014, 14); scene.add(stripe);
  }

  // buildings on both sides (the right side leaves room for the family house)
  // a mix of everyday shops, each kind once, so both sides of the street look different
  const shops = [
    { sign: 'CAFÉ', awning: '#2f6f4f', shopColor: '#2f4f3f' }, { sign: 'SUPERMARKET', awning: null, shopColor: '#1f5f8b' },
    { sign: 'BAKERY', awning: '#b5523b', shopColor: '#6b3a2a' }, { sign: 'BIKE REPAIR', awning: null, shopColor: '#2b2b2b' },
    { sign: 'BOOKS', awning: '#28456b', shopColor: '#243a55' }, { sign: 'BUTCHER', awning: '#8a1c1c', shopColor: '#5a1a1a' },
    { sign: 'FLOWERS', awning: '#b04a7a', shopColor: '#5a2e48' }, { sign: 'HARDWARE', awning: null, shopColor: '#6b4a1a' },
    { sign: 'PHARMACY', awning: null, shopColor: '#1f4d40' }, { sign: 'LAUNDRY', awning: '#3a7aa8', shopColor: '#2b4a6b' },
    { sign: 'SHOES', awning: null, shopColor: '#3a2a2a' }, { sign: 'TOYS', awning: '#c58a2a', shopColor: '#7a3a6b' },
    { sign: 'DELI', awning: '#7a3b2b', shopColor: '#4a2a22' }, { sign: 'OPTICIAN', awning: null, shopColor: '#243552' },
    { sign: 'ICE CREAM', awning: '#e07aa0', shopColor: '#6b2a4a' }, { sign: 'BARBER', awning: '#2b4f8a', shopColor: '#243552' },
  ];
  const parisShops = [
    { sign: 'Boulangerie', awning: null, shopColor: '#6b2a2a' }, { sign: 'Supermarché', awning: null, shopColor: '#1f5f8b' },
    { sign: 'Fromagerie', awning: '#2b4a33', shopColor: '#2b4a33' }, { sign: 'Réparation Vélos', awning: null, shopColor: '#2b2b2b' },
    { sign: 'Librairie', awning: '#1d3557', shopColor: '#1d3557' }, { sign: 'Boucherie', awning: '#8a1c1c', shopColor: '#5a1a1a' },
    { sign: 'Fleuriste', awning: '#7a2e3a', shopColor: '#3d3d2b' }, { sign: 'Quincaillerie', awning: null, shopColor: '#6b4a1a' },
    { sign: 'Pharmacie', awning: null, shopColor: '#1f4d40' }, { sign: 'Pressing', awning: '#3a7aa8', shopColor: '#2b4a6b' },
    { sign: 'Tabac — Presse', awning: '#9b1c1c', shopColor: '#3a1414' }, { sign: 'Chaussures', awning: null, shopColor: '#3a2a2a' },
    { sign: 'Jouets', awning: '#c58a2a', shopColor: '#7a3a6b' }, { sign: 'Épicerie', awning: '#2f5d3a', shopColor: '#24402b' },
    { sign: 'Opticien', awning: null, shopColor: '#243552' }, { sign: 'Glacier', awning: '#e07aa0', shopColor: '#6b2a4a' },
  ];
  const spanishShops = [
    { sign: 'Panadería', awning: '#8a3b1c', shopColor: '#5a2a14' }, { sign: 'Supermercado', awning: null, shopColor: '#1f5f8b' },
    { sign: 'Frutería', awning: '#2f6b2f', shopColor: '#2b4a22' }, { sign: 'Taller de Bicis', awning: null, shopColor: '#2b2b2b' },
    { sign: 'Librería', awning: '#1d3557', shopColor: '#1d3557' }, { sign: 'Carnicería', awning: '#8a1c1c', shopColor: '#5a1a1a' },
    { sign: 'Floristería', awning: '#a33a5a', shopColor: '#4a2a35' }, { sign: 'Ferretería', awning: null, shopColor: '#6b4a1a' },
    { sign: 'Farmacia', awning: null, shopColor: '#1f5d3a' }, { sign: 'Lavandería', awning: '#3a7aa8', shopColor: '#2b4a6b' },
    { sign: 'Estanco', awning: '#7a1c1c', shopColor: '#3a1414' }, { sign: 'Zapatería', awning: null, shopColor: '#3a2a2a' },
    { sign: 'Juguetería', awning: '#c58a2a', shopColor: '#7a3a6b' }, { sign: 'Bar de Tapas', awning: '#b0352a', shopColor: '#4a1a14' },
    { sign: 'Óptica', awning: null, shopColor: '#243552' }, { sign: 'Heladería', awning: '#e07aa0', shopColor: '#6b2a4a' },
  ];
  if (PARIS) shops.splice(0, shops.length, ...(SPAIN ? spanishShops : parisShops));
  const walls = SPAIN ? ['#e3b673', '#d98c5f', '#eed79a', '#e6a98f', '#efe6d3', '#d7a15c'] : PARIS ? ['#e8dec8', '#e2d6bd', '#ebe3d1', '#ddd0b5', '#e6dbc3'] : ['#d9c7a7', '#c99c7a', '#b9c3c9', '#e2d6c1', '#a56a52', '#c7b08a', '#9fa8a3', '#d4b59a'];
  const trims = SPAIN ? ['#f4efe4', '#fbf6ea'] : PARIS ? ['#f2ecdd', '#efe7d4'] : ['#f3eee3', '#e8dcc4', '#5b5148', '#f1e7d0'];
  SHOPS = new Shops(scene);
  let k = 0, shopDoor = null;
  for (const side of ['right', 'left']) {
    let j = side === 'left' ? Math.floor(shops.length / 2) : 0;   // the two sides start half a list apart: facing shops differ
    for (let z = -70; z < 100;) {
      const w = 7 + Math.floor(r() * 6);
      if (side === 'right' && z + w > HOUSES_Z[0] && z < HOUSES_Z[1]) { z = HOUSES_Z[1]; continue; }
      const z1 = side === 'right' && z < HOUSES_Z[0] && z + w > HOUSES_Z[0] ? HOUSES_Z[0] : z + w;
      let shop = shops[j++ % shops.length];
      if (PARIS && side === 'right' && z <= 31 && z1 > 31) shop = SPAIN ? { sign: 'Café Bar La Plaza', awning: '#2f5d3a', shopColor: '#24402b' } : { sign: 'Café des Amis', awning: '#8a1c1c', shopColor: '#3b1d14' };
      const opts = PARIS
        ? { wall: walls[k % walls.length], trim: trims[k % trims.length], brick: false, paris: true, signBg: shop.shopColor, signFg: '#e8c66a', ...shop }
        : { wall: walls[k % walls.length], trim: trims[k % trims.length], brick: r() < .5, signBg: '#1d1d1d', signFg: '#f3e6c4', ...shop, awning: r() < .7 ? shop.awning : null };
      const h = SPAIN ? 3.6 + (3 + Math.floor(r() * 2)) * 3 + .4 : PARIS ? 3.6 + 5 * 3 + .4 : 9 + Math.floor(r() * 4) * 3;
      if (side === 'right') { opts.enter = z === HOUSES_Z[1]; const dr = building(scene, { x0: 5, x1: 15, z0: z, z1, h, side }, r, opts); if (opts.enter) shopDoor = dr; }   // `enter`: the shop beside the houses, which people go into
      else building(scene, { x0: -18, x1: -8, z0: z, z1, h, side }, r, opts);
      z = z1; k++;
    }
  }
  SHOPS.build();
  // close the vista at both ends
  building(scene, { x0: -18, x1: 15, z0: -82, z1: -72, h: 18, side: 'left' }, r, { wall: '#c9b9a0', trim: '#efe6d4', sign: SPAIN ? 'Hotel Sol' : PARIS ? 'Hôtel du Parc' : 'HOTEL', signBg: '#1d1d1d', signFg: '#f3e6c4', shopColor: '#3a3a3a', paris: PARIS });

  // street furniture
  const obstacles = [];
  for (let z = -60; z < 100; z += 14) {
    lamp(scene, 2.35, z, -1); lamp(scene, -5.35, z + 7, 1);
    obstacles.push({ x: 2.35, z, r: .15 });
  }
  for (let z = -53; z < 100; z += 14) {
    if (Math.abs(z - HOUSE.doorZ) < 3 || Math.abs(z - HOUSE11.doorZ) < 3) continue;
    streetTree(scene, 2.65, z, r); streetTree(scene, -5.6, z + 3, r);
    obstacles.push({ x: 2.65, z, r: .3 }, { x: -5.6, z: z + 3, r: .2 });
  }
  if (!PARIS) bench(scene, 4.5, 33, -Math.PI / 2);
  bench(scene, -7.4, 20, Math.PI / 2); bench(scene, 4.5, 7.2, -Math.PI / 2);   // (between the two houses, clear of the doors)
  obstacles.push({ x: 4.5, z: 33, r: .6 }, { x: 4.5, z: 7.2, r: .6 });
  for (const [x, z] of [[2.5, 26], [-5.4, 9], [2.5, -12]]) {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(.25, .22, .9, 14), std('#2f4a3a', { metalness: .3 })); bin.position.set(x, .45, z); bin.castShadow = true; scene.add(bin);
    obstacles.push({ x, z, r: .25 });
  }
  if (PARIS) {
    cafeTerrace(scene, r);
    for (const z of TERRACE_Z) obstacles.push({ x: 4.35, z, r: .8 });   // each table with its chairs
    if (!SPAIN) morrisColumn(scene, -6.4, 24, r);
    streetPlaque(scene, 5, 44, SPAIN ? 'LAS FLORES' : 'RUE DES LILAS');
    for (let z = -40; z < 80; z += 1.6) if (Math.abs(z - 14) > 2.5 && r() < .55) bollard(scene, -5.25, z);
  } else {
    const hydrant = new THREE.Mesh(new THREE.CapsuleGeometry(.12, .4, 6, 10), std('#b0262b', { roughness: .5 })); hydrant.position.set(2.45, .35, 19); hydrant.castShadow = true; scene.add(hydrant);
  }

  // parked cars along the kerb, and traffic in two lanes
  const carColors = ['#c0c3c7', '#f2f2ef', '#1d1e20', '#2a3a55', '#5c6066', '#6e1e22', '#9aa0a6', '#3d4a3a', '#e6e2d8', '#8a2a1f', '#3b5f86', '#c9b28a'];
  for (let z = -50; z < 90; z += 6 + r() * 4) {
    if (r() < .3 || Math.abs(z - 14) < 4 || Math.abs(z - 37) < 3.5) continue;   // gaps: the zebra crossing, and where people cross by the café
    const c = makeCar(carColors[Math.floor(r() * carColors.length)], r); c.position.set(1.0, ROAD_Y, z); scene.add(c);
  }
  const traffic = [];
  for (const [x, dir] of [[-1.3, -1], [-3.7, 1]]) {
    for (let i = 0; i < 3; i++) {
      const c = makeCar(carColors[Math.floor(r() * carColors.length)], r);
      c.position.set(x, ROAD_Y, -60 + i * 55 + r() * 20); c.rotation.y = dir > 0 ? 0 : Math.PI;
      scene.add(c); traffic.push({ c, dir, speed: 7 + r() * 3 });
    }
  }

  const door = house(scene), door11 = house(scene, HOUSE11);
  for (const h of [HOUSE, HOUSE11]) for (const s of [-1, 1]) obstacles.push({ x: h.front - .35, z: h.doorZ + s * .875, r: .3 });   // the potted plants either side of each door
  return {
    objects: {},
    door,
    doors: { '12': door, '11': door11, shop: shopDoor },
    obstacles,
    ambience: 'street',
    targets: {
      door: () => new THREE.Vector3(HOUSE.front + .255, 1.6, HOUSE.doorZ),
      door11: () => new THREE.Vector3(HOUSE11.front + .255, 1.6, HOUSE11.doorZ),
      shop: () => new THREE.Vector3(5, 1.5, shopDoor.z),
      house: () => new THREE.Vector3(HOUSE.front, 4, HOUSE.doorZ),
    },
    save() { const was = traffic.map(tr => [tr, tr.c.position.z, tr.v]); return () => { for (const [tr, z, v] of was) { tr.c.position.z = z; tr.v = v; } }; },      // the traffic as it is now
    update(t, dt = 0) {
      for (const tr of traffic) {
        // brake for anyone on the road ahead (or running toward it), and for a car that has stopped in front
        const p = tr.c.position, ahead = z => (z - p.z) * tr.dir;
        const stop = (this.people || []).some(a => { const q = a.group.position, d = ahead(q.z); return d > -2 && d < 13 && Math.abs(q.x - p.x) < (a.speed > 2 ? 5 : 1.6) && q.x < 2 && q.x > -5.2; })
          || traffic.some(o => o !== tr && o.dir === tr.dir && ahead(o.c.position.z) > 0 && ahead(o.c.position.z) < 9);
        tr.v = Math.max(0, Math.min(tr.speed, (tr.v ?? tr.speed) + (stop ? -9 : 3) * dt));
        p.z += tr.dir * tr.v * dt;
        if (tr.c.position.z > 100) tr.c.position.z = -75;
        if (tr.c.position.z < -75) tr.c.position.z = 100;
      }
    },
  };
}
