/**
 * Tiny synthesized sound effects. Each effect is a short envelope on an
 * oscillator or a noise burst, so the game ships with no audio files.
 */
export type SfxName = 'swing' | 'hit' | 'crit' | 'hurt' | 'coin' | 'key' | 'door' | 'locked' | 'shoot' | 'die' | 'kill' | 'portal';

const STORAGE_KEY = 'dungeon-zero:muted';

interface Tone {
  type: OscillatorType | 'noise';
  from: number;
  to: number;
  ms: number;
  gain: number;
  delay?: number;
}

const SOUNDS: Record<SfxName, Tone[]> = {
  swing: [{ type: 'noise', from: 2400, to: 700, ms: 90, gain: 0.12 }],
  hit: [
    { type: 'square', from: 220, to: 90, ms: 90, gain: 0.12 },
    { type: 'noise', from: 1200, to: 300, ms: 70, gain: 0.12 },
  ],
  crit: [
    { type: 'square', from: 440, to: 110, ms: 140, gain: 0.13 },
    { type: 'noise', from: 3000, to: 400, ms: 120, gain: 0.14 },
  ],
  hurt: [{ type: 'sawtooth', from: 300, to: 70, ms: 220, gain: 0.14 }],
  coin: [
    { type: 'square', from: 988, to: 988, ms: 60, gain: 0.07 },
    { type: 'square', from: 1319, to: 1319, ms: 110, gain: 0.07, delay: 60 },
  ],
  key: [
    { type: 'triangle', from: 523, to: 523, ms: 90, gain: 0.14 },
    { type: 'triangle', from: 659, to: 659, ms: 90, gain: 0.14, delay: 90 },
    { type: 'triangle', from: 784, to: 784, ms: 200, gain: 0.14, delay: 180 },
  ],
  door: [
    { type: 'sawtooth', from: 80, to: 50, ms: 500, gain: 0.12 },
    { type: 'noise', from: 600, to: 200, ms: 400, gain: 0.08 },
  ],
  locked: [{ type: 'square', from: 140, to: 120, ms: 120, gain: 0.1 }],
  shoot: [{ type: 'triangle', from: 900, to: 300, ms: 120, gain: 0.08 }],
  kill: [{ type: 'noise', from: 900, to: 100, ms: 240, gain: 0.13 }],
  die: [
    { type: 'sawtooth', from: 260, to: 40, ms: 900, gain: 0.16 },
    { type: 'noise', from: 500, to: 80, ms: 700, gain: 0.08 },
  ],
  portal: [
    { type: 'sine', from: 220, to: 880, ms: 900, gain: 0.14 },
    { type: 'triangle', from: 330, to: 1320, ms: 900, gain: 0.07, delay: 80 },
  ],
};

class SfxPlayer {
  private ctx: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private _muted: boolean;

  constructor() {
    this._muted = readMuted();
  }

  get muted(): boolean {
    return this._muted;
  }

  toggleMute(): boolean {
    this._muted = !this._muted;
    try {
      localStorage.setItem(STORAGE_KEY, this._muted ? '1' : '0');
    } catch {
      // Storage can be blocked (private mode); muting still works for this session.
    }
    return this._muted;
  }

  /** Browsers only allow audio after a user gesture, so call this from a key handler. */
  unlock(): void {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    try {
      this.ctx = new AudioContext();
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null; // no audio available; the game plays silently
    }
  }

  play(name: SfxName): void {
    const ctx = this.ctx;
    if (!ctx || this._muted) return;
    if (ctx.state === 'suspended') void ctx.resume();
    for (const tone of SOUNDS[name]) this.playTone(ctx, tone);
  }

  private playTone(ctx: AudioContext, tone: Tone): void {
    const start = ctx.currentTime + (tone.delay ?? 0) / 1000;
    const end = start + tone.ms / 1000;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(tone.gain, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    gain.connect(ctx.destination);

    if (tone.type === 'noise') {
      if (!this.noise) return;
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(tone.from, start);
      filter.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), end);
      src.connect(filter).connect(gain);
      src.start(start);
      src.stop(end);
      return;
    }
    const osc = ctx.createOscillator();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.from, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), end);
    osc.connect(gain);
    osc.start(start);
    osc.stop(end);
  }
}

function readMuted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export const sfx = new SfxPlayer();
