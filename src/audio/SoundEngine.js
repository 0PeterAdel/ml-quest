/**
 * Procedural Web Audio synthesizer for Neural Vanguard.
 * Zero external audio assets; gracefully degrades to no-op if Web Audio is unavailable.
 */

const PENTATONIC_RATIOS = [1, 1.125, 1.25, 1.5, 1.667, 2, 2.25, 2.5];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.muted = false;
    this.musicEnabled = false;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }
    const AudioCtx = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return false;
    try {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.32;
      this.master.connect(this.ctx.destination);
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  setMuted(flag) {
    this.muted = Boolean(flag);
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.32, this.ctx.currentTime, 0.02);
    }
    if (this.muted && this.musicTimer) {
      this._stopMusicLoop();
    } else if (!this.muted && this.musicEnabled) {
      this._startMusicLoop();
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  toggleMusic() {
    this.unlock();
    this.musicEnabled = !this.musicEnabled;
    if (this.musicEnabled && !this.muted) {
      this._startMusicLoop();
    } else {
      this._stopMusicLoop();
    }
    return this.musicEnabled;
  }

  _startMusicLoop() {
    if (this.musicTimer || !this.ctx) return;
    const bassNotes = [73.42, 73.42, 87.31, 65.41, 73.42, 98.0, 87.31, 82.41];
    this.musicTimer = setInterval(() => {
      if (!this.ctx || this.muted || !this.musicEnabled || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const freq = bassNotes[this.musicStep % bassNotes.length];
      this.musicStep += 1;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.09, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
      osc.connect(filter).connect(gain).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.45);
    }, 480);
  }

  _stopMusicLoop() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  _tone(freqStart, freqEnd, duration, type = 'sine', peak = 0.25, delay = 0) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.015, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  _noise(duration, peak = 0.14, cutoff = 1200) {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const sampleCount = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = cutoff;
    filter.Q.value = 1.1;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.01);
  }

  playUiClick() {
    this.unlock();
    this._tone(640, 880, 0.055, 'triangle', 0.12);
  }

  playDash() {
    this.unlock();
    this._noise(0.14, 0.16, 1800);
    this._tone(520, 180, 0.14, 'sine', 0.15);
  }

  playEngage() {
    this.unlock();
    this._tone(320, 640, 0.12, 'sawtooth', 0.1);
    this._tone(640, 960, 0.16, 'triangle', 0.16, 0.05);
  }

  playShardPickup() {
    this.unlock();
    this._tone(880, 1320, 0.08, 'sine', 0.14);
    this._tone(1320, 1760, 0.1, 'triangle', 0.1, 0.045);
  }

  playPlasmaHit(combo = 1) {
    this.unlock();
    const idx = Math.min(PENTATONIC_RATIOS.length - 1, Math.max(0, combo - 1));
    const root = 261.63 * PENTATONIC_RATIOS[idx];
    this._tone(root, root * 2, 0.18, 'sawtooth', 0.14);
    this._tone(root * 1.5, root * 1.5, 0.24, 'triangle', 0.18, 0.03);
    this._noise(0.09, 0.1, 2400);
  }

  playBossKill() {
    this.unlock();
    this._noise(0.38, 0.22, 680);
    this._tone(180, 48, 0.42, 'sawtooth', 0.22);
    this._tone(523.25, 783.99, 0.25, 'triangle', 0.18, 0.08);
    this._tone(783.99, 1046.5, 0.35, 'triangle', 0.2, 0.18);
  }

  playShieldHit() {
    this.unlock();
    this._noise(0.22, 0.24, 520);
    this._tone(210, 72, 0.26, 'sawtooth', 0.22);
    this._tone(155, 62, 0.3, 'square', 0.09, 0.03);
  }

  playRelicPick() {
    this.unlock();
    this._tone(440, 554.37, 0.14, 'triangle', 0.16);
    this._tone(554.37, 659.25, 0.14, 'triangle', 0.16, 0.07);
    this._tone(659.25, 880, 0.28, 'sine', 0.2, 0.14);
  }

  playVictory() {
    this.unlock();
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      this._tone(freq, freq * 1.01, 0.32, 'triangle', 0.2, i * 0.09);
    });
  }

  playDefeat() {
    this.unlock();
    [293.66, 261.63, 220, 174.61].forEach((freq, i) => {
      this._tone(freq, freq * 0.94, 0.3, 'sawtooth', 0.12, i * 0.11);
    });
  }

  playPowerDown() {
    this.unlock();
    this._tone(420, 74, 0.55, 'triangle', 0.16);
    this._tone(210, 52, 0.5, 'sine', 0.12, 0.06);
  }
}
