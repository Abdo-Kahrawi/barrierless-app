// A city street: shopfronts and apartment buildings, sidewalks, a road with traffic,
// lamps, trees, benches, and the family house whose front door opens.
//
// Layout (metres): the street runs along z. Learner's sidewalk x 2..5, road x -5..2
// (sunk 15 cm below the kerb), far sidewalk x -8..-5. Building fronts at x = 5 and x = -8.
import * as THREE from 'three';
import { sky } from './forest.js';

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
const HOUSE = { z0: -1, z1: 7, doorZ: 3, front: 5 };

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
    const floors = Math.floor((h - 3.6) / 3);
    const cols = Math.max(2, Math.floor(w / 2.4));
    const gap = w / cols;
    for (let f = 0; f < floors; f++) {
      const yTop = H - (3.9 + f * 3 + 2.4) * S;          // window top
      // floor band
      ctx.fillStyle = 'rgba(0,0,0,.07)'; ctx.fillRect(0, H - (3.6 + f * 3) * S - 4, W, 6);
      for (let c = 0; c < cols; c++) {
        const x = (c * gap + gap / 2 - .6) * S, ww = 1.2 * S, wh = 1.6 * S;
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
      }
    }
    // cornice
    ctx.fillStyle = opts.trim; ctx.fillRect(0, 0, W, 14);
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 14, W, 5);
    // ground floor: shop or lobby
    const gy = H - 3.6 * S;
    ctx.fillStyle = opts.shopColor; ctx.fillRect(0, gy, W, 3.6 * S);
    ctx.fillStyle = opts.trim; ctx.fillRect(0, gy, W, 10);
    const glass = ctx.createLinearGradient(0, gy, 0, H);
    glass.addColorStop(0, '#5f7d8e'); glass.addColorStop(.5, '#2b3b47'); glass.addColorStop(1, '#1b2630');
    const doorX = W * (.15 + r() * .1);
    ctx.fillStyle = glass;
    ctx.fillRect(S * .4, gy + S * 1.0, doorX - S * .8, S * 2.4);
    ctx.fillRect(doorX + S * 1.4, gy + S * 1.0, W - doorX - S * 1.8, S * 2.4);
    // goods in the window
    // a counter with goods on shelves, seen through the glass
    ctx.fillStyle = 'rgba(80,60,45,.55)';
    ctx.fillRect(S * .4, H - S * .9, W - S * .8, S * .5);
    for (let shelf = 0; shelf < 2; shelf++) {
      const sy = H - S * (1.55 + shelf * .55);
      ctx.fillStyle = 'rgba(120,100,80,.45)'; ctx.fillRect(S * .4, sy, W - S * .8, 3);
      for (let x = S * .5; x < W - S * .5; x += 7 + r() * 6) {
        if (Math.abs(x - doorX - S * .6) < S * .8) continue;
        const hh = 6 + r() * 12;
        ctx.fillStyle = `hsla(${opts.hue ?? r() * 360},${25 + r() * 25}%,${40 + r() * 25}%,.55)`;
        ctx.fillRect(x, sy - hh, 4 + r() * 4, hh);
      }
    }
    ctx.fillStyle = '#2e2620'; ctx.fillRect(doorX, gy + S * .9, S * 1.2, S * 2.7);           // shop door
    ctx.fillStyle = glass; ctx.fillRect(doorX + 8, gy + S * 1.05, S * 1.2 - 16, S * 1.6);
    // sign
    ctx.fillStyle = opts.signBg; ctx.fillRect(S * .3, gy + S * .15, W - S * .6, S * .65);
    ctx.fillStyle = opts.signFg; ctx.font = `bold ${S * .48}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(opts.sign, W / 2, gy + S * .49);
  });
}

function building(scene, { x0, x1, z0, z1, h, side }, r, opts) {
  const w = z1 - z0, d = x1 - x0;
  const front = facadeTex(w, h, opts, r);
  const plain = std(opts.wall, { roughness: .95 });
  const frontM = new THREE.MeshStandardMaterial({ map: front, roughness: .9 });
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  const mats = side === 'right' ? [plain, frontM, plain, plain, plain, plain] : [frontM, plain, plain, plain, plain, plain];
  const m = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mats);
  if (side === 'right') front.repeat.set(-1, 1), front.offset.set(1, 0);   // read left-to-right from the street
  m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  // 3D details: cornice, awning over the shop
  const fx = side === 'right' ? x0 : x1, dir = side === 'right' ? -1 : 1;
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(.5, .35, w + .2), std(opts.trim));
  cornice.position.set(fx + dir * .2, h - .2, (z0 + z1) / 2); cornice.castShadow = true; scene.add(cornice);
  if (opts.awning) {
    const aw = canvasTex(64, 16, (ctx, W, H) => {
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#f5f1e6' : opts.awning; ctx.fillRect(i * 8, 0, 8, H); }
    }, [w / 1.2, 1]);
    const a = new THREE.Mesh(new THREE.BoxGeometry(1.5, .05, w - 1), new THREE.MeshStandardMaterial({ map: aw, roughness: .9 }));
    a.position.set(fx + dir * .7, 3.25, (z0 + z1) / 2); a.rotation.z = dir * .32; a.castShadow = true; scene.add(a);
  }
}

function makeCar(color, r) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: .35, clearcoat: 1, clearcoatRoughness: .15, metalness: .4 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#1d2830', roughness: .05, metalness: .6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.75, .62, 4.2), paint); body.position.y = .55; g.add(body);
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(.3, 1.15, 6, 12), paint);
  nose.rotation.z = Math.PI / 2; nose.scale.set(1, 1, .9); nose.position.set(0, .62, 1.9); g.add(nose);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, .55, 2.2), glass); cabin.position.set(0, 1.12, -.2); g.add(cabin);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.62, .06, 1.9), paint); roof.position.set(0, 1.42, -.25); g.add(roof);
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(.06, .55, .1), paint); pillar.position.set(s * .8, 1.12, .85); g.add(pillar);
    for (const z of [-1.35, 1.35]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .24, 20), std('#151515', { roughness: .9 }));
      wheel.rotation.z = Math.PI / 2; wheel.position.set(s * .82, .34, z); g.add(wheel);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.18, .18, .25, 12), std('#9a9a9a', { metalness: .8, roughness: .3 }));
      hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position); g.add(hub);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(.35, .12, .05), std('#fffbe8', { emissive: '#fff3c4', emissiveIntensity: .6 }));
    head.position.set(s * .58, .68, 2.11); g.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(.35, .12, .05), std('#b3121b', { emissive: '#7a0a10', emissiveIntensity: .8 }));
    tail.position.set(s * .58, .7, -2.11); g.add(tail);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function lamp(scene, x, z, dir) {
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
  const grate = new THREE.Mesh(new THREE.BoxGeometry(1.1, .02, 1.1), std('#2a2a2a', { metalness: .5 })); grate.position.y = .01; t.add(grate);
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

// The family house: brick, a recessed front door that swings open onto a warm hallway.
function house(scene) {
  const r = rng(77);
  const { z0, z1, doorZ, front } = HOUSE;
  const H = 9.5, doorW = 1.05, doorH = 2.25, depth = .35;
  const bt = brickTex('#9b4a36', r);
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
  // facade around the doorway
  box(front, front + depth, 0, H, z0, dz0 - .2, brick(dz0 - .2 - z0, H));
  box(front, front + depth, 0, H, dz1 + .2, z1, brick(z1 - dz1 - .2, H));
  box(front, front + depth, doorH + .35, H, dz0 - .2, dz1 + .2, brick(1.5, H - doorH));
  // the rest of the house, leaving a hallway (z 1.6..4.4, x up to 9) behind the door
  const back = std('#8a4a38');
  box(front + depth, 15, 0, H, z0, 1.6, back);
  box(front + depth, 15, 0, H, 4.4, z1, back);
  box(9, 15, 0, H, 1.6, 4.4, back);
  box(front + depth, 9, 3, H, 1.6, 4.4, back);
  // hallway inside: wooden floor, cream walls, a picture, warm light
  const cream = std('#efe3cc', { roughness: .9, side: THREE.DoubleSide });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.8), std('#9b6b43', { roughness: .6 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(7.1, .005, 3); scene.add(floor);
  for (const z of [1.62, 4.38]) { const wall = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 3), cream); wall.position.set(7.1, 1.5, z); scene.add(wall); }
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3), cream); backWall.rotation.y = -Math.PI / 2; backWall.position.set(8.98, 1.5, 3); scene.add(backWall);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 2.8), cream); ceil.rotation.x = Math.PI / 2; ceil.position.set(7.1, 2.99, 3); scene.add(ceil);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(.04, .6, .8), std('#3b2a1a')); frame.position.set(8.95, 1.7, 3); scene.add(frame);
  const art = new THREE.Mesh(new THREE.PlaneGeometry(.68, .48), std('#6f9bb8')); art.rotation.y = -Math.PI / 2; art.position.set(8.92, 1.7, 3); scene.add(art);
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.1), std('#8c2f39')); rug.rotation.x = -Math.PI / 2; rug.position.set(7, .01, 3); scene.add(rug);
  const warm = new THREE.PointLight('#ffcf8a', 6, 7, 1.6); warm.position.set(7.2, 2.6, 3); scene.add(warm);
  const shade = new THREE.Mesh(new THREE.SphereGeometry(.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std('#f2e2bf', { emissive: '#ffd58a', emissiveIntensity: .8, side: THREE.DoubleSide }));
  shade.position.set(7.2, 2.75, 3); shade.rotation.x = Math.PI; scene.add(shade);

  // door frame, door (pivots on its hinge), handle, transom window
  const trim = std('#f1ece2', { roughness: .6 });
  box(front - .05, front + depth, 0, doorH + .12, dz0 - .12, dz0, trim);
  box(front - .05, front + depth, 0, doorH + .12, dz1, dz1 + .12, trim);
  box(front - .05, front + depth, doorH, doorH + .12, dz0 - .12, dz1 + .12, trim);
  const transom = new THREE.Mesh(new THREE.BoxGeometry(.04, .22, doorW), new THREE.MeshPhysicalMaterial({ color: '#ffe3a8', emissive: '#ffcf8a', emissiveIntensity: .6, roughness: .1 }));
  transom.position.set(front + .2, doorH + .24, doorZ); scene.add(transom);
  const hinge = new THREE.Group(); hinge.position.set(front + depth - .05, 0, dz0); scene.add(hinge);
  const doorM = std('#1f4d3a', { roughness: .45 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(.06, doorH, doorW), doorM);
  door.position.set(0, doorH / 2, doorW / 2); door.castShadow = true; hinge.add(door);
  for (const [y, hgt] of [[.55, .7], [1.5, .9]]) for (const zz of [.27, .78]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(.02, hgt, .36), std('#24583f', { roughness: .45 }));
    panel.position.set(-.035, y, zz); hinge.add(panel);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 10), std('#c9a54a', { metalness: .9, roughness: .25 }));
  knob.position.set(-.07, 1.0, doorW - .12); hinge.add(knob);
  const knocker = new THREE.Mesh(new THREE.TorusGeometry(.06, .012, 8, 16), std('#c9a54a', { metalness: .9, roughness: .25 }));
  knocker.rotation.y = Math.PI / 2; knocker.position.set(-.05, 1.5, doorW / 2); hinge.add(knocker);
  // number plate, wall lamps, plant pots, doormat, windows with flower boxes
  const plate = canvasTex(128, 64, (ctx, w, h) => {
    ctx.fillStyle = '#1f4d3a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#f1e6c8';
    ctx.font = 'bold 44px Georgia'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('12', w / 2, h / 2 + 2);
  });
  const num = new THREE.Mesh(new THREE.PlaneGeometry(.36, .18), new THREE.MeshStandardMaterial({ map: plate }));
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
  for (let fl = 0; fl < 3; fl++) for (const z of fl === 0 ? [.3, 5.7] : [.3, 3, 5.7]) {
    const y = fl === 0 ? 1.3 : 1.3 + fl * 3;
    box(front - .06, front + .02, y - .1, y + 1.7, z - .7, z + .7, trim);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(.02, 1.55, 1.25), glassM); pane.position.set(front - .07, y + .75, z); scene.add(pane);
    const mull = new THREE.Mesh(new THREE.BoxGeometry(.03, 1.55, .05), trim); mull.position.set(front - .09, y + .75, z); scene.add(mull);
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
    set(a) { this.angle = a; hinge.rotation.y = a; },
  };
}

export function buildStreet(scene) {
  const fogColor = new THREE.Color('#cdd9e0');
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
    noiseFill(ctx, w, h, '#b9b4ab', .08, r);
    ctx.strokeStyle = 'rgba(60,55,50,.35)'; ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(0, i * 64); ctx.lineTo(w, i * 64); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i * 64, 0); ctx.lineTo(i * 64, h); ctx.stroke(); }
  }, [1.5, 100]);
  for (const [x, w] of [[3.5, 3], [-6.5, 3]]) {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(w, .3, 200), new THREE.MeshStandardMaterial({ map: paving, roughness: .9 }));
    sw.position.set(x, -.15, 15); sw.receiveShadow = true; scene.add(sw);
    const kerb = new THREE.Mesh(new THREE.BoxGeometry(.18, .32, 200), std('#9a958c'));
    kerb.position.set(x > 0 ? 2.05 : -5.05, -.14, 15); kerb.receiveShadow = true; scene.add(kerb);
  }
  // lane markings and a zebra crossing
  for (let z = -80; z < 110; z += 6) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(.12, 3), std('#f2efe6', { roughness: .7 }));
    dash.rotation.x = -Math.PI / 2; dash.position.set(-2.2, ROAD_Y + .005, z); scene.add(dash);
  }
  for (let i = 0; i < 9; i++) {
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(.55, 3.2), std('#f4f1ea', { roughness: .7 }));
    stripe.rotation.x = -Math.PI / 2; stripe.rotation.z = Math.PI / 2; stripe.position.set(-4.5 + i * .8, ROAD_Y + .006, 14); scene.add(stripe);
  }

  // buildings on both sides (the right side leaves room for the family house)
  const shops = [
    { sign: 'CAFÉ', awning: '#2f6f4f', shopColor: '#2f4f3f' }, { sign: 'BAKERY', awning: '#b5523b', shopColor: '#6b3a2a' },
    { sign: 'BOOKS', awning: '#28456b', shopColor: '#243a55' }, { sign: 'FLOWERS', awning: '#b04a7a', shopColor: '#5a2e48' },
    { sign: 'MARKET', awning: '#c58a2a', shopColor: '#5b4220' }, { sign: 'PHARMACY', awning: '#2f8a6b', shopColor: '#1f4d40' },
    { sign: 'DELI', awning: '#7a3b2b', shopColor: '#4a2a22' }, { sign: 'BARBER', awning: '#2b4f8a', shopColor: '#243552' },
  ];
  const walls = ['#d9c7a7', '#c99c7a', '#b9c3c9', '#e2d6c1', '#a56a52', '#c7b08a', '#9fa8a3', '#d4b59a'];
  const trims = ['#f3eee3', '#e8dcc4', '#5b5148', '#f1e7d0'];
  let k = 0;
  for (const side of ['right', 'left']) {
    for (let z = -70; z < 100;) {
      const w = 7 + Math.floor(r() * 6);
      if (side === 'right' && z + w > HOUSE.z0 && z < HOUSE.z1) { z = HOUSE.z1; continue; }
      const z1 = side === 'right' && z < HOUSE.z0 && z + w > HOUSE.z0 ? HOUSE.z0 : z + w;
      const shop = shops[k % shops.length];
      const opts = { wall: walls[k % walls.length], trim: trims[k % trims.length], brick: r() < .5, signBg: '#1d1d1d', signFg: '#f3e6c4', ...shop, awning: r() < .7 ? shop.awning : null };
      const h = 9 + Math.floor(r() * 4) * 3;
      if (side === 'right') building(scene, { x0: 5, x1: 15, z0: z, z1, h, side }, r, opts);
      else building(scene, { x0: -18, x1: -8, z0: z, z1, h, side }, r, opts);
      z = z1; k++;
    }
  }
  // close the vista at both ends
  building(scene, { x0: -18, x1: 15, z0: -82, z1: -72, h: 18, side: 'left' }, r, { wall: '#c9b9a0', trim: '#efe6d4', sign: 'HOTEL', signBg: '#1d1d1d', signFg: '#f3e6c4', shopColor: '#3a3a3a' });

  // street furniture
  const obstacles = [];
  for (let z = -60; z < 100; z += 14) {
    lamp(scene, 2.35, z, -1); lamp(scene, -5.35, z + 7, 1);
    obstacles.push({ x: 2.35, z, r: .15 });
  }
  for (let z = -53; z < 100; z += 14) {
    if (Math.abs(z - HOUSE.doorZ) < 3) continue;
    streetTree(scene, 2.65, z, r); streetTree(scene, -5.6, z + 3, r);
    obstacles.push({ x: 2.65, z, r: .3 });
  }
  bench(scene, 4.5, 33, -Math.PI / 2); bench(scene, -7.4, 20, Math.PI / 2); bench(scene, 4.5, 12, -Math.PI / 2);
  obstacles.push({ x: 4.5, z: 33, r: .6 }, { x: 4.5, z: 12, r: .6 });
  for (const [x, z] of [[2.5, 26], [-5.4, 9], [2.5, -12]]) {
    const bin = new THREE.Mesh(new THREE.CylinderGeometry(.25, .22, .9, 14), std('#2f4a3a', { metalness: .3 })); bin.position.set(x, .45, z); bin.castShadow = true; scene.add(bin);
  }
  const hydrant = new THREE.Mesh(new THREE.CapsuleGeometry(.12, .4, 6, 10), std('#b0262b', { roughness: .5 })); hydrant.position.set(2.45, .35, 19); hydrant.castShadow = true; scene.add(hydrant);

  // parked cars along the kerb, and traffic in two lanes
  const carColors = ['#b8312f', '#2c5f8a', '#e8e4da', '#2b2b2b', '#5a6e4a', '#c9a227', '#8a8f96', '#6b2d5c'];
  for (let z = -50; z < 90; z += 7 + r() * 4) {
    if (r() < .3 || Math.abs(z - 14) < 4) continue;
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

  const door = house(scene);
  return {
    objects: {},
    door,
    obstacles,
    ambience: 'street',
    targets: {
      door: () => new THREE.Vector3(HOUSE.front, 1.6, HOUSE.doorZ),
      house: () => new THREE.Vector3(HOUSE.front, 4, HOUSE.doorZ),
    },
    update(t, dt = 0) {
      for (const tr of traffic) {
        // slow down for the zebra crossing when someone could be on it
        tr.c.position.z += tr.dir * tr.speed * dt;
        if (tr.c.position.z > 100) tr.c.position.z = -75;
        if (tr.c.position.z < -75) tr.c.position.z = 100;
      }
    },
  };
}
