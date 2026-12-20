// Forest ambience and small sound effects, all synthesised (no audio files needed).
export class Ambience {
  start() {
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = .6; this.master.connect(ctx.destination);

    // white noise buffer, reused by wind and effects
    const buf = this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // soft wind
    const wind = ctx.createBufferSource(); wind.buffer = buf; wind.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    const wg = ctx.createGain(); wg.gain.value = .05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = .12;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = .03;
    lfo.connect(lfoAmt).connect(wg.gain);
    wind.connect(lp).connect(wg).connect(this.master);
    wind.start(); lfo.start();

    const birds = () => { this.chirp(); setTimeout(birds, 1800 + Math.random() * 4500); };
    setTimeout(birds, 1500);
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

  crunch(v = 1) { this.burst(1900, .9, .12, .5 * v); setTimeout(() => this.burst(2400, .9, .08, .35 * v), 70); }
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
