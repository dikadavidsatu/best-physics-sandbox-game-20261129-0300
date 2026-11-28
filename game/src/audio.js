// Synthesized sound for Fallforge: no audio files, everything is built with
// the Web Audio API — thuds for ball impacts, a boom for explosions, a hiss
// for lava meeting water, pops for sprouting seeds, and soft clicks for the
// interface. The context is created on the first user gesture (browsers
// require that); shot mode never needs sound.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.lastPlay = {};
  }

  ensure() {
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.35;
        this.master.connect(this.ctx.destination);
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** Rate-limit a sound so a busy frame cannot stack fifty copies of it. */
  gate(name, ms) {
    const now = performance.now();
    if (this.lastPlay[name] && now - this.lastPlay[name] < ms) return false;
    this.lastPlay[name] = now;
    return true;
  }

  tone(freq, dur, type, vol, slideTo) {
    if (this.muted || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  noise(dur, vol, filterFreq, filterType = 'lowpass') {
    if (this.muted || !this.ensure()) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType; filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter); filter.connect(gain); gain.connect(this.master);
    src.start(t);
  }

  click() { if (this.gate('click', 40)) this.tone(660, 0.06, 'triangle', 0.18); }
  thud(strength = 1) {
    if (!this.gate('thud', 90)) return;
    this.tone(90 + Math.random() * 30, 0.14, 'sine', 0.5 * Math.min(1, strength), 45);
    this.noise(0.08, 0.12, 400);
  }
  boom(big = false) {
    if (!this.gate('boom', 200)) return;
    this.tone(big ? 70 : 90, big ? 0.9 : 0.55, 'sine', 0.9, 28);
    this.noise(big ? 0.9 : 0.5, 0.7, big ? 900 : 1400);
  }
  hiss() { if (this.gate('hiss', 300)) this.noise(0.5, 0.25, 5200, 'highpass'); }
  pop() { if (this.gate('pop', 80)) this.tone(520 + Math.random() * 260, 0.09, 'sine', 0.22, 880); }
  sprout() { if (this.gate('sprout', 120)) this.tone(740, 0.16, 'sine', 0.2, 1180); }
  goal() {
    if (!this.gate('goal', 400)) return;
    this.tone(523, 0.14, 'triangle', 0.3);
    setTimeout(() => this.tone(659, 0.14, 'triangle', 0.3), 120);
    setTimeout(() => this.tone(784, 0.24, 'triangle', 0.32), 240);
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
