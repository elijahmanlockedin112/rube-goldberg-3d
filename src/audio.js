// Impact sound synthesised from the simulation's contact forces. Every click
// you hear is a real collision reported by the physics engine.
export class Foley {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.last = new Map(); // pair key -> sim time of last sound
    this.voices = 0;
  }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6;
    this.master.connect(comp).connect(this.ctx.destination);
    // short noise buffer shared by all voices
    const len = Math.floor(this.ctx.sampleRate * 0.25);
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  setEnabled(on) { this.enabled = on; if (this.master) this.master.gain.value = on ? 0.55 : 0; }

  // kind: 'click' | 'clack' | 'ping' | 'thud' | 'knock'; strength 0..1; pitch multiplier
  play(kind, strength, pitch = 1) {
    if (!this.ctx || !this.enabled || this.voices > 24) return;
    const c = this.ctx, t = c.currentTime + 0.005;
    const out = c.createGain();
    out.connect(this.master);
    const s = Math.min(1, Math.max(0.02, strength));
    this.voices++;
    const done = (dur) => setTimeout(() => { this.voices--; out.disconnect(); }, (dur + 0.1) * 1000);
    const noiseBurst = (freq, q, dur, gain) => {
      const src = c.createBufferSource(); src.buffer = this.noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
      const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp).connect(g).connect(out); src.start(t); src.stop(t + dur + 0.02);
    };
    const tone = (freq, dur, gain, type = 'sine') => {
      const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
    };
    switch (kind) {
      case 'click': // domino on domino / table
        noiseBurst(3200 * pitch, 2.5, 0.025, 0.5 * s);
        tone(1900 * pitch, 0.02, 0.12 * s);
        done(0.05); break;
      case 'knock': // hollow wood: slabs, pins, lever
        noiseBurst(900 * pitch, 3, 0.06, 0.6 * s);
        tone(420 * pitch, 0.09, 0.3 * s, 'triangle');
        done(0.12); break;
      case 'thud': // heavy wood on table
        noiseBurst(260 * pitch, 1.2, 0.14, 0.9 * s);
        tone(95 * pitch, 0.18, 0.5 * s);
        done(0.22); break;
      case 'clack': // steel / glass hits
        tone(3150 * pitch, 0.09, 0.22 * s); tone(4780 * pitch, 0.06, 0.14 * s); tone(6900 * pitch, 0.04, 0.08 * s);
        noiseBurst(5000 * pitch, 4, 0.01, 0.25 * s);
        done(0.12); break;
      case 'ping': // ball on brass rail / funnel
        tone(2350 * pitch, 0.22, 0.13 * s); tone(5600 * pitch, 0.12, 0.06 * s);
        done(0.25); break;
      case 'bell':
        for (const [f, a, d] of [[880, 0.35, 2.4], [1760 * 1.003, 0.16, 1.6], [2640 * 0.997, 0.1, 1.1], [3520 * 1.01, 0.05, 0.8], [440, 0.12, 2.8]]) tone(f * pitch, d, a * s);
        done(2.9); break;
      default: done(0);
    }
  }

  // Map a contact between two material keys to a sound.
  impact(simTime, h1, h2, m1, m2, force, sizeHint = 1) {
    const key = h1 < h2 ? `${h1}:${h2}` : `${h2}:${h1}`;
    const prev = this.last.get(key);
    this.last.set(key, simTime);
    if (prev != null && simTime - prev < 0.06) return; // still the same contact
    const has = (k) => m1 === k || m2 === k;
    const s = Math.log10(1 + force * 4) / 1.6;
    if (s < 0.05) return;
    if (has('glass') || (has('steel') && (has('steel') && m1 === m2))) return this.play('clack', s, has('glass') ? 1.12 : 1);
    if (has('steel') && (has('rail') || has('guard') || has('brass'))) return this.play('ping', s * 0.8);
    if (has('domino')) return this.play('click', s, 1 / Math.sqrt(sizeHint));
    if (has('oak') || has('maple') || has('basswood')) return this.play(force > 4 ? 'thud' : 'knock', s, 1 / Math.sqrt(sizeHint));
    if (has('steel')) return this.play('knock', s * 0.7, 1.6);
    return this.play('knock', s * 0.6);
  }
}
