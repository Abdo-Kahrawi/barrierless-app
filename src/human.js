// Realistic people: Quaternius "Universal Base Characters" (CC0) driven by the
// "Universal Animation Library" (CC0) for walking, idling and talking.
// On top of the animation we add: head and eye direction (look at whoever talks),
// arm IK (reach, hold, hand things over, point) and gestures (wave, nod, shrug, palm "no"...).
// The base characters wear underwear only, so clothes are painted onto the body in the shader,
// zone by zone from the skin weights (torso and arms = top, hips and legs = trousers, feet = shoes).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { Actor } from './actors.js';

const loader = new GLTFLoader();
const cache = new Map();
const load = url => { if (!cache.has(url)) cache.set(url, loader.loadAsync(url)); return cache.get(url); };
const texLoader = new THREE.TextureLoader();
const texCache = new Map();
const tex = url => {
  if (!texCache.has(url)) {
    const t = texLoader.load(url); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; texCache.set(url, t);
  }
  return texCache.get(url);
};

const P = './assets/people/';
const smooth = (dt, rate) => 1 - Math.exp(-dt * rate);
// Eases o[k] toward goal like a critically damped spring: it starts and stops gently (no kick on
// the first frame, as plain exponential easing has), never overshoots, and stays stable for long frames.
// the same for a vector (velocity kept on the vector itself)
const springV = (x, goal, dt, w) => {
  const v = x.v ||= new THREE.Vector3();
  const det = 1 + 2 * w * dt + w * w * dt * dt;
  v.addScaledVector(_sv.copy(goal).sub(x), dt * w * w).divideScalar(det);
  x.addScaledVector(v, dt);
};
const _sv = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();
const spring = (o, k, goal, dt, w) => {
  const v = o[k + 'V'] || 0, x = o[k];
  const nv = (v + dt * w * w * (goal - x)) / (1 + 2 * w * dt + w * w * dt * dt);
  o[k + 'V'] = nv; o[k] = x + dt * nv;
  if (Math.abs(o[k] - goal) < 1e-4 && Math.abs(nv) < 1e-3) { o[k] = goal; o[k + 'V'] = 0; }
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3();
export const smoothK = (dt, rate) => 1 - Math.exp(-dt * rate);
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

// Clothing zones by bone.
const ZONE = {
  spine_01: 'top', spine_02: 'top', spine_03: 'top', clavicle_l: 'top', clavicle_r: 'top',
  upperarm_l: 'upper', upperarm_r: 'upper', lowerarm_l: 'lower', lowerarm_r: 'lower',
  pelvis: 'pants', thigh_l: 'pants', thigh_r: 'pants', calf_l: 'pants', calf_r: 'pants',
  foot_l: 'shoes', foot_r: 'shoes', ball_l: 'shoes', ball_r: 'shoes',
};

function dressBody(mesh, o) {
  const geo = mesh.geometry;
  const idx = geo.attributes.skinIndex, wts = geo.attributes.skinWeight;
  const bones = mesh.skeleton.bones;
  const n = idx.count, cloth = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const z = { top: 0, upper: 0, lower: 0, pants: 0, shoes: 0 };
    for (let k = 0; k < 4; k++) {
      const name = bones[idx.getComponent(i, k)]?.name;
      const zone = ZONE[name];
      if (zone) z[zone] += wts.getComponent(i, k);
    }
    cloth[i * 4] = z.top + z.upper;          // shirt body + upper arms
    cloth[i * 4 + 1] = z.lower;              // forearms (long sleeves only)
    cloth[i * 4 + 2] = z.pants;
    cloth[i * 4 + 3] = z.shoes;
  }
  geo.setAttribute('aCloth', new THREE.BufferAttribute(cloth, 4));
  geo.computeBoundingBox();
  const e = geo.boundingBox.getSize(new THREE.Vector3());
  const unit = Math.max(e.x, e.y, e.z) / o.H;          // geometry units per metre

  const m = mesh.material.clone();
  const light = o.skin === 'light';
  m.map = tex(P + (o.build === 'f'
    ? (light ? 'T_Superhero_Female_Light_BaseColor.png' : 'T_Superhero_Female_Dark_BaseColor.png')
    : (light ? 'T_Superhero_Male_Ligh.png' : 'T_Superhero_Male_Dark.png')));
  if (o.skinTint) m.color = new THREE.Color(o.skinTint);
  const u = {
    uTop: { value: new THREE.Color(o.top || '#3a6ea5') },
    uPants: { value: new THREE.Color(o.pants || '#2e3440') },
    uShoes: { value: new THREE.Color(o.shoes || '#2a1f18') },
    uLong: { value: o.sleeves === 'short' ? 0 : 1 },
    uInflate: { value: .009 * unit },
    uUnit: { value: unit },
    uPattern: { value: o.pattern === 'stripes' ? 1 : 0 },
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCloth;\nvarying vec4 vCloth;\nvarying vec3 vBind;\nuniform float uLong, uInflate;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCloth = aCloth; vBind = position;
        float cw = clamp(aCloth.x + aCloth.y * uLong + aCloth.z + aCloth.w, 0.0, 1.0);
        transformed += normal * uInflate * smoothstep(.3, .7, cw) * (1.0 + aCloth.w * 1.5 + aCloth.x * .8);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vCloth;\nvarying vec3 vBind;\nuniform vec3 uTop, uPants, uShoes;\nuniform float uLong, uPattern, uUnit;\nfloat clothW;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float top = vCloth.x + vCloth.y * uLong, pants = vCloth.z, shoes = vCloth.w;
          clothW = smoothstep(.42, .58, clamp(top + pants + shoes, 0.0, 1.0));
          vec3 topC = uTop;
          if (uPattern > .5) topC *= .82 + .18 * step(.5, fract(vBind.y / uUnit * 18.0));
          // crisp edges between garments: whichever zone dominates wins
          vec3 lowC = mix(uPants, uShoes, smoothstep(-.06, .06, shoes - pants));
          vec3 c = mix(lowC, topC, smoothstep(-.06, .06, top - max(pants, shoes)));
          float belt = smoothstep(.16, .04, abs(top - pants)) * step(.3, top) * step(.3, pants);   // a belt where shirt meets trousers
          c = mix(c, vec3(.09, .07, .05), belt * .9);
          // a little woven texture and shading from the body map so folds still read
          float lum = dot(sampledDiffuseColor.rgb, vec3(.3, .59, .11));
          float weave = .96 + .04 * sin(vMapUv.x * 900.0) * sin(vMapUv.y * 900.0);
          c *= weave * (.9 + .2 * clamp(lum * 1.6, 0.0, 1.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, c, clothW);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .93, clothW);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, clothW * .9));');
  };
  m.customProgramCacheKey = () => 'dressed';
  mesh.material = m;
}

// Shared by every rigged person: head look, arm IK and gestures on top of whatever animation plays.
// Subclasses fill this.bones with these names: Head, neck_01, upperarm_/lowerarm_/hand_ (l, r),
// thigh_/calf_ (l, r), and set this.ax, this.len, this.headFwd, this.neckFwd, this.H, this.handL/handR.
const REST_POLE = { L: new THREE.Vector3(1, -.45, -.2), R: new THREE.Vector3(-1, -.45, -.2) };   // elbows out a little, so the forearms come in over the table's edge
export class Rigged extends Actor {
  // ---------- API used by the director ----------
  focus() { return this.bones.Head.getWorldPosition(new THREE.Vector3()).add(_v1.set(0, .1 * this.H / 1.75, 0)); }
  headForward() { return this.lookDir.clone(); }
  mouthWorld() {
    const p = this.bones.Head.getWorldPosition(new THREE.Vector3());
    const f = _v1.set(0, 0, 1).applyQuaternion(this.group.quaternion);
    return p.addScaledVector(f, .09).add(_v2.set(0, .02, 0));
  }
  lipsWorld() { return this.mouthWorld().addScaledVector(this.headForward(), .024); }
  shoulderWorld(side = 'R') { return this.bones[`upperarm_${side.toLowerCase()}`].getWorldPosition(new THREE.Vector3()); }
  handWorld(side = 'R') { return this[`hand${side}`].getWorldPosition(new THREE.Vector3()); }

  setIK(side, fn, pole) { this.ik[side] = fn ? { fn, pole: pole ? new THREE.Vector3(...pole) : null } : null; }
  holdPose(side = 'R') {
    const s = side === 'R' ? -1 : 1, H = this.H;
    this.setIK(side, () => this.group.localToWorld(new THREE.Vector3(s * .15, .62 * H, .3)), [s * .4, -1, -.1]);   // elbow out to the side, never into the belly
    this.handPose[side] = 'grip';
    // palm up and turned in toward the body, as when carrying an apple
    if (this.palm) this.palm[side] = () => new THREE.Vector3(-s * .55, 1, .1).applyQuaternion(this.group.quaternion);
  }
  release(side = 'R') { this.setIK(side, null); this.handPose[side] = 'relaxed'; if (this.palm) this.palm[side] = null; if (this.gripAxis) this.gripAxis[side] = null; if (this.gripBend) this.gripBend[side] = null; }

  gesture(name, seconds = 1.6) {
    return new Promise(resolve => this.gestures.push({ name, t: 0, d: seconds, resolve }));
  }

  initRig() {
    this.look = null; this.talking = false; this.holding = null;
    this.handPose = { L: 'relaxed', R: 'relaxed' };
    this.radius = .3;
    this.ik = { L: null, R: null };
    this.ikW = { L: 0, R: 0 };
    this.restHands = null; this.resting = { L: false, R: false };
    this.gestures = [];
    this.lookDir = new THREE.Vector3(0, 0, 1);
    this.lookW = 0;
  }

  // ---------- per-frame ----------
  update(dt, time) {
    this.turn(dt);
    this.updateBody(dt, time);

    // gestures
    let G = null;
    for (let i = this.gestures.length - 1; i >= 0; i--) {
      const g = this.gestures[i];
      g.t += dt;
      if (g.t >= g.d) { this.gestures.splice(i, 1); g.resolve(); continue; }
      G = g;
    }
    let pose = G ? this.gesturePose(G, time) : null;
    // the right hand is busy holding something: gesture with the left one instead
    if (pose?.arms?.R && !pose.arms.L && this.holding) {
      const m = pose.arms.R;
      pose = { ...pose, arms: { L: { at: [-m.at[0], m.at[1], m.at[2]], pole: m.pole && new THREE.Vector3(-m.pole.x, m.pole.y, m.pole.z) } } };
    }
    if (pose?.arms?.R && pose.arms.L && this.holding) pose = { ...pose, arms: { L: pose.arms.L } };
    this.gestureHand = pose?.arms ? Object.keys(pose.arms) : [];
    this.gestureName = G?.name || null;

    // head look (plus gesture head motion)
    this.updateLook(dt, pose);

    // arms: gesture > IK. The hand never jumps: a new reach starts from where the hand is, and when
    // nothing is wanted any more the arm keeps its last target while the weight fades out.
    this.ikT ||= {}; this.ikP ||= {};
    for (const side of ['R', 'L']) {
      const gArm = pose?.arms?.[side];
      // at a table a hand with nothing to do lies on it (restHands), and gestures start and end there;
      // a motion-captured gesture (gW) moves the arms itself
      const rest = this.seated ? this.restHands?.[side] : null;
      this.resting[side] = !!rest && !gArm && !this.ik[side] && (this.gW || 0) < .5;
      const want = gArm ? (rest ? 1 : pose.w) : (this.ik[side] || this.resting[side] ? 1 : 0);
      spring(this.ikW, side, want, dt, 10);
      if (this.ikW[side] < .001) { this.ikT[side] = null; continue; }
      let target = null, pole = null;
      if (gArm) { target = this.group.localToWorld(_v3.set(...gArm.at)); pole = gArm.pole; if (rest) { const r0 = rest(); target.y = Math.max(target.y, r0.y + .1); target = r0.lerp(target, pose.w); } }
      else if (this.ik[side]) { target = this.ik[side].fn(); pole = this.ik[side].pole; }
      else if (this.resting[side]) { target = rest(); pole = REST_POLE[side]; }
      const sx = side === 'R' ? -1 : 1;
      // The hand follows a target that moves smoothly exactly (carrying a cup to the lips), but when
      // the target jumps (a new reach, a gesture ending) the jump goes into an offset that eases
      // back to zero, so the hand travels there instead of teleporting.
      let T = this.ikT[side];
      const L = target && target.x === target.x ? this.group.worldToLocal(target.clone()) : null;
      if (!T) {                                             // start from the hand's current place
        const hand = this.group.worldToLocal((this[`hand${side}`] || this.bones[`hand_${side.toLowerCase()}`]).getWorldPosition(new THREE.Vector3()));
        T = this.ikT[side] = { raw: (L || hand).clone(), off: hand.clone().sub(L || hand) };
        T.off.v = new THREE.Vector3();
        this.ikP[side] = (pole ? pole.clone() : new THREE.Vector3(sx * .4, -1, -.3));
      }
      if (L) {
        // where the target would be if it kept moving as it was: a big miss means it jumped
        T.vel ||= new THREE.Vector3();
        const pred = _v5.copy(T.raw).addScaledVector(T.vel, dt);
        const miss = _v6.copy(L).sub(pred);
        if (!this.ik[side]?.direct && miss.length() > .005 + 8 * dt * dt) { T.off.sub(miss); T.vel.multiplyScalar(.5); }   // a jump, not motion
        else if (dt > 0) T.vel.copy(L).sub(T.raw).divideScalar(dt);
        T.raw.copy(L);
        springV(this.ikP[side], pole || _v4.set(sx * .4, -1, -.3), dt, 8);
      }
      springV(T.off, _v4.set(0, 0, 0), dt, 11);
      const to = T.raw.clone().add(T.off);
      if (this.seated && this.table) {                      // moving over a laid table: up and over the dishes, not through them
        T.lift ||= new THREE.Vector3();
        // (and coming back to rest, not down on the table until the palm has turned to lie on it)
        const turned = this.resting[side] && this.gripQ ? 1 - Math.max(0, _v5.set(0, -1, 0).applyQuaternion(this.gripQ[side]).y) : 0;
        springV(T.lift, _v4.set(0, Math.min(.12, Math.hypot(T.off.x, T.off.z) * .6 + turned * .12), 0), dt, 14);
        to.y += T.lift.y;
      }
      to.y += this.guard?.[side] || 0;                      // kept out of the table top (everyday.js)
      this.solveArm(side, this.group.localToWorld(to), this.ikP[side], Math.min(1, this.ikW[side]));
    }
    this.afterUpdate?.(dt, time);
  }
  // Rotate a bone so that its local `axis` points along `dirWorld`, blended by w.
  aim(bone, axis, dirWorld, w) {
    bone.parent.getWorldQuaternion(_q1);
    bone.getWorldQuaternion(_q2);
    const cur = _v1.copy(axis).applyQuaternion(_q2).normalize();
    const delta = _q3.setFromUnitVectors(cur, _v2.copy(dirWorld).normalize());
    // local' = Qp^-1 * delta * Qp * local
    const local = bone.quaternion.clone().normalize();                  // (exactly unit length, or slerp skips small turns)
    const next = _q1.clone().invert().multiply(delta).multiply(_q1).multiply(local).normalize();
    bone.quaternion.copy(local).slerp(next, w);
    bone.updateMatrixWorld(true);
  }

  solveArm(side, T, pole, w) {
    const s = side.toLowerCase(), b = this.bones;
    const S = b[`upperarm_${s}`].getWorldPosition(new THREE.Vector3());
    const { a, b: bl } = this.len;
    const to = T.clone().sub(S); let d = to.length();
    d = clamp(d, Math.abs(a - bl) + .01, (a + bl) * .995);
    const dir = to.normalize();
    const cosA = clamp((a * a + d * d - bl * bl) / (2 * a * d), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    // elbow bends toward the pole: default down and slightly out
    const sideSign = side === 'R' ? -1 : 1;
    const P = (pole ? pole.clone() : new THREE.Vector3(sideSign * .4, -1, -.3)).applyQuaternion(this.group.quaternion);
    const n = P.sub(dir.clone().multiplyScalar(P.dot(dir))).normalize();
    const E = S.clone().addScaledVector(dir, a * cosA).addScaledVector(n, a * sinA);
    const Tn = S.clone().addScaledVector(dir, d);
    this.aim(b[`upperarm_${s}`], this.ax[`upperarm_${s}`], E.clone().sub(S), w);
    const E2 = b[`lowerarm_${s}`].getWorldPosition(new THREE.Vector3());
    this.aim(b[`lowerarm_${s}`], this.ax[`lowerarm_${s}`], Tn.sub(E2), w);
  }

  updateLook(dt, pose) {
    const b = this.bones, head = b.Head;
    const hp = head.getWorldPosition(_v4);
    let want = 0;
    const bodyQ = this.group.quaternion;
    const desired = _v3.set(0, 0, 1).applyQuaternion(bodyQ);
    if (this.look) {
      const t = this.look();
      const d = t.clone().sub(hp);
      const local = d.applyQuaternion(bodyQ.clone().invert());
      const yaw = clamp(Math.atan2(local.x, local.z), -1.2, 1.2);
      const pitch = clamp(Math.atan2(local.y, Math.hypot(local.x, local.z)), this.typing ? -.9 : -.6, .5);          // (down at a phone in the hand)
      desired.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).applyQuaternion(bodyQ);
      want = 1;
    }
    spring(this, 'lookW', want, dt, 6);
    // (the first time, they are already facing forward; and from one side to the far other the head turns round, never up and over)
    if (!this.looked) { this.looked = true; this.lookDir.set(0, 0, 1).applyQuaternion(bodyQ); }
    if (this.lookDir.dot(desired) < 0) { const f = new THREE.Vector3(0, 0, 1).applyQuaternion(bodyQ); if (f.dot(this.lookDir) > -.5) desired.lerp(f, .6).normalize(); }
    springV(this.lookDir, desired, dt, 8); this.lookDir.normalize();
    if (this.lookW > .001) {
      // the shoulders hang from the neck in this skeleton: keep them (and the arms) where the
      // animation has them when the neck turns, as a real neck turn doesn't swing the arms
      const cl = this.clavicles ||= ['L', 'R'].map(sd => b.neck_01.children.find(c => /Clavicle/i.test(c.name) && c.name.includes(`${sd}_`))).filter(Boolean);
      const keep = cl.map(c => c.getWorldQuaternion(new THREE.Quaternion()));
      this.aim(b.neck_01, this.neckFwd, this.lookDir, .35 * this.lookW);
      cl.forEach((c, i) => { c.parent.getWorldQuaternion(_q1); c.quaternion.copy(_q1.invert().multiply(keep[i])); c.updateMatrixWorld(true); });
      this.aim(head, this.headFwd, this.lookDir, .8 * this.lookW);
    }
    // headRest { roll, pitch }: the head laid to one side (on a shoulder); it eases in and out
    const hr = this.headLay ||= { roll: 0, pitch: 0 }; spring(hr, 'roll', this.headRest?.roll || 0, dt, 6); spring(hr, 'pitch', this.headRest?.pitch || 0, dt, 6);
    const jo = this.jolt?.head;                                        // a start (everyday.js): the head jerks back, whatever else it is doing
    if (jo) { const h0 = pose?.head || hr, w0 = pose?.head ? pose.w : 1; pose = { ...pose, w: 1, head: { yaw: (h0.yaw || 0) * w0 + jo.yaw, pitch: (h0.pitch || 0) * w0 + jo.pitch, roll: (h0.roll || 0) * w0 } }; }
    if (!pose?.head && Math.abs(hr.roll) + Math.abs(hr.pitch) > .002) pose = { w: 1, head: hr };
    if (pose?.head) {
      const { yaw = 0, pitch = 0, roll = 0 } = pose.head;
      const right = _v1.set(1, 0, 0).applyQuaternion(bodyQ);
      const fwd = _v2.set(0, 0, 1).applyQuaternion(bodyQ);
      const R = new THREE.Quaternion().setFromAxisAngle(UP, yaw * pose.w)
        .multiply(new THREE.Quaternion().setFromAxisAngle(right, pitch * pose.w))
        .multiply(new THREE.Quaternion().setFromAxisAngle(fwd, roll * pose.w));
      head.parent.getWorldQuaternion(_q1);
      head.quaternion.premultiply(_q1.clone().invert().multiply(R).multiply(_q1));
      head.updateMatrixWorld(true);
    }
  }

  // Gesture shapes. Arm targets are in body space (metres; x = the person's left, y up, z forward).
  gesturePose(g, time) {
    const k = g.t / g.d, H = this.H;
    const w = Math.min(1, g.t / .25, (g.d - g.t) / .3);
    const t = g.t;
    const R = -1, L = 1;                 // x sign for each side
    // shoulder height (sitting: where the shoulder really is, or every gesture would be made far too high)
    const sat = this.seated, sh = sat ? this.group.worldToLocal(this.shoulderWorld('R')).y : .82 * H;
    switch (g.name) {
      case 'nod': return { w, head: { pitch: Math.sin(t * 9) * .22 } };
      case 'shake': return { w, head: { yaw: Math.sin(t * 9) * .35 } };
      case 'laugh': return { w, head: { pitch: -.18 + Math.sin(t * 14) * .05, roll: .06 } };
      case 'think': return { w, head: { roll: .12, pitch: -.08 }, arms: { R: { at: [R * .05, sh + .02, .16], pole: new THREE.Vector3(-.3, -1, 0) } } };
      case 'wave': if (sat) return { w, head: { roll: .04 }, arms: { R: { at: [R * (.27 + Math.sin(t * 10) * .045), sh + .17, .24], pole: new THREE.Vector3(-.5, -1, 0) } } };   // elbow bent and low, the hand beside the face
        return { w, head: { roll: .05 }, arms: { R: { at: [R * (.36 + Math.sin(t * 11) * .07), sh + .32, .14], pole: new THREE.Vector3(-1, -.6, 0) } } };
      case 'palmNo': return { w, head: { yaw: Math.sin(t * 8) * .22 }, arms: { R: { at: [R * (.08 + Math.sin(t * 10) * .05), sh - .02, .4], pole: new THREE.Vector3(-1, -.5, 0) } } };
      case 'thumbsUp': return { w, head: { pitch: .08 }, arms: { R: { at: [R * .16, sh - .12, .38], pole: new THREE.Vector3(-1, -1, 0) } } };
      case 'shrug': return { w, head: { roll: .14 }, arms: {
        R: { at: [R * .38, sh - .42, .22], pole: new THREE.Vector3(-1, -.3, -.5) },
        L: { at: [L * .38, sh - .42, .22], pole: new THREE.Vector3(1, -.3, -.5) } } };
      case 'beckon': return { w, head: { pitch: Math.sin(t * 6) * .06 }, arms: { R: { at: [R * .2, sh - .15, .3 + Math.sin(t * 9) * .1], pole: new THREE.Vector3(-1, -1, 0) } } };
      case 'pointSelf': return { w, head: { pitch: .1 }, arms: { R: { at: [R * .02, sh - .14, .16], pole: new THREE.Vector3(-1, -1, 0) } } };
      case 'welcome': return { w, head: { pitch: -.05, roll: .05 }, arms: {
        R: { at: [R * .36, sh - .5, .34], pole: new THREE.Vector3(-.6, -1, -.4) },
        L: { at: [L * .36, sh - .5, .34], pole: new THREE.Vector3(.6, -1, -.4) } } };
      default: return { w };
    }
  }
}

export class Human extends Rigged {
  static async create(o) {
    const [body, anims] = await Promise.all([
      load(P + (o.build === 'f' ? 'Superhero_Female_FullBody.gltf' : 'Superhero_Male_FullBody.gltf')),
      load('./assets/anim/UAL1_Standard.glb'),
    ]);
    const hair = o.hairStyle ? await load(P + o.hairStyle + '.gltf') : null;
    const beard = o.beard ? await load(P + 'Hair_Beard.gltf') : null;
    return new Human(o, body, anims, [hair, beard].filter(Boolean));
  }

  constructor(o, body, anims, extras) {
    o = { hairColor: '#4a3426', ...o };
    super(new THREE.Group());
    this.name = o.name;
    this.voice = o.voice || {}; this.eleven = o.eleven;
    this.color = o.color || o.top || '#555';
    this.initRig();

    const model = this.model = SkeletonUtils.clone(body.scene);
    this.group.add(model);
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const H = this.H = o.heightM || (o.build === 'f' ? 1.66 : 1.78) * (o.height || 1);
    const s = H / (box.max.y - box.min.y);
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s;
    model.updateMatrixWorld(true);

    const bones = this.bones = {};
    model.traverse(n => {
      if (n.isBone) bones[n.name] = n;
      if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false; }
      if (n.isSkinnedMesh && /Superhero/i.test(n.material.name)) dressBody(n, { ...o, H });
      if (n.isMesh && /Hair/i.test(n.material?.name) && o.hairColor) { n.material = n.material.clone(); n.material.color.set(o.hairColor); }
    });

    // Hair and beard come modelled in place for the bind pose: parent them to the head bone.
    const head = bones.Head;
    const inv = new THREE.Matrix4().copy(head.matrixWorld).invert();
    const modelInv = new THREE.Matrix4().copy(model.matrixWorld).invert();
    for (const g of extras) {
      const piece = g.scene.clone(true);
      piece.traverse(n => {
        if (!n.isMesh) return;
        n.castShadow = true;
        n.material = n.material.clone();
        if (o.hairColor) n.material.color.set(o.hairColor);
      });
      // piece is in model space (bind pose): bring it into head-bone space
      const holder = new THREE.Group();
      holder.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, model.matrixWorld));
      holder.add(piece);
      head.add(holder);
    }
    void modelInv;

    // The base bodies are superhero-athletic: slim chest and arms toward everyday proportions.
    // (Bones are long along local y, so x/z scale changes thickness only; the neck undoes the chest scale for the head.)
    const slim = o.build === 'f' ? { chest: .95, arm: .9 } : { chest: .9, arm: .82 };
    bones.spine_03.scale.set(slim.chest, 1, slim.chest);
    bones.neck_01.scale.set(1 / slim.chest, 1, 1 / slim.chest);
    for (const side of ['l', 'r']) {
      bones[`upperarm_${side}`].scale.set(slim.arm, 1, slim.arm);
      bones[`hand_${side}`].scale.set(1 / slim.arm * .95, 1, 1 / slim.arm * .95);
    }
    model.updateMatrixWorld(true);

    // A hand anchor for holding things (palm centre, slightly in front).
    for (const side of ['L', 'R']) {
      const hand = bones[`hand_${side.toLowerCase()}`];
      const anchor = new THREE.Object3D();
      const mid = bones[`middle_01_${side.toLowerCase()}`];
      anchor.position.copy(mid.position).multiplyScalar(.9);
      hand.add(anchor);
      this[`hand${side}`] = anchor;
    }

    // Bone axes measured in the bind pose: "along the bone" (toward its child) and "forward" for the head.
    const axis = (b, child) => child.position.clone().normalize();
    this.ax = {
      upperarm_l: axis(bones.upperarm_l, bones.lowerarm_l), upperarm_r: axis(bones.upperarm_r, bones.lowerarm_r),
      lowerarm_l: axis(bones.lowerarm_l, bones.hand_l), lowerarm_r: axis(bones.lowerarm_r, bones.hand_r),
      thigh_l: axis(bones.thigh_l, bones.calf_l), thigh_r: axis(bones.thigh_r, bones.calf_r),
      calf_l: axis(bones.calf_l, bones.foot_l), calf_r: axis(bones.calf_r, bones.foot_r),
    };
    const fwdLocal = b => { const q = b.getWorldQuaternion(new THREE.Quaternion()).invert(); return new THREE.Vector3(0, 0, 1).applyQuaternion(q); };
    this.headFwd = fwdLocal(bones.Head); this.neckFwd = fwdLocal(bones.neck_01);
    const wp = b => b.getWorldPosition(new THREE.Vector3());
    this.len = {
      a: wp(bones.upperarm_r).distanceTo(wp(bones.lowerarm_r)),
      b: wp(bones.lowerarm_r).distanceTo(wp(bones.hand_r)),
    };
    this.eyeHeight = wp(bones.Head).y + .09 * H / 1.75;

    // Animation: idle, walk and talk loops, cross-faded by what the person is doing.
    this.mixer = new THREE.AnimationMixer(model);
    const clip = name => {
      const c = anims.animations.find(a => a.name === name).clone();
      c.tracks = c.tracks.filter(t => t.name.endsWith('.quaternion'));   // rotations only: fits any body size
      return c;
    };
    this.actions = {};
    for (const [k, n] of Object.entries({ idle: 'Idle_Loop', walk: 'Walk_Loop', talk: 'Idle_Talking_Loop' })) {
      const a = this.mixer.clipAction(clip(n));
      a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0);
      a.time = Math.random() * a.getClip().duration;
      this.actions[k] = a;
    }
    this.weights = { idle: 1, walk: 0, talk: 0 };
    // finger bones' bind pose is an open hand: we ease the animated fists toward it
    this.fingers = [];
    model.traverse(n => { if (n.isBone && /^(index|middle|ring|pinky|thumb)_0[123]_/.test(n.name)) this.fingers.push([n, n.quaternion.clone()]); });
    this.lookDir = new THREE.Vector3(0, 0, 1);
    this.lookW = 0;
  }

  updateBody(dt) {
    // locomotion blend
    const walking = this.speed > .08;
    const goal = { idle: walking ? 0 : (this.talking ? .25 : 1), walk: walking ? 1 : 0, talk: !walking && this.talking ? .75 : 0 };
    for (const k in goal) {
      this.weights[k] += (goal[k] - this.weights[k]) * smooth(dt, 6);
      this.actions[k].setEffectiveWeight(this.weights[k]);
    }
    this.actions.walk.timeScale = walking ? clamp(this.speed / 1.15, .5, 2.2) : 1;
    this.mixer.update(dt);
    for (const [bone, rest] of this.fingers) bone.quaternion.slerp(rest, this.holding ? .2 : .55);
    this.model.updateMatrixWorld(true);

    // The library's idle is an athletic, wide stance: pull it toward a relaxed everyday stand.
    const relax = this.weights.idle + this.weights.talk * .6;
    if (relax > .02) {
      const q = this.group.quaternion, b = this.bones;
      for (const [side, sx] of [['l', 1], ['r', -1]]) {
        this.aim(b[`thigh_${side}`], this.ax[`thigh_${side}`], _v4.set(sx * .05, -1, .02).applyQuaternion(q), .7 * relax);
        this.aim(b[`calf_${side}`], this.ax[`calf_${side}`], _v4.set(sx * .01, -1, -.03).applyQuaternion(q), .7 * relax);
        this.aim(b[`upperarm_${side}`], this.ax[`upperarm_${side}`], _v4.set(sx * .16, -1, .03).applyQuaternion(q), .55 * this.weights.idle);
        this.aim(b[`lowerarm_${side}`], this.ax[`lowerarm_${side}`], _v4.set(sx * .05, -1, .25).applyQuaternion(q), .45 * this.weights.idle);
      }
    }

  }

}
