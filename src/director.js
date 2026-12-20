// Plays a scene script (scenes/*.json) step by step.
// The script is plain data on purpose: later an AI can write new scenes in this format.
import * as THREE from 'three';

const EASE = {
  linear: t => t,
  inOut: t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  in: t => t * t,
};

export class Director {
  constructor({ scene, camera, world, actors, ui, voice, audio }) {
    Object.assign(this, { scene, camera, world, actors, ui, voice, audio });
    this.tweens = [];
    this.time = 0;
    this.camBase = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.lookGoal = null;
    this.camWalking = false;
  }

  // ---------- timing ----------
  tween(seconds, fn, ease = 'inOut') {
    return new Promise(resolve => {
      if (seconds <= 0) { fn(1); resolve(); return; }
      this.tweens.push({ t: 0, d: seconds, fn, ease: EASE[ease], resolve });
    });
  }
  wait(seconds) { return this.tween(seconds, () => {}, 'linear'); }

  update(dt) {
    this.time += dt;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.d);
      tw.fn(tw.ease(k));
      if (k >= 1) { this.tweens.splice(i, 1); tw.resolve(); }
    }
    if (this.lookGoal) this.lookAt.lerp(this.pos(this.lookGoal), 1 - Math.exp(-dt * 2.5));
    this.camera.position.copy(this.camBase);
    if (this.camWalking) this.camera.position.y += Math.sin(this.time * 8) * .025;
    this.camera.lookAt(this.lookAt);
  }

  placeCamera({ at, look }) {
    this.camBase.set(...at);
    this.lookAt.set(...look);
    this.update(0);
  }

  // A target is [x,y,z], "you" (the learner), "tree", an actor name or an object name.
  pos(t) {
    if (Array.isArray(t)) return new THREE.Vector3(...t);
    if (t === 'you') return this.camBase.clone();
    if (t === 'tree') return this.world.canopyCenter.clone();
    if (t === 'treeApples') return this.world.canopyCenter.clone();
    if (this.actors[t]) return this.actors[t].focus();
    const o = this.world.objects[t];
    if (o) return o.getWorldPosition(new THREE.Vector3());
    throw new Error(`Unknown target: ${t}`);
  }

  async run(steps) { for (const s of steps) await this.step(s); }

  async step(s) {
    if (s.delay) await this.wait(s.delay);
    document.body.dataset.step = `${s.do} ${s.who || s.object || ''} ${s.text || ''}`.trim(); // handy when debugging
    const fn = this[`do_${s.do}`];
    if (!fn) throw new Error(`Unknown step: ${s.do}`);
    await fn.call(this, s);
  }

  // ---------- helpers ----------
  faceTo(actor, target) {
    const p = this.pos(target), g = actor.group.position;
    actor.faceYaw(Math.atan2(p.x - g.x, p.z - g.z));
  }

  point(actor, target) {
    this.faceTo(actor, target);
    const p = this.pos(target), sh = actor.shoulder();
    const elev = Math.atan2(p.y - sh.y, Math.hypot(p.x - sh.x, p.z - sh.z));
    actor.setArm('R', -(Math.PI / 2 + elev), .1);
  }

  highlight(names, seconds = 3) {
    const list = names === 'treeApples' ? this.world.treeApples
      : [].concat(names).map(n => this.world.objects[n]);
    this.tween(seconds, k => {
      const glow = Math.abs(Math.sin(k * Math.PI * 4)) * .8 * (1 - k * .3);
      for (const a of list) { a.userData.skin.emissive.setRGB(1, .35, .2); a.userData.skin.emissiveIntensity = glow; }
    }, 'linear').then(() => list.forEach(a => (a.userData.skin.emissiveIntensity = 0)));
  }

  // ---------- steps ----------
  async do_parallel(s) { await Promise.all(s.steps.map(x => this.step(x))); }
  async do_wait(s) { await this.wait(s.seconds); }

  async do_walk(s) {
    const a = this.actors[s.who];
    const target = this.pos(s.to); target.y = 0;
    const start = a.group.position.clone();
    const dist = start.distanceTo(target);
    if (dist < .01) return;
    a.faceYaw(Math.atan2(target.x - start.x, target.z - start.z));
    a.walking = true;
    await this.tween(dist / (s.speed || 1.3), k => a.group.position.lerpVectors(start, target, k), 'linear');
    a.walking = false;
    if (s.face) this.faceTo(a, s.face);
  }
  do_run(s) { return this.do_walk({ speed: 3, ...s }); }

  async do_face(s) { this.faceTo(this.actors[s.who], s.target); await this.wait(s.seconds ?? .5); }

  async do_camera(s) {
    if (s.look) this.lookGoal = s.look;
    const dur = s.duration ?? 1;
    if (!s.to) return this.wait(dur);
    const from = this.camBase.clone(), to = this.pos(s.to);
    this.camWalking = from.distanceTo(to) > 1.5;
    await this.tween(dur, k => this.camBase.lerpVectors(from, to, k), this.camWalking ? 'linear' : 'inOut');
    this.camWalking = false;
  }

  async do_say(s) {
    const a = this.actors[s.who];
    if (s.face) this.faceTo(a, s.face);
    if (s.point) this.point(a, s.point);
    if (s.highlight) this.highlight(s.highlight, s.highlightSeconds || 3.5);
    if (s.label) this.ui.label(() => this.pos(s.label.target), s.label.word, s.label.seconds || 4);
    a.talking = true;
    this.ui.bubble(a, s.text);
    await this.voice.speak(s.text, { ...a.voice, who: s.who });
    a.talking = false;
    this.ui.hideBubble(a, .8);
    if (s.point && !s.keepPoint) a.setArm('R', a.holding ? -.5 : null);
    await this.wait(s.after ?? .35);
  }

  async do_drop(s) {
    const o = this.world.objects[s.object];
    const c = this.world.canopy;
    await this.tween(.5, k => { c.rotation.z = Math.sin(k * Math.PI * 5) * .03 * (1 - k); }, 'linear');
    this.scene.attach(o);
    const from = o.position.clone(), to = this.pos(s.to); to.y = .11;
    await this.tween(.65, k => {
      o.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k * k, from.z + (to.z - from.z) * k);
    }, 'linear');
    this.audio.thud();
    const roll = to.clone().add(new THREE.Vector3(.15, 0, .1));
    await this.tween(.45, k => {
      o.position.lerpVectors(to, roll, k);
      o.position.y = to.y + Math.sin(k * Math.PI) * .12 * (1 - k);
      o.rotation.z = -k * 2;
    }, 'linear');
  }

  async do_pick(s) {
    const a = this.actors[s.who], o = this.world.objects[s.object];
    this.point(a, s.object);
    await this.wait(.7);
    a.handR.attach(o);
    const from = o.position.clone();
    this.audio.pluck();
    await this.tween(.25, k => o.position.lerpVectors(from, new THREE.Vector3(0, -.08, .02), k));
    a.holding = o;
    a.setArm('R', -.5);
    await this.wait(.5);
  }

  async do_eat(s) {
    const a = this.actors[s.who], o = this.world.objects[s.object];
    if (a instanceof Object && 'nibbling' in a) {          // squirrel
      a.nibbling = true;
      let next = 0;
      await this.tween(s.seconds || 5, k => {
        o.scale.setScalar(1 - .4 * k);
        if (k >= next) { this.audio.crunch(.35); next += .15; }
      }, 'linear');
      a.nibbling = false;
      return;
    }
    a.setArm('R', -1.95, -.6);                            // hand to mouth
    a.headTilt = .25;
    await this.wait(.7);
    this.audio.crunch(1);
    o.scale.multiplyScalar(.85);
    await this.wait(.5);
    a.headTilt = 0;
    a.setArm('R', -.5);
    await this.wait(.6);
  }

  async do_offer(s) {
    const a = this.actors[s.who];
    this.faceTo(a, 'you');
    await this.wait(.4);
    a.setArm('R', -1.35, -.05);
    await this.wait(.5);
  }

  async do_give(s) {
    const o = this.world.objects[s.object];
    const giver = Object.values(this.actors).find(a => a.holding === o);
    this.camera.attach(o);
    const from = o.position.clone();
    await this.tween(.9, k => o.position.lerpVectors(from, new THREE.Vector3(.22, -.3, -.65), k));
    if (giver) { giver.holding = null; giver.setArm('R', null); }
  }

  async do_ask(s) {
    const tries = (s.retries ?? 1) + 1;
    for (let i = 0; i < tries; i++) {
      await this.do_say({ who: s.who, text: i === 0 ? s.text : (s.retryText || s.text), face: 'you',
        label: i === 0 ? s.label : null, after: .1 });
      const heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 7, label: s.record });
      const branch = this.match(heard, s.branches);
      this.ui.heard(heard.text, !!branch);
      if (branch) { await this.wait(.6); return this.run(branch.steps); }
      await this.wait(.6);
    }
    if (s.fallback) return this.run(s.branches[s.fallback].steps);
  }

  match(heard, branches) {
    const text = [heard.text, ...heard.alts].join(' | ').toLowerCase();
    for (const b of Object.values(branches)) {
      if (b.match.some(w => new RegExp(`\\b${w}\\b`).test(text))) return b;
    }
    return null;
  }

  async do_end(s) { this.ui.endCard(s.word, this.voice.recordings); }
}
