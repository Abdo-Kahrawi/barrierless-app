// Characters speak with the browser's text-to-speech in the scene's language (voice.lang).
// The learner answers by voice: speech recognition + a recording they can play back later.
// The microphone is open only while it is the learner's turn to speak, and closed straight after.

function loadVoices() {
  return new Promise(resolve => {
    if (!window.speechSynthesis) return resolve([]);
    const now = speechSynthesis.getVoices();
    if (now.length) return resolve(now);
    const done = () => resolve(speechSynthesis.getVoices());
    speechSynthesis.onvoiceschanged = done;
    setTimeout(done, 1500);
  });
}

export class Voice {
  constructor(audio) {
    this.audio = audio;
    this.voices = [];
    this.recordings = [];
    this.SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.mode = 'voice';
    this.lang = 'en-US';
  }

  async init() {
    this.voices = await loadVoices();
    if (!this.SR || !navigator.mediaDevices) this.mode = 'type';      // (the microphone itself waits for the first question)
    return this.mode;
  }

  pickVoice({ names = [] }) {
    const exact = this.voices.filter(v => v.lang.replace('_', '-').toLowerCase() === this.lang.toLowerCase());
    const en = exact.length ? exact : this.voices.filter(v => v.lang.slice(0, 2).toLowerCase() === this.lang.slice(0, 2).toLowerCase());
    for (const n of names) {
      const v = en.find(v => v.name.includes(n));
      if (v) return v;
    }
    return en[0] || null;
  }

  // Pre-recorded lines (made by tools/make_voices.mjs with ElevenLabs) sound human; use them when present.
  // They are all fetched and decoded while the scene loads, so a line starts the moment it is wanted.
  async loadClips(scene) {
    this.scene = scene; this.live = {}; this.noLive = false; this.sounds = {}; this.clips = {};
    const base = this.clipBase = `./audio/${scene}/`;
    try {
      const r = await fetch(`${base}manifest.json`), clips = r.ok ? await r.json() : {};
      if (this.scene !== scene) return;
      this.clips = clips;
      const queue = [...new Set(Object.values(clips))];
      this.loaded = Promise.all(Array.from({ length: 8 }, async () => { while (queue.length && this.scene === scene) await this.sound(base + queue.shift()); }));
    } catch {}
  }
  // Wait until every line is ready, but never long.
  ready(seconds = 5) { return Promise.race([this.loaded, new Promise(r => setTimeout(r, seconds * 1000))]); }

  // A sound file as { buffer, from, to, level }: where the voice really starts and stops (the files have silence at
  // both ends), and how loud it is every 1/60 s (0..1), which is what the mouth follows.
  sound(url) {
    return (this.sounds ||= {})[url] ||= (async () => {
      const buffer = await (this.decoder ||= new OfflineAudioContext(1, 1, 44100)).decodeAudioData(await (await fetch(url)).arrayBuffer());
      const d = buffer.getChannelData(0), n = Math.round(buffer.sampleRate / 60), rms = [];
      for (let i = 0; i < d.length; i += n) { let e = 0; const m = Math.min(n, d.length - i); for (let k = 0; k < m; k++) e += d[i + k] ** 2; rms.push(Math.sqrt(e / m)); }
      const loud = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * .92)] || 1, on = x => x > loud * .07;
      const first = Math.max(0, rms.findIndex(on) - 2), last = Math.min(rms.length, rms.findLastIndex(on) + 9);
      return { buffer, from: first / 60, to: Math.min(buffer.duration, last / 60), level: rms.slice(first, last).map(x => Math.min(1, x / loud)) };
    })().catch(() => null);
  }

  // Play a sound. onStart(level) is called when it is really heard (wireless headphones are late); level() is how
  // loud the voice is right now. Returns { done, stop, volume }.
  play(snd, onStart, volume = 1) {
    const ctx = this.audio.ctx, src = ctx.createBufferSource(), gain = ctx.createGain();
    if (ctx.state === 'suspended') ctx.resume();
    src.buffer = snd.buffer; gain.gain.value = volume; src.connect(gain).connect(ctx.destination);
    const late = () => Math.min(.5, ctx.outputLatency || ctx.baseLatency || 0), at = ctx.currentTime + .01, long = snd.to - snd.from;
    const level = () => { const x = (ctx.currentTime - late() - at) * 60, i = Math.floor(x); return i < 0 ? 0 : (snd.level[i] ?? 0) * (1 - x + i) + (snd.level[i + 1] ?? 0) * (x - i); };
    src.start(at, snd.from, long);
    const t0 = setTimeout(() => onStart?.(level), late() * 1000);
    let end; const done = new Promise(r => { end = r; });
    const guard = setTimeout(() => end(), (long + 2) * 1000);
    src.onended = () => { clearTimeout(guard); setTimeout(end, late() * 1000); };
    return { done, stop: () => { clearTimeout(t0); try { src.stop(); } catch {} end(); }, volume: v => gain.gain.setTargetAtTime(v, ctx.currentTime, .05) };
  }

  // A line that was not recorded (an AI reply, a line with the learner's name), in the same ElevenLabs voice.
  // Asked for as early as possible. Resolves to null when that isn't possible: the browser's voice speaks.
  prepare(text, cfg = {}) {
    text = speakable(text);
    const key = `${cfg.who}|${text}`;
    if (!cfg.eleven || !text || this.noLive || this.clips?.[key]) return null;
    return (this.live ||= {})[key] ||= fetch('/api/voice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ scene: this.scene, who: cfg.who, text }) })
      .then(async r => { if (r.ok) return this.sound(URL.createObjectURL(await r.blob())); if (r.status === 503) this.noLive = true; return null; })
      .catch(() => null)
      .then(x => { if (!x) delete this.live[key]; return x; });           // (it may work the next time)
  }

  // Main dialogue. Background chatter (speakBg) never talks over it: it stops when a main line starts.
  async speak(text, cfg = {}) {
    this.mainBusy = (this.mainBusy || 0) + 1;
    this.mainCount = (this.mainCount || 0) + 1;
    this.bg?.stop();
    try { await this.speakNow(text, cfg); } finally { this.mainBusy--; }
  }

  // Background chatter, e.g. two people talking at a café as the learner walks by. volume() gives
  // 0..1 from the learner's distance: recorded clips fade continuously; browser speech can only
  // take a volume when a line starts, so it fades line by line. Too far to hear: the line passes
  // in silence (their mouths still move). Returns at once if a main line is playing.
  speakBg(text, cfg, volume) {
    text = speakable(text);
    if (this.mainBusy) return Promise.resolve(false);
    const silent = () => (cfg.onStart?.(), new Promise(r => setTimeout(() => r(true), 900 + text.length * 60)));
    const v0 = volume();
    if (v0 < .03) return silent();
    const clip = this.clips?.[`${cfg.who}|${text}`];
    return new Promise(resolve => {
      let done = false, timer, tick;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); clearInterval(tick); if (this.bg === bg) this.bg = null; resolve(true); };
      const bg = { stop: () => {} };
      this.bg = bg;
      if (clip && this.audio.ctx) {
        timer = setTimeout(finish, 20000);
        this.sound(this.clipBase + clip).then(snd => {
          if (done) return;
          if (!snd) return finish();
          const p = this.play(snd, cfg.onStart, v0);
          tick = setInterval(() => p.volume(Math.max(0, Math.min(1, volume()))), 100);
          bg.stop = () => { p.stop(); finish(); };
          p.done.then(finish);
        });
        bg.stop = finish;
        return;
      }
      if (!window.speechSynthesis) { timer = setTimeout(finish, 900 + text.length * 60); return; }
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice(cfg);
      if (v) u.voice = v;
      u.lang = this.lang; u.pitch = cfg.pitch ?? 1; u.rate = cfg.rate ?? .9; u.volume = v0; u.onstart = () => cfg.onStart?.();
      bg.stop = () => { speechSynthesis.cancel(); finish(); };
      timer = setTimeout(finish, 2500 + text.length * 110);
      u.onend = u.onerror = finish;
      speechSynthesis.speak(u);
    });
  }

  async speakNow(text, cfg = {}) {
    // emoji are for the eyes (🧂 next to "salado"): the voice never reads them out
    text = speakable(text);
    const clip = this.clips?.[`${cfg.who}|${text}`];
    const snd = this.audio.ctx && await (clip ? this.sound(this.clipBase + clip) : this.live?.[`${cfg.who}|${text}`]);
    if (snd) return this.play(snd, cfg.onStart).done;
    return new Promise(resolve => {
      if (!window.speechSynthesis) { cfg.onStart?.(); return setTimeout(resolve, 900 + text.length * 60); }
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice(cfg);
      if (v) u.voice = v;
      u.lang = this.lang;
      u.pitch = cfg.pitch ?? 1;
      u.rate = cfg.rate ?? .9;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      const timer = setTimeout(finish, 2500 + text.length * 110); // some browsers never fire onend
      u.onstart = () => cfg.onStart?.(); u.onend = finish; u.onerror = finish;
      speechSynthesis.speak(u);
    });
  }

  // Records one answer from an open microphone, and closes the microphone when the recording stops.
  startRecording(stream, label) {
    const close = () => stream.getTracks().forEach(t => t.stop());
    if (!window.MediaRecorder) { close(); return null; }
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      close();
      if (label && chunks.length) this.recordings.push({ label, url: URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })) });
    };
    rec.start();
    return rec;
  }

  // Resolves with { text, alts } — what the learner said ('' if nothing).
  async listen({ ui, seconds = 7, label }) {
    const typed = () => ui.typeAnswer().then(text => ({ text, alts: [] }));
    if (this.mode === 'type') return typed();
    // The microphone opens now, and only now. Recognition and the recording kept for playback open side by side, not one
    // after the other; the first time ever, the recording goes first, so the browser asks permission once.
    const open = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    let stream = null;
    if (label) {
      const known = this.allowed ||= await navigator.permissions?.query({ name: 'microphone' }).then(p => p.state === 'granted', () => false);
      stream = open();
      if (!known) { try { await stream; this.allowed = true; } catch { this.mode = 'type'; return typed(); } }
    }
    return new Promise(resolve => {
      const rec = new this.SR();
      rec.lang = this.lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 4;
      let finalText = '', interim = '', alts = [], settled = false, recorder = null, timer = null;
      stream?.then(st => { if (settled) st.getTracks().forEach(t => t.stop()); else recorder = this.startRecording(st, label); }, () => {});
      this.audio.duck(true);
      // the sign to speak shows once it can really hear, and the time to answer starts then
      let hearing = false, until = Infinity;
      const hear = () => { if (settled || hearing) return; hearing = true; clearTimeout(timer); until = performance.now() + seconds * 1000; timer = setTimeout(finish, seconds * 1000); ui.listening(true); };
      rec.onaudiostart = hear;

      const cleanup = () => {
        settled = true;
        clearTimeout(timer);
        try { rec.abort(); } catch {}                 // lets go of the microphone at once (what was heard is already kept)
        if (recorder && recorder.state !== 'inactive') setTimeout(() => recorder.stop(), 300);
        this.audio.duck(false);
        ui.listening(false);
      };
      const finish = () => { if (settled) return; cleanup(); resolve({ text: (finalText || interim).trim(), alts }); };
      timer = setTimeout(hear, 2500);                                    // (a browser that never says so)

      rec.onresult = e => {
        hear();
        interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) {
            finalText += ' ' + r[0].transcript;
            for (let j = 1; j < r.length; j++) alts.push(r[j].transcript);
          } else interim += r[0].transcript;
        }
        ui.transcript((finalText + ' ' + interim).trim());
      };
      rec.onerror = e => {
        if (['not-allowed', 'service-not-allowed', 'network', 'audio-capture'].includes(e.error)) {
          // Recognition unavailable: switch to typing for the rest of the scene.
          if (settled) return;
          cleanup();
          this.mode = 'type';
          ui.typeAnswer().then(text => resolve({ text, alts: [] }));
        } else if (e.error !== 'no-speech') finish();
      };
      // The browser sometimes gives up before the time is over, having heard nothing: it listens on.
      rec.onend = () => {
        if (!settled && !finalText && !interim && until - performance.now() > 1200) { try { rec.start(); return; } catch {} }
        finish();
      };
      rec.start();
    });
  }
}

// Text as it should be spoken: without emoji (and their joiners and variation selectors).
export function speakable(text) {
  return text.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F]/gu, '').replace(/\s+([!?.,…])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
