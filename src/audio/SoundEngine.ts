import { SegmentType } from '../types';

/**
 * 100% Procedural Web Audio Engine (zero external sound files):
 * - Continuous steel-on-rail rolling rumble pitched smoothly to coaster speed
 * - Rushing high-speed wind noise scaling with velocity & First-Person Ride Mode
 * - Rhythmic mechanical chain-lift clack-clack-clack
 * - Turbo boost jet whoosh, wormhole portal shimmer, tiny cheering riders,
 *   and musical pentatonic ring-collect & node-place chimes!
 */
export class SoundEngine {
  public muted = false;

  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rollGain: GainNode | null = null;
  private rollFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private clackTimer = 0;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);

      // Shared white-noise buffer for rolling rail rumble & rushing wind
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Steel rail rumble loop
      const rollSrc = this.ctx.createBufferSource();
      rollSrc.buffer = noiseBuffer;
      rollSrc.loop = true;

      this.rollFilter = this.ctx.createBiquadFilter();
      this.rollFilter.type = 'bandpass';
      this.rollFilter.frequency.value = 180;
      this.rollFilter.Q.value = 2.4;

      this.rollGain = this.ctx.createGain();
      this.rollGain.gain.value = 0;

      rollSrc.connect(this.rollFilter);
      this.rollFilter.connect(this.rollGain);
      this.rollGain.connect(this.masterGain);
      rollSrc.start();

      // High-speed rushing wind loop
      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = noiseBuffer;
      windSrc.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 520;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;

      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();
    } catch {
      this.ctx = null;
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  public updateContinuous(
    dt: number,
    speed: number,
    playing: boolean,
    segment: SegmentType,
    isFirstPerson: boolean
  ): void {
    if (!this.ctx || !this.rollGain || !this.rollFilter || !this.windGain || !this.windFilter) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (!playing || this.muted) {
      this.rollGain.gain.setTargetAtTime(0, now, 0.08);
      this.windGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const fpBoost = isFirstPerson ? 1.55 : 0.72;
    const speedNorm = Math.min(speed / 4.0, 1.2);

    this.rollFilter.frequency.setTargetAtTime(110 + speed * 95, now, 0.05);
    this.rollGain.gain.setTargetAtTime(Math.min(0.28, speedNorm * 0.16 * fpBoost), now, 0.06);

    this.windFilter.frequency.setTargetAtTime(320 + speed * 360, now, 0.06);
    const windLevel = Math.max(0, (speed - 1.4) / 2.8) * 0.24 * fpBoost;
    this.windGain.gain.setTargetAtTime(windLevel, now, 0.08);

    // Rhythmic chain-lift clack-clack-clack!
    if (segment === 'lift') {
      this.clackTimer += dt * Math.max(2.6, speed * 5.8);
      if (this.clackTimer >= 1) {
        this.clackTimer -= 1;
        this.playLiftClack();
      }
    }
  }

  private playLiftClack(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.045);

    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playNodePlace(autoClosed: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = autoClosed ? [523.25, 659.25, 783.99, 1046.5] : [620, 840];
    notes.forEach((freq, idx) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      g.gain.setValueAtTime(0.16, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.2);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.22);
    });
  }

  public playBoostWhoosh(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.26);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.55);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 950;

    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  public playPortalWarp(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    for (const [startF, endF, delay] of [
      [320, 1280, 0],
      [480, 1640, 0.04],
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startF, now + delay);
      osc.frequency.exponentialRampToValueAtTime(endF, now + delay + 0.32);
      g.gain.setValueAtTime(0.18, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.36);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.38);
    }
  }

  public playRingCollect(combo: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const baseFreq = scale[(combo - 1) % scale.length];
    const now = this.ctx.currentTime;

    for (const [mult, delay] of [
      [1, 0],
      [1.5, 0.055],
    ]) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq * mult, now + delay);
      g.gain.setValueAtTime(0.2, now + delay);
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + delay);
      osc.stop(now + delay + 0.3);
    }
  }

  public playRiderCheer(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Playful tiny harmonic "wooo-hoo!" synth voice
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    const base = 560 + Math.random() * 140;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.42, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(base * 1.15, now + 0.36);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.08 * intensity, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }
}
