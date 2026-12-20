// Low-poly characters: people, a squirrel, and apples.
import * as THREE from 'three';

export const mat = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: .85, flatShading: true, ...extra });

const smooth = (dt, rate) => 1 - Math.exp(-dt * rate);
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function castAll(g) { g.traverse(o => { if (o.isMesh) o.castShadow = true; }); }

export function makeApple() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xd62828, roughness: .4 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(.11, 16, 12), skin);
  body.scale.set(1, .92, 1);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.008, .01, .07, 5), mat(0x5b3a1e));
  stem.position.y = .12;
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(.035, 6, 4), mat(0x4caf50));
  leaf.scale.set(1, .25, .5); leaf.position.set(.035, .13, 0); leaf.rotation.z = .4;
  g.add(body, stem, leaf);
  castAll(g);
  g.userData.skin = skin;
  return g;
}

// Shared behaviour: turning smoothly toward a heading.
class Actor {
  constructor(group) {
    this.group = group;
    this.targetYaw = 0;
    this.walking = false;
    this.phase = 0;
  }
  setYaw(y) { this.targetYaw = y; this.group.rotation.y = y; }
  faceYaw(y) { this.targetYaw = y; }
  turn(dt) {
    const r = this.group.rotation;
    r.y += angleTo(r.y, this.targetYaw) * smooth(dt, 6);
  }
}

export class Person extends Actor {
  constructor({ shirt, skin = '#f1c27d', hair = '#3d2b1f', pants = '#34495e', name, voice }) {
    const g = new THREE.Group();
    super(g);
    this.name = name;
    this.color = shirt;
    this.voice = voice || {};
    this.talking = false;
    this.armTarget = { L: null, R: null };
    this.headTilt = 0;

    const skinM = mat(skin), shirtM = mat(shirt), pantsM = mat(pants), hairM = mat(hair), dark = mat(0x1d1d1d);

    const legGeo = new THREE.CylinderGeometry(.09, .08, .86, 8); legGeo.translate(0, -.43, 0);
    const leg = x => {
      const l = new THREE.Mesh(legGeo, pantsM); l.position.set(x, .88, 0);
      const shoe = new THREE.Mesh(new THREE.BoxGeometry(.13, .08, .24), dark);
      shoe.position.set(0, -.86, .05); l.add(shoe);
      g.add(l); return l;
    };
    this.legL = leg(-.12); this.legR = leg(.12);

    this.torso = new THREE.Mesh(new THREE.CapsuleGeometry(.24, .42, 4, 10), shirtM);
    this.torso.position.y = 1.18; this.torso.scale.z = .72; g.add(this.torso);

    this.head = new THREE.Group(); this.head.position.y = 1.66; g.add(this.head);
    this.head.add(new THREE.Mesh(new THREE.SphereGeometry(.19, 16, 12), skinM));
    const hairCap = new THREE.Mesh(new THREE.SphereGeometry(.205, 16, 12, 0, Math.PI * 2, 0, Math.PI * .55), hairM);
    hairCap.rotation.x = -.3; this.head.add(hairCap);
    for (const x of [-.07, .07]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.024, 8, 6), dark);
      eye.position.set(x, .02, .172); this.head.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.03, 6, 4), skinM);
    nose.position.set(0, -.03, .19); this.head.add(nose);
    this.mouth = new THREE.Mesh(new THREE.BoxGeometry(.07, .015, .01), mat(0x8a3b3b));
    this.mouth.position.set(0, -.09, .175); this.head.add(this.mouth);

    const arm = side => {
      const pivot = new THREE.Group(); pivot.position.set(side * .33, 1.44, 0);
      const geo = new THREE.CylinderGeometry(.065, .055, .6, 8); geo.translate(0, -.3, 0);
      pivot.add(new THREE.Mesh(geo, shirtM));
      const hand = new THREE.Group(); hand.position.y = -.65; pivot.add(hand);
      hand.add(new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), skinM));
      pivot.rotation.z = side * .08;
      g.add(pivot); return { pivot, hand, side };
    };
    this.armL = arm(-1); this.armR = arm(1);
    this.handR = this.armR.hand;
    castAll(g);
  }

  // Raise an arm: x tilts forward/up (−π/2 = straight ahead), z swings outward. null = relax.
  setArm(side, x, z = 0) { this.armTarget[side] = x === null ? null : { x, z }; }

  focus(v = new THREE.Vector3()) { return this.head.getWorldPosition(v); }
  shoulder(v = new THREE.Vector3()) { return this.armR.pivot.getWorldPosition(v); }

  update(dt, time) {
    this.turn(dt);
    const k = smooth(dt, 9);
    if (this.walking) this.phase += dt * 7.5;
    const swing = this.walking ? Math.sin(this.phase) : 0;
    this.legL.rotation.x += (swing * .55 - this.legL.rotation.x) * k;
    this.legR.rotation.x += (-swing * .55 - this.legR.rotation.x) * k;
    this.torso.position.y = 1.18 + (this.walking ? Math.abs(Math.cos(this.phase)) * .03 : 0);

    for (const [side, a] of [['L', this.armL], ['R', this.armR]]) {
      const t = this.armTarget[side] ||
        { x: (side === 'L' ? swing : -swing) * .45, z: a.side * .08 };
      a.pivot.rotation.x += (t.x - a.pivot.rotation.x) * k;
      a.pivot.rotation.z += (t.z - a.pivot.rotation.z) * k;
    }

    const nod = this.talking ? Math.sin(time * 11) * .05 : 0;
    this.head.rotation.x += (this.headTilt + nod - this.head.rotation.x) * k;
    this.mouth.scale.y = this.talking ? 1 + Math.abs(Math.sin(time * 18)) * 4 : 1;
  }
}

export class Squirrel extends Actor {
  constructor() {
    const g = new THREE.Group();
    super(g);
    this.nibbling = false;
    const fur = mat(0xa0522d), belly = mat(0xe8c39e), dark = mat(0x111111);

    this.inner = new THREE.Group(); g.add(this.inner);
    const body = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), fur);
    body.scale.set(1, .95, 1.45); body.position.set(0, .13, 0); body.rotation.x = -.45;
    const tummy = new THREE.Mesh(new THREE.SphereGeometry(.07, 8, 6), belly);
    tummy.position.set(0, .12, .06); tummy.scale.set(1, 1.1, .8);
    this.inner.add(body, tummy);

    this.head = new THREE.Group(); this.head.position.set(0, .24, .12); this.inner.add(this.head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(.07, 10, 8), fur); skull.scale.z = 1.15;
    this.head.add(skull);
    for (const x of [-.035, .035]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(.022, .06, 5), fur);
      ear.position.set(x, .07, -.01); this.head.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(.014, 6, 4), dark);
      eye.position.set(x * 1.25, .015, .055); this.head.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(.012, 6, 4), dark);
    nose.position.set(0, -.005, .085); this.head.add(nose);

    this.tail = new THREE.Group(); this.tail.position.set(0, .1, -.14); this.inner.add(this.tail);
    const pts = [[0, .02, -.03, .055], [0, .1, -.1, .065], [0, .2, -.13, .075], [0, .3, -.12, .075], [0, .38, -.08, .068], [0, .43, -.01, .058]];
    for (const [x, y, z, r] of pts) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), fur);
      s.position.set(x, y, z); this.tail.add(s);
    }
    for (const [x, z] of [[-.05, .08], [.05, .08], [-.06, -.06], [.06, -.06]]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(.028, 6, 4), fur);
      foot.position.set(x, .025, z); this.inner.add(foot);
    }
    g.scale.setScalar(1.7); // stylised: big enough to read from a few metres away
    castAll(g);
  }

  focus(v = new THREE.Vector3()) { return this.head.getWorldPosition(v); }

  update(dt, time) {
    this.turn(dt);
    if (this.walking) this.phase += dt * 16;
    this.inner.position.y = this.walking ? Math.abs(Math.sin(this.phase)) * .08 : 0;
    this.head.rotation.x = this.nibbling ? .35 + Math.sin(time * 28) * .12 : 0;
    this.tail.rotation.x = Math.sin(time * 2.2) * .08 + (this.walking ? Math.sin(this.phase) * .2 : 0);
  }
}
