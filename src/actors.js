// Shared actor base, the squirrel, and apples. People live in person.js.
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

// A real-sized apple (about 9 cm across) with streaky red skin. bite(dirLocal) scoops a bite
// out of the side facing dirLocal and shows the pale flesh inside.
const APPLE_R = .046;
export function makeApple() {
  const g = new THREE.Group();
  const prof = [];
  const N = 36;
  for (let i = 0; i <= N; i++) {
    const t = i / N, a = t * Math.PI;
    const r = Math.sin(a) * (1 - .14 * Math.pow(t, 3)) * APPLE_R + (t < .06 || t > .94 ? 0 : .0015);
    prof.push(new THREE.Vector2(Math.max(.0005, r), (-Math.cos(a) * .9 + (t > .88 ? -(t - .88) * 1.1 : 0) + (t < .1 ? (.1 - t) * 1.1 : 0)) * APPLE_R));
  }
  const geo = new THREE.LatheGeometry(prof, 44);
  // vertex colours: deep red with yellow-green streaks, lighter near the bottom
  const pos = geo.attributes.position, col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), red = new THREE.Color('#a3101a'), dark = new THREE.Color('#6a0a10'), gold = new THREE.Color('#d9a73a');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ang = Math.atan2(z, x), h = y / APPLE_R;
    const streak = .5 + .5 * Math.sin(ang * 9 + Math.sin(ang * 3) * 2);
    c.copy(red).lerp(dark, .35 * streak * (h + 1) / 2).lerp(gold, Math.max(0, -h - .2) * .7 + (1 - streak) * .12);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: .38, clearcoat: .5, clearcoatRoughness: .35 });
  const body = new THREE.Mesh(geo, skin);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.0018, .0028, .022, 6), soft(0x5b3a1e));
  stem.position.y = APPLE_R * .95; stem.rotation.z = .25;
  const leafGeo = new THREE.SphereGeometry(.016, 8, 6); leafGeo.scale(1, .16, .45);
  const leaf = new THREE.Mesh(leafGeo, soft(0x4f9a35, { side: THREE.DoubleSide }));
  leaf.position.set(.014, APPLE_R * 1.08, 0); leaf.rotation.z = .5;
  g.add(body, stem, leaf);
  shadowAll(g);
  g.userData.skin = skin;
  g.userData.bites = 0;
  // save() remembers how much is eaten and returns a function that puts it back (watching a part again)
  g.userData.save = () => {
    const at = body.geometry.attributes, was = Object.entries(at).map(([k, a]) => [k, a.array.slice()]), n = g.userData.bites;
    return () => { for (const [k, v] of was) { at[k].array.set(v); at[k].needsUpdate = true; } g.userData.bites = n; };
  };
  g.userData.bite = dirLocal => biteApple(body, dirLocal, g.userData.bites++);
  return g;
}

function biteApple(mesh, dir, n) {
  const geo = mesh.geometry, pos = geo.attributes.position, col = geo.attributes.color;
  const d = dir.clone().normalize();
  // later bites go a little to the side of the first
  d.applyAxisAngle(new THREE.Vector3(0, 1, 0), n ? (n % 2 ? .55 : -.55) * Math.ceil(n / 2) : 0);
  const rb = APPLE_R * .55;                                      // a mouth-sized scoop
  const center = d.clone().multiplyScalar(APPLE_R * 1.22);       // sphere centre just outside the skin
  const flesh = new THREE.Color('#f4e7bf'), edge = new THREE.Color('#efd99a');
  const v = new THREE.Vector3(), rel = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    rel.copy(v).sub(center);
    const dist = rel.length();
    // tooth marks: the scoop's rim is scalloped
    const side = rel.clone().addScaledVector(d, -rel.dot(d));
    const ang = Math.atan2(side.dot(new THREE.Vector3(0, 1, 0)), side.dot(new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize()));
    const r = rb * (1 + .07 * Math.cos(ang * 7));
    if (dist < r) {
      v.copy(center).addScaledVector(rel.normalize(), r);
      pos.setXYZ(i, v.x, v.y, v.z);
      col.setXYZ(i, flesh.r, flesh.g, flesh.b);
    } else if (dist < r * 1.08) {
      col.setXYZ(i, edge.r, edge.g, edge.b);                     // a thin rim of skin-edge flesh
    }
  }
  pos.needsUpdate = col.needsUpdate = true;
  geo.computeVertexNormals();
}

export class Actor {
  constructor(group) {
    this.group = group;
    this.targetYaw = 0;
    this.speed = 0;      // current walking speed (m/s), set by the director
    this.goal = null;    // walk target, handled by the director
    this.radius = .3;
  }
  setYaw(y) { this.targetYaw = y; this.group.rotation.y = y; this.yawV = 0; }
  faceYaw(y) { this.targetYaw = y; }
  // a critically damped spring: a turn starts and stops gently instead of setting off at full speed
  turn(dt) {
    const r = this.group.rotation, w = 7.5, v = this.yawV || 0;
    this.yawV = (v + dt * w * w * angleTo(r.y, this.targetYaw)) / (1 + 2 * w * dt + w * w * dt * dt);
    r.y += this.yawV * dt;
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
