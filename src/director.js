// Plays a scene script (scenes/*.json) step by step.
// The script is plain data on purpose: later an AI can write new scenes in this format.
import * as THREE from 'three';

const EASE = {
  linear: t => t,
  inOut: t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  in: t => t * t,
};

// Lines said with a smile: greetings, thanks, nice-to-meet-you, praise, happy emoji (any of the app's languages).
const FRIENDLY = /😊|🙂|😋|👍|👋|☀|🏠|(?:^|[^\p{L}])(hola|buen[oa]s|encantad[oa]|gracias|muy bien|qué bien|qué rico|pasa|bonjour|salut|enchanté|merci|très bien|hello|hi|nice to meet|thanks|great|welcome)(?=$|[^\p{L}])/iu;

const BEND = 1.12;           // how far someone standing bends over the table to set a thing down (rad)
const PLATE_UP = .021;      // how high above a plate's centre the middle of a churro lies (m)
// Where a churro lies in the hand (cm): along the fingers from the hand anchor, and off the palm.
const STICK = { x: 1.4, y: 1.9 }, GLASS = { x: 0.4, y: 5.3 }, TOAST = { x: 6.5, y: 1.9 };
// A cup's handle: its outer side lies in the crook of the index finger, this far (cm) back from the middle joint and in from the finger's line.
const HANDLE = { back: 1.4, off: 1.25 };

export class Director {
  constructor({ scene, camera, world, actors, ui, voice, audio, sceneName }) {
    Object.assign(this, { scene, camera, world, actors, ui, voice, audio, sceneName });
    this.tweens = [];
    this.time = 0;
    this.camBase = new THREE.Vector3();
    this.lookAt = new THREE.Vector3();
    this.lookGoal = null;
    this.camWalking = false;
    if (world) world.people = Object.values(actors || {});           // (cars stop for them)
    for (const a of Object.values(actors || {})) a.table = world?.table || null;      // hands stay out of it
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
    // Where each phone in a hand is, taken between frames: while a body is being posed its arm isn't raised yet, and eyes
    // that ask then look at where the hand would hang.
    for (const a of Object.values(this.actors)) if (a.phone) a.phone.at3 = a.phone.o.getWorldPosition(a.phone.at3 || new THREE.Vector3());
    this.time += dt;
    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.d);
      tw.fn(tw.ease(k));
      if (k >= 1) { this.tweens.splice(i, 1); tw.resolve(); }
    }
    this.moveActors(dt);
    if (this.me?.group.visible) this.me.update(dt, this.time);
    if (this.lookGoal) this.lookAt.lerp(this.pos(this.lookGoal), 1 - Math.exp(-dt * 2.5));
    this.camera.position.copy(this.camBase);
    this.camera.position.y += this.camWalking ? Math.sin(this.time * 11.5) * .016 : Math.sin(this.time * 1.3) * .006;
    this.camera.lookAt(this.lookAt);
  }

  // Walking with simple steering, so people go around each other and the tree instead of through them.
  moveActors(dt) {
    const all = Object.values(this.actors);
    for (const a of all) {
      const p = a.group.position, g = a.goal;
      if (!g) {                                             // nowhere to go: the last stride dies away
        const c = a.coast;
        a.speed = c ? (c.v = Math.max(0, c.v - 4 * dt)) : 0;
        if (a.speed) p.addScaledVector(c.dir, a.speed * dt); else a.coast = null;
        a.pace = a.speed;
        continue;
      }
      const to = new THREE.Vector3(g.target.x - p.x, 0, g.target.z - p.z);
      const dist = to.length();
      // arriving: at a point on the way they walk straight on (this frame's step included, or the body
      // would stop dead for a frame while the arms swing on); at the end they have already slowed down
      if ((g.pass && dist < .3) || dist < .012 || this.time > g.deadline) {
        a.goal = null; a.coast = a.lastDir && a.speed ? { dir: a.lastDir, v: a.speed } : null;
        if (a.coast) p.addScaledVector(a.lastDir, a.speed * dt); else a.speed = 0;
        g.resolve(); continue;
      }
      // speed builds up over the first steps and dies away over the last ones
      const cruise = g.pass ? g.speed : Math.min(g.speed, Math.sqrt(3 * dist), dist * 6 + .03);
      // (pace: what they are building up to; going round something slows them for a moment without resetting it)
      const sp = a.pace = Math.min(cruise, (a.pace || 0) + Math.max(3.5, g.speed * 2) * dt);
      const v = to.normalize().multiplyScalar(sp);
      const obstacles = all.filter(o => o !== a).map(o => ({ x: o.group.position.x, z: o.group.position.z, r: o.radius }));
      obstacles.push(...(this.world.obstacles || []), { x: this.camBase.x, z: this.camBase.z, r: .35 });
      // avoidance fades out over the last 80 cm: walking up to talk to someone, they would otherwise
      // be pushed back from their spot and hover there, turning to and fro, until the step timed out
      const near = Math.min(1, dist / .8);
      for (const o of obstacles) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz);
        const range = a.radius + o.r + .55;
        if (d > range || d < 1e-4) continue;
        const s = (1 - d / range) * near;
        v.x += (dx / d) * s * sp * 1.6; v.z += (dz / d) * s * sp * 1.6;      // push away
        if (-(dx * to.x + dz * to.z) > 0) {                                   // it's ahead of us: step around it
          let px = to.z, pz = -to.x;
          if (px * dx + pz * dz < 0) { px = -px; pz = -pz; }
          v.x += px * s * sp * 1.4; v.z += pz * s * sp * 1.4;
        }
      }
      if (v.length() > sp) v.setLength(sp);
      p.addScaledVector(v, dt);
      // whatever the steering does, nobody passes through a tree, a lamp or a table
      for (const o of this.world.obstacles || []) {
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), min = o.r + .24;
        if (d < min && d > 1e-4) { const out = Math.min(min - d, a.speed * dt + .003); p.x += dx / d * out; p.z += dz / d * out; }   // (eased out, never thrown out)
      }
      a.speed = v.length();
      if (a.speed > 1e-3) a.lastDir = v.clone().divideScalar(a.speed);
      if (a.speed > .05) a.faceYaw(Math.atan2(v.x, v.z));
    }
  }

  walkTo(a, target, speed, pass = false) {            // pass: a point on the way, walked through without slowing down
    return new Promise(resolve => {
      const dist = a.group.position.distanceTo(target);
      a.goal = { target, speed, pass, resolve, deadline: this.time + dist / speed * 2 + 2 };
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

  // A list of steps in order. Steps started inside a part belong to that time through it: if the part
  // is replayed meanwhile, whatever was still going on from before (a run with more legs, say) stops.
  async run(steps) {
    const token = this.partToken, chain = { dead: false };
    for (const [i, s] of steps.entries()) {
      if (token?.dead || chain.dead) return;
      const a = s.do === 'walk' && this.actors[s.who];
      if (a) { a.chain = chain; a.after = steps.slice(i + 1); }        // (so that a replay can take their way up again where it was)
      await this.step(s);
    }
  }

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
    if (actor.seated) return;                 // sitting at the table: they turn their head, not the chair
    const p = this.pos(target), g = actor.group.position;
    actor.faceYaw(Math.atan2(p.x - g.x, p.z - g.z));
  }

  // Arm straight out toward a target (keeps tracking it if it moves).
  point(actor, target) {
    this.faceTo(actor, target);
    // Someone sitting turns their upper body and points with the arm on that side: never across the body, and
    // never further round than a shoulder goes.
    const V = THREE.Vector3, sat = actor.seated && actor.len, g = actor.group;
    const there = () => g.worldToLocal(this.pos(target)), side0 = sat ? there() : null, az = sat ? Math.atan2(side0.x, side0.z) : 0;
    const side = az > .8 && !actor.phone ? 'L' : 'R', sx = side === 'L' ? 1 : -1;
    if (actor.pointing && actor.pointing !== side) actor.release(actor.pointing);
    actor.pointing = side;
    if (sat) actor.waist = Math.sign(az) * Math.min(.5, Math.max(0, Math.abs(az) - .6) * .6);
    actor.setIK(side, () => {
      const sh = actor.shoulderWorld(side), to = this.pos(target).sub(sh);
      if (!sat) return sh.clone().add(to.setLength(Math.min(.75, to.length() - .12)));
      const d = to.applyQuaternion(g.quaternion.clone().invert()), out = Math.atan2(d.x * sx, d.z), h = Math.hypot(d.x, d.z);
      const a = Math.min(Math.max(out, -.5), 1.75 + Math.abs(actor.turnCur || 0));
      return sh.clone().add(new V(Math.sin(a) * sx * h, d.y, Math.cos(a) * h).setLength(Math.min((actor.len.a + actor.len.b) * .97 + .05, d.length() - .12)).applyQuaternion(g.quaternion));
    }, sat ? [sx * .5, -1, -.3] : [.3, -.2, -1]);
    if (!actor.holding || side === 'L') { actor.handPose[side] = 'point'; if (actor.palm) actor.palm[side] = () => new V(0, -1, 0); }
  }

  relaxArm(a) { a.offerTo = null; a.waist = 0; if (a.pointing === 'L') a.release('L'); a.pointing = null; if (a.holding) a.holdPose('R'); else a.release('R'); }
  // Before turning away or walking off, bring an arm still held out (an offer) back in, as people do.
  async settleArm(a) {
    if (!a.offerTo || !a.setIK) return;
    this.relaxArm(a);
    await this.wait(.45);
  }

  // People who walk up and down in the background for life (actor field "loop": [[x,z], [x,z], ...]).
  startExtras(defs) {
    for (const [name, d] of Object.entries(defs)) {
      if (!d.loop) continue;
      const a = this.actors[name];
      a.extra = true;
      a.stroll = async (i = 0) => {
        const chain = a.chain = { dead: false };
        for (; ; i = (i + 1) % d.loop.length) {
          const [x, z] = d.loop[i];
          a.leg = i;
          await this.walkTo(a, new THREE.Vector3(x, 0, z), d.speed || 1.2);
          if (chain.dead) return;
          a.leg = (i + 1) % d.loop.length;
          await this.wait(d.pause ?? .5);
          if (chain.dead) return;
        }
      };
      a.stroll();
    }
  }

  // Everyone and everything on the move besides the people of a part (someone still running off, people
  // strolling, the traffic): returns a function that puts them back where they are now, still going.
  saveMoving(except) {
    const others = Object.entries(this.actors).filter(([, a]) => !except.includes(a)).map(([who, a]) => ({
      who, a, p: a.group.position.clone(), yaw: a.group.rotation.y, target: a.targetYaw, look: a.look, speed: a.speed, pace: a.pace,
      dir: a.lastDir?.clone(), coast: a.coast && { ...a.coast }, leg: a.leg, after: a.after,
      goal: a.goal && { to: a.goal.target.toArray(), speed: a.goal.speed, pass: a.goal.pass } }));
    const world = this.world.save?.();
    return () => {
      for (const o of others) {
        const a = o.a;
        if (a.chain) a.chain.dead = true;                              // what they went on to do since then is undone
        if (a.goal) { const g = a.goal; a.goal = null; g.resolve(); }
        a.group.position.copy(o.p); a.setYaw(o.yaw); a.targetYaw = o.target; a.look = o.look;
        a.speed = o.speed; a.pace = o.pace; a.lastDir = o.dir?.clone();
        a.coast = o.goal && o.dir ? { dir: o.dir.clone(), v: o.speed } : o.coast && { ...o.coast };
        if (a.stroll) a.stroll(o.leg);
        else if (o.goal) this.run([{ do: 'walk', who: o.who, ...o.goal }, ...(o.after || [])]).catch(e => console.error(e));
      }
      world?.();
    };
  }

  // Who looks where while someone talks.
  // Who looks where during a line. The speaker looks at whoever the line is addressed to ("face"),
  // otherwise at the person they last addressed, otherwise at the nearest person in their group.
  // Only people standing near the speaker (their group) turn to listen; the rest of the street
  // carries on. Nobody looks at the learner unless a line is addressed to them ("face": "you").
  setLooks(speaker, s) {
    const target = s.point || s.face;
    const sp = speaker.group.position;
    const group = Object.entries(this.actors)
      .filter(([, a]) => a !== speaker && a.setIK && !a.extra && a.group.position.distanceTo(sp) < 3.5)
      .sort((x, y) => x[1].group.position.distanceTo(sp) - y[1].group.position.distanceTo(sp));
    if (s.face && this.actors[s.face]) speaker.partner = s.face;
    if (speaker.setIK) {
      const partner = this.actors[speaker.partner];
      const inGroup = partner && group.some(([, a]) => a === partner);
      if (target) speaker.look = () => this.pos(target);
      else if (inGroup) speaker.look = () => partner.focus();
      else if (group.length) speaker.look = () => group[0][1].focus();
    }
    for (const [, l] of group) {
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

  // ---------- numbers and telephones ----------
  // Fingers held up, palm to you: up to 5 on the right hand, the rest on the left (both, for 6 to 10). With a
  // text it is also said. The hands stay up for the next number; { n: null } puts them down.
  async do_fingers(s) {
    const a = this.actors[s.who], V = THREE.Vector3;
    if (s.n == null) { for (const S of ['R', 'L']) if (a.showing?.[S]) a.release(S); a.showing = null; return this.wait(s.seconds ?? .5); }
    const only = a.phone ? 'L' : 'R', want = { [only]: Math.min(5, s.n) };      // (the hand with the phone in it is taken)
    if (s.n > 5 && !a.phone) want.L = s.n - 5;
    const up = a.showing ||= {}; let fresh = false;
    for (const S of ['R', 'L']) {
      if (want[S] == null) { if (up[S]) { a.release(S); delete up[S]; } continue; }
      a.handPose[S] = `n${want[S]}`;
      if (up[S]) continue;
      up[S] = fresh = true;
      const out = new V(S === 'L' ? 1 : -1, 0, 0).applyQuaternion(a.group.quaternion), f = new V(0, 0, 1).applyQuaternion(a.group.quaternion);
      const spot = a.shoulderWorld(S).addScaledVector(f, .22).addScaledVector(out, .06).add(new V(0, .04, 0));
      a.setIK(S, () => spot.clone(), [S === 'L' ? .45 : -.45, -1, -.1]);
      a.palm[S] = () => this.pos('you').sub(spot).setY(0).normalize();
    }
    await this.wait(fresh ? .6 : .18);
    if (s.text) await this.do_say({ face: 'you', after: .15, ...s });
  }
  // Things light up one after another, as they are counted.
  async do_pulse(s) {
    for (const n of s.names) {
      const o = this.world.objects[n];
      this.tween(s.each ?? .6, k => o.userData.glow?.(Math.sin(k * Math.PI)));
      await this.wait(s.each ?? .6);
    }
  }
  // Numbers in words, 0 to 10 (f: una). lower case, or as the start of a sentence.
  number(n, f = false, small = false) {
    const w = f && n === 1 ? 'una' : ['cero', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez'][n];
    return small ? w : w[0].toUpperCase() + w.slice(1);
  }
  numberKey(n) { return n === 10 ? '🔟' : `${n}\uFE0F\u20E3`; }
  // The number somebody said: the last one, so that counting aloud up to it is right too. null: none heard.
  numberIn(text) {
    const W = { cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, sinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, dies: 10 };
    const all = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).map(w => /^\d+$/.test(w) ? (+w > 10 && /^1?2?3?4?5?6?7?8?9?(10)?$/.test(w) ? (w.endsWith('10') ? 10 : +w.at(-1)) : +w) : W[w]).filter(n => n != null);
    return all.length ? all.at(-1) : null;
  }
  // "How many?" with one right answer. A second, easier try offers two numbers; true if they got it.
  // Patience. After an answer that wasn't it: what they say next (another line each time), or null once it is time to
  // help: after five wrong answers in a row to one question. Not being heard is not a mistake: they say so, and don't
  // count it as one. Only someone who has never said a word (just watching) isn't kept waiting.
  tryAgain(s, heard, st) {
    if (heard.text) { this.quiet = false; st.wrong = (st.wrong || 0) + 1; return st.wrong < 5 ? s.retry[(st.wrong - 1) % s.retry.length] : null; }
    st.unheard = (st.unheard || 0) + 1;
    if (st.unheard < (this.spoke ? 5 : this.quiet ? 1 : 2)) return s.unheard[(st.unheard - 1) % s.unheard.length];
    this.quiet = !this.spoke;
    return null;
  }
  async askNumber(s, n) {
    const st = {};
    for (let i = 0, text = s.text; text; i++) {
      await this.do_say({ who: s.who, face: 'you', after: .1, smile: 0, text, label: i ? null : s.label });
      this.right = this.number(n, false, true);
      const heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 8, label: i ? null : s.record });
      this.lastHeard = heard; if (heard.text) this.spoke = true;
      const said = [heard.text, ...(heard.alts || [])].filter(Boolean), ok = said.some(t => this.numberIn(t) === n)
        || (said.every(t => this.numberIn(t) == null) && !!this.matchInfo(heard, { ok: { match: [this.right] } }));
      this.ui.heard(ok ? this.right : heard.text, ok);
      await this.wait(.5);
      if (ok) return true;
      text = this.tryAgain(s, heard, st);
    }
    return false;
  }
  // Fingers held up, a different number every time, also when it is watched again.
  async do_fingerQuiz(s) {
    const seen = this.fingersSeen ||= [];
    for (let i = 0; i < (s.rounds || 3); i++) {
      const pool = Array.from({ length: 10 }, (_, k) => k + 1).filter(n => !seen.includes(n) && (i !== 0 || n <= 5)), n = pool[Math.floor(Math.random() * pool.length)];
      seen.push(n); if (seen.length > 6) seen.shift();
      await this.do_fingers({ who: s.who, n });
      const got = await this.askNumber({ ...s, text: i ? s.again : s.text, label: i ? null : s.label, record: i ? null : s.record }, n);
      const label = { target: s.who, word: `${this.numberKey(n)} ${this.number(n, false, true)}`, seconds: 3 };
      if (got) await this.do_say({ who: s.who, text: `¡${this.number(n)}! ¡Muy bien! 😄`, face: 'you', label });
      else { await this.do_say({ who: s.who, text: s.together, face: 'you' }); for (let k = n > 5 ? 5 : 1; k <= n; k++) await this.do_fingers({ who: s.who, n: k, text: this.number(k) + '.', label: k === n ? label : null }); }      // counted together
    }
    await this.do_fingers({ who: s.who, n: null });
  }
  // The names of what there is to count just now: ["libro1", "libro2" ...]
  counted(kind) { return this.world.count[kind].names.slice(0, this.world.count[kind].n); }
  // Someone counts things aloud, each one lighting up; "touch": with a finger on each.
  async do_countUp(s) {
    const a = this.actors[s.who], names = this.counted(s.kind);
    const V = THREE.Vector3, at = new V(); let started = false;
    if (s.touch) { a.handPose.R = 'point'; if (s.wall) this.faceTo(a, names[names.length >> 1]); await this.wait(s.wall ? 1 : .3); }      // (the finger is out before the arm sets off)
    if (s.point) { this.point(a, s.point); await this.wait(.8); }          // (too far to touch: pointing at it, looking from one to the next)
    for (const [i, name] of names.entries()) {
      const to = this.pos(name);
      if (s.point) a.look = () => this.pos(name);
      if (s.touch) {
        a.look = () => this.pos(name);
        if (!started) {
          at.copy(to); started = true;
          a.setIK('R', () => a.fingerOn(at), s.pole || [-.4, -1, -.3]);
          a.palm.R = () => new V(0, -1, 0);
          await this.wait(.75);
        } else {
          const from = at.clone(), up = s.wall ? new V(0, 0, .03) : new V(0, .03, 0);      // lifted off one, down on the next
          await this.tween(.26 + from.distanceTo(to) * .9, k => { at.lerpVectors(from, to, k).addScaledVector(up, Math.sin(k * Math.PI)); });
        }
      }
      if (s.touch) a.tapping = { name, at };                             // (measured: tools/play.html)
      const o = this.world.objects[name];
      this.tween(1, k => o.userData.glow?.(Math.sin(Math.min(1, k * 1.2) * Math.PI)));
      await this.do_say({ who: s.who, text: this.number(i + 1, s.f) + '.', face: s.touch || s.point ? null : 'you', after: .05, smile: 0, keepLook: s.touch || !!s.point,
        label: { target: name, word: `${this.numberKey(i + 1)} ${this.number(i + 1, s.f, true)}`, seconds: 1.1 } });
    }
    if (s.touch) { a.tapping = null; a.release('R'); await this.wait(.3); }
    if (s.point) { this.relaxArm(a); await this.wait(.2); }
    if (s.total) await this.do_say({ who: s.who, text: `¡${this.number(names.length)} ${s.total}`, face: 'you', gesture: 'nod' });
  }
  // How many are there of ...? A few kinds of things each time; watched again, it goes on to other things.
  do_renew(s) { this.world.renew(s.kind); }                             // a new number of them (what changes in real life: players, coins)
  async do_countThings(s) {
    // Things whose number never changes (once) are asked about once and never again, not even on another visit: the
    // second time it would be memory. Coins and calendar days are new each time they come up (renew).
    if (!this.seenOnce) { try { this.seenOnce = JSON.parse(localStorage.getItem('barrierless.counted') || '[]'); } catch { this.seenOnce = []; } }
    const all = Object.keys(s.things).filter(k => !(s.things[k].once && this.seenOnce.includes(k)) && !(s.things[k].visit && this.seenHere?.has(k))), bag = this.thingBag ||= [];
    const fill = () => { const rest = all.filter(k => !bag.includes(k) && k !== this.lastThing); while (rest.length) bag.push(rest.splice(Math.floor(Math.random() * rest.length), 1)[0]); };
    if (!this.lastThing) { fill(); if (all.includes(s.first)) { bag.splice(bag.indexOf(s.first), 1); bag.unshift(s.first); } }
    for (let i = 0; i < (s.rounds || 3); i++) {
      if (!bag.length) fill();
      const kind = this.lastThing = bag.shift(), th = s.things[kind];
      if (th.once) { this.seenOnce.push(kind); all.splice(all.indexOf(kind), 1); try { localStorage.setItem('barrierless.counted', JSON.stringify(this.seenOnce)); } catch {} }
      if (th.visit) { (this.seenHere ||= new Set()).add(kind); all.splice(all.indexOf(kind), 1); }       // (the same number all visit long: asked once a visit)
      if (th.renew) this.world.renew(kind);
      const { n, kind: sort } = this.world.count[kind];
      this.lookGoal = null;
      await Promise.all([
        this.do_say({ who: th.who || s.who, text: th.look, point: th.point || th.at, label: { target: th.at, word: th.word, seconds: 3.5 } }),
        this.wait(.35).then(() => this.do_camera({ to: th.camera.to, look: th.camera.look, duration: 1.7 })),
      ]);
      const got = await this.askNumber({ who: s.who, retry: s.retry, unheard: s.unheard, text: th.asks?.[sort] || th.ask, record: i ? null : s.record }, n);
      const total = `¡${this.number(n)} ${th.noun}! ¡Muy bien! ${th.emoji}`, label = { target: th.at, word: `${this.numberKey(n)} ${this.number(n, false, true)} ${th.noun}`, seconds: 3 };
      if (got) await Promise.all([this.do_say({ who: s.who, text: total, face: 'you', label }), this.do_pulse({ names: this.counted(kind), each: .22 })]);
      else { await this.do_say({ who: s.who, text: s.together, face: 'you' }); await this.do_countUp({ who: s.who, kind, f: th.f }); await this.do_say({ who: s.who, text: total, face: 'you', label }); }
      this.relaxArm(this.actors[s.who]);
    }
    if (s.back) await this.do_camera({ ...s.back, duration: 1.6 });
  }
  // Where the phone lies in a right hand: its back in the palm, its top at the fingertips.
  phoneInHand(a) { return a.phoneSpot(); }
  async do_takePhone(s) {
    const a = this.actors[s.who], o = this.world.objects[s.object], V = THREE.Vector3;
    const home = { p: o.position.clone(), q: o.quaternion.clone(), parent: o.parent };
    const over = () => o.getWorldPosition(new V()).add(a.phoneOff || new V());      // (the hand where it will hold the phone from)
    let high = .09;
    a.look = () => o.getWorldPosition(new V());
    a.setIK('R', () => over().add(new V(0, high, 0)), [-.25, -.35, -1]);
    a.palm.R = () => new V(0, -1, 0); a.gripAxis.R = () => new V(0, 0, -1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())); a.handPose.R = 'phoneOpen';      // (palm on its back, the thumb toward its top)
    await this.wait(.6);
    await this.tween(.35, k => { high = .09 * (1 - k); });
    a.phone = { o, home, name: s.object, lock: 0 }; o.userData.held = true;
    await this.tween(.15, k => { a.phone.lock = k; });                 // the hand is exactly over it before the fingers close
    a.handPose.R = 'phone';
    await this.wait(.3);
    a.bones.hand_r.attach(o); a.phone.lock = 0;                        // from now on it goes where the hand goes
    // it lies face down: the palm has it by its back already, and turning the hand over turns the screen up
    this.phoneTo(a, s.to || 'read');
    const p0 = o.position.clone(), q0 = o.quaternion.clone(), h = a.bones.hand_r;
    await this.tween(.8, k => {
      const g = this.phoneInHand(a), inv = h.getWorldQuaternion(new THREE.Quaternion()).invert();
      o.position.lerpVectors(p0, h.worldToLocal(g.p), k); o.quaternion.slerpQuaternions(q0, inv.multiply(g.q), k);
    });
  }
  phoneSeen(a) { return a.phone?.at3?.clone() || this.pos('you'); }
  phoneTo(a, to) {
    const V = THREE.Vector3, turn = v => v.applyQuaternion(a.group.quaternion), head = () => a.bones.Head.getWorldPosition(new V());
    a.gripAxis.R = null;
    const p = a.phone, turnNo = p ? p.no = (p.no || 0) + 1 : 0, h = a.bones.hand_r;
    if (to === 'ear') {
      // The earpiece on the ear, the screen against the cheek, the other end toward the corner of the mouth. The
      // hand comes in from the side; once there, the phone keeps still against the head and the hand goes with it.
      const ear = a.phoneAtEar(p.o), H = a.bones.Head; let off = .17;      // (well to the side of the head until it is turned the right way, then in)
      const place = () => ({ p: H.localToWorld(ear.p.clone()), n: ear.n.clone().applyQuaternion(H.getWorldQuaternion(new THREE.Quaternion())) });
      a.setIK('R', () => { const e = place(); return e.p.addScaledVector(e.n, off).add(a.phoneOff || new V()); }, [-.5, -1, -.35]);
      a.palm.R = () => place().n.negate();
      a.gripAxis.R = () => new V(0, 0, -1).applyQuaternion(ear.q).applyQuaternion(H.getWorldQuaternion(new THREE.Quaternion()));      // the hand lies across it, the thumb toward the ear end
      a.look = () => this.pos('you');
      (async () => {                                                   // in the hand all the way to the ear; there it rests on the head, and the hand keeps to it
        await this.wait(.65);
        if (p.no !== turnNo) return;
        await this.tween(.5, k => { if (p.no === turnNo) off = .17 * (1 - k); });
        await this.wait(.1);
        if (p.no !== turnNo) return;
        H.attach(p.o); p.at = 'ear';
        const p0 = p.o.position.clone(), q0 = p.o.quaternion.clone();
        await this.tween(.25, k => { if (p.no !== turnNo) return; p.lock = k; p.o.position.lerpVectors(p0, ear.p, k); p.o.quaternion.slerpQuaternions(q0, ear.q, k); });
      })();
    } else {
      const show = to === 'show', spot = a.shoulderWorld('R').add(turn(show ? new V(-.1, -.02, .27) : new V(.1, -.09, .27)));
      a.setIK('R', () => spot.clone(), show ? [.1, -1, -.1] : [-.55, -1, -.1]);
      a.palm.R = show ? () => this.pos('you').sub(spot).setY(0).normalize().multiplyScalar(.7).add(turn(new V(1, 0, 0))).normalize() : () => head().sub(spot).normalize();
      // (shown: the hand upright as for a handshake, the screen turned toward you as far as a wrist goes)
      // the thumb points to the top of the phone: up when it is shown, away from the reader (and a little up) when it is read
      a.gripAxis.R = show ? () => new V(0, 1, 0) : () => { const n = head().sub(spot).normalize(), f = turn(new V(-.25, 0, 1)); return f.addScaledVector(n, -f.dot(n)).normalize(); };
      a.look = show ? () => this.pos('you') : () => this.phoneSeen(a);
    }
    a.handPose.R = 'phone';
    if (to !== 'ear' && p) p.lock = 0;
    if (to !== 'ear' && p?.at === 'ear') {                             // away from the ear: it goes back to lying in the hand
      h.attach(p.o); p.at = null;
      const p0 = p.o.position.clone(), q0 = p.o.quaternion.clone();
      this.tween(.45, k => { if (p.no !== turnNo) return; const g = a.phoneSpot(), inv = h.getWorldQuaternion(new THREE.Quaternion()).invert(); p.o.position.lerpVectors(p0, h.worldToLocal(g.p), k); p.o.quaternion.slerpQuaternions(q0, inv.multiply(g.q), k); });
    }
  }
  async do_phone(s) { this.phoneTo(this.actors[s.who], s.to); await this.wait(s.seconds ?? .7); }
  async do_putPhone(s) {
    const a = this.actors[s.who], V = THREE.Vector3; if (!a.phone) return;
    const { o, home } = a.phone, h = a.bones.hand_r;
    a.look = () => home.p.clone();
    let high = .13;
    a.setIK('R', () => home.p.clone().add(a.phoneOff || new V()).add(new V(0, high, 0)), [-.25, -.35, -1]);
    a.palm.R = () => new V(0, -1, 0); a.gripAxis.R = () => new V(0, 0, -1).applyQuaternion(home.q);
    // the hand turns over, the phone in it, while still in the air; then straight down, flat
    await this.wait(.9);
    await this.tween(.45, k => { high = .13 * (1 - k); });
    home.parent.attach(o);
    const p0 = o.position.clone(), q0 = o.quaternion.clone();
    await this.tween(.15, k => { a.phone.lock = k; o.position.lerpVectors(p0, home.p, k); o.quaternion.slerpQuaternions(q0, home.q, k); });      // (the last few millimetres: the hand goes with it)
    this.audio.clink?.(); a.handPose.R = 'phoneOpen'; await this.wait(.3);
    o.userData.held = false; a.phone = null; a.gripAxis.R = () => new V(0, 1, 0);
    await this.letGo(a, o);
    a.release('R'); a.look = null;
  }

  // Your own telephone, on the screen: he says his number one digit at a time and you type it. A wrong key is
  // never called wrong: he just says that digit again, with his fingers up if he can, and then the key lights up.
  async do_dial(s) {
    const a = this.actors[s.who];
    if (s.digits === 'random') {                                        // (8 digits: one short of a real number)
      const n = [6]; while (n.length < 8) { const d = Math.floor(Math.random() * 10); if (d !== n.at(-1)) n.push(d); }
      s = { ...s, digits: n.map(d => ({ digit: String(d), text: this.number(d) + '.' })) };
    }
    this.dialled = s.digits.map(d => d.digit).join('');
    this.ui.phone({ mode: 'dial', name: s.name, total: s.digits.length });
    let silent = 0;                                                    // digits in a row with no key pressed at all: don't keep someone who only watches waiting
    for (const d of s.digits) {
      let pressed = false;
      for (let i = 0; ; i++) {
        if (i === 0 || i === 2) await this.do_say({ who: s.who, text: d.text, face: 'you', after: .05, smile: 0 });
        else if (i === 1) {
          if (+d.digit > 0 && +d.digit < 6) await this.do_fingers({ who: s.who, n: +d.digit });
          await this.do_say({ who: s.who, text: d.text, face: 'you', after: .1, label: { target: s.who, word: `${d.digit}\uFE0F\u20E3 ${d.text.replace('.', '').toLowerCase()}`, seconds: 2.5 } });
        }
        const key = await this.ui.phoneKey(silent ? 3 : i ? 6 : 8, d.digit, silent ? 2 : i);
        if (key != null) pressed = true;
        if (key === d.digit || i > 2 || (silent && key == null)) break;                             // (after that it is filled in for you)
        if (key != null) a.laugh(1.2);
      }
      silent = pressed ? 0 : silent + 1;
      this.audio.key?.(+d.digit);
      this.ui.phoneDigit(d.digit);
      if (a.showing) await this.do_fingers({ who: s.who, n: null, seconds: .2 });
    }
    await this.wait(.5);
  }
  // The other way round: a made-up number is on your screen, and you read it out, a few digits at a time.
  async do_tell(s) {
    const a = this.actors[s.who];
    if (s.choices) { this.told = ((this.told ?? Math.floor(Math.random() * s.choices.length)) + 1) % s.choices.length; s = { ...s, groups: s.choices[this.told] }; }
    this.ui.phone({ mode: 'mine', name: s.name, groups: s.groups.map(g => g.digits) });
    for (const [n, g] of s.groups.entries()) {
      this.ui.phoneGroup(n);
      if (n === 0) await this.do_say({ who: s.who, text: s.text, face: 'you', after: .1, label: s.label });
      const st = {};                                                   // not right yet: he asks again, and never says the answer for you
      for (let i = 0; ; i++) {
        this.right = g.digits;
        a.look = () => this.pos('you');                                  // he listens to you
        const heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 7, label: n === 0 && i === 0 ? s.record : null });
        this.lastHeard = heard; if (heard.text) this.spoke = true;
        const said = [heard.text, ...(heard.alts || [])].filter(Boolean), ok = said.some(t => this.digitsOf(t).includes(g.digits));
        this.ui.heard(ok ? g.text.replace(/[.\s]+$/, '') : heard.text, ok);
        await this.wait(.5);
        const text = ok ? null : this.tryAgain(s, heard, st);
        if (!text) break;
        await this.do_say({ who: s.who, text, face: 'you', gesture: 'nod', after: .1 });
      }
      a.look = () => this.phoneSeen(a); a.typing = true;                 // he types it in, eyes on the phone, saying it
      for (const d of g.digits) { this.audio.key?.(+d); await this.wait(.22); }
      await this.do_say({ who: s.who, text: g.text, keepLook: true, after: .2, smile: 0 });
      a.typing = false;
    }
    this.ui.phoneGroup(s.groups.length);
    await this.wait(.4);
  }
  // The digits in what was said: "seis cinco", "6 5" and "65" are all 65.
  digitsOf(text) {
    const W = { cero: 0, uno: 1, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, sinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
    return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).map(w => /^\d+$/.test(w) ? w : W[w] ?? '').join('');
  }
  // A call. from "you": you press the green key and their phone rings. Otherwise yours rings and you pick up. Then `steps`.
  async do_call(s) {
    const a = this.actors[s.who], mine = s.from === 'you';
    s = { ...s, digits: s.digits || this.dialled || '' };
    this.ui.phone({ mode: mine ? 'call' : 'incoming', name: s.name, digits: s.digits });
    let on = true;
    const ring = async () => { while (on) { this.audio.ring?.(mine ? .55 : 1); await this.wait(2.2); } };
    if (mine) { await this.ui.phoneKey(9, 'call', 0); ring(); this.ui.phone({ mode: 'calling', name: s.name, digits: s.digits }); await this.wait(.9); a.look = () => this.phoneSeen(a); await this.wait(1.2); }
    else { this.phoneTo(a, 'ear'); await this.wait(.5); ring(); await this.ui.phoneKey(10, 'call', 0); }
    on = false; this.audio.ringStop?.();
    this.ui.phone({ mode: 'talking', name: s.name, digits: s.digits });
    if (mine) { this.phoneTo(a, 'ear'); await this.wait(.8); }
    for (let i = 0; i < 30 && a.phone?.at !== 'ear'; i++) await this.wait(.1);      // nobody speaks before the phone is at the ear
    await this.wait(.25);
    a.onCall = true;                                                   // (at the ear until they hang up)
    await this.run(s.steps || []);
    a.onCall = false;
    this.audio.key?.(0); this.ui.phone(null);
    this.phoneTo(a, 'read'); await this.wait(.6);
  }

  // ---------- steps ----------
  async do_parallel(s) {
    for (const x of s.steps) { const a = x.do === 'walk' && this.actors[x.who]; if (a) { a.chain = null; a.after = []; } }      // (a walk of its own: nothing follows it)
    await Promise.all(s.steps.map(x => this.step(x)));
  }
  async do_sequence(s) { await this.run(s.steps); }
  async do_wait(s) { await this.wait(s.seconds); }

  async do_walk(s) {
    const a = this.actors[s.who];
    const target = this.pos(s.to); target.y = 0;
    if (a.group.position.distanceTo(target) < .02) return;
    await this.settleArm(a);
    if (a.setIK) a.look = null;
    await this.walkTo(a, target, s.speed || 1.3, s.pass);
    if (s.face) this.faceTo(a, s.face);
  }
  do_run(s) { return this.do_walk({ speed: 3, ...s }); }

  async do_face(s) { const a = this.actors[s.who]; if (a.offerTo && a.offerTo !== s.target) await this.settleArm(a); this.faceTo(a, s.target); await this.wait(s.seconds ?? .5); }

  // A part of the scene the learner may watch again (all but their own turn): it runs its steps, then
  // offers 🔁 "watch again" / ▶️ "carry on" in the scene's language. Watching again puts everyone
  // (s.people), the camera, the doors and the things (food uneaten, glasses full) back as they were when the part began.
  async do_part(s) {
    const people = (s.people || Object.keys(this.actors)).map(n => this.actors[n]).filter(Boolean);
    const snap = {
      people: people.map(a => ({ a, p: a.group.position.clone(), yaw: a.group.rotation.y, target: a.targetYaw })),
      cam: this.camBase.clone(), look: this.lookAt.clone(), lookGoal: this.lookGoal,
      doors: Object.entries(this.world.doors || {}).map(([k, d]) => [d, d.angle]),
      things: Object.values(this.world.objects || {}).filter(o => o?.isObject3D).map(o => ({ o, parent: o.parent, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), held: o.userData.held, yours: o.userData.yours, put: o.userData.save?.() })),
      holding: people.map(a => a.holding),
    };
    const putBackMoving = this.saveMoving(people);
    const words = { es: ['Otra vez', 'Seguir'], fr: ['Encore', 'Continuer'], en: ['Again', 'Go on'] }[(this.voice.lang || 'en').slice(0, 2)] || ['Again', 'Go on'];
    const test = new URLSearchParams(location.search).get('replays');   // test hook: ?replays=1,0,0 (one per part)
    const outer = this.partToken;
    for (;;) {
      this.partToken = { dead: false };
      await this.run(s.steps);
      const token = this.partToken; this.partToken = outer;
      let auto = null;
      if (test != null) { this.replayQueue ??= test.split(','); auto = this.replayQueue.length ? this.replayQueue.shift() === '1' : false; }
      const again = await this.ui.replayChoice({ again: words[0], go: words[1], seconds: s.seconds || 7, auto });
      if (!again) return;
      await this.fade(1);
      token.dead = true;                                               // leftovers of the last time through stop
      this.voice.stop?.(); this.ui.phone?.(null); this.audio.ringStop?.();
      for (const { a, p, yaw, target } of snap.people) {
        a.phone = null; a.showing = null; a.typing = a.onCall = false;
        if (a.chain) a.chain.dead = true;
        if (a.goal) { const g = a.goal; a.goal = null; g.resolve(); }
        a.speed = 0;
        a.group.position.copy(p); a.setYaw(yaw); a.targetYaw = target; a.coast = null;
        a.look = null; a.lean = 0; a.leanSide = 0;
        if (a.release) { a.release('L'); a.release('R'); }
        this.ui.hideBubble(a, 0);
        a.holding = snap.holding[people.indexOf(a)]; a.keeping = null; a.offerTo = null; a.chewing = false; a.eating = false; a.jawHold = null;
      }
      for (const { o, parent, p, q, s: size, held, yours, put } of snap.things) {
        parent?.add(o); o.position.copy(p); o.quaternion.copy(q); o.scale.copy(size);
        o.userData.held = held; o.userData.yours = yours; put?.();
      }
      this.world.shuffle?.();                                          // new amounts to count: understood, not remembered
      this.camBase.copy(snap.cam); this.lookAt.copy(snap.look); this.lookGoal = snap.lookGoal;
      for (const [d, ang] of snap.doors) d.set(ang);
      await this.wait(.3);
      putBackMoving();                                                 // the street goes on from the same moment as the first time
      this.fade(0);
    }
  }
  // Fade the view to black (1) or back (0).
  fade(to, seconds = .35) {
    let el = document.getElementById('fade');
    if (!el) { el = document.createElement('div'); el.id = 'fade'; el.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:15;transition:opacity .35s'; document.body.appendChild(el); }
    el.style.transition = `opacity ${seconds}s`;
    el.style.opacity = to;
    return this.wait(seconds);
  }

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
  // The learner's name, remembered on this computer from one scene to the next. {me} in a line is this name
  // (and the line still works without one); {name} is the name just heard, which is then remembered.
  get myName() { if (this.me_ == null) try { this.me_ = localStorage.getItem('barrierless.me') || ''; } catch { this.me_ = ''; } return this.me_; }
  set myName(n) { if (!n) return; const old = this.me_; this.me_ = n; try { localStorage.setItem('barrierless.me', n); } catch {} if (n !== old) this.prepareNames(); }
  // Lines with the learner's name can't be recorded beforehand: have them ready as soon as the name is known.
  async prepareNames(steps = this.script) {
    this.script = steps; if (!steps || !this.myName) return;
    const all = [], walk = o => { if (!o || typeof o !== 'object') return; if (typeof o.text === 'string' && o.text.includes('{me}') && this.actors[o.who]) all.push(o); Object.values(o).forEach(walk); };
    walk(steps);
    for (const o of all) { const a = this.actors[o.who]; await this.voice.prepare?.(this.withName(o.text), { who: o.who, eleven: a.eleven }); }
  }
  withName(text) {
    if (text.includes('{name}')) { const n = this.heardName(); this.myName = n; text = text.replace(/\{name\}/g, n).replace(/,\s*([!?])/g, '$1'); }
    if (text.includes('{me}')) text = text.replace(/\{me\}/g, this.myName).replace(/,\s*([!?])/g, '$1').replace(/([¡¿])\s*,\s*(\p{L})/gu, (_, m, c) => m + c.toUpperCase());
    return text;
  }
  heardName() {
    const t = (this.lastHeard?.text || '').trim().replace(/[.!?¡¿,]/g, '').replace(/\s+(y|e|and|et|encantad[oa]|mucho|gracias)\b.*$/i, '');
    const m = t.match(/(?:me llamo|mi nombre es|je m'appelle|je m’appelle|my name is|i'm|i am|call me|soy|c'est|moi c'est)\s+(.+)$/i);
    const name = (m ? m[1] : t.split(/\s+/).slice(-1)[0] || '').split(/\s+/).slice(0, 2).join(' ');
    return name ? name[0].toUpperCase() + name.slice(1) : '';
  }

  async do_say(s) {
    const a = this.actors[s.who];
    if (/\{(name|me)\}/.test(s.text)) s = { ...s, text: this.withName(s.text) };
    if (s.face && a.offerTo && s.face !== a.offerTo) await this.settleArm(a);
    if (s.face) this.faceTo(a, s.face);
    if (s.point) this.point(a, s.point);
    if (!s.keepLook) this.setLooks(a, s);
    // friendly words come with a smile, and the one they are said to smiles back a little
    if (a.smile && (s.smile ?? FRIENDLY.test(s.text))) {
      a.smile(s.smile || .85, 3.5);
      const to = this.actors[s.face]; if (to?.smile) setTimeout(() => to.smile(.55, 3), 400);
    }
    if (a.laugh && /\b(ja,? ?ja|ha,? ?ha)\b/i.test(s.text)) a.laugh(1.8);
    if (s.highlight) this.highlight(s.highlight, s.highlightSeconds || 3.5);
    if (s.label) {
      // a word labelled on a person sits at chest height, so it doesn't cover their speech bubble
      const onPerson = !!this.actors[s.label.target];
      this.ui.label(() => this.pos(s.label.target).add(new THREE.Vector3(0, onPerson ? -.62 : 0, 0)), s.label.word, s.label.seconds || 4);
    }
    if (s.gesture && a.gesture) a.gesture(s.gesture, s.gestureSeconds || 1.8);
    const cfg = { ...a.voice, who: s.who, eleven: a.eleven };
    await this.voice.prepare?.(s.text, cfg);                             // (a line made up on the spot: have its sound ready first)
    cfg.onStart = level => { a.talking = true; a.mouth = level || null; this.ui.bubble(a, s.text); };      // the mouth and the words start when the voice does
    await this.voice.speak(s.text, cfg);
    a.talking = false; a.mouth = null;
    this.ui.hideBubble(a, .8);
    if (s.point && !s.keepPoint) this.relaxArm(a);
    await this.wait(s.after ?? .35);
  }

  // Two people go on talking among themselves (news, prices, football...) while the scene moves on:
  // start it with "nowait". Lines go back and forth; their voices get quieter with the learner's
  // distance (full within `near` metres, gone beyond `far`), pause while the main characters speak,
  // and the whole talk starts over after a pause (loop: false to say it once).
  async do_chatter(s) {
    const near = s.near ?? 2.5, far = s.far ?? 13;
    const startMain = this.voice.mainCount || 0;
    const volume = who => {
      const d = this.actors[who].focus().distanceTo(this.camera.position);
      return Math.pow(Math.min(1, Math.max(0, (far - d) / (far - near))), 1.6);
    };
    const others = who => (s.people || []).filter(p => p !== who);
    do {
      for (const L of s.lines) {
        const a = this.actors[L.who];
        const listener = this.actors[others(L.who)[0]];
        // never over the main dialogue, and once the next conversation has begun they fall silent
        // (it fades with distance on the way: they are well behind the learner by then)
        if (s.untilMain !== false && (this.voice.mainCount || 0) > startMain) return;
        while (this.voice.mainBusy) await this.wait(.3);
        a.look = listener ? () => listener.focus() : null;
        if (listener) listener.look = () => a.focus();
        if (L.gesture && a.gesture) a.gesture(L.gesture, L.gestureSeconds || 1.6);
        const close = a.focus().distanceTo(this.camera.position) < 7;
        const onStart = level => { a.talking = true; a.mouth = level || null; if (close) this.ui.bubble(a, L.text); };
        const spoke = await this.voice.speakBg(L.text, { ...a.voice, who: L.who, onStart }, () => volume(L.who));
        a.talking = false; a.mouth = null;
        if (close) this.ui.hideBubble(a, .6);
        if (!spoke) { await this.wait(.3); continue; }      // cut off by the main dialogue
        await this.wait(L.pause ?? .45);
      }
      await this.wait(s.loopPause ?? 5);
    } while (s.loop !== false);
  }

  async do_drop(s) {
    const o = this.world.objects[s.object];
    const c = this.world.canopy;
    if (s.shake !== false) await this.tween(.6, k => { c.position.x = Math.sin(k * Math.PI * 6) * .05 * (1 - k); }, 'linear');
    this.scene.attach(o);
    const from = o.position.clone(), to = this.pos(s.to); to.y = .05;     // resting on the grass (radius ~4.6 cm)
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
    if (this.pos(s.object).y < .6 && a.canCrouch) return this.pickFromGround(a, o, s.object);
    this.faceTo(a, s.object);
    a.look = () => this.pos(s.object);
    await this.wait(.35);
    a.setIK('R', () => this.pos(s.object), [-.5, -.9, -.2]);
    a.handPose.R = 'open';
    if (a.palm) a.palm.R = () => new THREE.Vector3(0, .35, 1).applyQuaternion(a.group.quaternion);
    await this.wait(.85);
    a.handPose.R = 'grip';
    const grabAt = this.pos(s.object);
    a.setIK('R', () => grabAt, [-.5, -.9, -.2]);           // don't chase the apple once it is in the hand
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

  // Something on the ground: step up to it, crouch, pick it up, stand up holding it.
  async pickFromGround(a, o, name) {
    const V = THREE.Vector3;
    const at = this.pos(name);
    const dir = at.clone().sub(a.group.position).setY(0);
    if (dir.length() > .55) {
      dir.normalize();
      await this.stepTo(a, at.clone().setY(0).addScaledVector(dir, -.42), name, Math.min(1.4, .5 + dir.length()));
    }
    this.faceTo(a, name);
    a.look = () => this.pos(name);
    await a.crouch(true);
    a.lean = .95;                                          // lean in over it: crouched, the shoulders are too high to reach the ground
    a.setIK('R', () => this.pos(name).add(new V(0, .03, 0)), [-.5, -.6, -.3]);
    a.handPose.R = 'open';
    if (a.palm) a.palm.R = () => new V(0, -1, .2);
    await this.wait(.9);
    a.handPose.R = 'grip';
    const grabAt = this.pos(name);
    a.setIK('R', () => grabAt, [-.5, -.6, -.3]);
    await this.wait(.15);
    this.audio.pluck?.();
    a.handR.attach(o);
    const from = o.position.clone(), fromQ = o.quaternion.clone();
    await this.tween(.25, k => { o.position.lerpVectors(from, new V(), k); o.quaternion.slerpQuaternions(fromQ, new THREE.Quaternion(), k); });
    a.holding = o;
    // carried up with her as she stands: hand a little in front of and below the shoulder
    a.setIK('R', () => a.shoulderWorld('R').addScaledVector(new V(0, 0, 1).applyQuaternion(a.group.quaternion), .22).add(new V(0, -.32, 0)), [-.6, -1, -.1]);
    if (a.palm) a.palm.R = () => new V(.55, 1, .1).applyQuaternion(a.group.quaternion);
    a.look = () => o.getWorldPosition(new V());
    a.lean = 0;
    await a.crouch(false);
    a.holdPose('R');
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
    // A person: hold the apple below the chin, open the mouth, bring the apple to the lips, bite,
    // pull it away (so the bite shows) and chew, looking at the apple between bites.
    const V = THREE.Vector3, R = .046;                          // apple radius (actors.js)
    const up = new V(0, 1, 0);
    const fwd = () => a.lipsWorld().sub(a.mouthWorld()).setY(0).normalize();
    const ready = () => a.lipsWorld().addScaledVector(fwd(), .15).addScaledVector(up, -.11);
    const bite = () => a.lipsWorld().addScaledVector(fwd(), R - .008).addScaledVector(up, -.018);
    let k = 0;
    a.setIK('R', () => ready().lerp(bite(), k), [-.5, -1, .3]);  // elbow down and out
    a.handPose.R = 'grip';
    // palm toward the face and up a little, so the fingers wrap the far side and the near side is free to bite
    if (a.palm) a.palm.R = () => new V(.8, .7, 0).applyQuaternion(a.group.quaternion).addScaledVector(fwd(), -.3);
    const apple = () => o.getWorldPosition(new V());
    a.look = apple;
    await this.wait(.75);
    const bites = s.bites || 2;
    for (let i = 0; i < bites; i++) {
      a.chewing = false;
      a.look = this.mealGaze(a, .12);   // head level, slightly down
      a.jawHold = 1.6;                                          // open wide
      await this.tween(.5, v => { k = v; });
      a.jawHold = .55;                                          // teeth close on the apple
      this.audio.crunch(1);
      o.userData.bite?.(o.worldToLocal(a.lipsWorld()));
      await this.wait(.22);
      await this.tween(.4, v => { k = 1 - v; });                // pull it away, the bite now visible
      a.jawHold = null; a.chewing = true;
      a.look = apple;
      await this.wait(i < bites - 1 ? 1.5 : .6);
    }
    a.holdPose('R');
    a.look = null;
    await this.wait(1.2);
    a.chewing = false;
  }

  // ---- at the table. The food (or cup) leads and the hand follows it exactly, so the two never
  // drift apart; the object's own path (lift, tilt, to the lips, back down) is what we animate.

  // A point in front of a seated person's mouth, and "forward" for their face (level).
  // Where someone looks while eating or drinking: straight ahead of their body, a little down. Never work this
  // out from the face itself: the head would chase its own direction, drift round and jerk.
  mealGaze(a, down = .1) {
    const V = THREE.Vector3;
    return () => a.bones.Head.getWorldPosition(new V()).add(new V(0, 0, .7).applyQuaternion(a.group.quaternion)).add(new V(0, -down, 0));
  }
  faceFrame(a) {
    const V = THREE.Vector3;
    const lips = a.lipsWorld(), fwd = lips.clone().sub(a.mouthWorld()).setY(0).normalize();
    return { lips, fwd, up: new V(0, 1, 0), side: new V().crossVectors(new V(0, 1, 0), fwd).normalize() };
  }

  // Lean as far as it takes to get a hand to point p: forward, and to the side for things off to one side.
  leanTo(a, p) {
    const d = a.group.worldToLocal(p.clone()), c = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    a.lean = c((d.z - .42) * 1.3, .02, .35);                            // (how far the back may really tip is limited in everyday.js, so backs stay up)
    a.leanSide = Math.sign(d.x) * c((Math.abs(d.x) - .25) * .7, 0, .12);
  }

  // Reach for an object on the table and take hold of it at `grip` (a point in the object's own space).
  // `at` (optional): where the hand goes, when that isn't simply the grip point.
  async takeHold(a, o, grip, palm, shape = 'grip', at = () => o.localToWorld(grip.clone()), { axis = null, pole = [-.6, -1, -.1], bend = null, before = 'open' } = {}) {
    const V = THREE.Vector3;
    o.userData.loose = false;
    a.look = () => o.getWorldPosition(new V());
    this.leanTo(a, o.getWorldPosition(new V()));
    // a cup: the open hand comes up beside it first, then closes in, so the fingers never pass through it
    let gap = axis && (shape === 'glass' || shape === 'hook') ? .07 : 0;
    a.setIK('R', () => gap ? at().addScaledVector(palm(), -gap) : at(), pole);
    if (a.gripAxis) { a.gripAxis.R = axis; (a.gripBend ||= {}).R = bend; }                               // a glass: the hand stays square to it
    a.handPose.R = before;
    if (a.palm) a.palm.R = palm;
    if (gap) { const g = gap; await this.wait(.6); await this.tween(.25, k => { gap = g * (1 - k); }); }
    else await this.wait(.8);
    // close the hand only once it has got there (the back may still be bringing it the last few centimetres)
    for (let i = 0; i < 12 && a.handR && a.ik.R && a.handR.getWorldPosition(new V()).distanceTo(a.ik.R.fn()) > .012; i++) await this.wait(.08);
    a.handPose.R = shape;
    await this.wait(.2);
  }
  // How to hold food: a churro in a loose fist (see stickHold); a slice of toast pinched at its far
  // edge, thumb on top and fingers under it, the palm facing into the slice.
  // `body`: hold a cup round its body, as when handing it over (its handle is then free to take).
  holdOf(o, a, { body = false } = {}) {
    const V = THREE.Vector3;
    if (o.userData.kind === 'cup') {
      const { height: h = .09, radius: rad = .04 } = o.userData;
      const axis = () => o.localToWorld(new V(0, h * .5, 0));
      if (o.userData.handle && !body) {
        // As people hold a hot cup: the index finger through the handle, the thumb pressing on top of it, the other
        // fingers curled underneath, clear of the hot side. The hand points at the cup from behind the handle, palm
        // to the left, and comes in from the right with the finger already hooked.
        const grip = o.userData.handle.clone(), hand = a.bones.hand_r, knuckle = a.fingers.R.find(f => f.f === 1 && f.j === 1).bone;
        const turn = v => v.applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())), up = () => turn(new V(0, 1, 0));
        const at = () => {
          const k = hand.worldToLocal(knuckle.getWorldPosition(new V())).add(new V(-HANDLE.back, HANDLE.off, 0));      // where in the hand the handle lies
          return o.localToWorld(grip.clone()).add(a.handR.position.clone().sub(k).multiplyScalar(hand.getWorldScale(new V()).x).applyQuaternion(a.gripQ.R));
        };
        return { grip, shape: 'hook', before: 'hookOpen', palm: () => turn(new V(0, 0, 1)), axis: up, bend: 1, pole: [-.45, -1, .1], at };
      }
      // a glass: the hand comes from the person's right and wraps round it, thumb side up, half way up
      const grip = new V(0, h * (o.userData.handle ? .6 : .45), 0);
      const up = () => new V(0, 1, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
      const off = this.gripOffset(a, GLASS.x, GLASS.y + (rad - .036) * 100);
      const at = () => o.localToWorld(grip.clone()).add(off());
      const palm = () => { const p = up().cross(this.forearm(a)); return p.lengthSq() > .01 ? p.normalize() : new V(1, 0, 0).applyQuaternion(a.group.quaternion); };
      return { grip, shape: 'glass', palm, at, axis: up, pole: [-1, -.55, .1] };      // elbow out to the side, as when drinking
    }
    if (o.userData.kind === 'dish') {                                  // a plate: by the rim nearest them, fingers over it, thumb under
      const c = o.getWorldPosition(new V()), dir = a.shoulderWorld('R').sub(c).setY(0).normalize();
      const grip = o.worldToLocal(c.addScaledVector(dir, o.userData.radius - .002).add(new V(0, .009, 0)));
      const off = this.gripOffset(a, 7, 1.7);
      return { grip, shape: 'rim', palm: () => new V(0, -1, 0), axis: () => new V(0, 1, 0), pole: [-.8, -.8, -.2],
        at: () => o.localToWorld(grip.clone()).add(off()) };
    }
    if (o.userData.kind === 'flat') {
      // by the side on their right (local +z): fingers over the edge, thumb under it, the hand beside the
      // slice and level with it. Never from the far end: then the slice lies across the palm and cuts into the wrist.
      const grip = new V(.012, 0, (o.userData.halfZ || .04) - .004), off = this.gripOffset(a, TOAST.x, TOAST.y);
      const up = () => new V(0, 1, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
      return { grip, shape: 'slice', palm: () => up().negate(), axis: up, pole: [-1, -.7, .1],
        at: () => o.localToWorld(grip.clone()).add(off()) };
    }
    return this.stickHold(o, a);
  }
  forearm(a) { const V = THREE.Vector3; return a.bones.hand_r.getWorldPosition(new V()).sub(a.bones.lowerarm_r.getWorldPosition(new V())).normalize(); }
  // The arm aims the hand anchor, which is where an apple's centre sits, well off the palm. This is how far
  // to shift that aim so a thing's own axis lies `x` cm further along the fingers and `y` cm off the palm.
  // (Turned as the hand was at the end of last frame: right now the bone holds the animation's pose.)
  gripOffset(a, x, y) {
    const off = new THREE.Vector3(-x, a.handR.position.y - y, 0).multiplyScalar(a.bones.hand_r.getWorldScale(new THREE.Vector3()).x);
    return () => off.clone().applyQuaternion(a.gripQ.R);
  }
  // A churro is held as people do: in a loose fist near one end, lying across the palm, the other
  // end sticking out on the thumb side (the end that goes to the mouth). `flip`: thumb at the grip end.
  stickHold(o, a, flip = false) {
    const V = THREE.Vector3, grip = new V(.035, 0, 0);
    const thumbward = () => new V(flip ? 1 : -1, 0, 0).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
    const palm = () => { const p = thumbward().cross(this.forearm(a)); return p.lengthSq() > .01 ? p.normalize() : new V(0, -1, 0); };
    const off = this.gripOffset(a, STICK.x, STICK.y);
    const at = () => o.localToWorld(grip.clone()).add(off());
    return { grip, shape: 'stick', palm, at };
  }
  // An orientation whose local x is `dir` and whose local y (the top of a slice) stays as near
  // `up` as it can, so flat food never rolls onto its edge.
  frameFrom(dir, up = new THREE.Vector3(0, 1, 0)) {
    const x = dir.clone().normalize(), y = up.clone().addScaledVector(x, -up.dot(x));
    if (y.lengthSq() < 1e-6) y.set(0, 0, 1);
    y.normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
  }
  // Ease a liquid down from its level to `to` over `seconds` (it sinks while you swallow).
  // `follow` runs every frame meanwhile: the cup stays at the lips although the head never keeps quite still.
  async drain(o, to, seconds, follow = () => {}) {
    const set = o.userData.setLevel; if (!set) return this.tween(seconds, follow);
    const from = o.userData.level ?? 1;
    await this.tween(seconds, k => { set(from + (to - from) * k); follow(); });
  }
  // Open the hand and take it back to where it rests, in one unhurried curve: off the thing first (away from the
  // palm side), then in toward the body, the palm turning down and the back straightening on the way. No stops.
  async letGo(a, o) {
    // round a cup: open wide (or slip the finger out of its handle), then straight back off it, before turning for home
    const round = o.userData.kind === 'cup' && { glass: 'open', hook: 'hookOpen' }[a.handPose.R];
    a.handPose.R = round || 'loose';
    await this.wait(round ? .3 : .2);
    o.userData.loose = true;                                           // from here on nothing of the hand may pass through it (tools/play.html checks)
    if (!a.ik.R || !a.palm?.R) return;
    const V = THREE.Vector3, p = a.ik.R.fn().clone(), pd = a.palm.R().clone(), away = pd.clone().negate();
    const rest = a.seated && a.restHands?.R;
    if (!rest) {
      let k = 0; a.palm.R = () => pd.clone(); a.ik.R.fn = () => p.clone().addScaledVector(away, .08 * k);
      return this.tween(.25, v => { k = v; });
    }
    if (away.y > .6) away.set(0, 1, 0);                                 // the hand lies on top of it (a slice, a plate, a churro): straight up first
    const flatAway = away.clone().setY(0), end = rest().clone();
    const p1 = p.clone().addScaledVector(away, .09).add(new V(0, .035, 0)), p2 = end.clone().add(new V(0, .09, 0)).addScaledVector(flatAway, .06);
    const down = new V(0, -1, 0), c = new V(), t = new V();
    let k = 0;
    a.ik.R.fn = () => { const u = 1 - k; return c.copy(p).multiplyScalar(u * u * u).addScaledVector(p1, 3 * u * u * k).addScaledVector(p2, 3 * u * k * k).addScaledVector(rest(), k * k * k).clone(); };
    a.palm.R = () => t.copy(pd).lerp(down, Math.min(1, Math.max(0, (k - (round ? .32 : .15)) / (round ? .42 : .5)))).normalize().clone();
    if (round) {                                                       // home the way a person does it: sideways off the cup, then round it on their own side, fingers clear of it
      const cup = o.getWorldPosition(new V()).setY(p.y), own = a.shoulderWorld('R').sub(cup).setY(0).normalize();
      const off = p.clone().addScaledVector(flatAway.clone().normalize(), .085), by = cup.addScaledVector(own, .2).lerp(off, .25).add(new V(0, .04, 0));
      a.ik.R.fn = () => { const e = rest(); return new THREE.CatmullRomCurve3([p, off, by, e.clone().add(new V(0, .035, 0)).lerp(by, .2), e], false, 'centripetal').getPointAt(k); };
    }
    const lean = a.lean || 0, side = a.leanSide || 0;
    await this.tween(round ? 1.35 : Math.min(1.25, .75 + p.distanceTo(end) * .9), v => { k = v; a.lean = lean * (1 - v); a.leanSide = side * (1 - v); if (v > (round ? .7 : .5)) a.handPose.R = v > .8 ? 'rest' : 'relaxed'; });      // (flat for the table by the time it gets there: curled fingers would hold it up)
  }
  // Put it back where it was, let go, sit back.
  async putBack(a, o, home, homeQ, seconds = .7) {
    const from = o.position.clone(), fromQ = o.quaternion.clone();
    await this.tween(seconds, k => { o.position.lerpVectors(from, home, k); o.quaternion.slerpQuaternions(fromQ, homeQ, k); });
    this.audio.clink?.();
    await this.letGo(a, o);
    a.release('R'); a.lean = 0; a.leanSide = 0;
    a.look = null;
  }

  // Drink from a cup or glass: lift it, bring it to the lips, tip it, sip, lower it.
  // s.sips (default 1); s.hot: the first sip is cut short ("¡caliente!"); s.putBack (default true)
  async do_drink(s) {
    const V = THREE.Vector3, Q = THREE.Quaternion;
    const a = this.actors[s.who], o = this.world.objects[s.object];
    const { height: h = .09, radius: rad = .04 } = o.userData;
    const home = o.position.clone(), homeQ = o.quaternion.clone();
    if (a.keeping) {                                                   // still holding food: that goes back on the plate first
      const k = a.keeping; a.keeping = null; k.o.userData.held = false;
      a.look = () => k.o.getWorldPosition(new V());
      await this.putBack(a, k.o, k.home, k.homeQ, .6);
      await this.wait(.2);
    }
    // hold it round the near side, half way up
    const hold = this.holdOf(o, a);
    await this.takeHold(a, o, hold.grip, hold.palm, hold.shape, hold.at, hold);
    a.lean = .02; a.leanSide = 0;
    const F = () => this.faceFrame(a);
    // the cup's pose along the way: p = rim point that touches the lip, tilt = how far it is tipped
    let at = null;                                                   // where the rim is now
    const pose = (p, tilt) => {
      at = p.clone();
      const f = F();
      const axis = f.side.clone();                                    // tip the top toward the face
      const q = new Q().setFromAxisAngle(axis, -tilt).multiply(homeQ);
      o.quaternion.copy(q);
      // place the cup so its rim on the face side sits at p
      const rimLocal = new V(0, h, 0).addScaledVector(o.worldToLocal(o.getWorldPosition(new V()).add(f.fwd.clone().negate())).setY(0).normalize(), rad);
      const rimNow = o.localToWorld(rimLocal.clone());
      o.position.add(p.clone().sub(rimNow));
    };
    const start = o.getWorldPosition(new V()).add(new V(0, h, 0));
    const low = hold.shape === 'hook';                                  // a cup with a handle is held lower and further out between sips: the elbow hangs, the forearm is easy
    const ready = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, low ? .17 : .12).addScaledVector(f.up, low ? -.17 : -.09); };
    const lip = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, .012).addScaledVector(f.up, -.012); };
    await this.tween(.7, k => pose(start.clone().lerp(ready(), k).add(new V(0, Math.sin(k * Math.PI) * .04, 0)), .1 * k));
    a.look = this.mealGaze(a);
    const sips = s.sips || 1;
    for (let i = 0; i < sips; i++) {
      const hot = s.hot && i === 0;
      a.jawHold = .35;
      await this.tween(.45, k => pose(ready().lerp(lip(), k), .1 + (hot ? .35 : .75) * k));
      if (hot) {                                                       // one small sip, and it burns: thrown back in the seat, the cup held well away, a hand fanning the open mouth
        this.audio.sip?.();
        await this.drain(o, Math.max(.3, (o.userData.level ?? 1) - .05), .3, () => pose(lip(), .45));
        a.start?.(1, 4.2); a.jawHold = 1.1;
        const g0 = lip(), away = () => a.group.localToWorld(a.group.worldToLocal(ready()).add(new V(-.05, -.05, .05)));
        const hurt = this.time;
        await this.tween(.3, k => pose(g0.clone().lerp(away(), k), .45 - .35 * k));
        a.jawHold = null;
        a.setIK('L', () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, .13 + .025 * Math.sin(this.time * 26)).addScaledVector(f.side, .09).addScaledVector(f.up, -.015); }, [.7, -1, .1]);
        a.palm.L = () => { const f = F(); return f.fwd.clone().negate().addScaledVector(f.side, -.35); }; a.handPose.L = 'open';
        let done = !s.steps;
        const said = s.steps && this.run(s.steps).then(() => { done = true; });
        for (let n = 0; !done || n < 2.4; n += .2) { await this.tween(.2, () => pose(away(), .1)); if (n > 2.2 && a.ik.L) a.release('L'); else if (done && n > 1.6 && this.time - hurt < 4) a.jawHold = .5; }
        await said; a.jawHold = null; if (a.ik.L) a.release('L');
        at = away();
        continue;
      }
      if (s.gulp) {                                                    // cold and good: half the glass in one go, tipped further as it empties, the head going back with it
        const secs = 2.6, from = o.userData.level ?? 1; let next = 0;
        a.headRest = { roll: 0, pitch: -.2 };
        await this.drain(o, Math.max(.2, from - s.gulp), secs, () => {
          const k = Math.min(1, (this.time - (o.userData.t0 ??= this.time)) / secs);
          pose(lip(), .85 + .3 * k); a.jawHold = .3 + .14 * Math.sin(k * secs * 9);
          if (k * secs > next) { next += .58; this.audio.sip?.(); }
        });
        delete o.userData.t0; a.headRest = null; a.jawHold = null;
        await this.tween(.5, k => pose(lip().lerp(ready(), k), 1.15 - 1.05 * k));
        a.smile?.(1, 3); a.jawHold = .45; await this.tween(.5, () => pose(ready(), .1)); a.jawHold = null;      // "ah!"
        continue;
      }
      this.audio.sip?.();
      await this.drain(o, Math.max(.3, (o.userData.level ?? 1) - .17), .7, () => pose(lip(), .85));
      a.jawHold = null;
      await this.tween(.45, k => pose(lip().lerp(ready(), k), .85 - .75 * k));
      await this.tween(.35, () => pose(ready(), .1));
    }
    if (s.putBack === false) return;
    const back = at || ready();
    this.leanTo(a, home);
    await this.tween(.6, k => pose(back.clone().lerp(start, k), .1 * (1 - k)));
    await this.putBack(a, o, home, homeQ, .2);
  }

  // Eat something held in the fingers (a churro, a piece of toast): pick it up by one end, bring the
  // other end to the mouth, bite, chew. s.dip: dip the end in a cup first (churros in chocolate).
  // s.bites (default 1). s.keep: keep holding it afterwards instead of putting it back.
  async do_taste(s) {
    const V = THREE.Vector3, Q = THREE.Quaternion;
    const a = this.actors[s.who], o = this.world.objects[s.object];
    const flat = o.userData.kind === 'flat';
    const half = flat ? (o.userData.half || .055) : .075;            // object's long axis is its local x
    const hold = this.holdOf(o, a);
    const gripL = hold.grip;
    let biteL = o.userData.biteAt.clone();
    const home = o.position.clone(), homeQ = o.quaternion.clone();
    if (!o.userData.held) {
      await this.takeHold(a, o, gripL, hold.palm, hold.shape, hold.at, hold);
      o.userData.held = true;
    }
    const F = () => this.faceFrame(a);
    let tip = 0;
    // pose: the bite end at p, the object pointing from p back toward the hand along `dir`
    const pose = (p, dir) => {
      o.quaternion.copy(this.frameFrom(dir, flat ? F().side.clone().multiplyScalar(-.3 * tip).add(new V(0, 1, 0)) : undefined));      // (a slice dips a little to the hand's side)
      o.position.copy(p).sub(biteL.clone().multiply(o.scale).applyQuaternion(o.quaternion));
    };
    const biteNow = () => o.localToWorld(biteL.clone());
    const dirNow = () => flat ? new V(1, 0, 0).applyQuaternion(o.quaternion) : o.localToWorld(gripL.clone()).sub(biteNow()).normalize();
    const outDir = () => { const f = F(); return flat ? f.fwd.clone().addScaledVector(f.up, -.12).addScaledVector(f.side, -.25) : f.fwd.clone().multiplyScalar(.8).addScaledVector(f.up, -.35).addScaledVector(f.side, -.2); };
    const ready = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, .13).addScaledVector(f.up, -.07); };
    const bite = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, -.004).addScaledVector(f.up, -.012); };
    const path = async (seconds, from, to, d0, d1) => this.tween(seconds, k => pose(from().clone().lerp(to(), k), d0().clone().lerp(d1(), k)));
    const p0 = biteNow(), dd0 = dirNow();
    if (s.dip) {                                                       // into the cup and out again
      const cup = this.world.objects[s.dip], ch = cup.userData.height || .09;
      const inCup = () => cup.getWorldPosition(new V()).add(new V(0, ch * .55, 0));
      // slanting in from the person's right, so the fist stays palm-down beside the cup, not bent over it
      const down = () => F().side.clone().multiplyScalar(-.6).add(new V(0, .8, 0)).normalize();
      a.look = inCup;
      await path(.6, () => p0, () => inCup().add(new V(0, .07, 0)), () => dd0, down);
      await path(.35, () => inCup().add(new V(0, .07, 0)), inCup, down, down);
      o.userData.dip?.();                                              // a chocolate-coated end
      await this.wait(.35);
      const p1 = biteNow(), dd1 = dirNow();
      await path(.7, () => p1, ready, () => dd1, outDir);
    } else {
      const up = p0.clone().add(new V(0, .07, 0));                     // lifted clear of the plate before sitting back
      await path(.3, () => p0, () => up, () => dd0, () => dd0);
      a.lean = .02; a.leanSide = 0;
      await this.tween(.6, k => { tip = k; pose(up.clone().lerp(ready(), k), dd0.clone().lerp(outDir(), k)); });
    }
    a.lean = .02; a.leanSide = 0; a.eating = true;
    a.look = this.mealGaze(a, .12);
    for (let i = 0; i < (s.bites || 1); i++) {
      a.chewing = false;
      a.jawHold = 1.4;
      await path(.45, ready, bite, outDir, outDir);
      a.jawHold = .5;
      this.audio.crunch(.7);
      await path(.2, bite, bite, outDir, outDir);
      o.userData.bite(); biteL = o.userData.biteAt.clone();            // that mouthful is gone, the pale inside shows
      a.jawHold = null; a.chewing = true;
      const after = biteNow();                                         // (the next bite point is a little further in)
      await path(.4, () => after, ready, outDir, outDir);
      await path(i < (s.bites || 1) - 1 ? 1.3 : s.steps ? .25 : .4, ready, ready, outDir, outDir);
    }
    if (s.keep) {                                                      // keep it in hand, lowered
      const low = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, .22).addScaledVector(f.up, -.22); };
      await path(.6, ready, low, outDir, flat ? () => F().fwd.clone().addScaledVector(F().up, -.3) : () => F().side.clone().multiplyScalar(-.7).addScaledVector(F().fwd, .5).addScaledVector(F().up, -.2));
      a.eating = false; a.keeping = { o, home, homeQ };                                  // put back when the hand is needed (do_drink)
      a.look = null;
      setTimeout(() => { a.chewing = false; }, 1800);
      return;
    }
    if (s.steps) {                                                     // the first bite is wrong (too salty): said at once, with it still in the hand
      const low = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, .21).addScaledVector(f.up, -.2).addScaledVector(f.side, .05); };
      const lowDir = () => { const f = F(); return f.fwd.clone().addScaledVector(f.side, -.3).addScaledVector(f.up, -.1); };
      a.chewing = false; a.start?.(.45, 3); a.wentOff = true;
      let done = false; const p0 = biteNow(), said = this.run(s.steps).then(() => { done = true; });
      await path(.45, () => p0, low, outDir, lowDir);
      while (!done) await path(.2, low, low, lowDir, lowDir);
      await said;
      await path(.3, low, ready, lowDir, outDir);
    }
    if (s.show) {                                                      // lower it and hold it a moment: the bite shows
      const show = () => { const f = F(); return f.lips.clone().addScaledVector(f.fwd, .2).addScaledVector(f.up, -.22).addScaledVector(f.side, .06); };
      const showDir = () => { const f = F(); return f.fwd.clone().addScaledVector(f.side, -.3).addScaledVector(f.up, -.1); };
      await path(.6, ready, show, outDir, showDir);
      a.look = () => biteNow();
      await path(s.show, show, show, showDir, showDir);
      await path(.5, show, ready, showDir, outDir);
    }
    const pr = ready(), dr = outDir(), qr = o.quaternion.clone();
    a.eating = false;
    this.leanTo(a, home);
    const homeP = home.clone(), mid = () => homeP.clone().add(new V(0, .08, 0));
    // back onto the plate, flat
    await this.tween(.7, k => {
      o.position.lerpVectors(pr.clone().sub(biteL.clone().multiply(o.scale).applyQuaternion(o.quaternion)), mid(), k);
      o.quaternion.slerpQuaternions(flat ? qr : this.frameFrom(dr), homeQ, k);
    });
    o.userData.held = false;
    await this.putBack(a, o, homeP, homeQ, .25);
    if (a.wentOff) { a.wentOff = false; return; }                      // (nobody goes on chewing what they didn't like)
    a.chewing = true;
    setTimeout(() => { a.chewing = false; }, 1600);
  }

  // Pass something across the table to the learner. It is set down in front of you, in the
  // giver's hand all the way: at s.place: [x, z], or on your own plate when the table has one laid for you
  // (world.yourPlate). Without a table it goes into your hand.
  async do_pass(s) {
    const V = THREE.Vector3;
    const a = this.actors[s.who], o = this.world.objects[s.object];
    if (o.userData.yours) return;                                      // already in front of you
    if (s.stand != null && a.seated && a.startSteps) return this.standAndPass(a, o, s);
    const plate = !s.place && this.world.yourPlate?.getWorldPosition(new V());
    if (plate) plate.addScaledVector(a.shoulderWorld('R').sub(plate).setY(0).normalize(), .065);      // on the giver's side of it, as anyone would
    const place = s.place || (plate && [plate.x, plate.z]), placeY = s.placeY ?? (plate ? plate.y + PLATE_UP : null);
    const stick = o.userData.kind === 'stick';
    const leftOfA = () => new V(1, 0, 0).applyQuaternion(a.group.quaternion);
    // a churro: thumb toward the giver's left, whichever end that is
    const flip = stick && new V(1, 0, 0).applyQuaternion(o.quaternion).dot(leftOfA()) > 0;
    const hold = stick ? this.stickHold(o, a, flip) : this.holdOf(o, a, { body: true });
    if (!o.userData.held) await this.takeHold(a, o, hold.grip, hold.palm, hold.shape, hold.at, hold);
    o.userData.held = true;
    if (!place) a.lean = .08;
    const from = o.position.clone(), y0 = from.y;
    if (place) {                                                       // carried over and set down in front of you, in hand all the way
      a.look = () => o.getWorldPosition(new V());
      const drop = stick ? .022 : 0;                                    // a fist can't go down into the plate: a churro is let go just above it
      const end = new V(place[0], (placeY ?? y0) + drop, place[1]);              // placeY: when it was on a plate and goes on the bare table
      this.leanTo(a, end);
      // s.carry: things lying on it (toast on its plate) go along
      const load = (s.carry || []).map(n => this.world.objects[n]).map(x => [x, x.position.clone().sub(from)]);
      const high = o.userData.kind === 'dish' ? .06 : .1;
      // a churro turns with the arm on the way, so it stays across the palm
      const q0 = o.quaternion.clone(), reach = end.clone().sub(a.shoulderWorld('R')).setY(0).normalize();
      const q1 = stick ? this.frameFrom(new V(0, 1, 0).cross(reach).multiplyScalar(flip ? 1 : -1)) : q0;
      await this.tween(1.3, k => {
        o.quaternion.slerpQuaternions(q0, q1, k);
        o.position.lerpVectors(from, end, k).add(new V(0, Math.sin(k * Math.PI) * high, 0));
        for (const [x, d] of load) x.position.copy(o.position).add(d);
      });
      if (drop) {                                                      // the hand stays where it is, opens, and the churro lands
        const hand = a.ik.R.fn(), pd = a.palm.R().clone();
        a.ik.R.fn = () => hand.clone(); a.palm.R = () => pd.clone(); a.handPose.R = 'open'; o.userData.held = false;
        await this.wait(.12);
        await this.tween(.09, k => { o.position.y = end.y - drop * k * k; });
      }
      this.audio.clink?.();
      await this.wait(.2);
      await this.letGo(a, o);
      a.release('R'); a.lean = 0; a.leanSide = 0; a.look = () => this.pos('you');
      o.userData.held = false; o.userData.yours = true;
      setTimeout(() => { if (a.look) a.look = null; }, 1200);
      return;
    }
    // held out to you, within arm's reach so it stays in the hand, until you take it
    a.look = () => this.pos('you');
    // a fixed point well above the dishes, toward you (not measured from the shoulder as it leans, or he would lean after his own hand)
    const sh0 = a.shoulderWorld('R'), out = this.pos('you').sub(sh0).setY(0).normalize();
    const there = sh0.clone().addScaledVector(out, .56).setY(y0 + .2);
    const to = () => there.clone();
    const gripW = () => o.localToWorld(hold.grip.clone()).sub(o.position);   // grip point, relative to the object's origin
    // a churro turns with the arm, so it stays across the palm
    const q0 = o.quaternion.clone(), d = to().sub(a.shoulderWorld('R')).setY(0).normalize();
    const q1 = stick ? this.frameFrom(new V(0, 1, 0).cross(d).multiplyScalar(flip ? 1 : -1)) : q0;
    await this.tween(.9, k => { o.quaternion.slerpQuaternions(q0, q1, k); const g0 = from.clone().add(gripW()); const p = g0.lerp(to(), k).add(new V(0, Math.sin(k * Math.PI) * .05, 0)); o.position.copy(p).sub(gripW()); });
    await this.wait(.5);
    a.handPose.R = 'open';
    const hand = a.ik.R.fn(), pd = a.palm.R().clone();                 // the hand stays there as you take it
    a.ik.R.fn = () => hand.clone(); a.palm.R = () => pd.clone();
    o.userData.held = false;
    await this.do_give({ object: s.object });
    a.release('R'); a.lean = 0; a.leanSide = 0;
    a.look = null;
  }

  // Get up from the table: the chair is pushed back, the feet come in under, they lean forward and rise.
  async rise(a, seconds = 1.5) {
    const V = THREE.Vector3, at = a.group.position.clone(), yaw = a.group.rotation.y, back = new V(-Math.sin(yaw), 0, -Math.cos(yaw));
    const seat = Object.entries(this.world.seats || {}).sort((p, q) => at.distanceTo(new V(...p[1].at)) - at.distanceTo(new V(...q[1].at)))[0];
    const chair = this.world.chairs?.[seat?.[0]], chairAt = chair?.position.clone(), up = at.clone().addScaledVector(back, -.03), rest = this.world.seats[seat[0]].rest;
    const ri = a.rise = { k: 0, sit: a.feetNow(), stand: a.feetStanding(up, yaw) };
    a.sat = { at, up, ri, rest };
    this.pushUp(a, ['L']);
    const ss = (x, p, q) => { x = Math.min(1, Math.max(0, (x - p) / (q - p))); return x * x * (3 - 2 * x); };
    a.sat.pose = k => { ri.k = k; a.group.position.lerpVectors(at, up, ss(k, .2, .9)); chair?.position.copy(chairAt).addScaledVector(back, .26 * ss(k, .1, .75)); if (a.seated !== k < .45) a.sit(k < .45, a.sat.rest); };
    await this.tween(seconds, a.sat.pose, 'linear');
    a.rise = null; a.release('L');
  }
  // While getting up or sitting down a free hand stays on the table for support, and between there and hanging
  // at their side it goes up over the edge: never through the table.
  pushUp(a, sides) {
    const V = THREE.Vector3, down = new V(0, -1, 0), up = new V(0, 1, 0);
    for (const side of sides) {
      const sx = side === 'L' ? 1 : -1, beside = () => a.group.localToWorld(new V(sx * .27, .57 * a.H, .03));
      const ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
      a.setIK(side, () => { const k = a.rise ? ss((a.rise.k - .5) / .5) : 1; return a.palmOn(side, a.sat.rest[side]).lerp(beside(), k).add(new V(0, Math.sin(k * Math.PI) * .07, 0)); }, [sx * .8, -.6, -.4]);
      a.handPose[side] = 'rest'; a.palm[side] = () => down.clone(); a.gripAxis[side] = () => up.clone();
    }
  }
  // ... and sit down again.
  async sitDown(a, seconds = 1.5) {
    this.pushUp(a, ['L', 'R']);
    await this.wait(.4);
    a.rise = a.sat.ri; a.rise.stand = a.feetNow();
    await this.tween(seconds, k => a.sat.pose(1 - k), 'linear');
    a.rise = null; a.release('L'); a.release('R'); a.sat = null;
  }
  // Pass something you couldn't reach from the chair: pick it up, get up, step along the table with it, set it
  // down in front of the learner, step back and sit. s.stand: the x along the table where they stand to do it.
  async standAndPass(a, o, s) {
    const V = THREE.Vector3, hold = this.holdOf(o, a, { body: true });
    await this.takeHold(a, o, hold.grip, hold.palm, hold.shape, hold.at, hold);
    o.userData.held = true;
    // carried in front of the chest, level; `free` 0..1: on the way from one place to the next
    const chest = () => a.group.localToWorld(new V(-.14, .6 * a.H, .34)), from = o.position.clone(), end = new V(s.place[0], from.y, s.place[1]);
    let pos = () => from.clone(), on = true;
    const follow = () => { if (on) this.tween(30, () => { if (on) o.position.copy(pos()); }, 'linear').then(follow); };      // (one long run: starting again leaves a frame out, and the cup stutters)
    follow();
    const glide = (p, q, seconds, arc = 0) => this.tween(seconds, k => { pos = () => p().lerp(q(), k).add(new V(0, Math.sin(k * Math.PI) * arc, 0)); }).then(() => { pos = q; });
    a.look = () => o.getWorldPosition(new V());
    a.lean = .05; a.leanSide = 0;
    a.palm.R = () => new V(1, 0, .3).normalize().applyQuaternion(a.group.quaternion);      // from her right, whatever the forearm does (bending down it hangs straight, and gives no direction)
    await Promise.all([glide(() => from.clone(), chest, 1.3, .05), this.wait(.25).then(() => this.rise(a))]);
    a.look = () => end.clone();
    const spot = a.sat.up.clone().setX(s.stand).setZ(this.world.table.z1 + .14);      // close up to the table
    // the elbow goes out to the side: bending down the arm hangs straight, and an elbow told to point down would have no side to go to
    const pole = a.ik.R.pole, p0 = pole?.clone?.() || new V(...pole), p1 = new V(-1, .1, -.5);
    await Promise.all([this.stepTo(a, spot, null, 1), this.tween(1, k => { const v = p0.clone().lerp(p1, k); if (pole.isVector3) pole.copy(v); else [pole[0], pole[1], pole[2]] = v.toArray(); })]);
    // leaning over the table on the other hand
    const prop = new V(spot.x - .1, this.world.table.y + .012, this.world.table.z1 - .13), beside = () => a.group.localToWorld(new V(.27, .57 * a.H, .03));
    let kp = 0; const over = () => a.palmOn('L', prop).lerp(beside(), 1 - kp).add(new V(0, Math.sin(kp * Math.PI) * .11, 0));
    a.setIK('L', over, [.8, -.5, -.4]); a.handPose.L = 'rest'; a.palm.L = () => new V(0, -1, 0); a.gripAxis.L = () => new V(0, 1, 0);
    await Promise.all([this.tween(1, k => { kp = Math.min(1, k * 1.25); a.lean = BEND * k; a.leanSide = -.12 * k; }), glide(chest, () => end.clone(), 1.6, .03)]);
    on = false; o.position.copy(end);
    this.audio.clink?.();
    await this.wait(.2);
    o.userData.held = false; o.userData.yours = true;
    // the hand opens and comes away beside it, then they straighten up
    a.handPose.R = 'open';
    const p = a.ik.R.fn().clone(), pd = a.palm.R().clone(); let k1 = 0;
    a.palm.R = () => pd.clone(); a.ik.R.fn = () => p.clone().addScaledVector(pd, -.1 * k1).add(new V(0, .05 * k1, 0));
    await this.tween(.35, k => { k1 = k; });
    a.look = () => this.pos('you');
    const hand = a.ik.R.fn().clone(), hip = () => a.group.localToWorld(new V(-.27, .57 * a.H, .03)); let k2 = 0;
    a.handPose.R = 'relaxed'; a.ik.R.fn = () => hand.clone().lerp(hip(), k2).add(new V(0, Math.sin(k2 * Math.PI) * .08, 0));
    await this.tween(.9, k => { k2 = k; kp = 1 - k; a.lean = BEND * (1 - k); a.leanSide = -.12 * (1 - k); });
    a.release('R'); a.release('L');
    await this.stepTo(a, a.sat.up, null, 1);
    await this.sitDown(a);
    setTimeout(() => { if (a.look) a.look = null; }, 1200);
  }

  // ---- the learner eats and drinks (first person: the food comes up to the camera).
  // Points are in camera space: x right, y up, z toward the viewer; the mouth is just under the view.
  youMouth() { return new THREE.Vector3(0, -.075, -.13); }   // just below the bottom edge of the view
  // Take hold of a dish "in your hand": it keeps where it is on screen, then moves with the view.
  youTake(o) {
    if (o.parent !== this.camera) this.camera.attach(o);
    o.userData.held = true;
  }
  // Put it back down on the table at a world point (x, z), upright.
  async youPutDown(o, x, z, y) {
    this.scene.attach(o);
    const p0 = o.position.clone(), q0 = o.quaternion.clone();
    const e = new THREE.Euler().setFromQuaternion(q0, 'YXZ');
    const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, e.y, 0));
    const end = new THREE.Vector3(x, y, z);
    await this.tween(.8, k => { o.position.lerpVectors(p0, end, k).add(new THREE.Vector3(0, Math.sin(k * Math.PI) * .05, 0)); o.quaternion.slerpQuaternions(q0, q1, k); });
    this.audio.clink?.();
    o.userData.held = false;
  }

  // You eat: s.object (a churro or a slice of toast, in your hand or on your plate), s.dip: a cup to
  // dip it in first, s.bites (default 2), s.plate: [x, z] where it goes down afterwards.
  async do_youTaste(s) {
    const V = THREE.Vector3, cam = this.camera;
    const o = this.world.objects[s.object];
    const flat = o.userData.kind === 'flat';
    const half = flat ? (o.userData.half || .055) : .075;
    const gripL = flat ? new V(half - .012, 0, 0) : new V(half * .75, 0, 0);
    let biteL = o.userData.biteAt.clone();
    const y0 = o.getWorldPosition(new V()).y;
    this.youTake(o);
    const camUp = () => new V(0, 1, 0);
    const local = w => cam.worldToLocal(w.clone());
    // pose in camera space: the bite end at p, the food pointing from p toward the hand along dir
    const pose = (p, dir) => {
      o.quaternion.copy(this.frameFrom(dir, camUp()));
      o.position.copy(p).sub(biteL.clone().multiply(o.scale).applyQuaternion(o.quaternion));
    };
    const biteNow = () => o.position.clone().add(biteL.clone().multiply(o.scale).applyQuaternion(o.quaternion));
    const dirNow = () => gripL.clone().sub(biteL).multiply(o.scale).applyQuaternion(o.quaternion).normalize();
    const outDir = () => flat ? new V(.35, -.3, -1).normalize() : new V(.75, -.35, -.6).normalize();
    const ready = () => this.youMouth().add(new V(.03, -.005, -.19));   // held up in view, about to bite
    const bite = () => this.youMouth();
    const path = (seconds, from, to, d0, d1) => this.tween(seconds, k => pose(from().clone().lerp(to(), k), d0().clone().lerp(d1(), k)));
    const p0 = biteNow(), dd0 = dirNow();
    if (s.dip) {                                                       // over the cup, down into the chocolate, out again
      const cupO = this.world.objects[s.dip], ch = cupO.userData.height || .09;
      const top = () => local(cupO.getWorldPosition(new V()).add(new V(0, ch + .07, 0)));
      const inCup = () => local(cupO.getWorldPosition(new V()).add(new V(0, ch * .5, 0)));
      const down = () => local(cam.getWorldPosition(new V()).add(new V(.05, 1, .05))).normalize();   // world up, in camera space
      await path(.8, () => p0, top, () => dd0, down);
      await path(.4, top, inCup, down, down);
      o.userData.dip?.();
      this.audio.sip?.();
      await this.wait(.4);
      await path(.35, inCup, top, down, down);
      const p1 = biteNow(), d1 = dirNow();
      await path(.7, () => p1, ready, () => d1, outDir);
    } else {
      await path(.8, () => p0, ready, () => dd0, outDir);
    }
    const bites = s.bites || 2;
    for (let i = 0; i < bites; i++) {
      await path(.35, ready, bite, outDir, outDir);
      this.audio.crunch(.9);
      await this.wait(.15);
      if (flat) o.userData.bite(); else o.userData.bite(.034);
      biteL = o.userData.biteAt.clone();
      const after = biteNow();
      await path(.45, () => after, ready, outDir, outDir);
      this.audio.chew?.();
      await this.wait(i < bites - 1 ? 1.1 : .5);
      if (s.dip && !flat && i < bites - 1) {                           // dip again before the next bite
        const cupO = this.world.objects[s.dip], ch = cupO.userData.height || .09;
        const top = () => local(cupO.getWorldPosition(new V()).add(new V(0, ch + .07, 0)));
        const inCup = () => local(cupO.getWorldPosition(new V()).add(new V(0, ch * .5, 0)));
        const down = () => local(cam.getWorldPosition(new V()).add(new V(.05, 1, .05))).normalize();
        const r0 = biteNow(), e0 = dirNow();
        await path(.6, () => r0, top, () => e0, down);
        await path(.35, top, inCup, down, down);
        o.userData.dip?.();
        this.audio.sip?.();
        await this.wait(.3);
        await path(.35, inCup, top, down, down);
        const r1 = biteNow(), e1 = dirNow();
        await path(.6, () => r1, ready, () => e1, outDir);
      }
    }
    const plate = this.world.yourPlate?.getWorldPosition(new V());
    const [px, pz] = s.plate || (plate ? [plate.x, plate.z] : [.6, 0]);
    await this.youPutDown(o, px, pz, plate ? plate.y + PLATE_UP + (flat ? .007 : 0) : y0 > .9 ? .79 : Math.max(y0, .79));
  }

  // You drink: lift the cup or glass to your mouth, tip it, sip (the level goes down as you
  // drink), put it back down. s.sips (default 2), s.hot: the first sip is only a careful taste.
  async do_youDrink(s) {
    const V = THREE.Vector3, Q = THREE.Quaternion;
    const o = this.world.objects[s.object];
    const home = o.getWorldPosition(new V());
    this.youTake(o);
    const q0 = o.quaternion.clone(), p0 = o.position.clone();
    const h = o.userData.height || .1;
    // the cup's base sits below the lip; tipping it toward you (about the camera's x axis)
    const pose = (lip, tilt) => {
      o.quaternion.copy(new Q().setFromAxisAngle(new V(1, 0, 0), tilt).multiply(q0));
      const rim = new V(0, h, 0).applyQuaternion(o.quaternion).add(new V(0, 0, (o.userData.radius || .04)));
      o.position.copy(lip).sub(rim);
    };
    const near = this.youMouth().add(new V(.05, .05, -.2));          // the rim up in view, before the sip
    const lip = this.youMouth().add(new V(0, -.005, -.01));
    const startRim = p0.clone().add(new V(0, h, 0).applyQuaternion(q0)).add(new V(0, 0, o.userData.radius || .04));
    await this.tween(.8, k => pose(startRim.clone().lerp(near, k), .15 * k));
    const sips = s.sips || 2;
    for (let i = 0; i < sips; i++) {
      const careful = s.hot && i === 0;
      await this.tween(.45, k => pose(near.clone().lerp(lip, k), .15 + (careful ? .45 : .9) * k));
      this.audio.sip?.();
      await this.drain(o, Math.max(.25, (o.userData.level ?? 1) - (careful ? .05 : .16)), careful ? .35 : .8);
      await this.tween(.4, k => pose(lip.clone().lerp(near, k), (careful ? .6 : 1.05) - (careful ? .45 : .9) * k));
      await this.wait(.5);
    }
    this.scene.attach(o);
    const p1 = o.position.clone(), q1 = o.quaternion.clone();
    const qUp = new Q().setFromEuler(new THREE.Euler(0, new THREE.Euler().setFromQuaternion(q1, 'YXZ').y, 0));
    await this.tween(.8, k => { o.position.lerpVectors(p1, home, k).add(new V(0, Math.sin(k * Math.PI) * .04, 0)); o.quaternion.slerpQuaternions(q1, qUp, k); });
    this.audio.clink?.();
    o.userData.held = false;
  }

  async do_offer(s) {
    const a = this.actors[s.who], to = s.to || 'you';
    a.offerTo = to;
    this.faceTo(a, to);
    a.look = () => this.pos(to);
    await this.wait(.45);
    a.setIK('R', () => {
      const sh = a.shoulderWorld('R');
      const dir = this.pos(to).sub(sh); dir.y = 0; dir.normalize();
      return sh.addScaledVector(dir, .45).add(new THREE.Vector3(0, -.2, 0));
    }, [-.6, -1, -.1]);                                    // elbow out to the side, clear of the chest
    a.handPose.R = 'cup';
    if (a.palm) a.palm.R = () => new THREE.Vector3(0, 1, 0);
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
    // the one receiving steps in to arm's length first
    const gap = from.group.position.distanceTo(to.group.position);
    if (gap > .95) {
      const dir = from.group.position.clone().sub(to.group.position).setY(0).normalize();
      await this.stepTo(to, to.group.position.clone().addScaledVector(dir, gap - .85), s.from, .9);
    }
    from.look = () => mid(); to.look = () => mid();
    from.setIK('R', () => mid(), [-.6, -1, -.1]);
    to.setIK('R', () => o.getWorldPosition(new THREE.Vector3()), [-.6, -1, -.1]);
    to.handPose.R = 'open';
    from.handPose.R = 'cup';
    if (from.palm) from.palm.R = () => new THREE.Vector3(0, 1, 0);
    if (to.palm) to.palm.R = () => new THREE.Vector3(0, -1, 0);
    await this.wait(1.0);
    to.handPose.R = 'grip';
    // hold the hand where it closed: the target was the apple, which now moves with the hand
    const grabAt = o.getWorldPosition(new THREE.Vector3());
    to.setIK('R', () => grabAt, [-.6, -1, -.1]);
    await this.wait(.25);
    to.handR.attach(o);
    const p0 = o.position.clone();
    await this.tween(.25, k => o.position.lerpVectors(p0, new THREE.Vector3(), k));
    from.holding = null; from.release('R'); from.offerTo = null;
    to.holding = o; to.handPose.R = 'grip';
    await this.wait(.3);
    to.holdPose('R');
    from.look = () => to.focus(); to.look = () => o.getWorldPosition(new THREE.Vector3());
    await this.wait(.5);
  }

  // A short step straight to a spot (no steering), still facing `faceTarget`: used to close in for a greeting.
  // Moving away from where they face, they step backwards.
  async stepTo(a, target, faceTarget, seconds = .9) {
    a.coast = null;
    const from = a.group.position.clone();
    const dist = from.distanceTo(target);
    if (dist < .03) return;
    const move = target.clone().sub(from).setY(0);
    if (a.startSteps) {                                                // real steps: the feet stay put on the ground in turn
      if (faceTarget) this.faceTo(a, faceTarget);
      const n = a.startSteps(from, target);
      await this.tween(Math.max(seconds, n * .4), k => { a.steps.k = k; a.group.position.lerpVectors(from, target, k * k * (3 - 2 * k)); if (faceTarget) this.faceTo(a, faceTarget); }, 'linear');
      a.steps = null; a.speed = 0;
      return;
    }
    await this.tween(seconds, k => {
      a.group.position.lerpVectors(from, target, k);
      a.speed = k < .95 ? dist / seconds : 0;
      if (faceTarget) this.faceTo(a, faceTarget);
      a.walkBack = move.dot(new THREE.Vector3(0, 0, 1).applyQuaternion(a.group.quaternion)) < 0;
    });
    a.speed = 0; a.walkBack = false;
  }

  // Two people step to `gap` metres apart, face to face. Returns their unit facing direction (a -> b).
  async closeIn(a, b, gap) {
    const pa = a.group.position, pb = b.group.position;
    const mid = pa.clone().add(pb).multiplyScalar(.5);
    const dir = pb.clone().sub(pa); dir.y = 0; dir.normalize();
    a.look = () => b.focus(); b.look = () => a.focus();
    await Promise.all([
      this.stepTo(a, mid.clone().addScaledVector(dir, -gap / 2), b.name),
      this.stepTo(b, mid.clone().addScaledVector(dir, gap / 2), a.name),
    ]);
    this.faceTo(a, b.name); this.faceTo(b, a.name);
    await this.wait(.25);
    return dir;
  }

  // Handshake: right hands meet between them, palms together, and pump a few times.
  async do_handshake(s) {
    const you = s.b === 'you' && this.me;                                // with the learner: their own right arm comes up into view
    if (s.b === 'you' && !you) return;
    const a = this.actors[s.a], b = you || this.actors[s.b];
    const look0 = this.lookGoal;
    if (you) await this.stepUpToYou(a, s.gap ?? .76);
    else await this.closeIn(a, b, s.gap ?? .66);
    const V = THREE.Vector3;
    let t0 = this.time;
    const meet = () => {
      const m = you ? this.camBase.clone().lerp(a.group.position.clone().setY(this.camBase.y), .56).add(new V(0, -.02, 0)) : a.shoulderWorld('R').add(b.shoulderWorld('R')).multiplyScalar(.5);      // (held a little higher for you, or you would not see it)
      const t = this.time - t0, ss = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
      m.y -= .36 + Math.sin(t * 13) * .03 * ss((t - .6) / .25) * ss((1.9 - t) / .25);   // the pump eases in and out
      return m;
    };
    const leftOf = p => new V(1, 0, 0).applyQuaternion(p.group.quaternion);
    // palm to palm: the anchors sit off each palm, and are offset back so the skin meets
    const PRESS = .014;
    a.setIK('R', () => meet().addScaledVector(leftOf(a), PRESS), [-.4, -1, -.2]);
    b.setIK('R', () => meet().addScaledVector(leftOf(b), PRESS), [-.4, -1, -.2]);
    for (const p of [a, b]) {
      p.handPose.R = 'shake';
      if (p.palm) p.palm.R = () => leftOf(p);
      if (p.gripAxis) { p.gripAxis.R = () => new V(0, 1, 0); (p.gripBend ||= {}).R = .8; }      // the hands level, thumbs up: the palms meet squarely, not just the fingertips
    }
    a.look = () => you ? this.pos('you') : b.focus(); b.look = () => a.focus();
    await this.wait(.55);
    a.touching = b; b.touching = a; a.touchKind = b.touchKind = 'shake';                // (tools/play.html measures it)
    t0 = this.time;
    this.audio.pat?.();
    await this.wait(s.seconds ?? 2.0);
    a.touching = b.touching = null;
    a.release('R'); b.release('R');
    if (you) { this.lookGoal = look0 || s.a; this.hideArm(); }
    await this.wait(.35);
  }
  // The learner and `a` step up to each other, `gap` metres apart, and the learner glances down enough to see the hands.
  async stepUpToYou(a, gap) {
    const V = THREE.Vector3, from = this.camBase.clone(), p = a.group.position;
    const dir = p.clone().sub(from).setY(0), far = dir.length(); dir.normalize();
    const mine = Math.max(0, far - gap - .12), to = from.clone().addScaledVector(dir, mine), theirs = to.clone().setY(0).addScaledVector(dir, gap);
    this.lookGoal = [theirs.x, from.y - .3, theirs.z];
    this.camWalking = mine > .5;
    await Promise.all([this.tween(Math.max(.8, mine / 1.1), k => this.camBase.lerpVectors(from, to, k)), this.stepTo(a, theirs, 'you')]);
    this.camWalking = false;
    this.showArm(dir);
  }
  // The learner's own arm, hanging at their side below the eyes, facing `dir`; hideArm: gone once it is down again.
  showArm(dir, behind = .1) {
    const me = this.me;
    me.group.position.copy(this.camBase).setY(0).addScaledVector(dir, -behind); me.setYaw(Math.atan2(dir.x, dir.z));
    if (!me.group.parent) this.scene.add(me.group);
    for (let i = 0; i < 30; i++) me.update(1 / 30, this.time);               // hanging there before it is seen
    me.group.visible = true;
  }
  hideArm() { this.wait(.9).then(() => { if (!this.me.ik.R) this.me.group.visible = false; }); }

  // Hug, as people do it: arms open, each takes a real step in, a little to their own left so the heads pass;
  // chest to chest, the arms close round the other's back and each head comes to rest over the other's right
  // shoulder, eyes closed for a moment; a couple of pats; then the arms open again and each steps back.
  async do_hug(s) {
    const a = this.actors[s.a], b = this.actors[s.b];
    const V = THREE.Vector3;
    const pa0 = a.group.position.clone(), pb0 = b.group.position.clone();
    const dir = pb0.clone().sub(pa0).setY(0).normalize();                    // a -> b
    const leftA = new V(dir.z, 0, -dir.x);                                     // a's left (b's right)
    const mid = pa0.clone().add(pb0).multiplyScalar(.5);
    const gap = s.gap ?? .25, aside = .03;
    a.faceYaw(Math.atan2(dir.x, dir.z)); b.faceYaw(Math.atan2(-dir.x, -dir.z));
    a.look = () => b.focus(); b.look = () => a.focus();
    for (const p of [a, b]) p.smile?.(.9, 5);
    await this.wait(.3);

    let t0 = Infinity, wrap = 0;                                               // wrap: 0 arms open .. 1 closed round the other
    const pat = () => { const t = this.time - t0; return t > .5 && t < 1.7 ? Math.max(0, Math.sin(t * 9)) * .035 : 0; };   // before the hug t0 is Infinity
    // Which arm goes where on the other: each chin is over the other's right shoulder, so the left arm goes round
    // them higher up and the right one lower, under their left arm; the taller one's arms lie higher. The arm goes
    // round their side (`by`) and the palm lies on their back (`on`), just past the spine from where it came.
    const spots = (me, other) => {
      const up = me.H > other.H + .05 ? .03 : me.H < other.H - .05 ? -.03 : 0, out = {};
      for (const [side, h, off] of [['L', .74 + up, .03], ['R', .68 + up, .13]]) {
        const from = side === 'L' ? -1 : 1, [by, on] = other.torsoSpots([{ side: from, h: h * other.H }, { x: from * off, h: h * other.H }]);
        out[side] = { by: () => by(from * .15, -.02), on: d => on(0, (side === 'L' ? .022 : .034) - d), from };
      }
      return out;
    };
    const bez = (p, q, r, k) => p.clone().multiplyScalar((1 - k) * (1 - k)).addScaledVector(q, 2 * k * (1 - k)).addScaledVector(r, k * k);
    const reach = () => {
      for (const [me, other] of [[a, b], [b, a]]) {
        const P = spots(me, other);
        for (const side of ['L', 'R']) {
          const sx = side === 'L' ? 1 : -1;
          me.setIK(side, () => {
            const open = me.group.localToWorld(new V(sx * .36, me.H * (side === 'L' ? .72 : .62), .36));
            return bez(open, P[side].by(), P[side].on(side === 'R' ? pat() : 0), wrap);
          }, [sx, side === 'L' ? .1 : .15, side === 'L' ? .1 : .3]);                                                       // elbows out, clear of the other's sides
          me.handPose[side] = 'open';
          if (me.gripAxis) (me.gripBend ||= {})[side] = 1.5, me.gripAxis[side] = () => wrap > .45 ? new V(0, 0, 1).applyQuaternion(other.group.quaternion) : null;      // the hand lies along their back, not pointing out past it
          // palms face in toward the other all the way: from the side at first, flat on the back at the end
          if (me.palm) me.palm[side] = () => new V(-sx * (1 - wrap), 0, .25).applyQuaternion(me.group.quaternion).addScaledVector(new V(0, 0, 1).applyQuaternion(other.group.quaternion), wrap).normalize();
        }
      }
    };
    reach();
    a.touching = b; b.touching = a; a.touchKind = b.touchKind = 'hug';                // (tools/play.html measures it)
    await Promise.all([
      this.stepTo(a, mid.clone().addScaledVector(dir, -gap / 2).addScaledVector(leftA, aside), null, 1.05),
      this.stepTo(b, mid.clone().addScaledVector(dir, gap / 2).addScaledVector(leftA, -aside), null, 1.05),
      this.wait(.5).then(() => {
        for (const [me, other] of [[a, b], [b, a]]) {
          me.lean = .17; me.leanSide = .1;
          me.look = () => other.group.localToWorld(new V(-.3, other.H * .8, -.6));                 // past their shoulder, a little down
          me.headRest = me.H > other.H + .05 ? { roll: .2, pitch: .1 } : { roll: .28, pitch: 0 };   // the head laid against theirs, over the shoulder
        }
        return this.tween(.85, k => { wrap = k; });
      }),
    ]);
    t0 = this.time;
    for (const p of [a, b]) { p.handPose.R = p.handPose.L = 'rest'; p.eyesShut = true; }
    this.audio.pat?.();
    await this.wait(s.seconds ?? 2.0);

    // the arms open, they look at each other, and step back
    a.touching = b.touching = null;
    for (const p of [a, b]) { p.eyesShut = false; p.headRest = null; p.lean = 0; p.leanSide = 0; }
    a.look = () => b.focus(); b.look = () => a.focus();
    const back = s.after ?? pa0.distanceTo(pb0);
    await Promise.all([
      this.tween(.7, k => { wrap = 1 - k; }).then(() => { for (const p of [a, b]) { p.release('R'); p.release('L'); } }),
      this.wait(.4).then(() => Promise.all([
        this.stepTo(a, mid.clone().addScaledVector(dir, -back / 2), null, 1),
        this.stepTo(b, mid.clone().addScaledVector(dir, back / 2), null, 1),
      ])),
    ]);
  }

  // La bise (France): a step in, a hand resting lightly on the other's arm, cheek to cheek on one
  // side (each leans to their own left, so right cheeks meet), a soft kiss sound, then the other
  // side; then back to where they stood. Two kisses, as in Paris (s.kisses to change).
  async do_bise(s) {
    const a = this.actors[s.a], b = this.actors[s.b];
    const V = THREE.Vector3;
    const pa0 = a.group.position.clone(), pb0 = b.group.position.clone();
    const dir = pb0.clone().sub(pa0).setY(0).normalize();
    const mid = pa0.clone().add(pb0).multiplyScalar(.5);
    const gap = s.gap ?? .38;
    a.faceYaw(Math.atan2(dir.x, dir.z)); b.faceYaw(Math.atan2(-dir.x, -dir.z));
    a.look = () => b.focus(); b.look = () => a.focus();
    await this.wait(.15);
    const touch = () => {
      for (const [me, other] of [[a, b], [b, a]]) {
        // right hand light on the other's left upper arm
        me.setIK('R', () => other.group.localToWorld(new V(.21, other.H * .74, .02)), [-.6, -1, -.2]);
        me.handPose.R = 'cup';
        if (me.palm) me.palm.R = () => new V(-1, 0, 0).applyQuaternion(other.group.quaternion);
        me.lean = .2;
      }
    };
    await Promise.all([
      this.stepTo(a, mid.clone().addScaledVector(dir, -gap / 2), null, .8),
      this.stepTo(b, mid.clone().addScaledVector(dir, gap / 2), null, .8),
      this.wait(.45).then(touch),
    ]);
    const kisses = s.kisses ?? 2;
    for (let i = 0; i < kisses; i++) {
      const side = i % 2 ? -1 : 1;                        // +1: lean to own left, right cheeks together
      for (const [me, other] of [[a, b], [b, a]]) {
        me.leanSide = .16 * side;
        // look past the other's head, on the side the cheeks meet
        me.look = () => other.group.localToWorld(new V(-.55 * side, other.H * .9, -.35));
      }
      await this.wait(.5);
      this.audio.kiss?.();
      await this.wait(.3);
      for (const p of [a, b]) { p.leanSide = 0; p.look = null; }
      if (i < kisses - 1) await this.wait(.25);
    }
    for (const p of [a, b]) { p.leanSide = 0; p.lean = 0; p.release('R'); }
    a.look = () => b.focus(); b.look = () => a.focus();
    await this.wait(.4);
    const back = s.after ?? pa0.distanceTo(pb0);
    await Promise.all([
      this.stepTo(a, mid.clone().addScaledVector(dir, -back / 2), null, .9),
      this.stepTo(b, mid.clone().addScaledVector(dir, back / 2), null, .9),
    ]);
  }

  async do_gesture(s) {
    const a = this.actors[s.who];
    const p = a.gesture(s.name, s.seconds || 1.6);
    if (s.wait !== false) await p;
  }

  async do_look(s) {
    const a = this.actors[s.who];
    if (s.turn && a.offerTo && a.offerTo !== s.target) await this.settleArm(a);
    a.look = s.target ? () => this.pos(s.target) : null;
    if (s.turn) this.faceTo(a, s.target);
    await this.wait(s.seconds ?? .3);
  }

  async do_door(s) {
    const d = s.door ? this.world.doors[s.door] : this.world.door;     // s.door: which house ("11"); default the learner's
    const from = d.angle, to = s.open === false ? 0 : (s.angle ?? 1.6);
    if (to > from) this.audio.creak?.();
    await this.tween(s.seconds || 1.4, k => d.set(from + (to - from) * k));
  }

  // Three knocks. With s.who and s.door (a target such as "door11"), that person knocks with a fist:
  // the hand comes up to the door and raps it, a knock sound each time the knuckles touch.
  async do_knock(s = {}) {
    const you = !s.who && this.me, a = you || (s.who && this.actors[s.who]);      // no `who`: the learner knocks, with their own hand
    if (!a?.setIK) {
      for (let i = 0; i < 3; i++) { this.audio.knock?.(); await this.wait(.28); }
      return this.wait(.4);
    }
    const V = THREE.Vector3;
    const door = this.pos(s.door || 'door');                         // the outer face of the door, at chest height
    const from = this.camBase.clone(), look0 = this.lookGoal;
    if (you) {                                                         // up to the door, eyes on where you knock
      const dir = door.clone().sub(from).setY(0).normalize(), to = door.clone().addScaledVector(dir, -.5).setY(from.y);
      this.lookGoal = [door.x, from.y - .2, door.z];
      this.camWalking = true;
      await this.tween(Math.max(.6, from.distanceTo(to) / 1.1), k => this.camBase.lerpVectors(from, to, k));
      this.camWalking = false;
      this.showArm(dir, .02);
    }
    const g = a.group.position, toward = door.clone().sub(g).setY(0).normalize();
    const side = new V(0, 1, 0).cross(toward).normalize();             // to the person's left
    const hit = new V(door.x, 0, door.z).addScaledVector(side, -.12).setY(you ? from.y - .22 : a.H * .84);
    // A loose fist, struck from the wrist: the middle joints of the fingers meet the door, not the back of the hand.
    // `off` is how far those joints stand in front of the point the arm is aimed at, measured on the hand itself.
    const joints = a.fingers.R.filter(b => b.j === 1 && (b.f === 1 || b.f === 2)).map(b => b.bone), SKIN = .009, BENT = .25, COCKED = -.45;
    let back = .06, off = .05, last = hit;
    const ahead = p => p.clone().sub(hit).dot(toward), front = () => Math.max(...joints.map(b => ahead(b.getWorldPosition(new V())))) + SKIN;
    const aim = () => last = hit.clone().addScaledVector(toward, -back - off);
    a.look = () => hit.clone();
    a.handPose.R = 'knock';
    (a.flick ||= {}).R = BENT;
    if (a.palm) a.palm.R = () => toward.clone().addScaledVector(side, .35).add(new V(0, -.3, 0));
    a.setIK('R', aim, [-.3, -1, -.15]);
    await this.tween(.95, () => { if (a.ikW.R > .97) off += (Math.min(.15, Math.max(-.02, front() - ahead(last))) - off) * .2; });      // (between frames, when the arm is where it was drawn)
    if (a.ik.R) a.ik.R.direct = true;                                  // quick blows, followed exactly
    const swing = (sec, b1, f1) => { const b0 = back, f0 = a.flick.R; return this.tween(sec, k => { back = b0 + (b1 - b0) * k; a.flick.R = f0 + (f1 - f0) * k; }); };
    for (let i = 0; i < 3; i++) {                                      // three, light and even: two or three is polite, more is not
      await swing(.17, .05, COCKED);
      await swing(.14, 0, BENT);
      this.audio.knock?.();
      this.knocks?.push([a.name || s.who, front() * 100]);              // (tools/play.html: did they touch the door?)
      await this.wait(.03);
    }
    await swing(.16, .08, 0);
    await this.wait(.25);
    a.release('R'); a.look = null;
    await this.wait(.4);
    if (you) {                                                         // and a step back, out of the way of the door
      this.hideArm(); this.lookGoal = look0;
      const here = this.camBase.clone();
      await this.tween(.9, k => this.camBase.lerpVectors(here, from, k));
    }
  }

  // Look at a wristwatch: the forearm comes up across the body at chin height, the back of the wrist
  // turned up, the head bends to it; a worried face. (A watch is put on that wrist if there isn't one.)
  async do_checkWatch(s) {
    const V = THREE.Vector3, a = this.actors[s.who];
    a.addWatch?.('L');
    a.worry?.((s.seconds || 1.8) + 1.5);
    const fwd = () => new V(Math.sin(a.group.rotation.y), 0, Math.cos(a.group.rotation.y));
    const left = () => new V(0, 1, 0).cross(fwd()).normalize();
    const wrist = () => a.focus().addScaledVector(fwd(), .3).addScaledVector(left(), .02).add(new V(0, -.27, 0));
    a.setIK('L', wrist, [.9, -.6, -.2]);                               // elbow out to the side, forearm across
    a.handPose.L = 'relaxed';
    if (a.palm) a.palm.L = () => new V(0, -1, 0).addScaledVector(fwd(), -.35);   // back of the wrist up, toward the eyes
    a.look = () => (a.watch ? a.watch.getWorldPosition(new V()) : wrist());
    await this.wait(s.seconds || 1.8);
    a.release('L'); a.look = null;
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
      let heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 7, label: s.record });
      this.lastHeard = heard; if (heard.text) this.spoke = true;
      if (s.group && heard.text) {                                       // people who think: they work out what was meant, and answer questions
        const r = await this.talkOver(s, i === 0 ? s.text : (s.retryText || s.text), heard);
        if (r.branch) return this.run(r.branch.steps);
        heard = r.heard;                                                 // (no AI: go on with the word list)
      }
      const hit = this.matchInfo(heard, s.branches), branch = hit?.branch;
      this.ui.heard(hit ? hit.fixed : heard.text, !!branch);
      if (branch && s.name) this.myName = this.heardName();               // ("name": true : the question was what they are called)
      if (branch) { await this.wait(.6); return this.run(branch.steps); }
      await this.wait(.6);
    }
    if (s.fallback) return this.run(s.branches[s.fallback].steps);
  }

  // Which branch did the learner's answer pick? Speech recognition often spells a word the way it
  // sounds ("sumo" for "zumo", "vien" for "bien", "ola" for "hola"), so answers are compared in three
  // passes, the first that finds something winning: exact words, then words that sound the same in the
  // scene's language, then words one small slip away (two for long words). Returns the branch and, if
  // the match was not exact, the transcript with the word set right (to show the learner).
  match(heard, branches) { return this.matchInfo(heard, branches)?.branch || null; }
  matchInfo(heard, branches) {
    const texts = [heard.text, ...(heard.alts || [])].filter(Boolean);
    const es = (this.voice.lang || '').startsWith('es');
    const fold = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    const sound = t => {
      let x = fold(t);
      if (es) x = x.replace(/ch/g, '1').replace(/ll/g, 'y').replace(/qu(?=[ei])/g, 'k').replace(/c(?=[ei])/g, 's').replace(/z/g, 's')
        .replace(/c/g, 'k').replace(/v/g, 'b').replace(/h/g, '').replace(/y\b/g, 'i').replace(/1/g, 'ch');
      return x.replace(/(\p{L})\1+/gu, '$1');
    };
    const lev = (a, b) => {
      const d = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        let prev = d[0]; d[0] = i;
        for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
      }
      return d[b.length];
    };
    const has = (hay, w) => (' ' + hay + ' ').includes(' ' + w + ' ');
    const passes = [
      { f: fold, test: (t, w) => has(t, w) },
      { f: sound, test: (t, w) => has(t, w) },
      { f: sound, test: (t, w) => { const n = w.split(' ').length, ws = t.split(' ');
          if (w.length < 4) return false;
          for (let i = 0; i + n <= ws.length; i++) { const g = ws.slice(i, i + n).join(' '); if (lev(g, w) <= (w.length >= 7 ? 2 : 1)) return g; }
          return false; } },
    ];
    for (const [k, pass] of passes.entries()) {
      for (const text of texts) {
        const t = pass.f(text);
        for (const branch of Object.values(branches)) {
          for (const w of branch.match) {
            if (!pass.test(t, pass.f(w))) continue;
            // show the learner their answer with the word they meant, written properly
            let fixed = heard.text || text;
            // of the answer's spellings that sound alike, the accented one is the right one to show
            const best = w => branch.match.find(m => sound(m) === sound(w) && /[^\x00-\x7f]/.test(m)) || w;
            if (k > 0) {
              const words = fixed.split(/\s+/), n = w.split(' ').length;
              for (let i = 0; i + n <= words.length; i++) {
                const g = words.slice(i, i + n).join(' ');
                if (pass.f(g) && (k === 1 ? pass.f(g) === pass.f(w) : lev(pass.f(g), pass.f(w)) <= (w.length >= 7 ? 2 : 1))) {
                  const lead = g.match(/^[^\p{L}\p{N}]*/u)[0], tail = g.match(/[^\p{L}\p{N}]*$/u)[0];
                  words.splice(i, n, lead + best(w) + tail); break;
                }
              }
              fixed = words.join(' ');
            }
            // and any other word of this answer that only sounds like one of its words
            fixed = fixed.split(/\s+/).map(g => {
              const core = g.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); if (!core) return g;
              if (branch.match.some(m => m.toLowerCase() === core)) return g;
              let m = branch.match.find(m => !m.includes(' ') && sound(m) === sound(g)); if (m) m = best(m);
              return m && m.toLowerCase() !== core ? g.match(/^[^\p{L}\p{N}]*/u)[0] + m + g.match(/[^\p{L}\p{N}]*$/u)[0] : g;
            }).join(' ');
            return { branch, fixed };
          }
        }
      }
    }
    // "\p{L}+" stands for "any words at all" (just a name): tried last, and a plain greeting or yes/no isn't one
    const any = Object.values(branches).find(b => b.match.includes('\\p{L}+')), said = fold(heard.text || '');
    if (any && /\p{L}/u.test(said) && !/^(hola|hello|hi|hey|bonjour|salut|si|yes|no|oui|non|bien|gracias|merci|thanks|eh|um|uh)$/.test(said)) return { branch: any, fixed: heard.text };
    return null;
  }

  // A question at a table of people who share one mind (scene "agents".<s.group>, see tools/server.mjs). Whoever it suits
  // answers; the learner may ask things back, up to s.maxTurns (default 4) times, before the lesson goes on.
  // Returns { branch } to go on with, or { heard } to compare with the word list when the AI isn't there.
  async talkOver(s, asked, heard) {
    const m = this.table ||= { history: [], notes: this.myName ? { [s.who]: [`The learner is called ${this.myName}.`] } : {} };                 // what was said, and what each person remembers of the learner
    const say = (who, text) => m.history.push({ who, text });
    const choices = Object.fromEntries(Object.entries(s.branches).map(([k, b]) => [k, b.means || b.match.slice(0, 4).join(', ')]));
    say(s.who, asked);
    for (let turn = 1; turn <= (s.maxTurns || 4); turn++) {
      const a = this.actors[s.who];
      this.ui.heard(heard.text, true);
      this.ui.bubble(a, '…');
      const r = await this.thinkGroup({ group: s.group, ask: { who: s.who, text: asked, choices }, history: m.history, notes: m.notes, heard });
      this.ui.hideBubble(a, 0);
      if (!r) return { heard };
      say('you', heard.text);
      if (r.remember && this.actors[r.remember.who]) { const n = m.notes[r.remember.who] ||= []; n.push(r.remember.note); if (n.length > 6) n.shift(); }
      const branch = s.branches[r.choice];
      if (r.say && this.actors[r.who]) {
        await this.do_say({ who: r.who, text: r.say, face: 'you', gesture: r.gesture === 'none' ? null : r.gesture, after: .15 });
        say(r.who, r.say);
      }
      if (branch) return { branch };
      if (turn === (s.maxTurns || 4)) break;
      heard = await this.voice.listen({ ui: this.ui, seconds: s.listenSeconds || 8 });
      this.lastHeard = heard;
      if (!heard.text) return { heard };                                 // gone quiet: the easier second try comes next
    }
    return { branch: s.branches[s.fallback] };
  }
  async thinkGroup(body) {
    if (this.noMind) return null;                                        // found missing earlier in this scene: don't make them wait again
    try {
      const r = await fetch('/api/family', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10000), body: JSON.stringify({ scene: this.sceneName, ...body }) });
      if (r.ok) return await r.json();
      if (r.status === 503 || r.status === 404) this.noMind = true;
      console.info('AI unavailable:', (await r.json().catch(() => ({}))).reason || r.status);
    } catch (e) { console.info('AI unavailable:', e.message); }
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
