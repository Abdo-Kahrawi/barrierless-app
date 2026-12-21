// Plays a scene script (scenes/*.json) step by step.
// The script is plain data on purpose: later an AI can write new scenes in this format.
import * as THREE from 'three';

const EASE = {
  linear: t => t,
  inOut: t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  in: t => t * t,
};

export class Director {
  constructor({ scene, camera, world, actors, ui, voice, audio, sceneName }) {
    Object.assign(this, { scene, camera, world, actors, ui, voice, audio, sceneName });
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
    this.moveActors(dt);
    if (this.lookGoal) this.lookAt.lerp(this.pos(this.lookGoal), 1 - Math.exp(-dt * 2.5));
    this.camera.position.copy(this.camBase);
    this.camera.position.y += this.camWalking ? Math.sin(this.time * 8) * .022 : Math.sin(this.time * 1.3) * .006;
    this.camera.lookAt(this.lookAt);
  }

  // Walking with simple steering, so people go around each other and the tree instead of through them.
  moveActors(dt) {
    const all = Object.values(this.actors);
    for (const a of all) {
      if (!a.goal) { a.speed = 0; continue; }
      const p = a.group.position, g = a.goal;
      const to = new THREE.Vector3(g.target.x - p.x, 0, g.target.z - p.z);
      const dist = to.length();
      if (dist < .05 || this.time > g.deadline) { a.speed = 0; a.goal = null; g.resolve(); continue; }
      const sp = Math.min(g.speed, dist * 2.5 + .25);
      const v = to.normalize().multiplyScalar(sp);
      const obstacles = all.filter(o => o !== a).map(o => ({ x: o.group.position.x, z: o.group.position.z, r: o.radius }));
      obstacles.push(...(this.world.obstacles || []), { x: this.camBase.x, z: this.camBase.z, r: .35 });
      for (const o of obstacles) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
        const range = a.radius + o.r + .55;
        if (d > range || d < 1e-4) continue;
        const s = 1 - d / range;
        v.x += (dx / d) * s * sp * 1.6; v.z += (dz / d) * s * sp * 1.6;      // push away
        if (-(dx * to.x + dz * to.z) > 0) {                                   // it's ahead of us: step around it
          let px = to.z, pz = -to.x;
          if (px * dx + pz * dz < 0) { px = -px; pz = -pz; }
          v.x += px * s * sp * 1.4; v.z += pz * s * sp * 1.4;
        }
      }
      if (v.length() > sp) v.setLength(sp);
      p.addScaledVector(v, dt);
      a.speed = v.length();
      if (a.speed > .05) a.faceYaw(Math.atan2(v.x, v.z));
    }
  }

  walkTo(a, target, speed) {
    return new Promise(resolve => {
      const dist = a.group.position.distanceTo(target);
      a.goal = { target, speed, resolve, deadline: this.time + dist / speed * 2 + 2 };
    });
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
    if (this.world.targets?.[t]) return this.world.targets[t]();
    if (this.actors[t]) return this.actors[t].focus();
    const o = this.world.objects[t];
    if (o) return o.getWorldPosition(new THREE.Vector3());
    throw new Error(`Unknown target: ${t}`);
  }

  async run(steps) { for (const s of steps) await this.step(s); }

  async step(s) {
    // "nowait": start the step and move on (e.g. people walking off while you go to the door).
    if (s.nowait) { this.step({ ...s, nowait: false }).catch(e => console.error(e)); return; }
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

  // Arm straight out toward a target (keeps tracking it if it moves).
  point(actor, target) {
    this.faceTo(actor, target);
    actor.setIK('R', () => {
      const sh = actor.shoulderWorld('R');
      return sh.clone().add(this.pos(target).sub(sh).normalize().multiplyScalar(.75));
    }, [.3, -.2, -1]);
    if (!actor.holding) actor.handPose.R = 'point';
  }

  relaxArm(a) { if (a.holding) a.holdPose('R'); else a.release('R'); }

  // People who walk up and down in the background for life (actor field "loop": [[x,z], [x,z], ...]).
  startExtras(defs) {
    for (const [name, d] of Object.entries(defs)) {
      if (!d.loop) continue;
      const a = this.actors[name];
      a.extra = true;
      (async () => {
        for (let i = 0; ; i = (i + 1) % d.loop.length) {
          const [x, z] = d.loop[i];
          await this.walkTo(a, new THREE.Vector3(x, 0, z), d.speed || 1.2);
          await this.wait(d.pause ?? .5);
        }
      })();
    }
  }

  // Who looks where while someone talks.
  setLooks(speaker, s) {
    const target = s.point || s.face;
    const listeners = Object.entries(this.actors).filter(([n, a]) => a !== speaker && a.setIK && !a.extra);
    if (speaker.setIK) {
      if (target) speaker.look = () => this.pos(target);
      else if (listeners.length) speaker.look = () => listeners[0][1].focus();
    }
    for (const [, l] of listeners) {
      if (l.goal) continue;
      l.look = s.point ? () => this.pos(s.point) : () => speaker.focus();
    }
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
  async do_sequence(s) { await this.run(s.steps); }
  async do_wait(s) { await this.wait(s.seconds); }

  async do_walk(s) {
    const a = this.actors[s.who];
    const target = this.pos(s.to); target.y = 0;
    if (a.group.position.distanceTo(target) < .02) return;
    if (a.setIK) a.look = null;
    await this.walkTo(a, target, s.speed || 1.3);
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

  // The learner's name, guessed from their last answer ("me llamo Abdo", "je m'appelle Abdo", "I'm Abdo", or just "Abdo").
  heardName() {
    const t = (this.lastHeard?.text || '').trim().replace(/[.!?¡¿,]/g, '');
    const m = t.match(/(?:me llamo|mi nombre es|je m'appelle|je m’appelle|my name is|i'm|i am|call me|soy|c'est|moi c'est)\s+(.+)$/i);
    const name = (m ? m[1] : t.split(/\s+/).slice(-1)[0] || '').split(/\s+/).slice(0, 2).join(' ');
    return name ? name[0].toUpperCase() + name.slice(1) : '';
  }

  async do_say(s) {
    const a = this.actors[s.who];
    if (s.text.includes('{name}')) s = { ...s, text: s.text.replace(/\{name\}/g, this.heardName()).replace(/,\s*([!?])/g, '$1') };
    if (s.face) this.faceTo(a, s.face);
    if (s.point) this.point(a, s.point);
    this.setLooks(a, s);
    if (s.highlight) this.highlight(s.highlight, s.highlightSeconds || 3.5);
    if (s.label) {
      // a word labelled on a person sits at chest height, so it doesn't cover their speech bubble
      const onPerson = !!this.actors[s.label.target];
      this.ui.label(() => this.pos(s.label.target).add(new THREE.Vector3(0, onPerson ? -.62 : 0, 0)), s.label.word, s.label.seconds || 4);
    }
    if (s.gesture && a.gesture) a.gesture(s.gesture, s.gestureSeconds || 1.8);
    a.talking = true;
    this.ui.bubble(a, s.text);
    await this.voice.speak(s.text, { ...a.voice, who: s.who });
    a.talking = false;
    this.ui.hideBubble(a, .8);
    if (s.point && !s.keepPoint) this.relaxArm(a);
    await this.wait(s.after ?? .35);
  }

  async do_drop(s) {
    const o = this.world.objects[s.object];
    const c = this.world.canopy;
    await this.tween(.6, k => { c.position.x = Math.sin(k * Math.PI * 6) * .05 * (1 - k); }, 'linear');
    this.scene.attach(o);
    const from = o.position.clone(), to = this.pos(s.to); to.y = .1;
    await this.tween(.62, k => {
      o.position.set(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k * k, from.z + (to.z - from.z) * k);
      o.rotation.x = k * 2;
    }, 'linear');
    this.audio.thud();
    const roll = to.clone().add(new THREE.Vector3(.15, 0, .1));
    await this.tween(.5, k => {
      o.position.lerpVectors(to, roll, k);
      o.position.y = to.y + Math.sin(k * Math.PI) * .1 * (1 - k);
      o.rotation.z = -k * 2.4;
    }, 'linear');
  }

  async do_pick(s) {
    const a = this.actors[s.who], o = this.world.objects[s.object];
    this.faceTo(a, s.object);
    a.look = () => this.pos(s.object);
    await this.wait(.35);
    a.setIK('R', () => this.pos(s.object), [.5, -.9, -.2]);
    a.handPose.R = 'open';
    await this.wait(.85);
    a.handR.attach(o);
    const from = o.position.clone(), fromQ = o.quaternion.clone(), idQ = new THREE.Quaternion();
    this.audio.pluck();
    await this.tween(.25, k => { o.position.lerpVectors(from, new THREE.Vector3(0, 0, 0), k); o.quaternion.slerpQuaternions(fromQ, idQ, k); });
    a.holding = o;
    a.holdPose('R');
    a.look = () => o.getWorldPosition(new THREE.Vector3());
    await this.wait(.6);
    a.look = null;
  }

  async do_eat(s) {
    const a = this.actors[s.who], o = this.world.objects[s.object];
    if (a.paws) {                                          // squirrel: pick it up in its paws and nibble
      a.paws.attach(o);
      const from = o.position.clone();
      a.sitTarget = 1;
      const s0 = o.scale.x;
      await this.tween(.4, k => { o.position.lerpVectors(from, new THREE.Vector3(0, -.1, .07), k); o.scale.setScalar(s0 * (1 - .3 * k)); });
      a.nibbling = true;
      const s1 = o.scale.x;
      let next = 0;
      await this.tween(s.seconds || 5, k => {
        o.scale.setScalar(s1 * (1 - .35 * k));
        if (k >= next) { this.audio.crunch(.3); next += .14; }
      }, 'linear');
      a.nibbling = false;
      return;
    }
    a.look = null;
    a.setIK('R', () => {                                   // bring the apple up to the mouth
      const m = a.mouthWorld();
      return m.add(a.headForward().multiplyScalar(.11)).add(new THREE.Vector3(0, -.05, 0));
    }, [.6, -1, -.1]);
    await this.wait(.8);
    this.audio.crunch(1);
    o.scale.multiplyScalar(.88);
    await this.wait(.6);
    a.holdPose('R');
    await this.wait(.7);
  }

  async do_offer(s) {
    const a = this.actors[s.who], to = s.to || 'you';
    this.faceTo(a, to);
    a.look = () => this.pos(to);
    await this.wait(.45);
    a.setIK('R', () => {
      const sh = a.shoulderWorld('R');
      const dir = this.pos(to).sub(sh); dir.y = 0; dir.normalize();
      return sh.addScaledVector(dir, .5).add(new THREE.Vector3(0, -.12, 0));
    });
    await this.wait(.6);
  }

  // Hand an object from one person to another: both reach to a point between them.
  async do_hand(s) {
    const from = this.actors[s.from], to = this.actors[s.to], o = this.world.objects[s.object];
    const mid = () => {
      const a = from.shoulderWorld('R'), b = to.shoulderWorld('R');
      return a.add(b).multiplyScalar(.5).add(new THREE.Vector3(0, -.18, 0));
    };
    this.faceTo(from, s.to); this.faceTo(to, s.from);
    from.look = () => mid(); to.look = () => mid();
    from.setIK('R', () => mid(), [.6, -1, -.3]);
    to.setIK('R', () => mid().add(new THREE.Vector3(0, -.04, 0)), [.6, -1, -.3]);
    to.handPose.R = 'open';
    await this.wait(1.0);
    to.handR.attach(o);
    const p0 = o.position.clone();
    await this.tween(.25, k => o.position.lerpVectors(p0, new THREE.Vector3(), k));
    from.holding = null; from.release('R');
    to.holding = o; to.handPose.R = 'grip';
    await this.wait(.3);
    to.holdPose('R');
    from.look = () => to.focus(); to.look = () => o.getWorldPosition(new THREE.Vector3());
    await this.wait(.5);
  }

  async do_gesture(s) {
    const a = this.actors[s.who];
    const p = a.gesture(s.name, s.seconds || 1.6);
    if (s.wait !== false) await p;
  }

  async do_look(s) {
    const a = this.actors[s.who];
    a.look = s.target ? () => this.pos(s.target) : null;
    if (s.turn) this.faceTo(a, s.target);
    await this.wait(s.seconds ?? .3);
  }

  async do_door(s) {
    const d = this.world.door;
    const from = d.angle, to = s.open === false ? 0 : (s.angle ?? 1.6);
    if (to > from) this.audio.creak?.();
    await this.tween(s.seconds || 1.4, k => d.set(from + (to - from) * k));
  }

  async do_knock() {
    for (let i = 0; i < 3; i++) { this.audio.knock?.(); await this.wait(.28); }
    await this.wait(.4);
  }

  async do_give(s) {
    const o = this.world.objects[s.object];
    const giver = Object.values(this.actors).find(a => a.holding === o);
    this.camera.attach(o);
    const from = o.position.clone();
    await this.tween(.9, k => o.position.lerpVectors(from, new THREE.Vector3(.34, -.4, -1.05), k));
    if (giver) { giver.holding = null; giver.release('R'); }
  }

  async do_ask(s) {
    const tries = (s.retries ?? 1) + 1;
    for (let i = 0; i < tries; i++) {
      await this.do_say({ who: s.who, text: i === 0 ? s.text : (s.retryText || s.text), face: 'you',
        label: i === 0 ? s.label : null, gesture: i === 0 ? s.gesture : s.retryGesture, after: .1 });
      const heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 7, label: s.record });
      this.lastHeard = heard;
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
      // letter-aware word boundaries, so accented words like "ça" match too
      if (b.match.some(w => new RegExp(`(^|[^\\p{L}])${w}($|[^\\p{L}])`, 'u').test(text))) return b;
    }
    return null;
  }

  // A free conversation with a character who thinks with Claude (see tools/server.mjs and the scene's "agents").
  // The character opens, then each turn: listen -> ask the server for the character's move -> say it with a gesture.
  // If Claude is unavailable, the scene's scripted "offline" branches handle what the learner said.
  async do_converse(s) {
    const a = this.actors[s.who];
    const history = [];
    await this.do_say({ who: s.who, text: s.opening, face: 'you', gesture: s.openingGesture, after: .1 });
    history.push({ role: 'character', text: s.opening, gesture: s.openingGesture });
    const max = s.maxTurns || 8;
    for (let turn = 1; turn <= max; turn++) {
      const heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 8, label: turn === 1 ? s.record : null });
      this.lastHeard = heard;
      this.ui.heard(heard.text, true);
      a.look = () => this.pos('you');
      this.ui.bubble(a, '…');
      const move = await this.think(s, history, heard, turn);
      this.ui.hideBubble(a, 0);
      if (!move) {                                   // no Claude: scripted fallback from here on
        if (turn === 1 && s.offline) return this.runBranch(heard, s.offline);
        return this.run(s.then || []);
      }
      if (move.recast) console.info(`[${s.who}] recast: ${move.recast}`);
      history.push({ role: 'learner', text: heard.text, alts: heard.alts, turn });
      await this.do_say({ who: s.who, text: move.say, face: 'you', gesture: move.gesture === 'none' ? null : move.gesture, after: .15 });
      history.push({ role: 'character', text: move.say, gesture: move.gesture });
      if (move.done) break;
    }
    if (s.then) await this.run(s.then);
  }

  async think(s, history, heard, turn) {
    try {
      const r = await fetch('/api/talk', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scene: this.sceneName, agent: s.agent || s.who, history, heard, turn }),
      });
      if (!r.ok) { console.info('AI unavailable:', (await r.json().catch(() => ({}))).reason || r.status); return null; }
      return await r.json();
    } catch { return null; }
  }

  runBranch(heard, { branches, fallback }) {
    const b = this.match(heard, branches) || branches[fallback];
    return this.run(b.steps);
  }

  async do_end(s) { this.ui.endCard(s.word, this.voice.recordings); }
}
