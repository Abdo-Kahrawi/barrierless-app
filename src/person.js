// Stylised but human characters: layered clothing, fingers, faces with eyelids and lips,
// natural idle and walking motion, arm IK, and body-language gestures (nod, shake, wave, ...).
import * as THREE from 'three';
import { Actor } from './actors.js';

const soft = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .7, ...extra });
const cloth = (color, extra = {}) => new THREE.MeshPhysicalMaterial({
  color, roughness: .92, sheen: .7, sheenRoughness: .7,
  sheenColor: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), .35), ...extra,
});
const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();

const smooth = (dt, rate) => 1 - Math.exp(-dt * rate);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t * t * (3 - 2 * t);
const DOWN = new THREE.Vector3(0, -1, 0);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _qInv = new THREE.Quaternion(), _e = new THREE.Euler();

function limb(len, rTop, rBottom, material, open = true) {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(rBottom, rTop, len, 16, 1, open);
  geo.translate(0, -len / 2, 0);
  g.add(new THREE.Mesh(geo, material));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(rTop, 16, 10), material));
  return g;
}
const lathe = (profile, material, segs = 32, phiStart = 0, phiLength = Math.PI * 2) =>
  new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segs, phiStart, phiLength), material);
const radiusAt = (profile, y) => {
  for (let i = 1; i < profile.length; i++) {
    const [r0, y0] = profile[i - 1], [r1, y1] = profile[i];
    if (y >= y0 && y <= y1) return r0 + (r1 - r0) * ((y - y0) / (y1 - y0 || 1));
  }
  return 0;
};

// Finger curl presets: [index, middle, ring, pinky, thumb]
const HAND_POSES = {
  relaxed: [.35, .45, .5, .55, .2],
  open: [.03, .03, .05, .08, -.1],
  grip: [1.05, 1.1, 1.1, 1.1, .7],
  point: [0, 1.5, 1.5, 1.5, .9],
  fist: [1.5, 1.55, 1.55, 1.55, .9],
  thumbsUp: [1.5, 1.55, 1.55, 1.55, -.5],
};

// Gestures: each returns body offsets for a normalised time t (0..1) and envelope e.
const GESTURES = {
  nod: (t, e) => ({ head: { pitch: Math.sin(t * Math.PI * 4) * .22 * e } }),
  shake: (t, e) => ({ head: { yaw: Math.sin(t * Math.PI * 5) * .32 * e } }),
  wave: (t, e) => ({
    arm: { R: { at: [.36 + Math.sin(t * Math.PI * 7) * .07 * e, 1.66, .1], pole: [1, -.3, -.1], twist: 0 } },
    hand: { R: 'open' }, head: { roll: -.05 * e },
  }),
  palmNo: (t, e) => ({
    arm: { R: { at: [.09 + Math.sin(t * Math.PI * 5) * .045 * e, 1.3, .34], pole: [.8, -1, -.2], twist: 0 } },
    hand: { R: 'open' }, head: { yaw: Math.sin(t * Math.PI * 4) * .2 * e },
  }),
  thumbsUp: (t, e) => ({
    arm: { R: { at: [.17, 1.2, .32], pole: [.6, -1, 0], twist: -Math.PI / 2 } },
    hand: { R: 'thumbsUp' }, head: { pitch: Math.sin(t * Math.PI * 2) * .08 * e },
  }),
  shrug: (t, e) => ({
    arm: { R: { at: [.3, .98, .24], pole: [.6, -.6, -.6], twist: Math.PI / 2 }, L: { at: [-.3, .98, .24], pole: [.6, -.6, -.6], twist: Math.PI / 2 } },
    hand: { R: 'open', L: 'open' }, shoulders: .045 * e, head: { roll: .14 * e, pitch: -.04 * e },
  }),
  beckon: (t, e) => ({
    arm: { R: { at: [.22, 1.12, .44], pole: [.7, -1, -.1], twist: Math.PI / 2 } },
    hand: { R: Math.sin(t * Math.PI * 6) > 0 ? 'open' : 'grip' }, head: { pitch: -.05 * e },
  }),
  laugh: (t, e) => ({ head: { pitch: -.14 * e + Math.sin(t * Math.PI * 12) * .03 * e }, bounce: Math.abs(Math.sin(t * Math.PI * 10)) * .012 * e, mouth: .8 * e }),
  think: (t, e) => ({
    arm: { R: { at: [.06, 1.5, .18], pole: [.6, -1, -.2], twist: -Math.PI / 2 } },
    hand: { R: 'fist' }, head: { roll: .1 * e, pitch: .06 * e },
  }),
};

export class Person extends Actor {
  constructor(o) {
    const g = new THREE.Group();
    super(g);
    const {
      name, voice, build = 'm', height = 1, skin = '#e8b896', hair = '#4a2a17', hairStyle = 'short',
      eyes = '#4b3621', beard = null, glasses = false, lips = null,
      top = 'tshirt', shirt = '#d9644a', jacket = null, pants = '#3b4f7a', belt = '#3a2a1e', shoes = '#eeeeee',
    } = o;
    Object.assign(this, { name, voice: voice || {}, color: jacket || shirt });
    this.talking = false;
    this.holding = null;
    this.walkAmt = 0;
    this.seed = Math.random() * 100;
    this.phase = Math.random() * 6;
    this.blinkAt = 1 + Math.random() * 3;
    this.saccadeAt = 0; this.saccade = new THREE.Vector2();
    this.look = null;
    this.ik = { L: null, R: null };
    this.handPose = { L: 'relaxed', R: 'relaxed' };
    this.gestures = [];
    this.radius = .3;
    this.prevYaw = 0;
    const f = build === 'f';

    const skinM = soft(skin, { roughness: .58 });
    const shirtM = cloth(shirt), pantsM = cloth(pants), jacketM = jacket ? cloth(jacket, { side: THREE.DoubleSide }) : null;
    const hairM = soft(hair, { roughness: .55 }), shoeM = soft(shoes, { roughness: .45 });
    const lipM = soft(lips || shade(skin, .72), { roughness: .45 });
    const sleeveM = jacketM || shirtM;
    const longSleeves = top !== 'tshirt' || !!jacket;

    this.body = new THREE.Group(); this.body.scale.setScalar(height); g.add(this.body);
    this.hips = new THREE.Group(); this.hips.position.y = .94; this.body.add(this.hips);

    // ---- pelvis, belt, torso ----
    const pelvis = lathe([[0, -.12], [.1, -.13], [f ? .155 : .145, -.07], [f ? .152 : .148, 0], [f ? .148 : .147, .05], [0, .06]], pantsM);
    pelvis.scale.z = .7; this.hips.add(pelvis);
    const beltRing = new THREE.Mesh(new THREE.TorusGeometry(f ? .149 : .148, .011, 8, 32), soft(belt, { roughness: .4 }));
    beltRing.rotation.x = Math.PI / 2; beltRing.scale.y = .7; beltRing.position.y = .045; this.hips.add(beltRing);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(.03, .022, .008), soft('#c9b27a', { metalness: .8, roughness: .3 }));
    buckle.position.set(0, .045, .105); this.hips.add(buckle);

    this.torso = new THREE.Group(); this.hips.add(this.torso);
    const P = f
      ? [[0, -.02], [.152, -.02], [.156, .04], [.126, .17], [.134, .26], [.157, .36], [.158, .43], [.148, .49], [.07, .55], [0, .555]]
      : [[0, -.02], [.149, -.02], [.151, .06], [.145, .17], [.158, .3], [.176, .4], [.18, .46], [.16, .51], [.075, .555], [0, .56]];
    const chest = lathe(P, shirtM); chest.scale.z = .66; this.torso.add(chest);
    const hem = new THREE.Mesh(new THREE.TorusGeometry(radiusAt(P, .0), .008, 6, 32), cloth(shade(shirt, .85)));
    hem.rotation.x = Math.PI / 2; hem.scale.y = .66; hem.position.y = .0; this.torso.add(hem);

    // neckline by garment type
    const neckY = .545;
    if (top === 'shirt') {
      for (const s of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(.06, .045, .008), shirtM);
        c.position.set(s * .032, neckY + .005, .052); c.rotation.set(-.35, s * -.5, s * .55); this.torso.add(c);
      }
      for (let i = 0; i < 5; i++) {            // buttons down the front
        const y = .45 - i * .09, z = radiusAt(P, y) * .66 + .002;
        const b = new THREE.Mesh(new THREE.SphereGeometry(.006, 8, 6), soft('#f4f1ea'));
        b.position.set(0, y, z); b.scale.z = .5; this.torso.add(b);
      }
    } else {
      const neckband = new THREE.Mesh(new THREE.TorusGeometry(.058, top === 'sweater' ? .015 : .009, 8, 24), cloth(shade(shirt, .82)));
      neckband.rotation.x = Math.PI / 2; neckband.position.y = neckY; this.torso.add(neckband);
    }

    // open jacket over the top: a slightly bigger shell with a gap at the front, plus lapels
    if (jacketM) {
      const J = [[.158, -.13], ...P.slice(1, -2).map(([r, y]) => [r * 1.075 + .004, y]), [.11, .53], [.075, .56]];
      const shell = lathe(J, jacketM, 32, .42, Math.PI * 2 - .84);
      shell.scale.z = .68; this.torso.add(shell);
      for (const s of [-1, 1]) {
        const lapel = new THREE.Mesh(new THREE.BoxGeometry(.045, .2, .008), jacketM);
        lapel.position.set(s * .062, .42, radiusAt(P, .42) * .68 + .012); lapel.rotation.set(-.12, 0, s * .32); this.torso.add(lapel);
        const pocket = new THREE.Mesh(new THREE.BoxGeometry(.07, .008, .01), cloth(shade(jacket, .7)));
        pocket.position.set(s * .095, .1, radiusAt(P, .1) * .7 + .01); this.torso.add(pocket);
      }
    }
    for (const s of [-1, 1]) {                 // rounded shoulders
      const sh = new THREE.Mesh(new THREE.SphereGeometry(.064, 16, 12), sleeveM);
      sh.position.set(s * (f ? .15 : .17), .475, 0); sh.scale.set(1, .9, .85); this.torso.add(sh);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(.044, .05, .12, 16), skinM);
    neck.position.y = .58; this.torso.add(neck);

    // ---- head ----
    this.head = new THREE.Group(); this.head.position.y = .63; this.head.rotation.order = 'YXZ'; this.torso.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.105, 32, 24), skinM);
    skull.scale.set(.9, 1.08, 1); skull.position.y = .115; this.head.add(skull);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(.078, 24, 16), skinM);
    jaw.scale.set(f ? .9 : 1, .85, 1); jaw.position.set(0, .06, .018); this.head.add(jaw);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 10), skinM);
    chin.position.set(0, .03, .07); chin.scale.set(1.2, .9, .8); this.head.add(chin);
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(.024, 12, 10), skinM);
      ear.scale.set(.42, 1, .72); ear.position.set(s * .094, .11, -.005); this.head.add(ear);
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(.022, 12, 10), skinM); cheek.scale.set(1, .8, .6);
      cheek.position.set(s * .045, .085, .062); this.head.add(cheek);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.016, 12, 10), skinM);
    nose.scale.set(.9, 1.1, 1.3); nose.position.set(0, .096, .106); this.head.add(nose);
    const bridge = new THREE.Mesh(new THREE.CapsuleGeometry(.009, .03, 4, 8), skinM);
    bridge.position.set(0, .118, .1); bridge.rotation.x = .35; this.head.add(bridge);

    // eyes with lids that blink and gaze that follows what the person looks at
    this.eyes = []; this.lids = [];
    const white = soft('#f7f4ef', { roughness: .25 }), iris = soft(eyes, { roughness: .25 }), pupil = soft('#0b0b0b', { roughness: .1 });
    for (const s of [-1, 1]) {
      const socket = new THREE.Group(); socket.position.set(s * .037, .126, .083); this.head.add(socket);
      const ball = new THREE.Group(); socket.add(ball);
      const w = new THREE.Mesh(new THREE.SphereGeometry(.0185, 16, 12), white); w.scale.z = .6; ball.add(w);
      const i = new THREE.Mesh(new THREE.SphereGeometry(.011, 14, 10), iris); i.position.z = .0085; i.scale.z = .45; ball.add(i);
      const p = new THREE.Mesh(new THREE.SphereGeometry(.0055, 10, 8), pupil); p.position.z = .0128; p.scale.z = .4; ball.add(p);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(.0205, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), skinM);
      lid.scale.z = .66; socket.add(lid);
      const lash = new THREE.Mesh(new THREE.TorusGeometry(.0195, .0022, 4, 16, Math.PI), soft('#1a1310'));
      lash.rotation.x = -.35; lash.position.z = .003; socket.add(lash);
      this.eyes.push(ball); this.lids.push({ lid, lash });
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(.0055, .03, 4, 8), soft(beard || hair, { roughness: .8 }));
      brow.rotation.z = Math.PI / 2 + s * -.12; brow.position.set(s * .038, .153, .094); this.head.add(brow);
    }

    // mouth: interior + lips (lower lip drops when talking)
    this.mouthIn = new THREE.Mesh(new THREE.SphereGeometry(.017, 14, 8), soft('#3a1414'));
    this.mouthIn.scale.set(1.3, .15, .4); this.mouthIn.position.set(0, .056, .09); this.head.add(this.mouthIn);
    const upperLip = new THREE.Mesh(new THREE.CapsuleGeometry(.0065, .026, 4, 10), lipM);
    upperLip.rotation.z = Math.PI / 2; upperLip.position.set(0, .062, .094); this.head.add(upperLip);
    this.lowerLip = new THREE.Mesh(new THREE.CapsuleGeometry(.007, .022, 4, 10), lipM);
    this.lowerLip.rotation.z = Math.PI / 2; this.lowerLip.position.set(0, .051, .093); this.head.add(this.lowerLip);

    if (beard) {
      const bM = soft(beard, { roughness: .95 });
      const b = new THREE.Mesh(new THREE.SphereGeometry(.085, 24, 14, 0, Math.PI * 2, Math.PI * .5, Math.PI * .5), bM);
      b.position.set(0, .075, .02); b.scale.set(1.02, 1.05, 1.08); this.head.add(b);
      const mus = new THREE.Mesh(new THREE.CapsuleGeometry(.008, .034, 4, 10), bM);
      mus.rotation.z = Math.PI / 2; mus.position.set(0, .069, .097); this.head.add(mus);
    }
    if (glasses) {
      const gm = soft('#222', { roughness: .3, metalness: .5 });
      for (const s of [-1, 1]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(.022, .0028, 6, 20), gm);
        rim.position.set(s * .038, .126, .104); this.head.add(rim);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(.002, .002, .1, 4), gm);
        arm.rotation.x = Math.PI / 2; arm.position.set(s * .062, .128, .055); this.head.add(arm);
      }
      const br = new THREE.Mesh(new THREE.CylinderGeometry(.002, .002, .03, 4), gm);
      br.rotation.z = Math.PI / 2; br.position.set(0, .128, .106); this.head.add(br);
    }
    this.buildHair(hairStyle, hairM);

    // ---- arms with hands and fingers ----
    this.arms = {};
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const shoulder = new THREE.Group(); shoulder.position.set(s * (f ? .175 : .195), .475, 0);
      const upperM = longSleeves ? sleeveM : skinM;
      shoulder.add(limb(.28, f ? .047 : .053, .042, upperM));
      if (!longSleeves) {                          // short T-shirt sleeve
        const sl = new THREE.Mesh(new THREE.CylinderGeometry(.056, .062, .13, 16, 1, true), shirtM);
        sl.position.y = -.05; shoulder.add(sl);
      }
      const elbow = new THREE.Group(); elbow.position.y = -.28; shoulder.add(elbow);
      elbow.add(limb(.25, .04, .032, longSleeves ? sleeveM : skinM));
      if (longSleeves) {
        const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.037, .037, .035, 16, 1, true), jacketM ? cloth(shade(jacket, .8)) : cloth(shade(shirt, .85)));
        cuff.position.y = -.225; elbow.add(cuff);
      }
      const wrist = new THREE.Mesh(new THREE.SphereGeometry(.03, 12, 8), skinM); wrist.position.y = -.245; elbow.add(wrist);
      const hand = this.buildHand(s, skinM);
      hand.group.position.y = -.25; elbow.add(hand.group);
      this.torso.add(shoulder);
      this.arms[side] = { shoulder, elbow, hand, s, upperLen: .28, foreLen: .25 + .065, baseY: .475, twist: -s * Math.PI / 2 };
    }
    this.handR = this.arms.R.hand.grip;

    // ---- legs ----
    this.legs = {};
    for (const [side, s] of [['L', -1], ['R', 1]]) {
      const hip = new THREE.Group(); hip.position.set(s * .085, -.05, 0);
      hip.add(limb(.43, .074, .053, pantsM));
      const knee = new THREE.Group(); knee.position.y = -.43; hip.add(knee);
      knee.add(limb(.42, .053, .043, pantsM));
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(.047, .049, .04, 16, 1, true), cloth(shade(pants, .85)));
      cuff.position.y = -.4; knee.add(cuff);
      const ankle = new THREE.Group(); ankle.position.y = -.42; knee.add(ankle);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(.044, .12, 8, 14), shoeM);
      upper.rotation.x = Math.PI / 2; upper.scale.set(1.05, 1, .78); upper.position.set(0, -.045, .045); ankle.add(upper);
      const sole = new THREE.Mesh(new THREE.CapsuleGeometry(.046, .13, 6, 14), soft(shade(shoes, .45), { roughness: .9 }));
      sole.rotation.x = Math.PI / 2; sole.scale.set(1.08, 1, .25); sole.position.set(0, -.079, .045); ankle.add(sole);
      const lace = new THREE.Mesh(new THREE.BoxGeometry(.03, .004, .05), soft(shade(shoes, .7)));
      lace.position.set(0, -.01, .07); lace.rotation.x = -.5; ankle.add(lace);
      this.hips.add(hip);
      this.legs[side] = { hip, knee, ankle, s };
    }
    g.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  }

  buildHair(style, hairM) {
    const h = this.head;
    if (style === 'bald') return;
    if (style === 'curly') {
      for (let i = 0; i < 70; i++) {
        const a = Math.random() * Math.PI * 2, el = Math.random() * Math.PI * .55;
        if (Math.cos(a) > .55 && el > .38) continue;          // keep the forehead clear
        const v = new THREE.Vector3(Math.sin(el) * Math.sin(a), Math.cos(el), Math.sin(el) * Math.cos(a));
        const c = new THREE.Mesh(new THREE.SphereGeometry(.028 + Math.random() * .01, 8, 6), hairM);
        c.position.set(v.x * .1, .13 + v.y * .1, v.z * .1 - .01); h.add(c);
      }
      return;
    }
    const cap = new THREE.Mesh(new THREE.SphereGeometry(.113, 32, 20, 0, Math.PI * 2, 0, Math.PI * .52), hairM);
    cap.scale.set(.93, 1.08, 1.04); cap.position.set(0, .122, -.006); cap.rotation.x = -.38; h.add(cap);
    const back = new THREE.Mesh(new THREE.SphereGeometry(.104, 24, 14, 0, Math.PI * 2, Math.PI * .35, Math.PI * .3), hairM);
    back.position.set(0, .115, -.012); back.rotation.x = -.5; h.add(back);
    if (style === 'long') {
      const fall = new THREE.Mesh(new THREE.CapsuleGeometry(.094, .17, 8, 20), hairM);
      fall.scale.set(1.08, 1, .55); fall.position.set(0, .03, -.058); h.add(fall);
      for (const s of [-1, 1]) {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(.028, .13, 6, 12), hairM);
        lock.position.set(s * .088, .05, .012); lock.rotation.z = s * .08; h.add(lock);
      }
    }
    if (style === 'long' || style === 'bun') {
      const fringe = new THREE.Mesh(new THREE.SphereGeometry(.1, 24, 10, 0, Math.PI * 2, 0, Math.PI * .3), hairM);
      fringe.position.set(0, .13, .012); fringe.rotation.x = .55; h.add(fringe);
    }
    if (style === 'bun') {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(.045, 16, 12), hairM);
      bun.position.set(0, .2, -.085); h.add(bun);
    }
  }

  buildHand(s, skinM) {
    const group = new THREE.Group();
    const palm = new THREE.Mesh(new THREE.SphereGeometry(.04, 16, 12), skinM);
    palm.scale.set(.85, 1.08, .38); palm.position.y = -.042; group.add(palm);
    const fingers = [];
    const spec = [[.024, .072, .0085], [.008, .078, .0088], [-.008, .073, .0084], [-.023, .058, .0075]];
    for (const [x, len, r] of spec) {
      const a = new THREE.Group(); a.position.set(s * x, -.082, 0); group.add(a);
      const segA = new THREE.Mesh(new THREE.CapsuleGeometry(r, len * .5, 4, 8), skinM); segA.position.y = -len * .27; a.add(segA);
      const b = new THREE.Group(); b.position.y = -len * .55; a.add(b);
      const segB = new THREE.Mesh(new THREE.CapsuleGeometry(r * .92, len * .38, 4, 8), skinM); segB.position.y = -len * .21; b.add(segB);
      fingers.push({ a, b });
    }
    const ta = new THREE.Group(); ta.position.set(s * .03, -.028, .01); ta.rotation.z = s * .65; group.add(ta);
    const tSeg = new THREE.Mesh(new THREE.CapsuleGeometry(.0105, .03, 4, 8), skinM); tSeg.position.y = -.02; ta.add(tSeg);
    const tb = new THREE.Group(); tb.position.y = -.04; ta.add(tb);
    const tSeg2 = new THREE.Mesh(new THREE.CapsuleGeometry(.0095, .022, 4, 8), skinM); tSeg2.position.y = -.015; tb.add(tSeg2);
    const grip = new THREE.Group(); grip.position.set(0, -.085, .045); group.add(grip);
    return { group, fingers, thumb: { a: ta, b: tb }, grip, curl: [...HAND_POSES.relaxed] };
  }

  // ---------- API ----------
  setIK(side, targetFn, pole) { this.ik[side] = targetFn ? { fn: targetFn, pole } : null; }
  holdPose(side = 'R') {
    const s = side === 'R' ? 1 : -1;
    this.setIK(side, () => this.group.localToWorld(new THREE.Vector3(s * .16, 1.02, .3)));
    this.handPose[side] = 'grip';
  }
  release(side = 'R') { this.setIK(side, null); this.handPose[side] = 'relaxed'; }
  gesture(name, seconds = 1.6) {
    return new Promise(resolve => this.gestures.push({ name, t: 0, d: seconds, resolve }));
  }
  focus(v = new THREE.Vector3()) { return this.head.localToWorld(v.set(0, .12, .05)); }
  mouthWorld(v = new THREE.Vector3()) { return this.head.localToWorld(v.set(0, .06, .1)); }
  headForward(v = new THREE.Vector3()) { return v.set(0, 0, 1).transformDirection(this.head.matrixWorld); }
  shoulderWorld(side = 'R', v = new THREE.Vector3()) { return this.arms[side].shoulder.getWorldPosition(v); }
  handWorld(side = 'R', v = new THREE.Vector3()) { return this.arms[side].hand.grip.getWorldPosition(v); }

  solveArm(arm, target, pole) {
    const L1 = arm.upperLen, L2 = arm.foreLen;
    const t = this.torso.worldToLocal(_v1.copy(target));
    const sh = arm.shoulder.position;
    const d = _v2.subVectors(t, sh);
    const dist = clamp(d.length(), .06, (L1 + L2) * .995);
    d.normalize();
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const p = pole ? _v3.set(arm.s * pole[0], pole[1], pole[2]) : _v3.set(arm.s * .55, -.7, -.45);
    p.addScaledVector(d, -p.dot(d)).normalize();
    const elbowPos = new THREE.Vector3().copy(sh).addScaledVector(d, a).addScaledVector(p, h);
    const qUpper = new THREE.Quaternion().setFromUnitVectors(DOWN, elbowPos.clone().sub(sh).normalize());
    const wrist = new THREE.Vector3().copy(sh).addScaledVector(d, dist);
    const foreDir = wrist.sub(elbowPos).normalize().applyQuaternion(_qInv.copy(qUpper).invert());
    return [qUpper, new THREE.Quaternion().setFromUnitVectors(DOWN, foreDir)];
  }

  update(dt, time) {
    // body turns; turning on the spot makes the feet step
    const yawBefore = this.group.rotation.y;
    this.turn(dt);
    const yawSpeed = Math.abs(this.group.rotation.y - yawBefore) / Math.max(dt, 1e-4);
    const k = smooth(dt, 10);
    const moving = this.speed > .05;
    const stepping = !moving && yawSpeed > .8;
    this.walkAmt += ((moving ? 1 : stepping ? .45 : 0) - this.walkAmt) * smooth(dt, 6);
    const w = this.walkAmt;
    this.phase += dt * (moving ? this.speed * (Math.PI * 2 / 1.4) : stepping ? 7 : 0);
    const p = this.phase;

    // active gestures blend in and out
    const G = { head: { yaw: 0, pitch: 0, roll: 0 }, arm: {}, hand: {}, shoulders: 0, bounce: 0, mouth: 0 };
    this.gestures = this.gestures.filter(g => {
      g.t += dt;
      const t = Math.min(1, g.t / g.d), e = ease(Math.min(1, t / .18, (1 - t) / .18));
      const out = GESTURES[g.name] ? GESTURES[g.name](t, e) : {};
      if (out.head) for (const key in out.head) G.head[key] += out.head[key];
      if (out.arm) Object.assign(G.arm, out.arm);
      if (out.hand) Object.assign(G.hand, out.hand);
      G.shoulders += out.shoulders || 0; G.bounce += out.bounce || 0; G.mouth += out.mouth || 0;
      if (t >= 1) { g.resolve(); return false; }
      return true;
    });

    // legs: stride with knee bend and heel-to-toe ankle roll
    for (const [side, leg] of Object.entries(this.legs)) {
      const lp = side === 'L' ? p : p + Math.PI;
      const stance = side === 'L' ? Math.max(0, Math.sin(time * .45 + this.seed)) : Math.max(0, -Math.sin(time * .45 + this.seed));
      const thigh = -Math.sin(lp) * .42 * w;
      const knee = w * (.06 + .78 * Math.max(0, Math.cos(lp))) + (1 - w) * (.02 + stance * .09);
      leg.hip.rotation.x += (thigh - leg.hip.rotation.x) * k;
      leg.knee.rotation.x += (knee - leg.knee.rotation.x) * k;
      leg.ankle.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x) * .75 + w * Math.sin(lp + .6) * .2;
    }
    const breath = Math.sin(time * 1.7 + this.seed);
    const sway = Math.sin(time * .45 + this.seed) * (1 - w);
    this.hips.position.y = .94 - w * (.018 + .014 * Math.cos(2 * p)) - (1 - w) * .006 + G.bounce;
    this.hips.position.x = sway * .014;
    this.hips.rotation.y = Math.sin(p) * .07 * w;
    this.hips.rotation.z = -sway * .025 + Math.sin(p) * .03 * w;
    this.torso.rotation.y = -Math.sin(p) * .1 * w;
    this.torso.rotation.x = .04 * w + breath * .008;
    this.torso.rotation.z = sway * .03 - Math.sin(p) * .02 * w;
    this.torso.scale.set(1, 1 + breath * .006, 1 + breath * .008);

    // arms: gesture > IK target > walking swing / relaxed
    this.group.updateMatrixWorld(true);
    for (const [side, arm] of Object.entries(this.arms)) {
      let qU, qF, twist = arm.twist;
      const gArm = G.arm[side], ik = this.ik[side];
      if (gArm) {
        [qU, qF] = this.solveArm(arm, this.group.localToWorld(_v3.set(...gArm.at)).clone(), gArm.pole);
        if (gArm.twist !== undefined) twist = gArm.twist;
      } else if (ik) {
        [qU, qF] = this.solveArm(arm, ik.fn(), ik.pole);
      } else {
        const ap = side === 'L' ? p + Math.PI : p;
        qU = new THREE.Quaternion().setFromEuler(_e.set(-Math.sin(ap) * .38 * w, 0, arm.s * (.09 + .02 * breath)));
        qF = new THREE.Quaternion().setFromEuler(_e.set(-(.2 + w * .28 * (1 + Math.sin(ap)) / 2), 0, 0));
      }
      arm.shoulder.quaternion.slerp(qU, k);
      arm.elbow.quaternion.slerp(qF, k);
      arm.shoulder.position.y += (arm.baseY + G.shoulders - arm.shoulder.position.y) * k;
      const hg = arm.hand.group;
      hg.rotation.y += (twist - hg.rotation.y) * k;
      // fingers
      const pose = HAND_POSES[G.hand[side] || this.handPose[side]] || HAND_POSES.relaxed;
      const fk = smooth(dt, 14), c = arm.hand.curl;
      for (let i = 0; i < 5; i++) c[i] += (pose[i] - c[i]) * fk;
      arm.hand.fingers.forEach((fi, i) => { fi.a.rotation.x = -c[i] * .9; fi.b.rotation.x = -c[i] * 1.1; });
      arm.hand.thumb.a.rotation.x = -c[4] * .6; arm.hand.thumb.b.rotation.x = -c[4] * .8;
    }

    // head and eyes
    let yaw = 0, pitch = 0, eyeYaw = 0, eyePitch = 0;
    if (this.look) {
      const tl = this.torso.worldToLocal(_v1.copy(this.look()));
      const dx = tl.x - this.head.position.x, dy = tl.y - (this.head.position.y + .12), dz = tl.z;
      const wantYaw = Math.atan2(dx, dz), wantPitch = -Math.atan2(dy, Math.hypot(dx, dz));
      yaw = clamp(wantYaw, -1.1, 1.1); pitch = clamp(wantPitch, -.55, .55);
      eyeYaw = clamp(wantYaw - yaw, -.35, .35); eyePitch = clamp(wantPitch - pitch, -.25, .25);
    }
    this.saccadeAt -= dt;
    if (this.saccadeAt < 0) { this.saccadeAt = .6 + Math.random() * 2.2; this.saccade.set((Math.random() - .5) * .16, (Math.random() - .5) * .1); }
    if (this.talking) pitch += Math.sin(time * 8.5) * .03;
    pitch += Math.sin(time * .7 + this.seed) * .02;                      // tiny idle head drift
    const hk = smooth(dt, 6);
    this.head.rotation.y += (yaw + G.head.yaw - this.head.rotation.y) * hk;
    this.head.rotation.x += (pitch + G.head.pitch - this.head.rotation.x) * hk;
    this.head.rotation.z += (G.head.roll - this.head.rotation.z) * hk;
    const ek = smooth(dt, 25);
    for (const e of this.eyes) {
      e.rotation.y += (eyeYaw + this.saccade.x - e.rotation.y) * ek;
      e.rotation.x += (eyePitch + this.saccade.y - e.rotation.x) * ek;
    }

    // blinking eyelids
    this.blinkAt -= dt;
    const blinking = this.blinkAt < 0;
    if (this.blinkAt < -.13) this.blinkAt = 2 + Math.random() * 4;
    for (const { lid, lash } of this.lids) {
      const target = blinking ? .45 : -.75;
      lid.rotation.x += (target - lid.rotation.x) * smooth(dt, 40);
      lash.rotation.x = lid.rotation.x + .4;
      lash.visible = !blinking;
    }

    // mouth
    const open = this.talking ? .25 + Math.abs(Math.sin(time * 15) * Math.sin(time * 6.3)) * 1.1 : G.mouth;
    this.mouthOpen = (this.mouthOpen || 0) + (open - (this.mouthOpen || 0)) * smooth(dt, 20);
    this.mouthIn.scale.y = .15 + this.mouthOpen * .9;
    this.lowerLip.position.y = .051 - this.mouthOpen * .011;
  }
}
