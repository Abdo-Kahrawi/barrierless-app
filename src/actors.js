// Characters: stylised (not photoreal) people with jointed limbs, faces, blinking and
// arm IK so hands really reach things; a squirrel that sits up to eat; apples.
import * as THREE from 'three';

export const mat = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true, ...extra });
const soft = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...extra });
const cloth = color => new THREE.MeshPhysicalMaterial({
  color, roughness: .92, sheen: .6, sheenRoughness: .7,
  sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .35),
});

const smooth = (dt, rate) => 1 - Math.exp(-dt * rate);
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DOWN = new THREE.Vector3(0, -1, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _qInv = new THREE.Quaternion(), _e = new THREE.Euler();

function shadowAll(g) { g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); }

// A tapered limb hanging down from its joint, with a ball at the joint so bends look clean.
function limb(len, rTop, rBottom, material) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(rBottom, rTop, len, 14, 1, true);
  geo.translate(0, -len / 2, 0);
  g.add(new THREE.Mesh(geo, material));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(rTop, 14, 10), material));
  return g;
}

function lathe(profile, material, segments = 28) {
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments), material);
}

export function makeApple() {
  const g = new THREE.Group();
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xc81e1e, roughness: .35, clearcoat: .6, clearcoatRoughness: .4 });
  // apple shape: a lathe with the dimples at top and bottom
  const prof = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16, a = t * Math.PI;
    const r = Math.sin(a) * (1 - .12 * Math.pow(t, 3)) * .105 + (t < .08 || t > .92 ? 0 : .004);
    prof.push([Math.max(.001, r), -Math.cos(a) * .095 + (t > .9 ? -(t - .9) * .12 : 0) + (t < .1 ? (.1 - t) * .12 : 0)]);
  }
  const body = lathe(prof, skin, 20);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.006, .009, .07, 5), soft(0x5b3a1e));
  stem.position.y = .11; stem.rotation.z = .2;
  const leafGeo = new THREE.SphereGeometry(.04, 8, 6); leafGeo.scale(1, .18, .45);
  const leaf = new THREE.Mesh(leafGeo, soft(0x4f9a35, { side: THREE.DoubleSide }));
  leaf.position.set(.04, .13, 0); leaf.rotation.z = .5;
  g.add(body, stem, leaf);
  shadowAll(g);
  g.userData.skin = skin;
  return g;
}

class Actor {
  constructor(group) {
    this.group = group;
    this.targetYaw = 0;
    this.speed = 0;      // current walking speed (m/s), set by the director
    this.goal = null;    // walk target, handled by the director
    this.radius = .3;
  }
  setYaw(y) { this.targetYaw = y; this.group.rotation.y = y; }
  faceYaw(y) { this.targetYaw = y; }
  turn(dt) { const r = this.group.rotation; r.y += angleTo(r.y, this.targetYaw) * smooth(dt, 5); }
}

export class Person extends Actor {
  constructor({ name, voice, shirt = '#d9644a', pants = '#3b4f7a', shoes = '#eeeeee', skin = '#e8b896',
    hair = '#4a2a17', eyes = '#4b3621', build = 'm', hairStyle = 'short', height = 1 }) {
    const g = new THREE.Group();
    super(g);
    Object.assign(this, { name, voice: voice || {}, color: shirt });
    this.talking = false;
    this.holding = null;
    this.walkAmt = 0;
    this.phase = Math.random() * 6;
    this.blinkAt = 1 + Math.random() * 3;
    this.look = null;          // () => world position the head should look at
    this.ik = { L: null, R: null };
    this.radius = .3;
    const f = build === 'f';

    const skinM = soft(skin, { roughness: .6 });
    const shirtM = cloth(shirt), pantsM = cloth(pants), shoeM = soft(shoes, { roughness: .5 });
    const hairM = soft(hair, { roughness: .55 });

    this.body = new THREE.Group(); this.body.scale.setScalar(height); g.add(this.body);
    this.hips = new THREE.Group(); this.hips.position.y = .94; this.body.add(this.hips);

    // pelvis (trousers) and torso (shirt)
    const pelvis = lathe([[0, -.12], [.1, -.13], [f ? .155 : .145, -.07], [f ? .152 : .148, .0], [f ? .15 : .148, .05], [0, .06]], pantsM);
    pelvis.scale.z = .7; this.hips.add(pelvis);
    this.torso = new THREE.Group(); this.hips.add(this.torso);
    const torsoProfile = f
      ? [[0, -.03], [.155, -.03], [.16, .04], [.128, .17], [.135, .26], [.158, .36], [.16, .43], [.15, .49], [.07, .55], [0, .555]]
      : [[0, -.03], [.15, -.03], [.152, .06], [.145, .17], [.158, .3], [.175, .4], [.18, .46], [.16, .51], [.075, .555], [0, .56]];
    const chest = lathe(torsoProfile, shirtM);
    chest.scale.z = .66;
    this.torso.add(chest);
    for (const s of [-1, 1]) {   // rounded shoulders
      const sh = new THREE.Mesh(new THREE.SphereGeometry(.062, 14, 10), shirtM);
      sh.position.set(s * (f ? .15 : .17), .475, 0); sh.scale.set(1, .9, .85); this.torso.add(sh);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.045, .052, .12, 12), skinM);
    neck.position.y = .58; this.torso.add(neck);
    const collar = new THREE.Mesh(new THREE.TorusGeometry(.058, .014, 8, 20), shirtM);
    collar.rotation.x = Math.PI / 2; collar.position.y = .545; this.torso.add(collar);

    // head
    this.head = new THREE.Group(); this.head.position.y = .63; this.head.rotation.order = 'YXZ';
    this.torso.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.105, 28, 20), skinM);
    skull.scale.set(.9, 1.08, 1); skull.position.y = .115; this.head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(.078, 20, 14), skinM);
    jaw.scale.set(f ? .92 : 1, .85, 1); jaw.position.set(0, .06, .018); this.head.add(jaw);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(.024, 10, 8), skinM);
      ear.scale.set(.45, 1, .75); ear.position.set(s * .094, .11, -.005); this.head.add(ear);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.017, 10, 8), skinM);
    nose.scale.set(.85, 1.1, 1.3); nose.position.set(0, .098, .104); this.head.add(nose);

    this.eyes = [];
    const white = soft('#f7f4ef', { roughness: .3 }), iris = soft(eyes, { roughness: .3 }), pupil = soft('#0c0c0c');
    for (const s of [-1, 1]) {
      const e = new THREE.Group(); e.position.set(s * .037, .125, .085);
      const w = new THREE.Mesh(new THREE.SphereGeometry(.019, 14, 10), white); w.scale.z = .55;
      const i = new THREE.Mesh(new THREE.SphereGeometry(.0115, 12, 8), iris); i.position.z = .0085; i.scale.z = .45;
      const p = new THREE.Mesh(new THREE.SphereGeometry(.006, 8, 6), pupil); p.position.z = .0125; p.scale.z = .4;
      e.add(w, i, p); this.head.add(e); this.eyes.push(e);
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(.005, .028, 4, 8), hairM);
      brow.rotation.z = Math.PI / 2 + s * -.12; brow.position.set(s * .038, .152, .094); this.head.add(brow);
    }
    this.mouth = new THREE.Mesh(new THREE.SphereGeometry(.02, 14, 8), soft('#7a2f2f'));
    this.mouth.scale.set(1.25, .22, .4); this.mouth.position.set(0, .058, .093); this.head.add(this.mouth);

    // hair
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.113, 28, 18, 0, Math.PI * 2, 0, Math.PI * .52), hairM);
    cap.scale.set(.93, 1.08, 1.04); cap.position.set(0, .122, -.006); cap.rotation.x = -.38;
    this.head.add(cap);
    if (hairStyle === 'long') {
      const back = new THREE.Mesh(new THREE.CapsuleGeometry(.092, .16, 8, 18), hairM);
      back.scale.set(1.08, 1, .55); back.position.set(0, .04, -.055); this.head.add(back);
      for (const s of [-1, 1]) {       // side locks framing the face
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(.028, .12, 6, 10), hairM);
        lock.position.set(s * .088, .06, .01); lock.rotation.z = s * .08; this.head.add(lock);
      }
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(.1, 20, 10, 0, Math.PI * 2, 0, Math.PI * .3), hairM);
      fringe.position.set(0, .13, .012); fringe.rotation.x = .55; fringe.scale.set(.95, 1, 1); this.head.add(fringe);
    } else {
      const back = new THREE.Mesh(new THREE.SphereGeometry(.104, 20, 14, 0, Math.PI * 2, Math.PI * .35, Math.PI * .3), hairM);
      back.position.set(0, .115, -.012); back.rotation.x = -.5; this.head.add(back);
    }

    // arms: shoulder -> elbow -> hand (hand.grip is where held things go)
    const sleeveM = shirtM, forearmM = f ? shirtM : skinM;
    this.arms = {};
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const shoulder = new THREE.Group(); shoulder.position.set(s * (f ? .175 : .195), .475, 0);
      const upper = limb(.28, f ? .047 : .053, .042, sleeveM); shoulder.add(upper);
      const elbow = new THREE.Group(); elbow.position.y = -.28; shoulder.add(elbow);
      elbow.add(limb(.25, .04, .032, forearmM));
      const hand = new THREE.Group(); hand.position.y = -.25; elbow.add(hand);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(.042, 14, 10), skinM);
      palm.scale.set(.62, 1.15, .42); palm.position.y = -.045; hand.add(palm);
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(.012, .03, 4, 8), skinM);
      thumb.position.set(-s * .02, -.04, .022); thumb.rotation.z = -s * .5; hand.add(thumb);
      const grip = new THREE.Group(); grip.position.set(0, -.09, .05); hand.add(grip);
      this.torso.add(shoulder);
      this.arms[side] = { shoulder, elbow, hand, grip, s, upperLen: .28, foreLen: .25 + .06 };
    }
    this.handR = this.arms.R.grip;

    // legs: hip -> knee -> ankle
    this.legs = {};
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const hip = new THREE.Group(); hip.position.set(s * .085, -.05, 0);
      hip.add(limb(.43, .072, .052, pantsM));
      const knee = new THREE.Group(); knee.position.y = -.43; hip.add(knee);
      knee.add(limb(.42, .052, .04, pantsM));
      const ankle = new THREE.Group(); ankle.position.y = -.42; knee.add(ankle);
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(.045, .12, 6, 12), shoeM);
      shoe.rotation.x = Math.PI / 2; shoe.scale.set(1.05, 1, .8); shoe.position.set(0, -.045, .045); ankle.add(shoe);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(.085, .015, .2), soft('#3a3a3a'));
      sole.position.set(0, -.08, .045); ankle.add(sole);
      this.hips.add(hip);
      this.legs[side] = { hip, knee, ankle, s };
    }
    shadowAll(g);
  }

  // ----- API used by the director -----
  setIK(side, targetFn, pole) { this.ik[side] = targetFn ? { fn: targetFn, pole } : null; }
  holdPose(side = 'R') {      // carrying something in front of the body
    const s = side === 'R' ? 1 : -1;
    this.setIK(side, () => this.group.localToWorld(_v3.set(s * .16, 1.02, .3)).clone());
  }
  focus(v = new THREE.Vector3()) { return this.head.localToWorld(v.set(0, .12, .05)); }
  mouthWorld(v = new THREE.Vector3()) { return this.head.localToWorld(v.set(0, .06, .1)); }
  headForward(v = new THREE.Vector3()) { return v.set(0, 0, 1).transformDirection(this.head.matrixWorld); }
  shoulderWorld(side = 'R', v = new THREE.Vector3()) { return this.arms[side].shoulder.getWorldPosition(v); }

  // Two-bone IK: aim the upper arm and forearm so the grip lands on `target` (world space).
  solveArm(arm, target, pole) {
    const L1 = arm.upperLen, L2 = arm.foreLen;
    const t = this.torso.worldToLocal(_v1.copy(target));
    const sh = arm.shoulder.position;
    const d = _v2.subVectors(t, sh);
    const dist = clamp(d.length(), .05, (L1 + L2) * .995);
    d.normalize();
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const p = pole ? _v3.set(arm.s * pole[0], pole[1], pole[2]) : _v3.set(arm.s * .55, -.7, -.45);
    p.addScaledVector(d, -p.dot(d)).normalize();
    const elbowPos = new THREE.Vector3().copy(sh).addScaledVector(d, a).addScaledVector(p, h);
    const upperDir = elbowPos.clone().sub(sh).normalize();
    const qUpper = new THREE.Quaternion().setFromUnitVectors(DOWN, upperDir);
    const wrist = new THREE.Vector3().copy(sh).addScaledVector(d, dist);
    const foreDir = wrist.sub(elbowPos).normalize().applyQuaternion(_qInv.copy(qUpper).invert());
    const qFore = new THREE.Quaternion().setFromUnitVectors(DOWN, foreDir);
    return [qUpper, qFore];
  }

  update(dt, time) {
    this.turn(dt);
    const k = smooth(dt, 10);
    const moving = this.speed > .05;
    this.walkAmt += ((moving ? 1 : 0) - this.walkAmt) * smooth(dt, 6);
    const w = this.walkAmt;
    this.phase += dt * Math.max(this.speed, .0) * (Math.PI * 2 / 1.4);
    const p = this.phase;

    // legs
    for (const [side, leg] of Object.entries(this.legs)) {
      const lp = side === 'L' ? p : p + Math.PI;
      const thigh = -Math.sin(lp) * .42 * w;
      const knee = w * (.06 + .75 * Math.max(0, Math.cos(lp))) + (1 - w) * .02;
      leg.hip.rotation.x += (thigh - leg.hip.rotation.x) * k;
      leg.knee.rotation.x += (knee - leg.knee.rotation.x) * k;
      leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) * .7;
    }
    const breath = Math.sin(time * 1.7 + this.phase * .0);
    this.hips.position.y = .94 - w * (.018 + .014 * Math.cos(2 * p)) - (1 - w) * .005;
    this.hips.rotation.y = Math.sin(p) * .07 * w;
    this.torso.rotation.y = -Math.sin(p) * .1 * w;
    this.torso.rotation.x = .04 * w + breath * .008;
    this.torso.rotation.z = Math.sin(time * .6) * .012 * (1 - w);   // idle weight shift
    this.torso.scale.set(1, 1 + breath * .006, 1);

    // arms: IK if there is a target, otherwise walk swing / relaxed
    this.group.updateMatrixWorld(true);
    for (const [side, arm] of Object.entries(this.arms)) {
      let qU, qF;
      const ik = this.ik[side];
      if (ik) {
        [qU, qF] = this.solveArm(arm, ik.fn(), ik.pole);
      } else {
        const ap = side === 'L' ? p + Math.PI : p;
        const swing = -Math.sin(ap) * .38 * w;
        qU = new THREE.Quaternion().setFromEuler(_e.set(swing, 0, arm.s * (.09 + .02 * breath)));
        qF = new THREE.Quaternion().setFromEuler(_e.set(-(.18 + w * .25 * (1 + Math.sin(ap)) / 2), 0, 0));
      }
      arm.shoulder.quaternion.slerp(qU, k);
      arm.elbow.quaternion.slerp(qF, k);
    }

    // head: look at a target within neck limits, small talking nods
    let yaw = 0, pitch = 0;
    if (this.look) {
      const tl = this.torso.worldToLocal(_v1.copy(this.look()));
      const dx = tl.x - this.head.position.x, dy = tl.y - (this.head.position.y + .12), dz = tl.z;
      yaw = clamp(Math.atan2(dx, dz), -1.2, 1.2);
      pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -.6, .6);
    }
    if (this.talking) pitch += Math.sin(time * 9) * .035;
    const hk = smooth(dt, 6);
    this.head.rotation.y += (yaw - this.head.rotation.y) * hk;
    this.head.rotation.x += (pitch - this.head.rotation.x) * hk;

    // face: blinking and mouth
    this.blinkAt -= dt;
    const blinking = this.blinkAt < 0;
    if (this.blinkAt < -.12) this.blinkAt = 2 + Math.random() * 4;
    for (const e of this.eyes) e.scale.y = blinking ? .1 : 1;
    const open = this.talking ? .3 + Math.abs(Math.sin(time * 15) * Math.sin(time * 6.3)) * 1.6 : .22;
    this.mouth.scale.y += (open - this.mouth.scale.y) * smooth(dt, 20);
  }
}

export class Squirrel extends Actor {
  constructor() {
    const g = new THREE.Group();
    super(g);
    this.radius = .18;
    this.nibbling = false;
    this.sit = 0; this.sitTarget = 0;
    this.phase = 0;
    const fur = soft(0xa65a2a, { roughness: .9 }), belly = soft(0xf0d2ad, { roughness: .9 });
    const dark = soft(0x111111, { roughness: .2 }), tailM = soft(0xb8692f, { roughness: 1 });

    // `inner` pivots at the hind legs so the squirrel can sit up
    this.inner = new THREE.Group(); g.add(this.inner);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.1, 20, 14), fur);
    body.scale.set(.95, .9, 1.4); body.position.set(0, .11, .03); this.inner.add(body);
    const tummy = new THREE.Mesh(new THREE.SphereGeometry(.075, 16, 12), belly);
    tummy.scale.set(.9, 1, .7); tummy.position.set(0, .09, .1); this.inner.add(tummy);
    for (const s of [-1, 1]) {
      const haunch = new THREE.Mesh(new THREE.SphereGeometry(.055, 14, 10), fur);
      haunch.position.set(s * .06, .07, -.05); haunch.scale.set(.8, 1, 1.2); this.inner.add(haunch);
      const foot = new THREE.Mesh(new THREE.CapsuleGeometry(.018, .06, 4, 8), fur);
      foot.rotation.x = Math.PI / 2; foot.position.set(s * .06, .018, -.01); this.inner.add(foot);
    }
    this.paws = new THREE.Group(); this.paws.position.set(0, .16, .16); this.inner.add(this.paws);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(.014, .06, 4, 8), fur);
      arm.position.set(s * .035, .0, -.02); arm.rotation.x = .9; this.paws.add(arm);
    }

    this.head = new THREE.Group(); this.head.position.set(0, .2, .15); this.inner.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.065, 18, 14), fur); skull.scale.set(1, .95, 1.15);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(.035, 12, 10), belly); muzzle.position.set(0, -.018, .05);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.01, 8, 6), dark); nose.position.set(0, -.008, .083);
    this.head.add(skull, muzzle, nose);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.02, .055, 10), fur);
      ear.position.set(s * .033, .065, -.012); ear.rotation.z = -s * .15; this.head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.013, 10, 8), dark);
      eye.position.set(s * .04, .012, .045); this.head.add(eye);
      const shine = new THREE.Mesh(new THREE.SphereGeometry(.0035, 6, 4), soft(0xffffff, { emissive: 0xffffff }));
      shine.position.set(s * .043, .018, .056); this.head.add(shine);
    }

    // big bushy tail: overlapping spheres along an S curve
    this.tail = new THREE.Group(); this.tail.position.set(0, .09, -.12); this.inner.add(this.tail);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, .08, -.1), new THREE.Vector3(0, .22, -.13),
      new THREE.Vector3(0, .34, -.08), new THREE.Vector3(0, .4, .02)]);
    for (let i = 0; i <= 12; i++) {
      const t = i / 12, pt = curve.getPoint(t);
      const r = .035 + Math.sin(t * Math.PI) * .045 + t * .01;
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), tailM);
      s.position.copy(pt); this.tail.add(s);
    }
    g.scale.setScalar(1.5);   // a little larger than life so it reads from a few metres away
    shadowAll(g);
  }

  focus(v = new THREE.Vector3()) { return this.head.getWorldPosition(v); }

  update(dt, time) {
    this.turn(dt);
    const moving = this.speed > .05;
    if (moving) this.phase += dt * 15;
    this.sit += (this.sitTarget - this.sit) * smooth(dt, 6);
    this.inner.rotation.x = -this.sit * 1.0;
    this.head.rotation.x = this.sit * .75 + (this.nibbling ? Math.sin(time * 26) * .08 : 0);
    this.inner.position.y = moving ? Math.abs(Math.sin(this.phase)) * .07 : 0;
    this.tail.rotation.x = Math.sin(time * 2.1) * .07 + this.sit * .6 + (moving ? Math.sin(this.phase) * .2 : 0);
  }
}
