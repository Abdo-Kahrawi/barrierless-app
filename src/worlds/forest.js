// The forest: sky, rolling ground with a dirt path, swaying grass, trees, the apple tree.
import * as THREE from 'three';
import { makeApple } from '../actors.js';

const TREE = new THREE.Vector3(3.2, 0, 0);          // apple tree position
const CLEARING = new THREE.Vector2(2.5, 1.5);

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const noise2 = (x, z) => Math.sin(x * .9 + Math.sin(z * .7)) * .5 + Math.sin(z * 1.3 + x * .4) * .3 + Math.sin(x * 2.7 - z * 2.1) * .2;

// distance to the walking path (a gentle S-curve down the z axis)
export const pathX = z => Math.sin(z * .12) * .35;
function pathDist(x, z) { return z < -3 ? 99 : Math.abs(x - pathX(z)); }

// The action area stays flat; hills rise away from it.
export function groundHeight(x, z) {
  const d = Math.min(Math.abs(x) + Math.max(0, -z - 6), Math.hypot(x - CLEARING.x, z - CLEARING.y));
  const f = smoothstep(9, 26, d);
  return f * (1.6 + 1.3 * Math.sin(x * .09 + 1) * Math.cos(z * .07) + .7 * Math.sin(x * .21 + z * .13));
}

const _domeAt = new THREE.Vector3();
// The dome travels with the viewer and is smaller than how far the camera sees. (A bigger one gets cut off
// straight ahead, and the plain background shows through as a second colour with a hard edge.)
export const HORIZON = new THREE.Color().setRGB(.78, .87, .92);           // the sky's colour low down; distant things fade into it
export function sky(scene, sunDir) {
  const geo = new THREE.SphereGeometry(300, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sun: { value: sunDir.clone().normalize() } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: `varying vec3 vDir; uniform vec3 sun;
      void main(){
        float h = clamp(vDir.y, -0.1, 1.0);
        vec3 zenith = vec3(0.24, 0.5, 0.85), horizon = vec3(0.78, 0.87, 0.92);
        vec3 c = mix(horizon, zenith, pow(max(h, 0.0), 0.4));
        float s = max(dot(normalize(vDir), sun), 0.0);
        c += vec3(1.0, 0.9, 0.7) * (pow(s, 12.0) * 0.25 + pow(s, 400.0) * 1.5);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(geo, m); dome.frustumCulled = false; dome.renderOrder = -1;
  dome.onBeforeRender = (_, __, cam) => { dome.matrixWorld.setPosition(_domeAt.setFromMatrixPosition(cam.matrixWorld)); dome.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, dome.matrixWorld); };
  scene.add(dome);

  // a few soft clouds
  const cloudM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, fog: false, transparent: true, opacity: .92 });
  const r = rng(21);
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group();
    for (let j = 0; j < 5; j++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(6 + r() * 6, 14, 10), cloudM);
      s.position.set(j * 7 - 14 + r() * 4, r() * 3, r() * 5); s.scale.y = .55;
      c.add(s);
    }
    const a = -Math.PI * .1 - r() * Math.PI * .8;
    c.position.set(Math.cos(a) * 220, 60 + r() * 40, Math.sin(a) * 220 - 20);
    c.lookAt(0, c.position.y, 0);
    scene.add(c);
  }
}

function ground(scene) {
  const size = 160, seg = 320;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, 10);
  const pos = geo.attributes.position, colors = [];
  const grassA = new THREE.Color('#4f8a32'), grassB = new THREE.Color('#78a843'), dirt = new THREE.Color('#a58a5f'),
    dirtDark = new THREE.Color('#8a6f48'), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, groundHeight(x, z));
    c.copy(grassA).lerp(grassB, .5 + noise2(x * .25, z * .25) * .5);
    const edge = 1.15 + noise2(x * 2.2, z * 2.2) * .18;
    const pd = pathDist(x, z);
    const onPath = 1 - smoothstep(edge - .25, edge + .15, pd);
    if (onPath > 0) c.lerp(dirtDark.clone().lerp(dirt, .5 + noise2(x * 4, z * 4) * .5), onPath);
    // worn earth under the apple tree
    const td = Math.hypot(x - TREE.x, z - TREE.z);
    c.lerp(dirtDark.clone().lerp(grassA, .35), (1 - smoothstep(1.5, 3.6, td + noise2(x * 3, z * 3) * .4)) * .75);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  m.receiveShadow = true;
  scene.add(m);
  // far ring so the horizon never shows an edge
  const far = new THREE.Mesh(new THREE.CircleGeometry(500, 48), new THREE.MeshStandardMaterial({ color: '#5d8a3a', roughness: 1 }));
  far.rotation.x = -Math.PI / 2; far.position.y = -.3; scene.add(far);
}

function grass(scene, time) {
  const blade = new THREE.PlaneGeometry(.045, .26, 1, 4);
  blade.translate(0, .13, 0);
  const bp = blade.attributes.position;
  for (let i = 0; i < bp.count; i++) {         // taper to a point and curve slightly
    const y = bp.getY(i) / .26;
    bp.setX(i, bp.getX(i) * (1 - y * .85));
    bp.setZ(i, y * y * .06);
  }
  const n = blade.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);   // light like the ground: soft, no flicker

  const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = time;
    sh.vertexShader = 'uniform float uTime;\nvarying float vH;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vH = uv.y;
      vec2 ip = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      float wv = sin(uTime * 1.7 + ip.x * .35 + ip.y * .22) * .6 + sin(uTime * 3.3 + ip.x * 1.7 + ip.y) * .2;
      transformed.x += wv * .07 * uv.y * uv.y;
      transformed.z += wv * .04 * uv.y * uv.y;`);
    sh.fragmentShader = 'varying float vH;\n' + sh.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      diffuseColor.rgb *= mix(.5, 1.12, vH);`).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);   // both faces lit like the ground`);
  };

  const r = rng(99);
  const count = 80000;
  const mesh = new THREE.InstancedMesh(blade, m, count);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  let i = 0;
  while (i < count) {
    const x = (r() - .5) * 34, z = -9 + r() * 50;
    const pd = pathDist(x, z);
    if (pd < 1.0 + r() * .5) continue;                       // keep the path bare
    const td = Math.hypot(x - TREE.x, z - TREE.z);
    if (td < 2.9 + r() * .7) continue;                         // worn earth under the apple tree
    const far = Math.hypot(x - 1, z - 8);
    if (r() < smoothstep(10, 18, far) * .7) continue;           // sparser far away
    dummy.position.set(x, groundHeight(x, z), z);
    dummy.rotation.set(0, r() * Math.PI * 2, (r() - .5) * .3);
    const s = (.6 + r() * .8 * (pd < 2 ? .6 : 1)) * (td < 4.5 ? .6 : 1);
    dummy.scale.set(1, s, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    col.setHSL(.24 + r() * .06, .5 + r() * .2, .32 + r() * .12);
    mesh.setColorAt(i, col);
    i++;
  }
  mesh.receiveShadow = true;
  scene.add(mesh);

  // little flowers among the grass
  const head = new THREE.SphereGeometry(.035, 8, 6); head.translate(0, .22, 0);
  const fm = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ roughness: .8 }), 500);
  const palette = ['#ffffff', '#ffd23f', '#f78fb3', '#b48ce0', '#ffffff'];
  for (let j = 0; j < 500; j++) {
    let x, z;
    do { x = (r() - .5) * 26; z = -6 + r() * 40; } while (pathDist(x, z) < 1.6);
    dummy.position.set(x, groundHeight(x, z), z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(.7 + r() * .6);
    dummy.updateMatrix(); fm.setMatrixAt(j, dummy.matrix); fm.setColorAt(j, col.set(palette[j % palette.length]));
  }
  scene.add(fm);
}

// Instanced forest: many trees for few draw calls.
function forest(scene) {
  const r = rng(7);
  const spots = [];
  for (let tries = 0; spots.length < 230 && tries < 5000; tries++) {
    const x = (r() - .5) * 120, z = -50 + r() * 110;
    if (pathDist(x, z) < 4.2 || (Math.abs(x) < 4.2 && z > -6)) continue;
    if (Math.hypot(x - CLEARING.x, z - CLEARING.y) < 8.5) continue;
    if (spots.some(s => Math.hypot(s.x - x, s.z - z) < 2.6)) continue;
    spots.push({ x, z, pine: r() < .5, s: .85 + r() * .7, rot: r() * 6.28 });
  }
  const pines = spots.filter(s => s.pine), broads = spots.filter(s => !s.pine);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  const bark = new THREE.MeshStandardMaterial({ color: '#6b4a2f', roughness: 1 });
  const leaf = new THREE.MeshStandardMaterial({ roughness: .95 });

  const trunkGeo = new THREE.CylinderGeometry(.13, .24, 1, 8); trunkGeo.translate(0, .5, 0);
  const trunks = new THREE.InstancedMesh(trunkGeo, bark, spots.length);
  spots.forEach((s, i) => {
    dummy.position.set(s.x, groundHeight(s.x, s.z) - .05, s.z);
    dummy.rotation.set(0, s.rot, 0);
    dummy.scale.set(s.s, s.pine ? 2.2 * s.s : 2.6 * s.s, s.s);
    dummy.updateMatrix(); trunks.setMatrixAt(i, dummy.matrix);
  });

  // pine tiers
  const coneGeo = new THREE.ConeGeometry(1, 1.6, 9, 1); coneGeo.translate(0, .8, 0);
  const cones = new THREE.InstancedMesh(coneGeo, leaf, pines.length * 4);
  let ci = 0;
  for (const s of pines) {
    const base = groundHeight(s.x, s.z);
    const hue = .3 + r() * .05, light = .2 + r() * .07;
    for (let t = 0; t < 4; t++) {
      const w = (1.55 - t * .32) * s.s;
      dummy.position.set(s.x, base + (1.4 + t * .95) * s.s, s.z);
      dummy.rotation.set((r() - .5) * .06, r() * 6, (r() - .5) * .06);
      dummy.scale.set(w, 1.15 * s.s, w);
      dummy.updateMatrix(); cones.setMatrixAt(ci, dummy.matrix);
      cones.setColorAt(ci++, col.setHSL(hue, .42, light + t * .02));
    }
  }

  // broadleaf canopies: clusters of soft blobs
  const blobGeo = new THREE.IcosahedronGeometry(1, 2);
  const bp = blobGeo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(bp, i);
    v.multiplyScalar(1 + noise2(v.x * 3, v.z * 3 + v.y * 2) * .08);
    bp.setXYZ(i, v.x, v.y, v.z);
  }
  blobGeo.computeVertexNormals();
  const blobs = new THREE.InstancedMesh(blobGeo, leaf, broads.length * 6);
  let bi = 0;
  for (const s of broads) {
    const base = groundHeight(s.x, s.z) + 2.6 * s.s;
    const hue = .22 + r() * .07, light = .26 + r() * .08;
    for (let b = 0; b < 6; b++) {
      const a = r() * 6.28, d = b === 0 ? 0 : (.6 + r() * .5) * s.s;
      const rad = (b === 0 ? 1.35 : .8 + r() * .4) * s.s;
      dummy.position.set(s.x + Math.cos(a) * d, base + .7 * s.s + (b === 0 ? .2 : (r() - .3) * 1.1 * s.s), s.z + Math.sin(a) * d);
      dummy.rotation.set(r(), r(), r());
      dummy.scale.set(rad, rad * .85, rad);
      dummy.updateMatrix(); blobs.setMatrixAt(bi, dummy.matrix);
      blobs.setColorAt(bi++, col.setHSL(hue, .5, light * .8 + (r() - .5) * .05));
    }
  }
  for (const m of [trunks, cones, blobs]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }

  // bushes and rocks near the path for depth
  const bushes = new THREE.InstancedMesh(blobGeo, leaf, 70);
  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: '#8c8a84', roughness: .95 }), 40);
  for (let i = 0; i < 70; i++) {
    let x, z; do { x = (r() - .5) * 40; z = -8 + r() * 46; } while (pathDist(x, z) < 2.4 || Math.hypot(x - CLEARING.x, z - CLEARING.y) < 5);
    const s = .4 + r() * .5;
    dummy.position.set(x, groundHeight(x, z) + s * .45, z); dummy.rotation.set(0, r() * 6, 0); dummy.scale.set(s * 1.3, s, s * 1.3);
    dummy.updateMatrix(); bushes.setMatrixAt(i, dummy.matrix); bushes.setColorAt(i, col.setHSL(.27 + r() * .05, .5, .17 + r() * .06));
  }
  for (let i = 0; i < 40; i++) {
    let x, z; do { x = (r() - .5) * 36; z = -8 + r() * 46; } while (pathDist(x, z) < 1.6 || Math.hypot(x - CLEARING.x, z - CLEARING.y) < 3);
    const s = .15 + r() * .35;
    dummy.position.set(x, groundHeight(x, z) + s * .2, z); dummy.rotation.set(r(), r(), r()); dummy.scale.set(s * 1.3, s * .7, s);
    dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
  }
  for (const m of [bushes, rocks]) { m.castShadow = true; m.receiveShadow = true; scene.add(m); }

  // a mossy fallen log beside the path
  const log = new THREE.Mesh(new THREE.CylinderGeometry(.22, .26, 3.2, 12), bark);
  log.rotation.set(0, .5, Math.PI / 2); log.position.set(-3.2, .22, 12); log.castShadow = log.receiveShadow = true;
  scene.add(log);
}

function appleTree(scene) {
  const tree = new THREE.Group();
  tree.position.copy(TREE);
  const bark = new THREE.MeshStandardMaterial({ color: '#6a4a30', roughness: 1 });

  // trunk with a slight lean, and branches reaching into the canopy
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0), new THREE.Vector3(.05, 1, 0), new THREE.Vector3(-.05, 2, .05), new THREE.Vector3(0, 2.9, 0)]);
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, 20, .2, 10, false);
  const tp = trunkGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {        // taper toward the top
    const y = tp.getY(i), s = 1.25 - y * .2;
    const cx = trunkCurve.getPoint(Math.max(0, Math.min(1, y / 2.9))).x;
    tp.setX(i, cx + (tp.getX(i) - cx) * s); tp.setZ(i, tp.getZ(i) * s);
  }
  trunkGeo.computeVertexNormals();
  tree.add(new THREE.Mesh(trunkGeo, bark));
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(.24, .42, .35, 10), bark); flare.position.y = .17; tree.add(flare);
  const branches = [[.9, 3.3, .5], [-1, 3.2, -.3], [.3, 3.6, -.9], [-.4, 3.5, .8], [1.2, 3.0, -.4]];
  for (const [x, y, z] of branches) {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 2.2, 0), new THREE.Vector3(x * .5, y - .4, z * .5), new THREE.Vector3(x, y, z)]);
    tree.add(new THREE.Mesh(new THREE.TubeGeometry(c, 8, .07, 6, false), bark));
  }

  // canopy: soft, slightly lumpy blobs in a few greens
  const canopy = new THREE.Group(); tree.add(canopy);
  const r = rng(5);
  const blobs = [[0, 3.7, 0, 1.45], [1.1, 3.5, .4, 1.0], [-1.05, 3.45, -.25, 1.0], [.3, 4.35, -.4, .95],
    [-.4, 4.1, .7, .9], [.8, 3.25, -.75, .85], [-.75, 3.2, .55, .8], [0, 3.15, 1.0, .75], [1.3, 3.95, -.2, .75],
    [.95, 2.55, 1.0, .5], [-.85, 2.55, .7, .5]];   // low boughs people can reach
  for (const [x, y, z, rad] of blobs) {
    const geo = new THREE.IcosahedronGeometry(rad, 3);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      v.multiplyScalar(1 + noise2(v.x * 4 + x, v.z * 4 + v.y * 3) * .07);
      p.setXYZ(i, v.x, v.y * .88, v.z);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: new THREE.Color().setHSL(.26 + r() * .04, .5, .27 + r() * .07), roughness: .9 }));
    m.position.set(x, y, z);
    canopy.add(m);
  }
  tree.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(tree);
  return { tree, canopy, blobs };
}

export function buildForest(scene) {
  const fogColor = new THREE.Color('#c9dbe3');
  scene.fog = new THREE.Fog(fogColor, 30, 95);
  scene.background = fogColor;

  const sunDir = new THREE.Vector3(12, 16, 22);
  sky(scene, sunDir);
  scene.add(new THREE.HemisphereLight('#d6ecff', '#56703a', 1.3));
  const sun = new THREE.DirectionalLight('#fff0d6', 3.1);
  sun.position.copy(sunDir).normalize().multiplyScalar(40).add(new THREE.Vector3(2, 0, 10));
  sun.target.position.set(2, 0, 10);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 26, bottom: -26, near: 1, far: 100 });
  sun.shadow.bias = -.0004;
  sun.shadow.normalBias = .03;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  const time = { value: 0 };
  ground(scene);
  grass(scene, time);
  forest(scene);
  const { tree, canopy, blobs } = appleTree(scene);

  // apples hang just under the canopy surface
  const treeApples = [];
  const addApple = worldPos => {
    const a = makeApple();
    tree.add(a);
    a.position.copy(worldPos).sub(tree.position);
    a.rotation.set((Math.random() - .5) * .6, Math.random() * 6, (Math.random() - .5) * .6);
    treeApples.push(a);
    return a;
  };
  const r = rng(11);
  for (let i = 0; i < 34; i++) {
    const [bx, by, bz, rad] = blobs[i % blobs.length];
    const d = new THREE.Vector3(r() - .5, -.2 - r() * .7, r() - .5).normalize();
    if (d.z < -.4 && r() < .6) d.z *= -1;    // favour the side facing the learner
    addApple(new THREE.Vector3(TREE.x + bx + d.x * rad * .95, by + d.y * rad * .85 - .03, TREE.z + bz + d.z * rad * .95));
  }
  const objects = {
    fallen: addApple(new THREE.Vector3(2.2, 2.75, 1.15)),
    leoApple: addApple(new THREE.Vector3(4.15, 2.0, 1.05)),
    miaApple: addApple(new THREE.Vector3(2.35, 2.0, .75)),
    apple3: addApple(new THREE.Vector3(2.1, 2.02, .98)),
  };

  // drifting pollen in the sunlight
  const pollenGeo = new THREE.BufferGeometry();
  const pts = [];
  for (let i = 0; i < 400; i++) pts.push((r() - .5) * 20, .3 + r() * 4, -4 + r() * 30);
  pollenGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32;
  const ctx = dot.getContext('2d'); const gr = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(1, 'rgba(255,250,220,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 32, 32);
  const pollen = new THREE.Points(pollenGeo, new THREE.PointsMaterial({
    size: .06, map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false, opacity: .8 }));
  scene.add(pollen);

  return {
    appleTree: tree, canopy, objects, treeApples,
    targets: { tree: () => new THREE.Vector3(TREE.x, 3.5, TREE.z), treeApples: () => new THREE.Vector3(TREE.x, 3.2, TREE.z) },
    obstacles: [{ x: TREE.x, z: TREE.z, r: .45 }],
    ambience: 'forest',
    update(t) {
      time.value = t;
      pollen.position.y = Math.sin(t * .2) * .15;
      pollen.position.x = Math.sin(t * .13) * .3;
      canopy.rotation.z = Math.sin(t * .9) * .006;
    },
  };
}
