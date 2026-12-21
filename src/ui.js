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
