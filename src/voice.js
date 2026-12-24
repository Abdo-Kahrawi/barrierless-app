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
  async loadClips(scene) {
    this.scene = scene; this.live = {}; this.noLive = false;
    try {
      const r = await fetch(`./audio/${scene}/manifest.json`);
      this.clips = r.ok ? await r.json() : {};
      this.clipBase = `./audio/${scene}/`;
    } catch { this.clips = {}; }
  }

  // A line that was not recorded (an AI reply, a line with the learner's name), in the same ElevenLabs voice.
  // Fetched before the mouth starts to move. Resolves to null when that isn't possible: the browser's voice speaks.
  prepare(text, cfg = {}) {
    text = speakable(text);
    const key = `${cfg.who}|${text}`;
    if (!cfg.eleven || !text || this.noLive || this.clips?.[key]) return null;
    return (this.live ||= {})[key] ||= fetch('/api/voice', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ scene: this.scene, who: cfg.who, text }) })
      .then(async r => { if (r.ok) return URL.createObjectURL(await r.blob()); if (r.status === 503) this.noLive = true; return null; })
      .catch(() => null);
  }

  playClip(url) {
    return new Promise(resolve => {
      const a = new Audio(url);
      const t = setTimeout(resolve, 20000);
      a.onended = a.onerror = () => { clearTimeout(t); resolve(); };
      a.play().catch(() => { clearTimeout(t); resolve(); });
    });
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
    const silent = () => new Promise(r => setTimeout(() => r(true), 900 + text.length * 60));
    const v0 = volume();
    if (v0 < .03) return silent();
    const clip = this.clips?.[`${cfg.who}|${text}`];
    return new Promise(resolve => {
      let done = false, timer, tick;
      const finish = () => { if (done) return; done = true; clearTimeout(timer); clearInterval(tick); if (this.bg === bg) this.bg = null; resolve(true); };
      const bg = { stop: () => {} };
      this.bg = bg;
      if (clip) {
        const a = new Audio(this.clipBase + clip);
        a.volume = v0;
        tick = setInterval(() => { a.volume = Math.max(0, Math.min(1, volume())); }, 100);
        bg.stop = () => { a.pause(); finish(); };
        timer = setTimeout(finish, 20000);
        a.onended = a.onerror = finish;
        a.play().catch(finish);
        return;
      }
      if (!window.speechSynthesis) { timer = setTimeout(finish, 900 + text.length * 60); return; }
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice(cfg);
      if (v) u.voice = v;
      u.lang = this.lang; u.pitch = cfg.pitch ?? 1; u.rate = cfg.rate ?? .9; u.volume = v0;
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
    if (clip) return this.playClip(this.clipBase + clip);
    const live = await this.live?.[`${cfg.who}|${text}`];
    if (live) return this.playClip(live);
    return new Promise(resolve => {
      if (!window.speechSynthesis) return setTimeout(resolve, 900 + text.length * 60);
      const u = new SpeechSynthesisUtterance(text);
      const v = this.pickVoice(cfg);
      if (v) u.voice = v;
      u.lang = this.lang;
      u.pitch = cfg.pitch ?? 1;
      u.rate = cfg.rate ?? .9;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      const timer = setTimeout(finish, 2500 + text.length * 110); // some browsers never fire onend
      u.onend = finish; u.onerror = finish;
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
    // Open the microphone now (the first time, the browser asks permission here); the time to answer starts
    // once it is open. Only answers kept for playback need it: speech recognition opens and closes its own.
    let stream = null;
    if (label) {
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch { this.mode = 'type'; return typed(); }
    }
    return new Promise(resolve => {
      const rec = new this.SR();
      rec.lang = this.lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 4;
      let finalText = '', interim = '', alts = [], settled = false;
      const recorder = stream && this.startRecording(stream, label);
      this.audio.duck(true);
      ui.listening(true);

      const cleanup = () => {
        settled = true;
        clearTimeout(timer);
        try { rec.abort(); } catch {}                 // lets go of the microphone at once (what was heard is already kept)
        if (recorder && recorder.state !== 'inactive') setTimeout(() => recorder.stop(), 300);
        this.audio.duck(false);
        ui.listening(false);
      };
      const finish = () => { if (settled) return; cleanup(); resolve({ text: (finalText || interim).trim(), alts }); };
      const timer = setTimeout(finish, seconds * 1000);

      rec.onresult = e => {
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
        } else finish();
      };
      rec.onend = finish;
      rec.start();
    });
  }
}

// Text as it should be spoken: without emoji (and their joiners and variation selectors).
export function speakable(text) {
  return text.replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u200D\uFE0F]/gu, '').replace(/\s+([!?.,…])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
