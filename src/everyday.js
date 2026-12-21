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
const tex = (url, color = true) => once(url, () => {
  const t = texLoader.load(url);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
});
const smooth = (dt, rate) => 1 - Math.exp(-dt * rate);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Clip names in assets/anim/rocketbox.json, per body type (m_ / f_ prefix).
const CLIPS = { idle: 'idle_breathe_01', idle2: 'idle_breathe_02', walk: 'walk_neutral_01', talk: 'gestic_talk_neutral_01' };
const GESTURE_CLIPS = { wave: 'wave_01', nod: 'gestic_listen_accept_01', shake: 'gestic_listen_deny_01', shrug: 'gestic_shrug_01' };

const clipsJSON = () => once('clips', () => fetch('./assets/anim/rocketbox.json').then(r => r.json()));
function makeClip(name, data) {
  const tracks = data.tracks.map(t => {
    const isQ = t.n.endsWith('.quaternion');
    const size = isQ ? 4 : 3;
    const times = t.v.length === size ? [0] : t.t;           // constant tracks keep one key
    return new (isQ ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(t.n, times, t.v);
  });
  return new THREE.AnimationClip(name, data.d, tracks);
}

export class Everyday extends Rigged {
  static async create(o) {
    const [src, clips] = await Promise.all([once(o.avatar, () => fbx.loadAsync(`${R}${o.avatar}/${o.avatar}.fbx`)), clipsJSON()]);
    return new Everyday(o, src, clips);
  }

  constructor(o, src, clips) {
    super(new THREE.Group());
    this.name = o.name;
    this.voice = o.voice || {};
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
    const map = { Head: 'Bip01_Head', neck_01: 'Bip01_Neck', spine_03: 'Bip01_Spine2', pelvis: 'Bip01_Pelvis', jaw: 'Bip01_MJaw',
      lidTop_l: 'Bip01_LEyeBlinkTop', lidTop_r: 'Bip01_REyeBlinkTop', lidBot_l: 'Bip01_LEyeBlinkBottom', lidBot_r: 'Bip01_REyeBlinkBottom' };
    for (const [s, S] of [['l', 'L'], ['r', 'R']]) Object.assign(map, {
      [`upperarm_${s}`]: `Bip01_${S}_UpperArm`, [`lowerarm_${s}`]: `Bip01_${S}_Forearm`, [`hand_${s}`]: `Bip01_${S}_Hand`,
      [`thigh_${s}`]: `Bip01_${S}_Thigh`, [`calf_${s}`]: `Bip01_${S}_Calf`, [`foot_${s}`]: `Bip01_${S}_Foot`,
      [`middle_${s}`]: `Bip01_${S}_Finger2`,
    });
    for (const [k, v] of Object.entries(map)) b[k] = raw[v];

    // animation (set up first so the bind pose is replaced by a standing pose before we measure)
    this.mixer = new THREE.AnimationMixer(model);
    const clip = name => { const d = clips[`${sex}_${name}`]; return d ? makeClip(name, d) : null; };
    this.actions = {};
    for (const [k, n] of Object.entries(CLIPS)) {
      const c = clip(n); if (!c) continue;
      const a = this.mixer.clipAction(c);
      a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0);
      a.time = Math.random() * c.duration;
      this.actions[k] = a;
    }
    this.gestureActions = {};
    for (const [k, n] of Object.entries(GESTURE_CLIPS)) {
      const c = clip(n); if (!c) continue;
      const a = this.mixer.clipAction(c);
      a.setLoop(THREE.LoopOnce); a.clampWhenFinished = false;
      this.gestureActions[k] = a;
    }

    // Bind-pose measurements (T-pose): bone axes, head forward, arm lengths, height.
    model.updateMatrixWorld(true);
    for (const side of ['L', 'R']) {
      const s = side.toLowerCase();
      const anchor = new THREE.Object3D();
      anchor.position.copy(b[`middle_${s}`].position).multiplyScalar(.9);
      b[`hand_${s}`].add(anchor);
      this[`hand${side}`] = anchor;
    }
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
    model.position.y = -box.min.y;
    this.H = wp(b.Head).y - box.min.y + .12;
    this.eyeHeight = wp(b.Head).y - box.min.y + .09;

    this.rest = {};
    for (const k of ['jaw', 'lidTop_l', 'lidTop_r', 'lidBot_l', 'lidBot_r']) if (b[k]) this.rest[k] = { q: b[k].quaternion.clone(), p: b[k].position.clone() };

    this.weights = { idle: 1, walk: 0, talk: 0 };
    this.idleKey = Math.random() < .5 ? 'idle' : 'idle2';
    this.clipG = null;                 // the gesture clip playing now
    this.gW = 0;
    this.blinkAt = 1 + Math.random() * 3; this.blink = 0;
    this.jawOpen = 0;
    this.mixer.update(0);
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
    return mat;
  }

  gesture(name, seconds = 1.6) {
    const a = this.gestureActions[name];
    if (!a) return super.gesture(name, seconds);
    if (name === 'nod' || name === 'shake') super.gesture(name, Math.min(seconds, 1.2));   // the captured nod is subtle: add a clear one
    return new Promise(resolve => {
      const d = a.getClip().duration;
      a.reset(); a.timeScale = clamp(d / Math.max(seconds, .8), .9, 1.5); a.setEffectiveWeight(0); a.play();
      if (this.clipG) { this.clipG.a.stop(); this.clipG.resolve(); }
      this.clipG = { a, t: 0, d: d / a.timeScale, resolve };
    });
  }

  updateBody(dt) {
    const walking = this.speed > .08;
    let gGoal = 0;
    if (this.clipG) {
      const g = this.clipG; g.t += dt;
      gGoal = g.t < g.d - .4 ? 1 : 0;
      if (g.t >= g.d) { g.a.stop(); g.resolve(); this.clipG = null; }
    }
    this.gW += (gGoal - this.gW) * smooth(dt, 7);
    if (this.clipG) this.clipG.a.setEffectiveWeight(this.gW);

    const goal = { idle: walking ? 0 : (this.talking ? .1 : 1), walk: walking ? 1 : 0, talk: !walking && this.talking ? .9 : 0 };
    for (const k in goal) this.weights[k] += (goal[k] - this.weights[k]) * smooth(dt, 5);
    const rest = 1 - this.gW * .97;
    const set = (k, w) => this.actions[k]?.setEffectiveWeight(w * rest);
    set('idle', this.idleKey === 'idle' ? this.weights.idle : 0);
    set('idle2', this.idleKey === 'idle2' ? this.weights.idle : 0);
    set('walk', this.weights.walk);
    set('talk', this.weights.talk);
    if (this.actions.walk) this.actions.walk.timeScale = walking ? clamp(this.speed / 1.3, .6, 1.8) : 1;
    this.mixer.update(dt);
    this.model.updateMatrixWorld(true);
  }

  // Face: the jaw moves while speaking and the eyes blink now and then.
  afterUpdate(dt, time) {
    const b = this.bones;
    if (b.jaw) {
      const want = this.talking ? .3 + .7 * Math.abs(Math.sin(time * 11.3) * Math.sin(time * 4.7 + 1)) : 0;
      this.jawOpen += (want - this.jawOpen) * smooth(dt, 18);
      b.jaw.quaternion.copy(this.rest.jaw.q).multiply(_jawQ.setFromAxisAngle(JAW_AXIS, this.jawOpen * JAW_MAX));
    }
    this.blinkAt -= dt;
    if (this.blinkAt < 0) { this.blink = .15; this.blinkAt = 2 + Math.random() * 4; }
    const k = this.blink > 0 ? Math.sin(clamp(1 - (this.blink -= dt) / .15, 0, 1) * Math.PI) : 0;
    for (const s of ['l', 'r']) {
      const top = b[`lidTop_${s}`], bot = b[`lidBot_${s}`];
      if (top) top.position.copy(this.rest[`lidTop_${s}`].p).addScaledVector(LID_AXIS, k * LID_TOP);
      if (bot) bot.position.copy(this.rest[`lidBot_${s}`].p).addScaledVector(LID_AXIS, -k * LID_BOT);
    }
  }
}
// Face-rig directions in bone space (3ds Max biped: x runs along the bone, toward the head top).
const JAW_AXIS = new THREE.Vector3(0, 0, 1), JAW_MAX = .18;
const LID_AXIS = new THREE.Vector3(-1, 0, 0), LID_TOP = .5, LID_BOT = .12;
const _jawQ = new THREE.Quaternion();
