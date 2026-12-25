// HTML overlay: speech bubbles and word labels that follow 3D positions, mic indicator, end card.
import * as THREE from 'three';

const v = new THREE.Vector3();

export class UI {
  constructor(camera) {
    this.camera = camera;
    this.layer = document.getElementById('overlay');
    this.bubbles = new Map();   // actor -> { el, until }
    this.labels = [];           // { el, anchor, until }
    this.mic = document.getElementById('mic');
    this.transcriptEl = document.getElementById('transcript');
  }

  place(el, worldPos, lift = 0) {
    v.copy(worldPos); v.y += lift; v.project(this.camera);
    const w = innerWidth, h = innerHeight;
    let x = (v.x * .5 + .5) * w, y = (-v.y * .5 + .5) * h;
    if (v.z > 1) { x = w / 2; y = h - 120; }            // behind the camera: show at the bottom
    el.style.left = Math.min(w - 170, Math.max(170, x)) + 'px';
    el.style.top = Math.min(h - 40, Math.max(90, y)) + 'px';
  }

  bubble(actor, text) {
    let b = this.bubbles.get(actor);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'bubble';
      el.style.setProperty('--c', actor.color);
      this.layer.appendChild(el);
      b = { el, actor };
      this.bubbles.set(actor, b);
    }
    for (const other of this.bubbles.values()) if (other !== b) other.el.classList.remove('show');
    b.el.textContent = text;
    b.el.classList.add('show');
    b.hideAt = null;
  }

  hideBubble(actor, delay = 0) {
    const b = this.bubbles.get(actor);
    if (b) b.hideAt = performance.now() + delay * 1000;
  }

  label(anchor, word, seconds) {
    const el = document.createElement('div');
    el.className = 'word-label';
    el.textContent = word;
    this.layer.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    this.labels.push({ el, anchor, until: performance.now() + seconds * 1000 });
  }

  update() {
    const now = performance.now();
    for (const b of this.bubbles.values()) {
      if (b.hideAt && now > b.hideAt) b.el.classList.remove('show');
      this.place(b.el, b.actor.focus(), .45);
    }
    this.labels = this.labels.filter(l => {
      if (now > l.until) { l.el.classList.remove('show'); setTimeout(() => l.el.remove(), 400); return false; }
      this.place(l.el, l.anchor(), .22);
      return true;
    });
  }

  listening(on) {
    this.mic.classList.toggle('hidden', !on);
    if (on) { this.transcriptEl.textContent = ''; this.transcriptEl.className = ''; }
  }
  transcript(text) { this.transcriptEl.textContent = text; }

  heard(text, ok) {
    this.mic.classList.remove('hidden');
    this.mic.querySelector('.mic-ring').style.visibility = 'hidden';
    this.transcriptEl.textContent = text ? `“${text}”` : '…';
    this.transcriptEl.className = ok ? 'ok' : 'miss';
    setTimeout(() => {
      this.mic.classList.add('hidden');
      this.mic.querySelector('.mic-ring').style.visibility = '';
    }, 1400);
  }

  // After a part of a scene: "watch again" or "carry on". Resolves true to replay. If the learner does
  // nothing it carries on by itself after `seconds` (the bar under "carry on" runs down).
  replayChoice({ again = 'Otra vez', go = 'Seguir', seconds = 7, auto } = {}) {
    let el = document.getElementById('replay');
    if (!el) { el = document.createElement('div'); el.id = 'replay'; document.body.appendChild(el); }
    el.innerHTML = `<button class="again"><span class="ico">🔁</span>${again}</button><button class="go"><span class="ico">▶️</span>${go}<span class="bar"></span></button>`;
    el.classList.remove('hidden');
    const bar = el.querySelector('.bar');
    bar.animate([{ width: '100%' }, { width: '0%' }], { duration: seconds * 1000, easing: 'linear', fill: 'forwards' });
    return new Promise(resolve => {
      let done = false;
      const end = v => { if (done) return; done = true; el.classList.add('hidden'); clearTimeout(t); resolve(v); };
      const t = setTimeout(() => end(false), auto != null ? 600 : seconds * 1000);
      if (auto != null) setTimeout(() => end(!!auto), 500);
      el.querySelector('.again').onclick = () => end(true);
      el.querySelector('.go').onclick = () => end(false);
    });
  }

  // Your telephone (phone(null) puts it away). mode: dial (type their number), call (the green key), calling,
  // incoming (it rings: green key), talking, mine (your own made-up number, read out a group at a time).
  phone(o) {
    let el = document.getElementById('phone');
    if (!o) { el?.classList.add('away'); this.keyDone?.(null); return; }
    if (!el) { el = document.createElement('div'); el.id = 'phone'; el.className = 'away'; document.body.appendChild(el); void el.offsetWidth; }
    const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, ''].map(k => k === '' ? '<i></i>' : `<button class="key" data-key="${k}">${k}</button>`).join('');
    const digits = o.digits || '', pairs = t => t.replace(/(..)(?=.)/g, '$1 ');
    el.dataset.mode = o.mode; this.phoneTyped = digits;
    el.innerHTML = `<div class="notch"></div><div class="who"><span class="face">${o.mode === 'mine' ? '📱' : '👦🏻'}</span><b></b></div>
      <div class="num">${o.mode === 'mine' ? o.groups.map(g => `<span class="grp">${g.split('').join(' ')}</span>`).join('') : o.mode === 'dial' ? '' : pairs(digits)}</div>
      ${o.mode === 'dial' ? `<div class="keys">${keys}</div>` : ''}
      ${['call', 'incoming', 'calling', 'talking'].includes(o.mode) ? `<button class="green ${o.mode}" data-key="call" ${['call', 'incoming'].includes(o.mode) ? '' : 'disabled'}>📞</button>` : ''}`;
    el.querySelector('.who b').textContent = o.name || '';
    if (o.mode === 'dial') this.phoneTotal = o.total;
    this.phoneDots();
    el.onclick = e => { const k = e.target.closest('[data-key]')?.dataset.key; if (k != null) this.keyDone?.(k); };
    el.classList.remove('away');
  }
  phoneDots() {
    const el = document.getElementById('phone'); if (el?.dataset.mode !== 'dial') return;
    const all = this.phoneTyped.padEnd(this.phoneTotal, '·');
    el.querySelector('.num').textContent = all.replace(/(..)(?=.)/g, '$1 ');
  }
  phoneDigit(d) { this.phoneTyped += d; this.phoneDots(); }
  phoneGroup(n) { document.querySelectorAll('#phone .grp').forEach((g, i) => { g.classList.toggle('now', i === n); g.classList.toggle('done', i < n); }); }
  // The next key pressed on it, by mouse or keyboard; null if nothing is pressed in time. From the second
  // repeat on (`tries`), the key that is wanted lights up.
  phoneKey(seconds, want, tries = 0) {
    const el = document.getElementById('phone'), key = el.querySelector(`[data-key="${want}"]`);
    if (tries > 1 || want === 'call') key?.classList.add('hint');
    return new Promise(resolve => {
      const press = e => { if (/^\d$/.test(e.key) && want !== 'call') done(e.key); else if (e.key === 'Enter' && want === 'call') done('call'); };
      const done = k => { if (this.keyDone !== done) return; this.keyDone = null; clearTimeout(t); removeEventListener('keydown', press); key?.classList.remove('hint');
        const b = k != null && el.querySelector(`[data-key="${k}"]`); if (b) { b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 180); }
        resolve(k); };
      const t = setTimeout(() => done(null), seconds * 1000);
      this.keyDone = done;
      addEventListener('keydown', press);
    });
  }

  // Fallback when there is no speech recognition (e.g. Firefox) or no microphone.
  typeAnswer() {
    const form = document.getElementById('typed'), input = document.getElementById('typed-input');
    form.classList.remove('hidden');
    input.value = '';
    input.focus();
    return new Promise(resolve => {
      form.onsubmit = e => {
        e.preventDefault();
        form.classList.add('hidden');
        resolve(input.value.trim());
      };
    });
  }

  endCard(word, recordings) {
    document.getElementById('end-word').textContent = word;
    const box = document.getElementById('end-recordings');
    box.innerHTML = '';
    recordings.forEach((r, i) => {
      const btn = document.createElement('button');
      btn.textContent = `▶ ${r.label} ${recordings.length > 1 ? i + 1 : ''}`;
      btn.onclick = () => new Audio(r.url).play();
      box.appendChild(btn);
    });
    document.getElementById('end').classList.remove('hidden');
  }
}
