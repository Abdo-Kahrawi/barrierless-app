// A family kitchen in a Madrid flat, at breakfast: terracotta floor, blue-and-white tiles, a window
// onto a sunny street, and a table laid with churros, hot chocolate, toast with tomato, coffee,
// orange juice, salt and sugar. Every dish on the table is a named object the scene can use.
import * as THREE from 'three';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .8, ...extra });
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
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }
const shadows = o => { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; };

// Room: x -3..3, z -2.6..2.6, 2.8 m high. The table stands in the middle, long side along x.
export const TABLE = { x: 0, z: 0, w: .9, d: .9, h: .76 };      // square: everyone sits as close to everyone else
const ROOM = { x0: -3, x1: 3, z0: -2.6, z1: 2.6, h: 2.8 };

export function buildHome(scene) {
  scene.background = new THREE.Color('#f3e9d8');
  scene.fog = null;
  const r = rng(7);
  const objects = {};
  const steam = [];

  // ---- light: daylight through the window, a soft fill, a warm lamp over the table
  scene.add(new THREE.HemisphereLight('#fff6e8', '#8a6a50', 1.25));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.6);
  sun.position.set(6, 5.5, -1.5); sun.target.position.set(0, 0, 0);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: .5, far: 20 });
  sun.shadow.bias = -.0003; sun.shadow.normalBias = .02;
  scene.add(sun, sun.target);
  const lamp = new THREE.PointLight('#ffd9a0', 6, 6, 1.6); lamp.position.set(0, 2.05, 0); scene.add(lamp);

  // ---- floor: terracotta tiles
  const floorT = canvasTex(512, 512, (ctx, W, H) => {
    const n = 4, s = W / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = r();
      ctx.fillStyle = `hsl(${16 + k * 8}, ${48 + k * 10}%, ${44 + k * 8}%)`; ctx.fillRect(i * s, j * s, s, s);
      for (let p = 0; p < 160; p++) { ctx.fillStyle = `rgba(${r() < .5 ? '255,230,200' : '90,40,20'},${.05 + r() * .06})`; ctx.fillRect(i * s + r() * s, j * s + r() * s, 3, 3); }
    }
    ctx.strokeStyle = '#d9c9b2'; ctx.lineWidth = 5;
    for (let i = 0; i <= n; i++) { ctx.beginPath(); ctx.moveTo(i * s, 0); ctx.lineTo(i * s, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * s); ctx.lineTo(W, i * s); ctx.stroke(); }
  }, [3, 2.6]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x1 - ROOM.x0, ROOM.z1 - ROOM.z0), new THREE.MeshStandardMaterial({ map: floorT, roughness: .7 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  // ---- walls: warm white plaster, blue-and-white azulejos behind the kitchen counter
  const plaster = std('#f1e6d2', { roughness: .95 });
  const wall = (w, h, x, y, z, ry, m = plaster) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); o.position.set(x, y, z); o.rotation.y = ry; o.receiveShadow = true; scene.add(o); return o; };
  const W = ROOM.x1 - ROOM.x0, D = ROOM.z1 - ROOM.z0;
  wall(W, ROOM.h, 0, ROOM.h / 2, ROOM.z0, 0);                      // back (kitchen) wall
  wall(W, ROOM.h, 0, ROOM.h / 2, ROOM.z1, Math.PI);                // behind the learner
  wall(D, ROOM.h, ROOM.x0, ROOM.h / 2, 0, Math.PI / 2);            // left wall (door to the hall)
  // right wall: a tall window onto the street (built around the opening)
  const win = { z0: -.9, z1: .9, y0: .55, y1: 2.45 };
  wall(win.z0 - ROOM.z0, ROOM.h, ROOM.x1, ROOM.h / 2, (ROOM.z0 + win.z0) / 2, -Math.PI / 2);
  wall(ROOM.z1 - win.z1, ROOM.h, ROOM.x1, ROOM.h / 2, (win.z1 + ROOM.z1) / 2, -Math.PI / 2);
  wall(win.z1 - win.z0, win.y0, ROOM.x1, win.y0 / 2, 0, -Math.PI / 2);
  wall(win.z1 - win.z0, ROOM.h - win.y1, ROOM.x1, (win.y1 + ROOM.h) / 2, 0, -Math.PI / 2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), std('#f7f0e4')); ceil.rotation.x = Math.PI / 2; ceil.position.y = ROOM.h; scene.add(ceil);
  // skirting
  for (const [w, x, z, ry] of [[W, 0, ROOM.z0 + .01, 0], [W, 0, ROOM.z1 - .01, Math.PI], [D, ROOM.x0 + .01, 0, Math.PI / 2]]) wall(w, .1, x, .05, z, ry, std('#8a5a3a'));

  // view through the window: bright Madrid street (sky, a building opposite with balconies)
  const viewT = canvasTex(512, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#9fc6e8'); g.addColorStop(.5, '#d7e6f0'); g.addColorStop(1, '#e8dcc6');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#e3b673'; ctx.fillRect(40, 90, 430, 422);
    ctx.fillStyle = '#c96f4a'; ctx.fillRect(30, 70, 450, 26);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const x = 80 + i * 135, y = 130 + j * 130;
      ctx.fillStyle = '#4a5a68'; ctx.fillRect(x, y, 60, 90);
      ctx.fillStyle = '#2d6a4f'; ctx.fillRect(x - 6, y, 8, 90); ctx.fillRect(x + 58, y, 8, 90);
      ctx.fillStyle = '#222'; ctx.fillRect(x - 12, y + 80, 84, 5);
      for (let b = 0; b < 8; b++) ctx.fillRect(x - 10 + b * 11, y + 62, 2, 20);
      if (r() < .6) { ctx.fillStyle = ['#c0392b', '#e67e22', '#8e44ad'][j]; ctx.beginPath(); ctx.arc(x + 10, y + 60, 9, 0, 7); ctx.arc(x + 30, y + 58, 8, 0, 7); ctx.fill(); }
    }
  });
  const view = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: viewT }));
  view.position.set(ROOM.x1 + 1.6, 1.5, 0); view.rotation.y = -Math.PI / 2; scene.add(view);
  // window frame, mullion and glass
  const frameM = std('#fbf7ef', { roughness: .5 });
  const fbox = (sx, sy, sz, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), frameM); o.position.set(x, y, z); shadows(o); scene.add(o); };
  fbox(.12, .08, win.z1 - win.z0 + .16, ROOM.x1, win.y1 + .04, 0); fbox(.25, .06, win.z1 - win.z0 + .2, ROOM.x1 - .06, win.y0 - .03, 0);
  fbox(.12, win.y1 - win.y0, .08, ROOM.x1, (win.y0 + win.y1) / 2, win.z0 - .04); fbox(.12, win.y1 - win.y0, .08, ROOM.x1, (win.y0 + win.y1) / 2, win.z1 + .04);
  fbox(.08, win.y1 - win.y0, .05, ROOM.x1, (win.y0 + win.y1) / 2, 0); fbox(.08, .05, win.z1 - win.z0, ROOM.x1, 1.75, 0);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(win.z1 - win.z0, win.y1 - win.y0), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .12, roughness: .05 }));
  pane.position.set(ROOM.x1 + .02, (win.y0 + win.y1) / 2, 0); pane.rotation.y = -Math.PI / 2; scene.add(pane);
  // a pot of geraniums on the sill
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(.09, .07, .14, 14), std('#b5523b')); pot.position.set(ROOM.x1 - .1, win.y0 + .07, .45); shadows(pot); scene.add(pot);
  for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), std(i % 3 ? '#2f7a3a' : '#d62839')); f.position.set(ROOM.x1 - .1 + (r() - .5) * .14, win.y0 + .19 + r() * .08, .45 + (r() - .5) * .16); scene.add(f); }

  // ---- kitchen along the back wall: cabinets, worktop, tiles, sink, hob, fridge, shelves
  const z = ROOM.z0, cab = std('#5f7f6a', { roughness: .6 }), wood = std('#a87a4e', { roughness: .55 });
  const box = (sx, sy, sz, x, y, zz, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); o.position.set(x, y, zz); shadows(o); scene.add(o); return o; };
  box(3.6, .86, .6, -.6, .43, z + .3, cab);                               // base cabinets
  for (let i = 0; i < 6; i++) box(.02, .7, .01, -2.4 + i * .6 + .3, .45, z + .605, std('#4a6656'));   // door gaps
  for (let i = 0; i < 6; i++) box(.12, .02, .02, -2.4 + i * .6 + .3, .75, z + .62, std('#c9c2b4', { metalness: .8, roughness: .3 }));
  box(3.64, .04, .64, -.6, .88, z + .32, std('#e9e4da', { roughness: .35 }));   // worktop
  const tiles = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f4f1ea'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#1f4e8c'; ctx.fillStyle = '#1f4e8c'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(128, 128, 60, 0, 7); ctx.stroke();
    for (let k = 0; k < 4; k++) { ctx.save(); ctx.translate(128, 128); ctx.rotate(k * Math.PI / 2); ctx.beginPath(); ctx.ellipse(0, -90, 14, 30, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(128 - 128, -128, 30, 0, 7); ctx.fill(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(128, 128, 16, 0, 7); ctx.fill();
    ctx.strokeStyle = '#d8d2c6'; ctx.lineWidth = 4; ctx.strokeRect(0, 0, w, h);
  }, [24, 5]);
  const tileWall = new THREE.Mesh(new THREE.PlaneGeometry(3.6, .75), new THREE.MeshStandardMaterial({ map: tiles, roughness: .3 }));
  tileWall.position.set(-.6, 1.275, z + .005); scene.add(tileWall);
  box(.55, .03, .4, .2, .905, z + .3, std('#b8bcc0', { metalness: .9, roughness: .25 }));   // sink
  const tap = box(.025, .25, .025, .2, 1.02, z + .1, std('#c9ccd0', { metalness: 1, roughness: .2 })); tap.rotation.x = .2;
  box(.6, .02, .5, -1.4, .91, z + .3, std('#1d1d1f', { roughness: .2 }));                   // hob
  for (const [dx, dz] of [[-.14, -.11], [.14, -.11], [-.14, .11], [.14, .11]]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(.07, .006, 6, 24), std('#555')); ring.rotation.x = Math.PI / 2; ring.position.set(-1.4 + dx, .925, z + .3 + dz); scene.add(ring); }
  // a moka pot on the hob, a frying pan, a fruit bowl with oranges, a bread board
  const moka = new THREE.Group();
  moka.add(new THREE.Mesh(new THREE.CylinderGeometry(.045, .055, .1, 8), std('#b9bcc0', { metalness: .9, roughness: .3 })));
  const mtop = new THREE.Mesh(new THREE.CylinderGeometry(.05, .04, .09, 8), std('#b9bcc0', { metalness: .9, roughness: .3 })); mtop.position.y = .095; moka.add(mtop);
  const mh = new THREE.Mesh(new THREE.BoxGeometry(.015, .06, .05), std('#1d1d1d')); mh.position.set(0, .1, -.07); moka.add(mh);
  moka.position.set(-1.54, .97, z + .19); shadows(moka); scene.add(moka);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(.16, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std('#e7dccb', { roughness: .4, side: THREE.DoubleSide }));
  bowl.position.set(-2.1, 1.05, z + .3); bowl.scale.y = .6; shadows(bowl); scene.add(bowl);
  for (let i = 0; i < 5; i++) { const o = new THREE.Mesh(new THREE.SphereGeometry(.042, 14, 10), std('#f08a1c', { roughness: .6 })); o.position.set(-2.1 + (r() - .5) * .16, 1.0 + (i > 2 ? .07 : .02), z + .3 + (r() - .5) * .14); shadows(o); scene.add(o); }
  // fridge
  box(.7, 1.85, .65, 1.6, .925, z + .33, std('#ecebe7', { roughness: .35 }));
  box(.02, .5, .03, 1.31, 1.35, z + .67, std('#9a9da2', { metalness: .9, roughness: .3 }));
  box(.68, .01, .01, 1.6, 1.2, z + .656, std('#cfcfcb'));
  // wall cupboards and an open shelf with jars
  box(1.8, .7, .35, -1.6, 2.1, z + .175, cab);
  box(1.2, .04, .25, .2, 1.95, z + .125, wood);
  for (let i = 0; i < 5; i++) { const j = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, .12 + r() * .06, 12), std(['#c9a54a', '#8a3b1c', '#e9e4da', '#5a8a3a', '#d8a060'][i], { roughness: .4 })); j.position.set(-.25 + i * .22, 2.04, z + .12); shadows(j); scene.add(j); }
  // left wall: a doorway to the hall and a framed picture; a clock
  box(1, 2.15, .06, ROOM.x0 + .03, 1.075, 1.3, std('#6b4a30', { roughness: .6 }));
  const pic = canvasTex(256, 192, (ctx, w, h) => { const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f2c46d'); g.addColorStop(1, '#c86b3c'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#3a2a1a'; ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(60, 120); ctx.lineTo(110, 150); ctx.lineTo(170, 95); ctx.lineTo(256, 140); ctx.lineTo(256, h); ctx.fill(); ctx.fillStyle = '#fff3c8'; ctx.beginPath(); ctx.arc(190, 60, 22, 0, 7); ctx.fill(); });
  box(.04, .66, .86, ROOM.x0 + .02, 1.6, -.7, std('#3a2a1a'));
  const picM = new THREE.Mesh(new THREE.PlaneGeometry(.76, .56), new THREE.MeshStandardMaterial({ map: pic })); picM.position.set(ROOM.x0 + .045, 1.6, -.7); picM.rotation.y = Math.PI / 2; scene.add(picM);
  const clockT = canvasTex(128, 128, (ctx, w) => { ctx.fillStyle = '#fbf7ef'; ctx.beginPath(); ctx.arc(64, 64, 62, 0, 7); ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 4; ctx.stroke(); ctx.lineWidth = 3; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; ctx.beginPath(); ctx.moveTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); ctx.lineTo(64 + Math.sin(a) * 58, 64 - Math.cos(a) * 58); ctx.stroke(); } ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 + 28, 64 - 4); ctx.stroke(); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(64, 64); ctx.lineTo(64 - 6, 64 - 44); ctx.stroke(); });
  const clock = new THREE.Mesh(new THREE.CircleGeometry(.17, 32), new THREE.MeshStandardMaterial({ map: clockT })); clock.position.set(.9, 2.3, z + .01); scene.add(clock);
  // pendant lamp
  const shade = new THREE.Mesh(new THREE.ConeGeometry(.22, .18, 24, 1, true), std('#2f5d3a', { side: THREE.DoubleSide, roughness: .5 })); shade.position.set(0, 2.15, 0); scene.add(shade);
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.04, 10, 8), new THREE.MeshBasicMaterial({ color: '#fff1c8' })); bulb.position.set(0, 2.08, 0); scene.add(bulb);
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .55, 4), std('#222')); cord.position.set(0, 2.52, 0); scene.add(cord);

  // ---- table, chairs, tablecloth
  const T = TABLE, top = T.h;
  box(T.w, .04, T.d, T.x, top - .02, T.z, wood);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(.06, top - .04, .06, T.x + sx * (T.w / 2 - .08), (top - .04) / 2, T.z + sz * (T.d / 2 - .08), wood);
  const clothT = canvasTex(128, 128, (ctx, w, h) => { ctx.fillStyle = '#f7f3ea'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = 'rgba(190,60,50,.55)'; for (let i = 0; i < 4; i++) { ctx.fillRect(i * 32, 0, 14, h); ctx.fillRect(0, i * 32, w, 14); } }, [4, 2.3]);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(.62, .62), new THREE.MeshStandardMaterial({ map: clothT, roughness: .9 }));
  cloth.rotation.x = -Math.PI / 2; cloth.position.set(T.x, top + .002, T.z); cloth.receiveShadow = true; scene.add(cloth);
  const chairs = {};
  const chair = (name, x, zz, yaw) => {
    const g = new THREE.Group(); g.position.set(x, 0, zz); g.rotation.y = yaw;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(.44, .04, .42), wood); seat.position.y = .45; g.add(seat);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(.035, .45, .035), wood); l.position.set(sx * .19, .225, sz * .18); g.add(l); }
    for (const sx of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(.035, .5, .035), wood); p.position.set(sx * .19, .7, -.19); g.add(p); }
    const back = new THREE.Mesh(new THREE.BoxGeometry(.42, .16, .025), wood); back.position.set(0, .88, -.19); g.add(back);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(.42, .04, .02), wood); rail.position.set(0, .66, -.19); g.add(rail);
    shadows(g); scene.add(g); chairs[name] = g; return g;
  };

  // ---- breakfast: each dish is an object the scene can name
  const ceramic = std('#fbf8f1', { roughness: .25 });
  const solids = [];                                  // upright cylinders for tools/play.html to check hands against
  const plate = (x, zz) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.115, .09, .018, 28), ceramic); p.position.set(x, top + .009, zz); shadows(p); scene.add(p); solids.push({ n: 'plate', o: p, r: .115, y0: -.009, y1: .009 }); return p; };
  const cup = (name, x, zz, liquid, { mug = false, ry = 0 } = {}) => {
    const g = new THREE.Group();
    const h = mug ? .095 : .075, rad = mug ? .042 : .04;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * .82, h, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#fbf8f1', roughness: .25, side: THREE.DoubleSide }));
    body.position.y = h / 2; g.add(body);
    const bottom = new THREE.Mesh(new THREE.CircleGeometry(rad * .82, 20), ceramic); bottom.rotation.x = -Math.PI / 2; bottom.position.y = .003; g.add(bottom);
    const surf = new THREE.Mesh(new THREE.CircleGeometry(rad * .96, 24), std(liquid, { roughness: .15 })); surf.rotation.x = -Math.PI / 2; surf.position.y = h * .82; g.add(surf);
    const handle = new THREE.Mesh(new THREE.TorusGeometry(.025, .0045, 8, 20, Math.PI), ceramic); handle.position.set(rad - .001, h * .52, 0); handle.rotation.z = -Math.PI / 2; handle.scale.y = 1.24;      // room for a finger g.add(handle);
    if (!mug) { const sau = new THREE.Mesh(new THREE.CylinderGeometry(.07, .06, .008, 24), ceramic); sau.position.set(x, top + .004, zz); shadows(sau); scene.add(sau); }
    g.position.set(x, top + (mug ? 0 : .008), zz); g.rotation.y = ry; shadows(g); scene.add(g);
    // the level (1 full .. 0 empty): the surface sinks and narrows with the cup's taper
    const setLevel = f => { f = Math.max(0, Math.min(1, f)); g.userData.level = f; const y = h * (.1 + .72 * f); surf.position.y = y; surf.scale.setScalar((.82 + .18 * y / h) * .97 / .96); };
    solids.push({ n: name, o: g, r: rad, y0: 0, y1: h });
    g.userData = { kind: 'cup', height: h, radius: rad, surf, level: 1, setLevel, save: () => { const f = g.userData.level; return () => setLevel(f); }, handle: new THREE.Vector3(rad + .026, h * .52 + .011, 0) };
    objects[name] = g; return g;
  };
  const glass = (name, x, zz, juice) => {
    const g = new THREE.Group();
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(.036, .031, .12, 20, 1, true), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .28, roughness: .05, side: THREE.DoubleSide, depthWrite: false }));
    gl.position.y = .06; gl.renderOrder = 2; g.add(gl);
    const jg = new THREE.CylinderGeometry(.033, .03, .085, 20); jg.translate(0, .0425, 0);   // grows up from the bottom
    const j = new THREE.Mesh(jg, std(juice, { roughness: .3 })); j.position.y = .003; g.add(j);
    g.position.set(x, top, zz); shadows(g); gl.castShadow = false; scene.add(g);
    const setLevel = f => { f = Math.max(0, Math.min(1, f)); g.userData.level = f; j.visible = f > .01; j.scale.y = Math.max(.01, f); };
    solids.push({ n: name, o: g, r: .036, y0: 0, y1: .12 });
    g.userData = { kind: 'cup', height: .12, radius: .036, juice: j, cold: true, level: 1, setLevel, save: () => { const f = g.userData.level; return () => setLevel(f); } };
    objects[name] = g; return g;
  };
  // a churro: a ridged stick, a little curved, dusted with sugar
  const churroGeo = (() => {
    const shape = new THREE.Shape(); const N = 12;
    for (let i = 0; i <= N * 2; i++) { const a = i / (N * 2) * Math.PI * 2, rr = i % 2 ? .0085 : .011; shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rr, Math.sin(a) * rr); }
    const path = new THREE.CatmullRomCurve3([new THREE.Vector3(-.075, 0, 0), new THREE.Vector3(0, 0, .012), new THREE.Vector3(.075, 0, 0)]);
    const part = (u0, u1, n = 12) => new THREE.CatmullRomCurve3(Array.from({ length: n }, (_, i) => path.getPoint(u0 + (u1 - u0) * i / (n - 1))));
    const stick = u0 => new THREE.ExtrudeGeometry(shape, { steps: 24, bevelEnabled: false, extrudePath: u0 ? part(u0, 1) : path });
    return { path, part, stick, whole: stick(0) };
  })();
  // the soft pale inside where a churro was bitten: a small torn, lumpy face
  const crumbGeo = (() => {
    const g = new THREE.IcosahedronGeometry(.0112, 3), p = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + .13 * Math.sin(v.y * 900 + 1) * Math.cos(v.z * 800); p.setXYZ(i, v.x * .4 * (1 + .5 * Math.sin(v.y * 700) * Math.sin(v.z * 600 + 2)), v.y * k, v.z * k); }
    g.computeVertexNormals(); return g;
  })();
  const doughM = std('#f6e6bd', { roughness: .95 }), cocoaM = std('#3a1a0c', { roughness: .25 });
  const churroM = std('#c98a3e', { roughness: .65 });
  const churro = (name, x, y, zz, ry = 0) => {
    const c = new THREE.Mesh(churroGeo.whole, churroM); c.position.set(x, y, zz); c.rotation.y = ry; shadows(c); scene.add(c);
    // eaten from its -x end: dip() coats that end in chocolate, bite() takes a mouthful off it
    const L = .15, ud = c.userData = { kind: 'stick', length: L, radius: .011, biteAt: new THREE.Vector3(-.075, 0, 0) };
    let cut = 0, coat = 0, coatMesh = null, crumb = null;
    const dress = () => {
      if (coatMesh) { c.remove(coatMesh); coatMesh.geometry.dispose(); coatMesh = null; }
      if (coat > cut + .004) {
        coatMesh = new THREE.Mesh(new THREE.TubeGeometry(churroGeo.part(cut / L, coat / L), 10, .0121, 12), cocoaM); c.add(coatMesh);
        if (!cut) { const end = new THREE.Mesh(new THREE.SphereGeometry(.0121, 12, 8), cocoaM); end.scale.x = .3; end.position.copy(ud.biteAt); coatMesh.add(end); }
      }
    };
    ud.save = () => {                                      // how much is eaten and dipped, to put back when a part is watched again
      const was = { cut, coat, geo: c.geometry, at: ud.biteAt.clone() };
      return () => { cut = was.cut; coat = was.coat; c.geometry = was.geo; ud.biteAt = was.at.clone(); if (crumb && !cut) { c.remove(crumb); crumb = null; } else if (crumb) crumb.position.copy(ud.biteAt); dress(); };
    };
    ud.dip = () => { coat = cut + .06; dress(); };
    ud.bite = (len = .04) => {
      cut = Math.min(L * .7, cut + len); c.geometry = churroGeo.stick(cut / L); ud.biteAt = churroGeo.path.getPoint(cut / L);
      if (!crumb) { crumb = new THREE.Mesh(crumbGeo, doughM); c.add(crumb); }
      crumb.position.copy(ud.biteAt); dress();
    };
    if (name) objects[name] = c; return c;
  };
  // A slice of toast with tomato and a little olive oil. Its outline is a polygon so bites can be cut
  // out of it: userData.bite() takes a mouth-sized bite where `biteAt` is (the end that goes to the
  // mouth, local -x) and moves `biteAt` into the bread for the next one. Long axis: local x.
  const TW = .11, TD = .08, TH = .016;
  const sliceOutline = (() => {
    const sh = new THREE.Shape(), w = TW / 2, d = TD / 2, c = .014;
    sh.moveTo(-w + c, -d); sh.lineTo(w - c, -d); sh.quadraticCurveTo(w, -d, w, -d + c); sh.lineTo(w, d - c);
    sh.quadraticCurveTo(w, d, w - c * 1.6, d + .004); sh.quadraticCurveTo(0, d + .008, -w + c * 1.6, d + .004);   // the domed top of the loaf
    sh.quadraticCurveTo(-w, d, -w, d - c); sh.lineTo(-w, -d + c); sh.quadraticCurveTo(-w, -d, -w + c, -d);
    return sh.getSpacedPoints(180).slice(0, -1);
  })();
  const inside = (poly, p) => {
    let k = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) k = !k;
    }
    return k;
  };
  // cut a round bite (centre c, radius rr) out of the outline
  const cutBite = (poly, c, rr) => {
    const ins = poly.map(p => p.distanceTo(c) < rr);
    if (!ins.some(Boolean) || ins.every(Boolean)) return poly;
    const s0 = ins.findIndex(v => !v);
    const P = [...poly.slice(s0), ...poly.slice(0, s0)], I = [...ins.slice(s0), ...ins.slice(0, s0)];
    const a = I.indexOf(true), b = I.lastIndexOf(true), n = P.length;
    const edge = (p, q) => { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; (p.clone().lerp(q, m).distanceTo(c) < rr) === (p.distanceTo(c) < rr) ? lo = m : hi = m; } return p.clone().lerp(q, (lo + hi) / 2); };
    const e0 = edge(P[a - 1], P[a]), e1 = edge(P[b], P[(b + 1) % n]);
    const a0 = Math.atan2(e0.y - c.y, e0.x - c.x), a1 = Math.atan2(e1.y - c.y, e1.x - c.x);
    let d = a1 - a0; while (d <= 0) d += Math.PI * 2;
    const mid = dd => new THREE.Vector2(c.x + Math.cos(a0 + dd / 2) * rr, c.y + Math.sin(a0 + dd / 2) * rr);
    if (!inside(poly, mid(d))) d -= Math.PI * 2;                        // go round the side inside the bread
    const arc = [];
    for (let i = 1; i < 14; i++) { const t = a0 + d * i / 14, wob = 1 + Math.sin(i * 2.3) * .06; arc.push(new THREE.Vector2(c.x + Math.cos(t) * rr * wob, c.y + Math.sin(t) * rr * wob)); }
    return [...P.slice(0, a), e0, ...arc, e1, ...P.slice(b + 1)];
  };
  // shape coords (x, y) are local (x, -z); the slice is extruded upward
  const slab = (poly, depth, y0) => {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly), { depth, bevelEnabled: false, curveSegments: 1 });
    g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return g;
  };
  const crustM = std('#a8692e', { roughness: .9 }), crumbM = std('#e2b878', { roughness: .95 }), tomatoM = std('#b8321f', { roughness: .45 });
  const toast = (name, x, zz, ry = 0) => {
    const g = new THREE.Group();
    const bread = new THREE.Mesh(undefined, [crumbM, crustM]);         // faces: toasted crumb on top/bottom, crust round the side
    const tom = new THREE.Mesh(undefined, tomatoM);
    g.add(bread, tom);
    const oil = [];
    for (let i = 0; i < 7; i++) { const dd = new THREE.Mesh(new THREE.SphereGeometry(.0035, 6, 4), std('#e8d44d', { roughness: .05 })); dd.position.set((r() - .5) * .085, TH / 2 + .0025, (r() - .5) * .055); g.add(dd); oil.push(dd); }
    let poly = sliceOutline.map(p => p.clone());
    const bites = [];
    const build = () => {
      bread.geometry?.dispose(); tom.geometry?.dispose();
      bread.geometry = slab(poly, TH, -TH / 2);
      // the tomato spread stops a few millimetres short of the crust
      const cx = poly.reduce((s, p) => s + p.x, 0) / poly.length, cy = poly.reduce((s, p) => s + p.y, 0) / poly.length;
      tom.geometry = slab(poly.map(p => new THREE.Vector2(cx + (p.x - cx) * .9, cy + (p.y - cy) * .88)), .0018, TH / 2);
      for (const dd of oil) dd.visible = inside(poly, new THREE.Vector2(dd.position.x, -dd.position.z)) && bites.every(b => b.distanceTo(new THREE.Vector2(dd.position.x, -dd.position.z)) > .024);
    };
    build();
    g.position.set(x, top + .028, zz); g.rotation.y = ry; shadows(g); scene.add(g);
    const ud = g.userData = { kind: 'flat', radius: .04, half: TW / 2, halfZ: TD / 2, biteAt: new THREE.Vector3(-TW / 2, 0, 0), bites: 0 };
    ud.save = () => {
      const was = { poly, bites: bites.slice(), n: ud.bites, at: ud.biteAt.clone() };
      return () => { poly = was.poly; bites.splice(0, bites.length, ...was.bites); ud.bites = was.n; ud.biteAt = was.at.clone(); build(); };
    };
    ud.bite = () => {
      const k = ud.bites++, rr = .026;
      const c = new THREE.Vector2(ud.biteAt.x - .003, -ud.biteAt.z + (k % 2 ? .012 : -.008));
      bites.push(c); poly = cutBite(poly, c, rr); build();
      // the next bite starts at the deepest point of this one
      ud.biteAt = new THREE.Vector3(c.x + rr * .85, 0, -(c.y * .4));
    };
    objects[name] = g; return g;
  };

  // who sits where (the scene places people by these spots; the learner sits at the near side)
  const seats = {
    you:   { at: [.77, 0, 0], yaw: -Math.PI / 2 },      // one side of the table each
    madre: { at: [0, 0, .67], yaw: Math.PI },           // level with the father, both within reach of the learner's place
    hijo:  { at: [-.68, 0, 0], yaw: Math.PI / 2 },
    padre: { at: [0, 0, -.67], yaw: 0 },
  };
  // where each person's palms lie when they aren't doing anything: flat on the table just in from the
  // edge. That strip (up to about 17 cm in, 20 cm either side) is kept clear of dishes.
  for (const s of Object.values(seats)) {
    const f = [Math.sin(s.yaw), Math.cos(s.yaw)], toEdge = Math.abs(f[0]) > .5 ? Math.abs(s.at[0]) - T.w / 2 : Math.abs(s.at[2]) - T.d / 2;
    const spot = side => new THREE.Vector3(s.at[0] + f[0] * (toEdge + .085) + f[1] * side * .125, top, s.at[2] + f[1] * (toEdge + .085) - f[0] * side * .125);
    s.rest = { L: spot(1), R: spot(-1) };
  }
  for (const [k, s] of Object.entries(seats)) chair(k, s.at[0] + Math.sin(s.yaw) * -.06, s.at[2] + Math.cos(s.yaw) * -.06, s.yaw);

  // places laid at each seat (plates a little in from the table edge, in front of each person;
  // things to pick up go on each person's right-hand side). Seats: see `seats` (the son's is opposite yours).
  const yourPlate = plate(.19, -.055); plate(0, .195); plate(-.18, 0);
  // the son, opposite you: a churro on his plate, a mug of hot chocolate and orange juice at his right
  churro('churro', -.18, top + .03, 0, -1.35);       // lying across, the end he bites to his left
  cup('chocolate', -.17, .2, '#4a2412', { mug: true });
  glass('zumo', -.33, .27, '#f39c12');
  // more churros on a plate to share, in front of the father
  plate(-.02, -.175);
  churro('churro2', -.02, top + .052, -.18, .1); churro(null, .01, top + .03, -.145, -.2); churro(null, -.06, top + .03, -.215, .5); churro(null, .03, top + .03, -.215, .9);
  // the mother: toast with tomato and olive oil (salt at hand); the father: coffee; the learner: juice
  toast('tostada', 0, .195, Math.PI / 2);      // the end she bites toward her; near enough to pick up without bending over the table
  // for the learner, if they ask: toast (Carmen hands it over), hot chocolate (Carmen), a coffee (Antonio)
  objects.platito = plate(.31, .35); objects.platito.scale.set(.75, 1, .75); objects.platito.userData = { kind: 'dish', radius: .086 };
  toast('tostada2', .31, .35, .15);
  cup('chocolate2', .17, .172, '#4a2412', { mug: true });
  cup('cafe2', -.39, -.3, '#2a160c');
  cup('cafe', -.225, -.2, '#2a160c', { ry: Math.PI * .75 });
  glass('zumo2', .32, -.24, '#f39c12');
  // salt and sugar; on the worktop, a basket of bread and a jug of juice
  const salt = new THREE.Group();
  const sg = new THREE.Mesh(new THREE.CylinderGeometry(.018, .02, .07, 12), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .5, roughness: .1 })); sg.position.y = .035; salt.add(sg);
  const sw = new THREE.Mesh(new THREE.CylinderGeometry(.016, .018, .045, 12), std('#ffffff', { roughness: .9 })); sw.position.y = .024; salt.add(sw);
  const sc = new THREE.Mesh(new THREE.SphereGeometry(.019, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), std('#c9ccd0', { metalness: .9, roughness: .3 })); sc.position.y = .07; salt.add(sc);
  salt.position.set(.09, top, .06); shadows(salt); scene.add(salt); objects.sal = salt;
  const sugar = new THREE.Mesh(new THREE.CylinderGeometry(.04, .035, .06, 20), std('#5a8ab0', { roughness: .3 })); sugar.position.set(0, top + .03, .02); shadows(sugar); scene.add(sugar); objects.azucar = sugar;
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(.13, .1, .07, 16, 1, true), std('#b98d55', { side: THREE.DoubleSide })); basket.position.set(-.8, .935, z + .3); shadows(basket); scene.add(basket);
  const loaf = new THREE.Mesh(new THREE.CapsuleGeometry(.03, .16, 6, 12), std('#d9a560')); loaf.rotation.z = Math.PI / 2; loaf.rotation.y = .4; loaf.position.set(-.8, .96, z + .3); shadows(loaf); scene.add(loaf); objects.pan = loaf;
  const jug = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .2, 20), new THREE.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: .3, roughness: .05 })); jug.position.set(-.42, 1.0, z + .3); scene.add(jug);
  const jj = new THREE.Mesh(new THREE.CylinderGeometry(.046, .056, .14, 20), std('#f39c12', { transparent: true, opacity: .9 })); jj.position.set(-.42, .97, z + .3); scene.add(jj);
  solids.push({ n: 'salt', o: salt, r: .02, y0: 0, y1: .085 }, { n: 'sugar', o: sugar, r: .04, y0: -.03, y1: .03 }, { n: 'basket', o: basket, r: .13, y0: -.035, y1: .035 }, { n: 'jug', o: jug, r: .06, y0: -.1, y1: .1 });
  objects.naranjas = bowl;

  // ---- steam over the coffee (only the coffee: the chocolate is for dipping): soft wisps that leave the cup, curl and thin out as they climb; carried
  // about, a cup leaves its steam behind it
  const wisp = canvasTex(128, 128, ctx => {
    for (let i = 0; i < 26; i++) { const u = i / 25, x = 64 + Math.sin(u * 5.2) * 17, y = 104 - u * 80, R = 18 + Math.sin(u * Math.PI) * 22, g = ctx.createRadialGradient(x, y, 0, x, y, R); g.addColorStop(0, 'rgba(255,255,255,.3)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); }
  });
  for (const [name, n, much] of [['cafe', 26, .36], ['cafe2', 26, .36]]) for (let i = 0; i < n; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: wisp, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    scene.add(sp); steam.push({ sp, src: objects[name], much, phase: i / n, drift: r() * 6.28, speed: .3 + r() * .1, turn: (r() - .5) * 1.2, flip: r() < .5 ? -1 : 1, from: null, last: 9 });
  }

  return {
    objects, solids,
    yourPlate,                                          // the learner's own empty plate: food handed over goes here
    table: { x0: T.x - T.w / 2, x1: T.x + T.w / 2, z0: T.z - T.d / 2, z1: T.z + T.d / 2, y: top },
    obstacles: [],
    ambience: 'home',
    seats, chairs,
    targets: {
      table: () => new THREE.Vector3(T.x, top, T.z),
      window: () => new THREE.Vector3(ROOM.x1, 1.5, 0),
    },
    update(time) {
      for (const s of steam) {
        const k = (time * s.speed + s.phase) % 1;
        if (!s.from || k < s.last) s.from = s.src.localToWorld(new THREE.Vector3(Math.cos(s.drift * 7 + time) * .018, (s.src.userData.height || .08) - .01, Math.sin(s.drift * 5 + time) * .018));
        s.last = k;
        const rise = .025 + k * .27, curl = Math.sin(k * 5 + time * .9 + s.drift) * .03 * k;
        s.sp.position.set(s.from.x + curl, s.from.y + rise, s.from.z + Math.cos(k * 4 + s.drift) * .015 * k);
        const w = .06 + k * .12; s.sp.scale.set(w * s.flip, w * 1.7, 1);
        s.sp.material.rotation = s.turn * k;
        s.sp.material.opacity = s.much * Math.min(1, k * 6) * (1 - k) ** 1.4;
      }
    },
  };
}
