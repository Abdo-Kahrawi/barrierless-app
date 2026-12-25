// Ambience (forest or city) and small sound effects, all synthesised (no audio files needed).
export class Ambience {
  start() {
    if (this.ctx) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = .6; this.master.connect(ctx.destination);

    // white noise buffer, reused by wind, traffic and effects
    const buf = this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // a filtered noise bed: soft wind in the forest, low traffic rumble in the city
    const bed = ctx.createBufferSource(); bed.buffer = buf; bed.loop = true;
    this.bedFilter = ctx.createBiquadFilter(); this.bedFilter.type = 'lowpass'; this.bedFilter.frequency.value = 380;
    this.bedGain = ctx.createGain(); this.bedGain.gain.value = 0;        // steady, never rising and falling: that sounds like sea waves
    bed.connect(this.bedFilter).connect(this.bedGain).connect(this.master);
    bed.start();
    this.kind = null;                                                    // silent until setKind: a scene is on screen

    const birds = () => {
      if (this.kind && (this.kind === 'forest' || (this.kind !== 'home' && Math.random() < .25) || (this.kind === 'home' && Math.random() < .1))) this.chirp();
      setTimeout(birds, 1800 + Math.random() * 4500);
    };
    setTimeout(birds, 1500);
    // indoors: a clock ticking, and now and then a car going by outside the window (muffled)
    const tick = () => {
      if (this.kind === 'home') this.burst(3800, 4, .012, .025);
      setTimeout(tick, 1000);
    };
    setTimeout(tick, 1000);
    const cars = () => {
      if (this.kind === 'street' || (this.kind === 'home' && Math.random() < .3)) this.carPass(this.kind === 'home' ? .35 : 1);
      setTimeout(cars, 4000 + Math.random() * 7000);
    };
    setTimeout(cars, 2500);
  }

  setKind(kind) {
    if (!this.ctx) return;
    this.kind = kind;
    const t = this.ctx.currentTime;
    this.bedFilter.frequency.setTargetAtTime(kind === 'street' ? 240 : kind === 'home' ? 160 : 380, t, .5);
    this.bedGain.gain.setTargetAtTime(kind === 'street' ? .09 : kind === 'home' ? .025 : .05, t, .5);
  }

  carPass(vol = 1) {
    const { ctx } = this, t = ctx.currentTime, dur = 2.5 + Math.random() * 1.5;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = .8;
    f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(650, t + dur / 2); f.frequency.linearRampToValueAtTime(250, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.12 * vol, t + dur / 2); g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(f).connect(g).connect(this.master); src.start(t); src.stop(t + dur);
  }

  knock() {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(190, t); o.frequency.exponentialRampToValueAtTime(90, t + .08);
    g.gain.setValueAtTime(.7, t); g.gain.exponentialRampToValueAtTime(.0001, t + .12);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + .13);
    this.burst(1200, 1.5, .05, .35);
  }

  creak() {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(70, t); o.frequency.linearRampToValueAtTime(110, t + .6); o.frequency.linearRampToValueAtTime(60, t + 1.1);
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 6;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .15); g.gain.linearRampToValueAtTime(0, t + 1.1);
    o.connect(f).connect(g).connect(this.master); o.start(t); o.stop(t + 1.15);
  }

  duck(on) {
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(on ? .08 : .6, this.ctx.currentTime, .2);
  }

  chirp() {
    const { ctx } = this, t = ctx.currentTime, n = 2 + Math.floor(Math.random() * 3);
    const base = 2600 + Math.random() * 1400;
    for (let i = 0; i < n; i++) {
      const o = ctx.createOscillator(), g = ctx.createGain(), s = t + i * .13;
      o.frequency.setValueAtTime(base, s);
      o.frequency.exponentialRampToValueAtTime(base * 1.45, s + .07);
      g.gain.setValueAtTime(0, s);
      g.gain.linearRampToValueAtTime(.035, s + .015);
      g.gain.exponentialRampToValueAtTime(.0001, s + .09);
      o.connect(g).connect(this.master); o.start(s); o.stop(s + .1);
    }
  }

  burst(freq, q, dur, vol) {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur);
  }

  tone(freqs, dur, vol, when = 0) {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime + when, g = ctx.createGain(), os = [];
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.setValueAtTime(vol, t + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    g.connect(this.master);
    for (const f of freqs) { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + dur + .02); os.push(o); }
    return os;
  }
  key(d) { this.tone([[941, 697, 697, 697, 770, 770, 770, 852, 852, 852][d], [1336, 1209, 1336, 1477][d === 0 ? 0 : (d - 1) % 3 + 1]], .13, .06); }      // a telephone key
  ring(v = 1) { this.ringing = [[784, 0], [988, .16], [1175, .32], [988, .48], [1175, .64]].flatMap(([f, w]) => this.tone([f, f * 2], .2, .07 * v, w) || []); }      // a light marimba-like tune
  ringStop() { for (const o of this.ringing || []) try { o.stop(); } catch {} this.ringing = null; }
  kiss() { this.burst(3200, 1.4, .06, .12); }   // a soft air kiss (la bise)
  crunch(v = 1) { this.burst(1900, .9, .12, .5 * v); setTimeout(() => this.burst(2400, .9, .08, .35 * v), 70); }
  sip() { this.burst(700, 1.2, .18, .12); }
  clink() { this.burst(5200, 12, .05, .12); setTimeout(() => this.burst(6100, 14, .07, .06), 25); }
  pluck() { this.burst(900, 2, .08, .4); }
  thud() {
    if (!this.ctx) return;
    const { ctx } = this, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + .15);
    g.gain.setValueAtTime(.5, t); g.gain.exponentialRampToValueAtTime(.0001, t + .2);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + .22);
    this.burst(500, 1, .1, .2);
  }
}
