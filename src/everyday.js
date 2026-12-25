// Everyday people: Microsoft Rocketbox avatars (MIT licence), realistic bodies in real clothes
// (jeans, jackets, shirts, skirts), with motion-captured idle, walk, talk and gesture clips.
// Head look, arm IK and procedural gestures come from Rigged (human.js); a motion-captured clip
// replaces the procedural version when the library has one (wave, nod, head shake, shrug).
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { Rigged } from './human.js';

const R = './assets/rocketbox/';
const fbx = new FBXLoader();
const cache = new Map();
const once = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const texLoader = new THREE.TextureLoader();
// A texture file that fails to load is taken off every material using it (an empty normal map
// shades a face black, an empty colour map paints it black).
const tex = (url, color = true) => once(url, () => {
  const t = texLoader.load(url, undefined, undefined, () => {
    console.warn('Missing texture', url);
    t.userData.missing = true;
    for (const [m, slot] of t.userData.users || []) { m[slot] = null; m.needsUpdate = true; }
  });
  t.userData.users = [];
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
});
const smooth = (dt, rate) => 1 - Math.exp(-dt * rate);
// Eases o[k] toward goal like a critically damped spring: it starts and stops gently (no kick on
// the first frame, as plain exponential easing has), never overshoots, and stays stable for long frames.
const springV = (x, goal, dt, w) => {
  const v = x.v ||= new THREE.Vector3();
  v.addScaledVector(_sv.copy(goal).sub(x), dt * w * w).divideScalar(1 + 2 * w * dt + w * w * dt * dt);
  x.addScaledVector(v, dt);
};
const _sv = new THREE.Vector3();
const spring = (o, k, goal, dt, w) => {
  const v = o[k + 'V'] || 0, x = o[k];
  const nv = (v + dt * w * w * (goal - x)) / (1 + 2 * w * dt + w * w * dt * dt);
  o[k + 'V'] = nv; o[k] = x + dt * nv;
  if (Math.abs(o[k] - goal) < 1e-4 && Math.abs(nv) < 1e-3) { o[k] = goal; o[k + 'V'] = 0; }
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Clip names in assets/anim/rocketbox.json, per body type (m_ / f_ prefix).
const CLIPS = { idle: 'idle_breathe_01', idle2: 'idle_breathe_02', walk: 'walk_neutral_01', run: 'run_neutral_01', talk: 'gestic_talk_neutral_01' };
const SIT_CLIPS = { idle: 'sit_table_idle_neutral_01', shrug: 'sit_table_gestic_shrug_01', think: 'sit_table_gestic_thoughtful' };
const GESTURE_CLIPS = { wave: 'wave_01', nod: 'gestic_listen_accept_01', shake: 'gestic_listen_deny_01', shrug: 'gestic_shrug_01' };

const clipsJSON = () => once('clips', () => fetch('./assets/anim/rocketbox.json').then(r => r.json()));
function makeClip(name, data) {
  const tracks = data.tracks.map(t => {
    const isQ = t.n.endsWith('.quaternion');
    const size = isQ ? 4 : 3;
    const times = t.v.length === size ? [0] : t.t;           // constant tracks keep one key
    return new (isQ ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(t.n, times, t.v);
  });
  // The stored rotations are rounded, so they aren't exactly unit length. Slightly too long, and three.js takes a small
  // turn for no turn at all and skips it: the head (and the cup at the lips) twitches for a frame.
  for (const t of tracks) if (t.getValueSize() === 4) for (let i = 0; i < t.values.length; i += 4) new THREE.Quaternion().fromArray(t.values, i).normalize().toArray(t.values, i);
  if (LOOPED.test(name)) for (const t of tracks) closeLoop(t, data.d);
  return new THREE.AnimationClip(name, data.d, tracks);
}
// The filmed walk doesn't end quite where it began, a small hiccup at every loop. The difference is
// spread over the last part of the clip, so its last frame is its first.
const LOOPED = /walk|run|idle|talk/;
function closeLoop(t, d) {
  const size = t.getValueSize(), n = t.times.length; if (n < 3) return;
  const v = t.values, from = Math.max(t.times[0], d - Math.min(.5, d * .45)), end = t.times[n - 1];
  const ease = x => { const k = clamp((x - from) / Math.max(1e-6, end - from), 0, 1); return k * k * (3 - 2 * k); };
  if (size === 4) {
    const diff = new THREE.Quaternion().fromArray(v, 0).multiply(new THREE.Quaternion().fromArray(v, (n - 1) * 4).invert());
    if (diff.w < 0) diff.set(-diff.x, -diff.y, -diff.z, -diff.w);
    for (let i = 1; i < n; i++) { const k = ease(t.times[i]); if (k) new THREE.Quaternion().slerp(diff, k).multiply(new THREE.Quaternion().fromArray(v, i * 4)).toArray(v, i * 4); }
  } else for (let c = 0; c < size; c++) {
    const diff = v[c] - v[(n - 1) * size + c];
    for (let i = 1; i < n; i++) v[i * size + c] += diff * ease(t.times[i]);
  }
  if (end < d - 1e-4) t.times[n - 1] = d;
}

export class Everyday extends Rigged {
  // Only the right arm of someone: the learner's own, seen from their eyes (scene field "you").
  static async arm(o) {
    const me = await Everyday.create({ ...o, name: 'you' });
    me.group.traverse(m => {
      if (!m.isMesh) return;
      if (!m.isSkinnedMesh) { m.visible = false; return; }
      const g = m.geometry = m.geometry.clone(), I = g.attributes.skinIndex, W = g.attributes.skinWeight, keep = [];
      const mine = i => { let k = 0; for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j; return /R_(UpperArm|Forearm|ForeArm|Hand|Finger)/.test(m.skeleton.bones[I.getComponent(i, k)].name); };
      const at = i => g.index ? g.index.getX(i) : i, n = g.index ? g.index.count : I.count;
      const groups = g.groups.length ? g.groups.slice() : [{ start: 0, count: n, materialIndex: 0 }]; g.clearGroups();
      for (const { start, count, materialIndex } of groups) {
        const from = keep.length;
        for (let i = start; i < Math.min(n, start + count); i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; if (t.every(mine)) keep.push(...t); }
        if (keep.length > from) g.addGroup(from, keep.length - from, materialIndex);
      }
      g.setIndex(keep); m.castShadow = false; m.frustumCulled = false; m.visible = keep.length > 0;
    });
    me.group.visible = false;
    return me;
  }
  static async create(o) {
    const [src, clips] = await Promise.all([once(o.avatar, () => fbx.loadAsync(`${R}${o.avatar}/${o.avatar}.fbx`)), clipsJSON()]);
    return new Everyday(o, src, clips);
  }

  constructor(o, src, clips) {
    super(new THREE.Group());
    this.name = o.name;
    this.voice = o.voice || {}; this.eleven = o.eleven;
    this.color = o.color || '#555';
    this.initRig();
    const sex = o.avatar.startsWith('Female') ? 'f' : 'm';

    const model = this.model = SkeletonUtils.clone(src);
    model.scale.setScalar(.01 * (o.height || 1));                 // centimetres -> metres
    this.group.add(model);
    model.traverse(n => {
      if (!n.isMesh) return;
      n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false;
      const mats = [].concat(n.material).map(m => this.material(m, o));
      n.material = mats.length === 1 ? mats[0] : mats;
    });

    // Logical bone names used by Rigged.
    const raw = {};
    model.traverse(n => { if (n.isBone) raw[n.name] = n; });
    const b = this.bones = {};
    const map = { Head: 'Bip01_Head', neck_01: 'Bip01_Neck', spine_03: 'Bip01_Spine2', pelvis: 'Bip01_Pelvis', spine_01: 'Bip01_Spine1', jaw: 'Bip01_MJaw',
      lidTop_l: 'Bip01_LEyeBlinkTop', lidTop_r: 'Bip01_REyeBlinkTop', lidBot_l: 'Bip01_LEyeBlinkBottom', lidBot_r: 'Bip01_REyeBlinkBottom' };
    for (const [s, S] of [['l', 'L'], ['r', 'R']]) Object.assign(map, {
      [`upperarm_${s}`]: `Bip01_${S}_UpperArm`, [`lowerarm_${s}`]: `Bip01_${S}_Forearm`, [`hand_${s}`]: `Bip01_${S}_Hand`,
      [`thigh_${s}`]: `Bip01_${S}_Thigh`, [`calf_${s}`]: `Bip01_${S}_Calf`, [`foot_${s}`]: `Bip01_${S}_Foot`,
      [`middle_${s}`]: `Bip01_${S}_Finger2`,
    });
    for (const [k, v] of Object.entries(map)) b[k] = raw[v];

    // animation (set up first so the bind pose is replaced by a standing pose before we measure)
    this.mixer = new THREE.AnimationMixer(model);
    // The clips were captured on adult bodies: a shorter body (a teenager) would float with its
    // hips at adult height, so the root's height is scaled by how much lower this body's hips are.
    const idleRoot = clips[`${sex}_${CLIPS.idle}`]?.tracks.find(t => t.n === 'Bip01.position');
    const bindY = raw.Bip01?.position.y || 0;
    this.rootScale = idleRoot && bindY && bindY / idleRoot.v[1] < .93 ? bindY / idleRoot.v[1] : 1;
    const clip = name => {
      const d = clips[`${sex}_${name}`]; if (!d) return null;
      if (this.rootScale === 1 || name.startsWith('sit_')) return makeClip(name, d);   // seated: the chair sets the height
      const rs = this.rootScale;
      return makeClip(name, { ...d, tracks: d.tracks.map(t => t.n === 'Bip01.position' ? { ...t, v: t.v.map(x => x * rs) } : t) });
    };
    // Hips and legs are always driven by standing, walking or running; a gesture (wave, nod...) only moves the
    // upper body. Otherwise someone who sets off while waving would glide along on the wave's still legs.
    const LEGS = /^Bip01\.|Pelvis|Spine\.|Thigh|Calf|Foot|Toe/;      // (the thighs hang from the lowest spine bone)
    const part = (c, legs) => new THREE.AnimationClip(c.name + (legs ? '_legs' : ''), c.duration, c.tracks.filter(t => LEGS.test(t.name) === legs));
    this.actions = {}; this.legActions = {};
    for (const [k, n] of Object.entries(CLIPS)) {
      const c = clip(n); if (!c) continue;
      const at = Math.random() * c.duration;
      for (const [set, legs] of [[this.actions, false], [this.legActions, true]]) {
        const a = this.mixer.clipAction(part(c, legs));
        a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); a.time = at;
        set[k] = a;
      }
    }
    this.gestureActions = {};
    for (const [k, n] of Object.entries(GESTURE_CLIPS)) {
      const c = clip(n); if (!c) continue;
      const a = this.mixer.clipAction(part(c, false));
      a.setLoop(THREE.LoopOnce); a.clampWhenFinished = false;
      this.gestureActions[k] = a;
    }

    // Crouching (down, stay, up) from the library's motion capture, where this body type has it.
    this.crouchActs = {};
    for (const k of ['in', 'idle', 'out']) {
      const c = clip(`crouch_${k}`); if (!c) continue;
      const a = this.mixer.clipAction(c);
      if (k !== 'idle') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
      this.crouchActs[k] = a;
    }
    this.crouchW = 0; this.crouchGoal = 0; this.cr = null;
    // Sitting at a table (motion-captured): a seated idle, and seated versions of shrug and "hmm".
    this.sitActs = {};
    for (const [k, n] of Object.entries(SIT_CLIPS)) {
      const c = clip(n); if (!c) continue;
      const a = this.mixer.clipAction(c);
      if (k === 'idle') { a.play(); a.setEffectiveWeight(0); }
      this.sitActs[k] = a;
    }
    this.seated = false; this.seatW = 0;
    // Facial expressions from the head's blend shapes (smile, cheeks, eye squint), where the model has them.
    this.faceMeshes = [];
    model.traverse(n => { if (n.isMesh && n.morphTargetDictionary && n.morphTargetInfluences) this.faceMeshes.push(n); });
    this.smileW = 0; this.laughW = 0; this.worryW = 0; this.smileGoal = 0; this.smileUntil = 0; this.laughUntil = 0; this.worryUntil = 0; this.smileBase = .12;

    // Bind-pose measurements (T-pose): bone axes, head forward, arm lengths, height.
    model.updateMatrixWorld(true);
    // Hands: the anchor is the middle of the grip (just off the palm, where an apple sits),
    // fingers are listed per side so they can be curled into poses.
    this.fingers = { L: [], R: [] };
    this.handBindQ = {};
    for (const side of ['L', 'R']) {
      const s = side.toLowerCase();
      const hand = b[`hand_${s}`];
      this.handBindQ[side] = hand.quaternion.clone();
      const anchor = new THREE.Object3D();
      anchor.position.copy(b[`middle_${s}`].position).multiplyScalar(.68).add(PALM.clone().multiplyScalar(GRIP_OUT));
      hand.add(anchor);
      this[`hand${side}`] = anchor;
      for (let f = 0; f < 5; f++) for (let j = 0; j < 3; j++) {
        const bone = raw[`Bip01_${side}_Finger${f}${j ? j : ''}`];
        if (bone) this.fingers[side].push({ bone, f, j, q: bone.quaternion.clone() });
      }
    }
    this.fingerW = { L: 0, R: 0 }; this.fingerCur = { L: 'relaxed', R: 'relaxed' };
    this.wristW = { L: 0, R: 0 };
    this.gripQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() };   // each hand's solved world rotation, last frame
    this.gripAxis = { L: null, R: null }; this.axisW = { L: 0, R: 0 }; this.axisCur = {}; this.palmDir = {}; this.roll = {};   // gripAxis: a held glass's axis (world), thumb side up
    this.palm = { L: null, R: null };     // functions giving the wanted palm direction (world)
    const axis = child => child.position.clone().normalize();
    this.ax = {};
    for (const s of ['l', 'r']) Object.assign(this.ax, {
      [`upperarm_${s}`]: axis(b[`lowerarm_${s}`]), [`lowerarm_${s}`]: axis(b[`hand_${s}`]),
      [`thigh_${s}`]: axis(b[`calf_${s}`]), [`calf_${s}`]: axis(b[`foot_${s}`]),
    });
    const fwdLocal = bone => { const q = bone.getWorldQuaternion(new THREE.Quaternion()).invert(); return new THREE.Vector3(0, 0, 1).applyQuaternion(q); };
    this.headFwd = fwdLocal(b.Head); this.neckFwd = fwdLocal(b.neck_01);
    const wp = bone => bone.getWorldPosition(new THREE.Vector3());
    this.len = { a: wp(b.upperarm_r).distanceTo(wp(b.lowerarm_r)), b: wp(b.lowerarm_r).distanceTo(wp(b.hand_r)) };
    const box = new THREE.Box3().setFromObject(model);
    model.position.y = this.baseY = -box.min.y;
    this.leg = { a: wp(b.thigh_l).distanceTo(wp(b.calf_l)), b: wp(b.calf_l).distanceTo(wp(b.foot_l)) };
    this.H = wp(b.Head).y - box.min.y + .12;
    this.eyeHeight = wp(b.Head).y - box.min.y + .09;

    // the mouth and the front of the lips, in head-bone space, so they follow the head when it tilts
    const head = b.Head, hw = wp(head);
    this.mouthLocal = head.worldToLocal(hw.clone().add(new THREE.Vector3(0, .02, .09)));
    this.lipsLocal = head.worldToLocal(hw.clone().add(new THREE.Vector3(0, .02, .114)));

    this.rest = {};
    for (const k of ['jaw', 'lidTop_l', 'lidTop_r', 'lidBot_l', 'lidBot_r']) if (b[k]) this.rest[k] = { q: b[k].quaternion.clone(), p: b[k].position.clone() };

    this.weights = { idle: 1, walk: 0, run: 0, talk: 0 };
    this.idleKey = Math.random() < .5 ? 'idle' : 'idle2';
    this.clipG = null;                 // the gesture clip playing now
    this.gW = 0; this.gFading = [];
    this.blinkAt = 1 + Math.random() * 3; this.blink = 0;
    this.jawOpen = 0;
    this.mixer.update(0);
    this.group.updateMatrixWorld(true);
    this.standFeet = this.feetNow();      // (the body still stands at the origin, facing +z)
  }

  material(m, o) {
    const n = m.name;                         // e.g. m009_body, m009_head, m009_opacity
    const dir = `${R}${o.avatar}/${n}`;
    const hair = /opacity/.test(n);
    const mat = new THREE.MeshStandardMaterial({
      name: n,
      map: tex(hair ? `${dir}_color.png` : `${dir}_color.jpg`),
      normalMap: hair ? null : tex(`${dir}_normal.jpg`, false),
      roughness: /head/.test(n) ? .6 : .82,
      metalness: 0,
    });
    if (hair) Object.assign(mat, { alphaTest: .4, side: THREE.DoubleSide });
    for (const slot of ['map', 'normalMap']) {
      const t = mat[slot]; if (!t) continue;
      if (t.userData.missing) mat[slot] = null; else t.userData.users.push([mat, slot]);
    }
    return mat;
  }

  // sit down on / get up from a chair: the body moves to the seat spot over the transition
  // rest: { L, R } points on the table where the palms lie when the hands have nothing to do
  sit(on = true, rest = null) {
    this.seated = on;
    this.restHands = on && rest ? Object.fromEntries(['L', 'R'].map(side => [side, () => this.palmOn(side, rest[side])])) : null;
  }
  // The arm aims the hand anchor, which is well below a palm-down hand: where to aim so the palm itself lies on a spot.
  palmOn(side, spot) {
    const hand = this.bones[`hand_${side.toLowerCase()}`], cm = hand.getWorldScale(new THREE.Vector3()).x;
    return spot.clone().add(new THREE.Vector3(0, REST_H * cm, 0)).add(new THREE.Vector3(0, this[`hand${side}`].position.y * cm, 0).applyQuaternion(this.gripQ[side]));
  }

  // Where a phone lies in the right hand: its middle, how it is turned, and which way the screen looks.
  phoneSpot() {
    const h = this.bones.hand_r;
    return { p: h.localToWorld(PHONE_GRIP.clone()), q: h.getWorldQuaternion(new THREE.Quaternion()).multiply(PHONE_TURN) };
  }
  phoneAtEar(o) {
    if (this.earSpot) return this.earSpot;
    const V = THREE.Vector3, H = this.bones.Head, inv = H.getWorldQuaternion(new THREE.Quaternion()).invert(), g = this.group.quaternion;
    // the head's own directions: face forward, and up
    const f = this.headFwd.clone().applyQuaternion(H.getWorldQuaternion(new THREE.Quaternion())).normalize(), up = new V(0, 1, 0).addScaledVector(f, -f.y).normalize(), out = f.clone().cross(up).normalize();
    const c = H.getWorldPosition(new V()), P = this.skin('head').map(p => p.sub(c)).map(p => new V(p.dot(out), p.dot(up), p.dot(f)));      // x out to the right, y up, z forward
    const mouth = this.mouthWorld().sub(c), my = mouth.dot(up), ears = P.filter(p => p.y > my - .01 && p.y < my + .075 && p.z > -.06 && p.z < .05).sort((a, b) => b.x - a.x).slice(0, 12);
    const ear = ears.reduce((s, p) => s.add(p), new V()).divideScalar(ears.length);
    // from the ear down toward the corner of the mouth, turned in until the cheek touches
    let best = null;
    for (let tilt = 0; tilt < .6; tilt += .02) {
      const down = new V(0, (my - .035) - ear.y, .055 - ear.z).normalize(), long = down.clone().multiplyScalar(Math.cos(tilt)).add(new V(-Math.sin(tilt), 0, 0)), wide = down.clone().cross(new V(1, 0, 0)).normalize(), n = wide.clone().cross(long).normalize(); if (n.x < 0) n.negate();
      const mid = ear.clone().addScaledVector(long, .056), over = (a, b) => Math.max(-1, ...P.filter(p => { const d = p.clone().sub(mid), l = d.dot(long); return Math.abs(d.dot(wide)) < .037 && l > a && l < b; }).map(p => p.clone().sub(mid).dot(n)));
      const top = over(-.075, -.03), low = over(-.03, .075), push = Math.max(top, low) + .0055;
      best = { long, n, mid: mid.addScaledVector(n, push) };
      if (low >= top - .001) break;
    }
    const W = v => out.clone().multiplyScalar(v.x).addScaledVector(up, v.y).addScaledVector(f, v.z), y = W(best.n).negate(), z = W(best.long), x = y.clone().cross(z).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    return this.earSpot = { p: H.worldToLocal(c.clone().add(W(best.mid))), q: inv.clone().multiply(q), n: W(best.n).applyQuaternion(inv) };
  }
  // The same for a pointing finger: where to aim so the tip of the index touches a spot.
  fingerOn(spot, side = 'R') { return spot.clone().add(this.tipOff?.[side] || new THREE.Vector3()); }      // (measured at the end of the last frame, when the hand has its shape)
  fingerTip(side = 'R') {
    const V = THREE.Vector3, at = j => this.fingers[side].find(x => x.f === 1 && x.j === j).bone.getWorldPosition(new V()), t = at(2);
    return t.clone().add(t.clone().sub(at(1)).setLength(.024));
  }

  // A smile for a while (amount 0..1), or a laugh: a broad smile, squinting eyes, the jaw bouncing.
  // Smiles are kept gentle (a big toothy smile looks wrong on these faces): amount is capped.
  smile(amount = .8, seconds = 2.5) { amount = Math.min(amount, 1) * SMILE_MAX; this.smileGoal = Math.max(amount, this.smileUntil > this.clock ? this.smileGoal : 0); this.smileUntil = (this.clock || 0) + seconds; }
  laugh(seconds = 1.6) { this.smile(1, seconds + 1.5); }
  // Worried: inner brows up, mouth a little tight, no smile.
  worry(seconds = 2.5) { this.worryUntil = (this.clock || 0) + seconds; this.smileUntil = 0; }
  // Something in the mouth hurts (a burnt tongue) or tastes bad: the back and head jerk away from it at once, the
  // eyes screw up, the head shakes, and it all wears off over a few seconds. much: 1 = a real burn, .4 = too salty.
  start(much = 1, seconds = 3.4) { this.jolt = { t: 0, much, d: seconds, back: 0, side: 0, head: { yaw: 0, pitch: 0 } }; this.worry(seconds); }
  updateJolt(dt) {
    const j = this.jolt; if (!j) return;
    j.t += dt; const t = j.t, u = x => x * x * (3 - 2 * x), ramp = (a, b) => u(clamp((t - a) / (b - a), 0, 1)), end = 1 - ramp(j.d - 1.1, j.d);
    const hit = ramp(0, .26), fold = ramp(.75, 1.4);                   // thrown back, then bent over it a little
    j.back = j.much * end * hit * (-.24 + .34 * fold);
    j.side = j.much * end * hit * .05;
    j.head.pitch = j.much * end * hit * (-.26 + .4 * fold);
    j.head.yaw = j.much * end * (.16 * hit + .13 * ramp(.5, .8) * Math.sin(t * 10));
    this.wince = j.much > .7 ? end * ramp(.06, .22) * (1 - .45 * ramp(1.3, 1.9)) : j.much * 1.3 * ramp(.06, .25) * (1 - ramp(.9, 1.4));
    if (t >= j.d) { this.jolt = null; this.wince = 0; }
  }
  // A wristwatch (strap and face) on the back of a wrist.
  addWatch(side = 'L') {
    const hand = this.bones[`hand_${side.toLowerCase()}`]; if (!hand || this.watch) return;
    const w = new THREE.Group();
    const strap = new THREE.Mesh(new THREE.TorusGeometry(3.5, .6, 6, 18), new THREE.MeshStandardMaterial({ color: '#2a2018', roughness: .7 }));
    strap.rotation.y = Math.PI / 2; strap.scale.set(1, 1, .8); w.add(strap);
    const face = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, .8, 20), new THREE.MeshStandardMaterial({ color: '#d8d2c4', metalness: .6, roughness: .3 }));
    face.position.set(0, -3.5, 0); w.add(face);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, .85, 20), new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: .2 }));
    glass.position.set(0, -3.55, 0); w.add(glass);
    w.position.set(-1.2, 0, 0);                     // at the wrist, over the cuff, on the forearm (hand-local cm; +y is the palm side)
    hand.add(w); this.watch = w;
  }

  gesture(name, seconds = 1.6) {
    if (name === 'laugh') this.laugh(Math.max(1.4, seconds));
    else if (['wave', 'thumbsUp', 'welcome', 'beckon', 'nod'].includes(name)) this.smile(name === 'nod' ? .5 : .8, seconds + 1.2);
    // seated: only seated clips (a standing clip would stand the legs up); the rest is procedural
    // (at a table the filmed seated gestures, made without one, would swing the hands up through it)
    let a = this.seated ? (this.restHands ? null : this.sitActs[name]) : this.gestureActions[name];
    if (this.seated && !a) return super.gesture(name, seconds);
    if (!a || (this.holding && name === 'wave')) return super.gesture(name, seconds);
    if (name === 'nod' || name === 'shake') super.gesture(name, Math.min(seconds, 1.2));   // the captured nod is subtle: add a clear one
    // asked for the same gesture again while it still shows (a second wave): play a twin of the clip, so
    // the first fades out under it. Restarting the one that shows would drop the arm to rest in one frame.
    const shows = x => (this.clipG?.a === x ? this.clipG.w : this.gFading?.find(f => f.a === x)?.cur) || 0;
    if (shows(a) > 0) {
      const twin = (this.gestureTwins ||= new Map()).get(a) || this.mixer.clipAction(a.getClip().clone());
      this.gestureTwins.set(a, twin);
      if (shows(twin) < shows(a)) a = twin;
    }
    return new Promise(resolve => {
      const d = a.getClip().duration;
      // the one playing now (if any) fades out on its own instead of vanishing
      if (this.clipG) { this.clipG.resolve(); if (this.clipG.a !== a) this.gFading.push({ a: this.clipG.a, w: this.clipG.a.getEffectiveWeight() }); }
      this.gFading = this.gFading.filter(f => f.a !== a);
      a.reset(); a.timeScale = clamp(d / Math.max(seconds, .8), .9, 1.5); a.setEffectiveWeight(0); a.play();
      this.clipG = { a, t: 0, d: d / a.timeScale, resolve, w: 0 };
    });
  }

  get canCrouch() { return !!(this.crouchActs.in && this.crouchActs.idle && this.crouchActs.out); }
  // Crouch down (true) or stand back up (false); resolves when the movement is done.
  crouch(down, speed = 1.25) {
    if (!this.canCrouch) return Promise.resolve();
    const A = this.crouchActs;
    return new Promise(resolve => {
      this.cr?.resolve();
      // whatever crouch clip plays now blends into the next one rather than cutting
      if (this.cr && this.cr.phase !== 'done') this.crPrev = { a: this.cr.a, k: 1 };
      for (const a of Object.values(A)) if (a !== this.crPrev?.a) a.stop();
      const a = down ? A.in : A.out;
      a.reset(); a.timeScale = speed; a.setEffectiveWeight(1); a.play();
      this.crouchGoal = 1;
      this.cr = { a, phase: down ? 'in' : 'out', t: 0, d: a.getClip().duration / speed, resolve };
    });
  }
  updateCrouch(dt) {
    const c = this.cr;
    if (c) {
      c.t += dt;
      if (c.t >= c.d && c.phase !== 'idle') {
        c.resolve();
        if (c.phase === 'in') {               // stay down: loop the crouched idle
          this.crPrev = { a: c.a, k: 1 };                  // the end of "going down" blends into the crouched idle
          const idle = this.crouchActs.idle; idle.reset(); idle.play();
          this.cr = { a: idle, phase: 'idle', t: 0, d: Infinity, resolve: () => {} };
        } else { this.crouchGoal = 0; this.cr = { ...c, phase: 'done', resolve: () => {} }; }
      }
    }
    spring(this, 'crouchW', this.crouchGoal, dt, 12);
    let f = 0;
    if (this.crPrev) {
      const p = this.crPrev; p.k = Math.max(0, p.k - dt / .5); f = p.k * p.k * (3 - 2 * p.k);
      p.a.setEffectiveWeight(this.crouchW * f);
      if (p.k === 0) { if (p.a !== this.cr?.a) p.a.stop(); this.crPrev = null; }
    }
    if (this.cr) this.cr.a.setEffectiveWeight(this.crouchW * (1 - f));
    if (this.crouchW < .01 && this.cr?.phase === 'done') { this.cr.a.stop(); this.cr = null; }
  }

  updateBody(dt) {
    const walking = this.speed > .08;
    if (this.canCrouch) this.updateCrouch(dt);
    // gesture clips: each fades in, and out over its last half second; one that is cut short by
    // the next keeps fading underneath it. The base animation gets whatever weight they leave.
    this.gFading ||= [];
    let gSum = 0;
    if (this.clipG) {
      const g = this.clipG; g.t += dt;
      const ss = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
      g.w = ss(g.t / .45) * ss((g.d - g.t) / .5);          // eases in, and out to exactly 0 at the end
      g.a.setEffectiveWeight(g.w); gSum += g.w;
      if (g.t >= g.d) { g.a.stop(); g.resolve(); this.clipG = null; }
    }
    for (const f of this.gFading) { f.k = Math.max(0, (f.k ?? 1) - dt / .4); f.cur = f.w * f.k * f.k * (3 - 2 * f.k); f.a.setEffectiveWeight(f.cur); gSum += f.cur; if (f.k === 0) f.a.stop(); }
    this.gFading = this.gFading.filter(f => f.k > 0);
    this.gW = Math.min(1, gSum);

    const running = walking && this.speed > 2.1 && !!this.actions.run;      // a real run (where the body type has the clip)
    const stride = clamp(this.speed / .7, 0, 1);      // slowing to a stop, the steps shrink into standing
    const goal = { idle: walking ? 1 - (running ? 1 : stride) : (this.talking ? .1 : 1), walk: walking && !running ? stride : 0, run: running ? 1 : 0, talk: !walking && this.talking ? .9 : 0 };
    for (const k in goal) spring(this.weights, k, goal[k], dt, 7);
    if (this.rise) { const k = clamp((this.rise.k - .2) / .8, 0, 1); this.seatW = 1 - k * k * (3 - 2 * k); this.seatWV = 0; }
    else spring(this, 'seatW', this.seated && this.sitActs.idle ? 1 : 0, dt, 6);
    const stand = (1 - (this.crouchW || 0)) * (1 - this.seatW), rest = (1 - this.gW * .97) * stand;
    this.sitActs.idle?.setEffectiveWeight(this.seatW * (1 - this.gW * .97));
    const set = (k, w) => { this.actions[k]?.setEffectiveWeight(w * rest); this.legActions[k]?.setEffectiveWeight(w * stand); };
    set('idle', this.idleKey === 'idle' ? this.weights.idle : 0);
    set('idle2', this.idleKey === 'idle2' ? this.weights.idle : 0);
    set('walk', this.weights.walk);
    set('run', this.weights.run);
    set('talk', this.weights.talk);
    // walkBack: stepping backwards (still facing the same way) plays the walk in reverse
    for (const A of [this.actions, this.legActions]) {
      if (A.walk) A.walk.timeScale = (walking ? clamp(this.speed / 1.3, .6, 1.8) : 1) * (this.walkBack ? -1 : 1);
      if (A.run) A.run.timeScale = clamp(this.speed / 2.8, .8, 1.5);
    }
    // Every frame we bend bones on top of the animation (head look, arm reach, wrists, fingers,
    // lean, stance). The mixer only rewrites a bone when its animated value changed since last
    // frame, and these clips are 15 fps: on the frames in between our previous bend would stay on
    // the bone and stack, then snap back when the clip moves on: a twitch. So every bone goes back
    // to its pure animated pose before the mixer runs.
    if (!this.allBones) { this.allBones = []; this.model.traverse(o => { if (o.isBone) this.allBones.push(o); }); }
    if (this.animPose) for (let i = 0; i < this.allBones.length; i++) {
      const o = this.allBones[i], p = this.animPose[i];
      o.quaternion.copy(p.q); o.position.copy(p.p);
    }
    this.mixer.update(dt);
    if (!this.animPose) this.animPose = this.allBones.map(() => ({ q: new THREE.Quaternion(), p: new THREE.Vector3() }));
    for (let i = 0; i < this.allBones.length; i++) { const o = this.allBones[i], p = this.animPose[i]; p.q.copy(o.quaternion); p.p.copy(o.position); }
    // lean: the upper body tips forward (lean) and to its own left (leanSide, negative = right)
    // from the lower back: hugs, la bise
    // sitting back too far to reach the table with resting hands: sit in until the arms are comfortably bent
    if (this.seated && this.restHands && this.gripOff) {
      const sh = this.shoulderWorld('R'), palm = this.restHands.R(), far = Math.hypot(sh.x - palm.x, sh.y - palm.y, sh.z - palm.z);
      this.seatLean = clamp((this.seatLean || 0) + clamp((far - (this.len.a + this.len.b) * .97) * 4, -.3, .3) * dt * (this.lean ? 0 : 1), 0, .2);
    }
    // reaching for something, or carrying it, beyond arm's length: lean after it, forward and to that side
    this.reachF ||= 0; this.reachS ||= 0;
    // (not while eating: the food follows the face, so leaning after it would bend them ever further over)
    if (this.seated && this.ik.R && this.len && !this.eating) {
      const g = this.group, T = g.worldToLocal(this.ik.R.fn()), sh = g.worldToLocal(this.shoulderWorld('R')), D = T.sub(sh), L = (this.len.a + this.len.b) * .97;
      const over = clamp((D.length() - L) * 10, -.5, 1.2) * dt, h = Math.hypot(D.x, D.z) || 1;
      this.reachF = clamp(this.reachF + over * Math.max(0, D.z / h), 0, .35);
      this.reachS = clamp(this.reachS + (over > 0 ? over * D.x / h : -Math.sign(this.reachS) * Math.min(Math.abs(this.reachS), -over)), -.12, .12);
    } else { const k = Math.exp(-dt * 5); this.reachF *= k; this.reachS *= k; }
    // Sitting, a back never tips more than about 14 degrees past upright, however far the reach. (Some of the
    // filmed sitting poses lean back in the chair, so what counts is the back's real angle, not what is added.)
    let most = 9, up = 0;
    if (this.seated && !this.rise && this.bones.neck_01) {
      const g = this.group, n = g.worldToLocal(this.bones.neck_01.getWorldPosition(new THREE.Vector3())).sub(g.worldToLocal(this.bones.pelvis.getWorldPosition(new THREE.Vector3())));
      const tilt = Math.atan2(n.z, n.y);
      most = clamp((.25 - tilt) / .7, 0, .8);           // (bent at the waist, only about .7 of it shows in the whole back)
      if (this.ik.R && this.lean > .03) up = clamp(-tilt / .7, 0, .35);
    }
    // someone sitting back in the chair sits up before they reach for something
    this.leanCur ||= 0; spring(this, 'leanCur', Math.min(Math.max((this.lean || 0) + up + (this.rise ? .5 * Math.sin(Math.PI * clamp(this.rise.k / .85, 0, 1)) : 0), this.seated ? this.seatLean || 0 : 0) + this.reachF, most), dt, 6);
    this.leanSideCur ||= 0; spring(this, 'leanSideCur', (this.leanSide || 0) + this.reachS, dt, 6);
    this.turnCur ||= 0; spring(this, 'turnCur', this.waist || 0, dt, 5);             // turned at the waist, + to their own left
    this.updateJolt(dt); const back = this.jolt?.back || 0, aside = this.jolt?.side || 0;
    if ((back || aside || Math.abs(this.leanCur) > .002 || Math.abs(this.leanSideCur) > .002 || Math.abs(this.turnCur) > .002) && this.bones.spine_01) {
      const sp = this.bones.spine_01;
      (this.leanBaseQ ||= new THREE.Quaternion()).copy(sp.quaternion);
      this.model.updateMatrixWorld(true);
      sp.parent.getWorldQuaternion(_qa);
      _qb.setFromAxisAngle(_a.set(1, 0, 0).applyQuaternion(this.group.quaternion), this.leanCur + back);
      _qb.premultiply(_qc.setFromAxisAngle(_a.set(0, 0, 1).applyQuaternion(this.group.quaternion), -this.leanSideCur - aside));
      _qb.multiply(_qc.setFromAxisAngle(_a.set(0, 1, 0), this.turnCur));
      sp.quaternion.premultiply(_qc.copy(_qa).invert().multiply(_qb).multiply(_qa));
    }
    if (this.model.position.y !== this.baseY) this.model.position.y = this.baseY;
    this.model.updateMatrixWorld(true);
    if (this.steps || this.rise) this.updateLegs();
  }

  // ---- feet on the ground
  // A step or two to a place close by (into a hug, back again, along a table): each foot is lifted, moved and
  // put down in turn, and stays where it is while the other one moves. The director moves the body and sets
  // steps.k (0..1). A little further than this and people walk (walkTo).
  startSteps(from, to) {
    const move = to.clone().sub(from).setY(0), dist = move.length(), yaw = this.group.rotation.y;
    const side = move.x * Math.cos(yaw) - move.z * Math.sin(yaw);        // how much of it is toward their own left
    const across = Math.abs(side) > .7 * dist, lead = across ? (side > 0 ? 'l' : 'r') : (this.lastLead = this.lastLead === 'r' ? 'l' : 'r'), other = lead === 'l' ? 'r' : 'l';
    const pairs = Math.max(1, Math.ceil(dist / (across ? .42 : .75) - .05)), moves = [];
    // sideways: step, together, step, together. Forward or back: one foot past the other, the last one closes up
    if (across || pairs === 1) for (let i = 1; i <= pairs; i++) moves.push([lead, i / pairs], [other, i / pairs]);
    else { const n = pairs * 2 - 1; for (let i = 0; i < n; i++) moves.push([i % 2 ? other : lead, (i + 1) / n]); moves.push([n % 2 ? other : lead, 1]); }
    this.steps = { from: from.clone(), to: to.clone(), yaw, k: 0, moves, lift: Math.min(.07, .03 + dist * .06) };
    return moves.length;
  }
  footAt(s, k) {                                                          // where along the way a foot is, and how high
    const { moves, lift } = this.steps, n = moves.length; let at = 0, up = 0;
    moves.forEach(([foot, to], i) => {
      if (foot !== s) return;
      const u = clamp((k * n - i) / .92, 0, 1), e = u * u * (3 - 2 * u);
      if (u > 0) { up = Math.sin(Math.PI * u) * lift; at += (to - at) * e; }
    });
    return { at, up };
  }
  updateLegs() {
    const g = this.group, st = this.steps, ri = this.rise, V = THREE.Vector3, Q = THREE.Quaternion, ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
    const k = (st || ri).k, soft = ease(Math.min(k, 1 - k) / .15), goal = {};
    for (const s of ['l', 'r']) {
      const foot = this.bones[`foot_${s}`], p = g.worldToLocal(foot.getWorldPosition(new V())), q = g.getWorldQuaternion(new Q()).invert().multiply(foot.getWorldQuaternion(new Q()));
      if (st) {
        const f = this.footAt(s, k), y1 = this.targetYaw ?? st.yaw, dy = Math.atan2(Math.sin(y1 - st.yaw), Math.cos(y1 - st.yaw)), up = new V(0, 1, 0);
        const a = p.clone().applyAxisAngle(up, st.yaw).add(st.from), b = p.clone().applyAxisAngle(up, st.yaw + dy).add(st.to);
        goal[s] = { p: a.lerp(b, f.at).add(new V(0, f.up, 0)), q: new Q().setFromAxisAngle(up, st.yaw + dy * f.at).multiply(q), w: 1 };
      } else {
        // getting up (rise.k 0 -> 1) or sitting down (1 -> 0): the feet come in under the knees, one after the other, then stay
        const u = ease((k - (s === 'l' ? .02 : .14)) / .26), A = ri.sit[s], B = ri.stand[s];
        goal[s] = { p: A.p.clone().lerp(B.p, u).add(new V(0, Math.sin(Math.PI * u) * .04, 0)), q: A.q.clone().slerp(B.q, u), w: ease(Math.min(k / .06, (1 - k) / .14)) };
      }
    }
    // hips low enough for both feet to reach the ground
    let need = 0;
    for (const s of ['l', 'r']) {
      const h = this.bones[`thigh_${s}`].getWorldPosition(new V()), T = goal[s].p, far = Math.hypot(h.x - T.x, h.z - T.z), L = (this.leg.a + this.leg.b) * .985;
      need = Math.max(need, h.y - T.y - Math.sqrt(Math.max(.01, L * L - far * far)));
    }
    this.model.position.y = this.baseY - need * soft;
    this.model.updateMatrixWorld(true);
    for (const s of ['l', 'r']) this.solveLeg(s, goal[s], soft);
  }
  solveLeg(s, { p: T, q, w }, soft) {
    const V = THREE.Vector3, b = this.bones, th = b[`thigh_${s}`], ca = b[`calf_${s}`], ft = b[`foot_${s}`], { a, b: l } = this.leg;
    const H = th.getWorldPosition(new V()), K = ca.getWorldPosition(new V()), to = T.clone().sub(H), d = clamp(to.length(), Math.abs(a - l) + .01, (a + l) * .999), dir = to.normalize();
    // the knee keeps bending the way it does in the animation, and always forward
    const n = K.sub(H); n.addScaledVector(dir, -n.dot(dir)).addScaledVector(new V(0, 0, 1).applyQuaternion(this.group.quaternion), .05 * soft + .004); n.addScaledVector(dir, -n.dot(dir)).normalize();
    const cos = clamp((a * a + d * d - l * l) / (2 * a * d), -1, 1), knee = H.clone().addScaledVector(dir, a * cos).addScaledVector(n, a * Math.sqrt(1 - cos * cos));
    this.aim(th, this.ax[`thigh_${s}`], knee.clone().sub(H), w);
    this.aim(ca, this.ax[`calf_${s}`], H.clone().addScaledVector(dir, d).sub(ca.getWorldPosition(new V())), w);
    const local = ca.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q);
    ft.quaternion.slerp(local, w); ft.updateMatrixWorld(true);
  }
  // Where the feet are now, in the world.
  feetNow() { return Object.fromEntries(['l', 'r'].map(s => [s, { p: this.bones[`foot_${s}`].getWorldPosition(new THREE.Vector3()), q: this.bones[`foot_${s}`].getWorldQuaternion(new THREE.Quaternion()) }])); }
  // ... and where they would be standing at `at`, facing yaw.
  feetStanding(at, yaw) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    return Object.fromEntries(['l', 'r'].map(s => [s, { p: this.standFeet[s].p.clone().applyQuaternion(q).add(at), q: q.clone().multiply(this.standFeet[s].q) }]));
  }

  // Wrist and fingers. The wrist turns the palm toward this.palm[side]() (most of the roll goes
  // into the forearm, as in a real arm, so the wrist doesn't twist like a towel); fingers blend
  // from the animation into the named pose in this.handPose[side].
  updateHands(dt) {
    const b = this.bones;
    for (const side of ['L', 'R']) {
      const s = side.toLowerCase(), hand = b[`hand_${s}`], fore = b[`lowerarm_${s}`];
      const ikOn = this.ikW[side];
      // a gesture using this arm brings its own hand shape and palm direction
      const gh = this.gestureHand?.includes(side) ? GESTURE_HANDS[this.gestureName] : null;
      const sideX = side === 'R' ? -1 : 1;
      const palmFn = gh?.palm ? () => new THREE.Vector3(gh.palm[0] * sideX, gh.palm[1], gh.palm[2]).applyQuaternion(this.group.quaternion) : this.palm[side] || (this.resting[side] ? () => new THREE.Vector3(0, -1, 0) : null);
      const wantW = palmFn && (this.ik[side] || gh || this.resting[side]) ? 1 : 0;
      spring(this.wristW, side, wantW, dt, 9);
      const w = Math.min(this.wristW[side], ikOn);
      // letting go (no palm wanted any more): keep the last palm direction while the wrist eases back
      const lastP = this.palmCur?.[side];
      if (w > .001 && (palmFn || lastP)) {
        fore.getWorldQuaternion(_qa);
        const A = _a.copy(this.ax[`lowerarm_${s}`]).applyQuaternion(_qa).normalize();       // forearm axis
        // the palm turns toward a new direction over a moment, not in one frame (eased in body space)
        const wantP = palmFn ? palmFn().clone().normalize().applyQuaternion(_qd.copy(this.group.quaternion).invert()) : lastP.clone();
        this.palmCur ||= {};
        if (!this.palmCur[side] || (palmFn && this.wristW[side] < .05)) { this.palmCur[side] = wantP.clone(); this.palmCur[side].v = new THREE.Vector3(); }
        springV(this.palmCur[side], wantP, dt, 10);
        const P = _b.copy(this.palmCur[side]).applyQuaternion(this.group.quaternion).normalize();
        const Pp = P.clone().addScaledVector(A, -P.dot(A)), P0 = P.clone();
        // where the palm faces round the forearm. When the wanted direction swings past the forearm's own
        // line this flips to the other side, so it may only turn so fast: the hand rolls over, never snaps
        const back = _qd.copy(this.group.quaternion).invert();
        const pd = this.palmDir[side];
        if (Pp.lengthSq() < .02 && pd) {                                 // pointing along the forearm: no direction of its own, keep the last
          Pp.copy(pd).applyQuaternion(this.group.quaternion); Pp.addScaledVector(A, -Pp.dot(A));
        }
        if (Pp.lengthSq() > 1e-4) {
          Pp.normalize();
          if (pd && w > .05) {
            const was = pd.clone().applyQuaternion(this.group.quaternion); was.addScaledVector(A, -was.dot(A));
            if (was.lengthSq() > .01) {
              was.normalize();
              const turn = Math.atan2(new THREE.Vector3().crossVectors(was, Pp).dot(A), was.dot(Pp)), was0 = this.rollRate?.[side] || 0, max = Math.min(7, was0 + 45 * dt) * dt;      // (and it gathers speed, it doesn't set off at full tilt)
              (this.rollRate ||= {})[side] = Math.min(Math.abs(turn), max) / dt;
              if (Math.abs(turn) > max) Pp.copy(was).applyAxisAngle(A, Math.sign(turn) * max);
            }
          }
          this.palmDir[side] = Pp.clone().applyQuaternion(back);
          // roll the forearm about its own axis toward the wanted palm (straight wrist)
          _qb.copy(_qa).multiply(this.handBindQ[side]);
          const Ps = _c.copy(PALM).applyQuaternion(_qb); Ps.addScaledVector(A, -Ps.dot(A)).normalize();
          let ang = Math.atan2(_d.crossVectors(Ps, Pp).dot(A), Ps.dot(Pp));
          // stay on the same side of a half turn as last frame (3.1 and -3.1 are the same place)
          if (w > .05 && this.roll[side] != null) ang += Math.PI * 2 * Math.round((this.roll[side] - ang) / (Math.PI * 2));
          if (Math.abs(ang) > 4.2) ang -= Math.sign(ang) * Math.PI * 2;
          this.roll[side] = ang;
          // (when the shorter way round changes, the forearm rolls over to it; it never flips in one frame)
          ang = clamp(ang, -1.9, 1.9);
          const ra = this.rollA ||= {};
          if (ra[side] == null || w < .05) { ra[side] = ang; ra[side + 'V'] = 0; } else spring(ra, side, ang, dt, 16);
          ang = ra[side] * .85 * w;
          fore.parent.getWorldQuaternion(_qc);
          const R = new THREE.Quaternion().setFromAxisAngle(A, ang);
          fore.quaternion.premultiply(_qc.clone().invert().multiply(R).multiply(_qc));
          fore.updateMatrixWorld(true);
          // the hand: fingers along the forearm, palm toward P
          fore.getWorldQuaternion(_qa);
          const F = _a.copy(this.ax[`lowerarm_${s}`]).applyQuaternion(_qa).normalize();
          // round a glass: the wrist bends so the hand is square to it (the fingers wrap level, thumb side up)
          const gx = this.gripAxis[side]?.() || (this.resting[side] ? new THREE.Vector3(0, 1, 0) : null);   // (resting: level with the table)
          const fl = this.flatW ||= { L: 0, R: 0 }; spring(fl, side, /^phone/.test(this.handPose[side]) ? 1 : 0, dt, 9);      // a phone lies in the hand just so: the wrist turns both ways for it
          if (gx) {
            const g1 = gx.clone().applyQuaternion(back), cur = this.axisCur[side];
            // (with a phone the wrist turns over from one use to the next: it turns, it doesn't snap)
            if (cur && this.axisW[side] > .05 && fl[side] > .02) { if (cur.dot(g1) < -.95) cur.x += .1; cur.v ||= new THREE.Vector3(); springV(cur, g1, dt, 10); if (cur.lengthSq() > .01) cur.normalize(); }
            else this.axisCur[side] = g1;
          }
          spring(this.axisW, side, gx ? 1 : 0, dt, 9);
          if (this.axisW[side] > .001 && this.axisCur[side]) {
            const X = this.axisCur[side].clone().applyQuaternion(this.group.quaternion);
            const sq = F.clone().addScaledVector(X, -F.dot(X)); if (sq.lengthSq() > 1e-4) sq.normalize();
            if (fl[side] > .001) sq.lerp(new THREE.Vector3().crossVectors(P0, X).multiplyScalar(side === 'R' ? 1 : -1), fl[side]);
            if (sq.lengthSq() > .02) { sq.normalize(); const an = F.angleTo(sq); const mb = this.bendMax ||= { L: 1, R: 1 }; spring(mb, side, fl[side] > .5 ? 1.3 : this.gripBend?.[side] ?? 1, dt, 9); F.lerp(sq, this.axisW[side] * Math.min(1, mb[side] / Math.max(an, 1e-3))).normalize(); }
          }
          if (this.flick?.[side]) F.applyAxisAngle(new THREE.Vector3().crossVectors(F, Pp).normalize(), this.flick[side] * w);      // the wrist bends toward the palm (-: back), as when knocking
          const Pw = fl[side] > .001 ? Pp.clone().lerp(P0, this.axisW[side] * fl[side]) : Pp, Py = Pw.clone().addScaledVector(F, -Pw.dot(F)).normalize();
          const Z = new THREE.Vector3().crossVectors(F, Py);
          _m.makeBasis(F, Py, Z);
          const want = new THREE.Quaternion().setFromRotationMatrix(_m);
          // With a phone, and until the hand has come to rest after it, the wrist turns no faster than a wrist does (it
          // gathers speed, too): from the ear to the sofa the wanted direction can swing right round in a moment.
          const wt = (this.wristTurn ||= {})[side] ||= { q: null, rate: 0, on: false };
          if (fl[side] > .02) wt.on = true;
          if (wt.on && wt.q && w > .05) {
            const to = want.clone().premultiply(back), left = wt.q.angleTo(to), most = Math.min(9, wt.rate + 45 * dt, 2 + left * 9);
            if (left > most * dt) { wt.q.rotateTowards(to, most * dt); wt.rate = most; } else { wt.q.copy(to); wt.rate = left / dt; if (fl[side] < .02) wt.on = false; }
            want.copy(wt.q).premultiply(this.group.quaternion);
          } else { wt.q = want.clone().premultiply(back); wt.rate = 0; }
          const local = _qc.copy(_qa).invert().multiply(want);
          // turn the hand from its animated pose to the wanted one by w. When the two are about half a turn apart
          // the shorter way round can change from one frame to the next: keep going the way it was going.
          const D = hand.quaternion.clone().invert().multiply(local), was = (this.handTurn ||= {})[side];
          if (w > .05 && was ? D.dot(was) < 0 : D.w < 0) D.set(-D.x, -D.y, -D.z, -D.w);
          this.handTurn[side] = D.clone();
          const half = Math.acos(clamp(D.w, -1, 1)), sn = Math.sin(half);
          if (sn > 1e-4) { const k = Math.sin(half * w) / sn; hand.quaternion.multiply(_qb.set(D.x * k, D.y * k, D.z * k, Math.cos(half * w))); }
          else if (w > .5) hand.quaternion.copy(local);
          hand.updateMatrixWorld(true);
        }
      }
      // fingers
      const poseName = gh?.hand || (this.resting[side] && !HAND_POSES[this.handPose[side]] ? 'rest' : this.handPose[side]);
      const pose = HAND_POSES[poseName];
      const fw = pose ? 1 : 0;
      // finger angles ease from one hand shape to the next (open -> grip closes, not snaps)
      this.fingerAng ||= {};
      if (pose) {
        const fa = this.fingerAng[side] ||= { c: pose.c.map(r => r.slice()), s: pose.s || 0 };
        if (this.fingerW[side] < .02) { fa.c = pose.c.map(r => r.slice()); fa.s = pose.s || 0; }
        const k = smooth(dt, 12);
        for (let f = 0; f < fa.c.length; f++) for (let j = 0; j < fa.c[f].length; j++) fa.c[f][j] += (pose.c[f][j] - fa.c[f][j]) * k;
        fa.s += ((pose.s || 0) - fa.s) * k;
        this.fingerCur[side] = poseName;
      }
      spring(this.fingerW, side, fw, dt, 12);
      const cur = this.fingerAng[side];
      if (this.fingerW[side] > .001 && cur) {
        for (const { bone, f, j, q } of this.fingers[side]) {
          _qb.setFromAxisAngle(ZAX, cur.c[f][j]);
          _qc.copy(q).multiply(_qb);
          if (f === 0 && j === 0 && cur.s) _qc.multiply(_qa.setFromAxisAngle(YAX, side === 'L' ? -cur.s : cur.s));
          bone.quaternion.slerp(_qc, this.fingerW[side]);
        }
        hand.updateMatrixWorld(true);
      }
    }
  }

  // A table is solid: when a knuckle or fingertip would go into it, the hand's target is raised by that
  // much (this.table, set by the director: { x0, x1, z0, z1, y }).
  guardTable(side, dt) {
    const T = this.table; if (!T || !this.seated) return;
    this.guard ||= { L: 0, R: 0 };
    let low = Infinity;
    for (const { bone } of this.fingers[side]) {
      bone.getWorldPosition(_c);
      if (_c.x > T.x0 && _c.x < T.x1 && _c.z > T.z0 && _c.z < T.z1) low = Math.min(low, _c.y);
    }
    // (looking a few frames ahead: a hand on its way down is slowed before it gets there)
    const was = this.guardLow?.[side] ?? low; (this.guardLow ||= {})[side] = low;
    if (Number.isFinite(low) && Number.isFinite(was)) low += Math.min(0, low - was) * 4;
    const need = low < T.y - .15 ? 0 : clamp(this.guard[side] + T.y + .004 - low, 0, .08);     // (far below: a hand in the lap)
    spring(this.guard, side, need, dt, need > this.guard[side] ? 24 : 8);
  }

  // The skin of one part of the body (vertices that hang mostly from its bones), as points in the world now.
  skin(part) {
    const re = { torso: /Spine|Pelvis/, handR: /R_(Hand|Finger)/, shinL: /L_(Calf|Foot|Toe)/, shinR: /R_(Calf|Foot|Toe)/, palmR: /R_Hand$/, head: /Head|Jaw|Lid|Eye|Lip|Cheek|Brow|Nose|Mouth|Tongue/i }[part], list = (this.skins ||= {})[part] ||= (() => {
      const out = [];
      this.group.traverse(m => {
        if (!m.isSkinnedMesh) return;
        const I = m.geometry.attributes.skinIndex, W = m.geometry.attributes.skinWeight;
        for (let i = 0; i < I.count; i++) { let k = 0; for (let j = 1; j < 4; j++) if (W.getComponent(i, j) > W.getComponent(i, k)) k = j; if (re.test(m.skeleton.bones[I.getComponent(i, k)].name)) out.push([m, i]); }
      });
      return out;
    })();
    return list.map(([m, i]) => m.localToWorld(m.getVertexPosition(i, new THREE.Vector3())));
  }
  // Their back and sides at a height h (m, standing), x metres to their left: a point on the skin that moves
  // with the spine, so an arm can go round them and a hand lie on them even as they lean.
  torsoSpots(spots) {
    const P = this.skin('torso').map(p => this.group.worldToLocal(p)), bone = this.bones.neck_01.parent, q = this.group.quaternion;
    return spots.map(({ x, h, side }) => {
      const near = P.filter(p => Math.abs(p.y - h) < .04 && (side || Math.abs(p.x - x) < .04));
      const at = side ? new THREE.Vector3(side * Math.max(...near.map(p => p.x * side)), h, near.reduce((s, p) => s + p.z, 0) / near.length) : new THREE.Vector3(x, h, Math.min(...near.map(p => p.z)));
      const local = bone.worldToLocal(this.group.localToWorld(at));
      return (dx = 0, dz = 0) => bone.localToWorld(local.clone()).add(new THREE.Vector3(dx, 0, dz).applyQuaternion(q));
    });
  }
  // How deep (m) a point lies inside their torso: against the skin at that height, in that direction.
  insideTorso(points, P = this.skin('torso')) {
    const L = P.map(p => this.group.worldToLocal(p.clone()));
    return points.map(w => {
      const p = this.group.worldToLocal(w.clone()), ring = L.filter(q => Math.abs(q.y - p.y) < .04);
      if (ring.length < 12) return 0;
      const c = [0, 1].map(i => { const v = ring.map(q => i ? q.z : q.x); return (Math.min(...v) + Math.max(...v)) / 2; });
      const an = Math.atan2(p.z - c[1], p.x - c[0]), r = Math.hypot(p.z - c[1], p.x - c[0]);
      const edge = Math.max(0, ...ring.filter(q => { const d = Math.atan2(q.z - c[1], q.x - c[0]) - an; return Math.cos(d) > .95; }).map(q => Math.hypot(q.z - c[1], q.x - c[0])));
      return edge - r;
    });
  }

  mouthWorld() { return this.bones.Head.localToWorld(this.mouthLocal.clone()); }
  lipsWorld() { return this.bones.Head.localToWorld(this.lipsLocal.clone()); }

  // IK aims the grip point (the hand anchor), not the wrist: shift the target by the wrist-to-grip offset.
  // The offset is the one from the end of last frame, after the wrist was turned: measured now it would come
  // from the animation's hand pose, which the wrist solver replaces, and the grip would miss by up to 10 cm.
  solveArm(side, T, pole, w) {
    if (!Number.isFinite(T.x + T.y + T.z)) return;
    const anchor = this[`hand${side}`], wrist = this.bones[`hand_${side.toLowerCase()}`];
    const off = this.gripOff?.[side] || anchor.getWorldPosition(_c).sub(wrist.getWorldPosition(_d));
    super.solveArm(side, T.clone().sub(off), pole, w);
    (this.aimed ||= {})[side] = { off: off.clone(), w };
  }

  // Face: the jaw moves while speaking and the eyes blink now and then.
  afterUpdate(dt, time) {
    this.updateHands(dt);
    const b = this.bones;
    // The wrist has turned since the arm was aimed: aim again with the grip where it is now, the hand keeping
    // its direction, or a hand that turns quickly trails behind what it holds.
    for (const side of ['L', 'R']) {
      const was = this.aimed?.[side], hand = b[`hand_${side.toLowerCase()}`];
      if (!was) continue;
      this.aimed[side] = null;
      const off = this[`hand${side}`].getWorldPosition(new THREE.Vector3()).sub(hand.getWorldPosition(new THREE.Vector3()));
      if (!Number.isFinite(off.x + off.y + off.z) ) continue;
      const q = hand.getWorldQuaternion(new THREE.Quaternion());
      const lock = side === 'R' && this.phone?.lock || 0;                 // a phone resting on the ear: the hand is exactly where that phone needs it
      // (a small correction from where the arm is now, its elbow staying on the same side: solving afresh would
      // count a half-released arm's guidance twice, and jerk it)
      const S = b[`upperarm_${side.toLowerCase()}`].getWorldPosition(new THREE.Vector3());
      const elbow = b[`lowerarm_${side.toLowerCase()}`].getWorldPosition(new THREE.Vector3()).sub(S).applyQuaternion(this.group.quaternion.clone().invert());
      const to = hand.getWorldPosition(new THREE.Vector3()).addScaledVector(off.sub(was.off), -was.w);
      if (lock) {
        const o = this.phone.o, qp = o.getWorldQuaternion(new THREE.Quaternion()).multiply(PHONE_TURN.clone().invert()), cm = hand.getWorldScale(new THREE.Vector3()).x;
        q.slerp(qp, lock); to.lerp(o.getWorldPosition(new THREE.Vector3()).sub(PHONE_GRIP.clone().multiplyScalar(cm).applyQuaternion(qp)), lock);
      }
      super.solveArm(side, to, elbow, 1);
      hand.quaternion.copy(hand.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
      hand.updateMatrixWorld(true);
    }
    this.gripOff ||= { L: new THREE.Vector3(), R: new THREE.Vector3() };
    for (const side of ['L', 'R']) {
      const off = this[`hand${side}`].getWorldPosition(_c).sub(b[`hand_${side.toLowerCase()}`].getWorldPosition(_d));
      if (Number.isFinite(off.x + off.y + off.z)) this.gripOff[side].copy(off);   // never let a bad frame stick
      b[`hand_${side.toLowerCase()}`].getWorldQuaternion(this.gripQ[side]);
      this.guardTable(side, dt);
      if (side === 'R' && /^phone/.test(this.handPose.R)) { const o = this.handR.getWorldPosition(new THREE.Vector3()).sub(this.phoneSpot().p); if (Number.isFinite(o.x + o.y + o.z)) this.phoneOff = o; }
      if (this.handPose[side] === 'point') { const o = this[`hand${side}`].getWorldPosition(new THREE.Vector3()).sub(this.fingerTip(side)); if (Number.isFinite(o.x + o.y + o.z)) (this.tipOff ||= {})[side] = o; }
    }
    if (b.jaw) {
      // jawHold: held open (a bite); chewing: slow, steady chews with the lips nearly closed
      const want = this.jawHold != null ? this.jawHold
        : this.talking && this.mouth ? 1.15 * this.mouth() ** .8           // it opens with the voice, as loud as that is, and closes in the pauses
        : this.talking ? .3 + .7 * Math.abs(Math.sin(time * 11.3) * Math.sin(time * 4.7 + 1))
        : this.chewing ? .45 * Math.max(0, Math.sin(time * 9.4)) : 0;
      this.jawOpen += (want - this.jawOpen) * smooth(dt, this.talking && this.mouth ? 32 : 18);
      b.jaw.quaternion.copy(this.rest.jaw.q).multiply(_jawQ.setFromAxisAngle(JAW_AXIS, this.jawOpen * JAW_MAX));
    }
    this.updateExpression(dt, time);
    this.blinkAt -= dt;
    if (this.blinkAt < 0) { this.blink = .15; this.blinkAt = 2 + Math.random() * 4; }
    this.shutW ||= 0; spring(this, 'shutW', this.eyesShut ? 1 : 0, dt, 7);              // eyes closed for a while (a hug)
    const k = Math.max(this.shutW, this.wince || 0, this.blink > 0 ? Math.sin(clamp(1 - (this.blink -= dt) / .15, 0, 1) * Math.PI) : 0);
    for (const s of ['l', 'r']) {
      const top = b[`lidTop_${s}`], bot = b[`lidBot_${s}`];
      if (top) top.position.copy(this.rest[`lidTop_${s}`].p).addScaledVector(LID_AXIS, k * LID_TOP);
      if (bot) bot.position.copy(this.rest[`lidBot_${s}`].p).addScaledVector(LID_AXIS, -k * LID_BOT);
    }
  }
}
// Blend shapes used for expressions, and how much of each a full smile (s) or laugh (l) uses.
// Gentle smile: the blend shapes it uses and how much of each at full; SMILE_MAX caps how far it goes.
const SMILE_MAX = .45;
const EXPRESSION = [
  ['HB_07_MouthSmile', .85], ['AU_12_LipCornerPuller', .8], ['AK_44_MouthSmileLeft', .8], ['AK_45_MouthSmileRight', .8],
  ['AU_06_CheekRaiser', .6], ['AK_07_CheekSquintLeft', .5], ['AK_08_CheekSquintRight', .5],
  ['AK_19_EyeSquintLeft', .18], ['AK_20_EyeSquintRight', .18], ['AK_28_MouthDimpleLeft', .3], ['AK_29_MouthDimpleRight', .3],
];
const WORRY = [
  ['AK_03_BrowInnerUp', .9], ['AU_01_InnerBrowRaiser', .6], ['AU_04_BrowLowerer', .25],
  ['AK_30_MouthFrownLeft', .35], ['AK_31_MouthFrownRight', .35], ['AK_36_MouthPressLeft', .3], ['AK_37_MouthPressRight', .3],
];
Everyday.prototype.updateExpression = function (dt, time) {
  this.clock = time;
  if (!this.faceMeshes.length) return;
  const worried = time < this.worryUntil;
  const goal = worried ? 0 : time < this.smileUntil ? this.smileGoal : this.smileBase;
  spring(this, 'smileW', goal, dt, 5);
  spring(this, 'worryW', worried ? 1 : 0, dt, 6);
  const sm = clamp(this.smileW, 0, 1), wo = clamp(this.worryW, 0, 1);
  const idx = (m, k) => m.morphTargetDictionary[`blendShape1.${k}`] ?? m.morphTargetDictionary[k];
  for (const m of this.faceMeshes) {
    if (!m.userData.expr) {
      m.userData.expr = EXPRESSION.map(([k, s]) => [idx(m, k), s]).filter(e => e[0] != null);
      m.userData.worry = WORRY.map(([k, s]) => [idx(m, k), s]).filter(e => e[0] != null);
    }
    for (const [i, s] of m.userData.expr) m.morphTargetInfluences[i] = sm * s;
    for (const [i, s] of m.userData.worry) m.morphTargetInfluences[i] = wo * s;
  }
};

// Hand-local directions (3ds Max biped): x runs along the fingers, +y is the palm side
// (fingers curl about +z toward +y). Units are the model's centimetres.
const PALM = new THREE.Vector3(0, 1, 0), GRIP_OUT = 4.6;
// How a phone is held, whatever for: the hand across its back, the thumb along one edge and pointing to its top, the
// fingertips round the other edge. Its middle seen from the hand (cm), and its turn: worked out so that no skin is inside it.
const PHONE_GRIP = new THREE.Vector3(8.2, 3.7, 1.5), PHONE_TURN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)));
const _m = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _qd = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1), YAX = new THREE.Vector3(0, 1, 0);
// Finger curl (radians) per finger [thumb, index, middle, ring, pinky] and joint [base, mid, tip]; thumb spread in s.
const REST_H = 2.6;   // cm from the table to the hand bone when the palm lies flat
export const HAND_POSES = {
  rest: { c: [[-.1, -.1, 0], [-.1, .1, .15], [-.15, .1, .15], [-.18, .08, .12], [-.36, .05, .08]], s: .35 },     // lying on the table
  loose: { c: [[.05, .1, .05], [.2, .25, .12], [.24, .28, .14], [.28, .3, .15], [.32, .32, .16]], s: .2 },     // just let go of something
  open: { c: [[.05, .05, 0], [.05, .05, .03], [.05, .05, .03], [.06, .06, .03], [.08, .06, .03]] },
  grip: { c: [[.35, .35, .25], [.75, .7, .45], [.8, .72, .45], [.85, .75, .45], [.9, .78, .45]], s: .25 },
  cup: { c: [[.2, .2, .1], [.35, .4, .25], [.35, .4, .25], [.4, .45, .25], [.45, .45, .25]], s: .1 },
  pinch: { c: [[.3, .35, .3], [.5, .55, .4], [.55, .6, .4], [.75, .8, .5], [.85, .85, .5]], s: .35 },     // holding a slice by its edge
  rim: { c: [[.55, .5, .3], [.06, .12, .1], [.07, .12, .1], [.09, .14, .1], [.12, .16, .1]], s: .1 },     // fingers over a plate's rim, thumb under
  slice: { c: [[.5, .45, .3], [.12, .16, .1], [.13, .16, .1], [.16, .18, .1], [.22, .2, .1]], s: .1 },     // fingers over a slice of bread, thumb under
  hook: { c: [[.25, .35, .3], [.6, 1.35, .8], [1.05, 1.5, .9], [1.2, 1.5, .9], [1.3, 1.5, .9]], s: .2 },     // index through a cup's handle, thumb on top, the rest curled below
  hookOpen: { c: [[.0, .1, .1], [.55, 1.0, .2], [1.0, 1.4, .8], [1.15, 1.45, .8], [1.25, 1.45, .8]], s: 0 },     // about to
  glass: { c: [[.3, .25, .2], [.6, .6, .4], [.5, .6, .4], [.4, .55, .35], [.2, .45, .3]], s: .25 },     // round a tumbler
  stick: { c: [[.1, .3, .5], [.8, 1.1, .8], [.85, 1.15, .8], [.9, 1.15, .8], [.95, 1.2, .8]], s: .3 },     // a loose fist round a churro
  shake: { c: [[.25, .2, .1], [.55, .55, .35], [.6, .6, .35], [.65, .6, .35], [.7, .6, .35]], s: .2 },
  point: { c: [[.5, .5, .4], [0, 0, 0], [1.25, 1.6, 1.05], [1.25, 1.6, 1.05], [1.25, 1.6, 1.05]], s: -.3 },
  fist: { c: [[.6, .6, .4], [1.4, 1.5, 1], [1.4, 1.5, 1], [1.4, 1.5, 1], [1.4, 1.5, 1]] },
  knock: { c: [[.45, .55, .4], [.75, 1.75, .9], [.8, 1.75, .9], [.95, 1.7, .9], [1.1, 1.6, .9]], s: .1 },     // a loose fist, the middle joints of the first two fingers leading
  // counting on the fingers: n1 the index alone ... n5 the whole hand; n0 thumb and fingers closed in a ring
  n0: { c: [[.45, .45, .35], [.75, .95, .55], [.8, .95, .55], [.85, .95, .55], [.9, .95, .55]], s: .25 },
  n1: { c: [[.5, .5, .4], [.02, .03, .02], [1.25, 1.6, 1.05], [1.25, 1.6, 1.05], [1.25, 1.6, 1.05]], s: -.3 },
  n2: { c: [[.5, .5, .4], [.02, .03, .02], [.02, .03, .02], [1.25, 1.6, 1.05], [1.25, 1.6, 1.05]], s: -.3 },
  n3: { c: [[.5, .5, .4], [.02, .03, .02], [.02, .03, .02], [.02, .03, .02], [1.25, 1.6, 1.05]], s: -.3 },
  n4: { c: [[.5, .5, .4], [.02, .03, .02], [.02, .03, .02], [.02, .03, .02], [.02, .03, .02]], s: -.3 },
  n5: { c: [[-.1, 0, 0], [.02, .03, .02], [.02, .03, .02], [.02, .03, .02], [.02, .03, .02]], s: .1 },
  phone: { c: [[.63, .57, .62], [.07, .46, 0], [-.21, .68, .57], [-.16, .35, .54], [-.3, .37, .12]], s: -.6 },     // round a phone (PHONE_GRIP)
  phoneOpen: { c: [[.63, .57, .62], [-.1, .1, .05], [-.15, .1, .05], [-.15, .1, .05], [-.3, .1, .03]], s: -.6 },     // about to take it, or just let go: the thumb already beside its edge
  thumbsUp: { c: [[-.2, 0, 0], [1.4, 1.5, 1], [1.4, 1.5, 1], [1.4, 1.5, 1], [1.4, 1.5, 1]], s: -.3 },
};

// Hand shape and palm direction (body space, x toward the person's left for the left hand) per gesture.
const GESTURE_HANDS = {
  wave: { hand: 'open', palm: [0, 0, 1] },
  palmNo: { hand: 'open', palm: [0, 0, 1] },
  thumbsUp: { hand: 'thumbsUp', palm: [-1, 0, 0] },
  pointSelf: { hand: 'point', palm: [-.3, -1, 0] },
  think: { hand: 'fist', palm: [0, 0, -1] },
  beckon: { hand: 'cup', palm: [0, 1, 0] },
  shrug: { hand: 'open', palm: [0, 1, .2] },
  welcome: { hand: 'open', palm: [0, 1, .3] },
};

// Face-rig directions in bone space (3ds Max biped: x runs along the bone, toward the head top).
const JAW_AXIS = new THREE.Vector3(0, 0, 1), JAW_MAX = .18;
const LID_AXIS = new THREE.Vector3(-1, 0, 0), LID_TOP = .5, LID_BOT = .12;
const _jawQ = new THREE.Quaternion();
