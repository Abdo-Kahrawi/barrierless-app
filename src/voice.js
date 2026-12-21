// Characters speak with the browser's text-to-speech in the scene's language (voice.lang).
// The learner answers by voice: speech recognition + a recording they can play back later.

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
    this.stream = null;
    this.mode = 'voice';
    this.lang = 'en-US';
  }

  async init() {
    this.voices = await loadVoices();
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch { this.stream = null; }
    if (!this.SR || !this.stream) this.mode = 'type';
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
    try {
      const r = await fetch(`./audio/${scene}/manifest.json`);
      this.clips = r.ok ? await r.json() : {};
      this.clipBase = `./audio/${scene}/`;
    } catch { this.clips = {}; }
  }

  playClip(file) {
    return new Promise(resolve => {
      const a = new Audio(this.clipBase + file);
      const t = setTimeout(resolve, 20000);
      a.onended = a.onerror = () => { clearTimeout(t); resolve(); };
      a.play().catch(() => { clearTimeout(t); resolve(); });
    });
  }

  speak(text, cfg = {}) {
    const clip = this.clips?.[`${cfg.who}|${text}`];
    if (clip) return this.playClip(clip);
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

  startRecording(label) {
    if (!this.stream || !window.MediaRecorder) return null;
    const chunks = [];
    const rec = new MediaRecorder(this.stream);
    rec.ondataavailable = e => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      if (label && chunks.length) this.recordings.push({ label, url: URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })) });
    };
    rec.start();
    return rec;
  }

  // Resolves with { text, alts } — what the learner said ('' if nothing).
  listen({ ui, seconds = 7, label }) {
    if (this.mode === 'type') return ui.typeAnswer().then(text => ({ text, alts: [] }));
    return new Promise(resolve => {
      const rec = new this.SR();
      rec.lang = this.lang;
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 4;
      let finalText = '', interim = '', alts = [], settled = false;
      const recorder = this.startRecording(label);
      this.audio.duck(true);
      ui.listening(true);

      const cleanup = () => {
        settled = true;
        clearTimeout(timer);
        try { rec.stop(); } catch {}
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
