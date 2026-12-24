import type { ItemRarity } from '@/data/types';

/**
 * Pure Web Audio API tactical sound synthesizer (no external audio files required).
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playNoise(durationSec: number, filterFreq: number, gainVal: number): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const sampleCount = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(filterFreq, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainVal, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainVal: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), start + durationSec);

    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec);
  }

  playShot(weaponId: string): void {
    if (weaponId === 'weapon_shotgun') {
      this.playNoise(0.22, 1200, 0.32);
      this.playTone(150, 40, 0.16, 'sawtooth', 0.22);
    } else if (weaponId === 'weapon_sniper' || weaponId === 'weapon_dmr') {
      this.playNoise(0.24, 1600, 0.3);
      this.playTone(180, 42, 0.18, 'sawtooth', 0.2);
    } else if (weaponId === 'weapon_rpk') {
      this.playNoise(0.13, 2100, 0.25);
      this.playTone(195, 55, 0.09, 'square', 0.14);
    } else if (weaponId === 'weapon_ar' || weaponId === 'weapon_rifle' || weaponId === 'weapon_m4a1') {
      this.playNoise(0.11, 2400, 0.22);
      this.playTone(220, 65, 0.08, 'square', 0.12);
    } else if (weaponId === 'weapon_smg' || weaponId === 'weapon_rhino') {
      this.playNoise(0.08, 3000, 0.18);
      this.playTone(280, 90, 0.06, 'triangle', 0.1);
    } else if (weaponId === 'weapon_slingshot') {
      this.playNoise(0.05, 1400, 0.1);
      this.playTone(320, 140, 0.07, 'sine', 0.09);
    } else {
      this.playNoise(0.09, 2200, 0.18);
      this.playTone(240, 75, 0.07, 'triangle', 0.12);
    }
  }

  playKnifeSlash(): void {
    this.playNoise(0.12, 4200, 0.15);
    this.playTone(520, 180, 0.09, 'sine', 0.08);
  }

  playHit(penetrated: boolean): void {
    if (penetrated) {
      this.playTone(180, 65, 0.09, 'triangle', 0.14);
    } else {
      // Metallic armor ricochet clink
      this.playTone(1450, 920, 0.08, 'square', 0.09);
    }
  }

  playReload(): void {
    this.playTone(320, 480, 0.06, 'square', 0.07);
    this.playTone(520, 680, 0.06, 'square', 0.07, 0.12);
  }

  playDryFire(): void {
    this.playNoise(0.02, 3400, 0.05);
    this.playTone(1950, 920, 0.035, 'square', 0.075);
  }

  playHeal(): void {
    this.playTone(440, 660, 0.14, 'sine', 0.09);
    this.playTone(660, 880, 0.16, 'sine', 0.08, 0.12);
  }

  playRevealTick(): void {
    this.playTone(620, 640, 0.035, 'sine', 0.04);
  }

  playRevealRarity(rarity: ItemRarity): void {
    if (rarity === 'mythic') {
      // Epic Red reveal chord!
      this.playTone(523, 523, 0.18, 'triangle', 0.14, 0);
      this.playTone(659, 659, 0.18, 'triangle', 0.14, 0.09);
      this.playTone(784, 784, 0.22, 'triangle', 0.16, 0.18);
      this.playTone(1046, 1046, 0.35, 'sine', 0.18, 0.27);
    } else if (rarity === 'legendary') {
      // Gold reveal!
      this.playTone(587, 587, 0.15, 'triangle', 0.13, 0);
      this.playTone(880, 880, 0.28, 'sine', 0.15, 0.11);
    } else if (rarity === 'epic' || rarity === 'rare') {
      this.playTone(520, 740, 0.14, 'sine', 0.1);
    } else {
      this.playTone(380, 460, 0.08, 'sine', 0.06);
    }
  }

  playExtractTick(): void {
    this.playTone(780, 800, 0.06, 'sine', 0.07);
  }

  playCoverImpact(material: 'metal' | 'concrete' | 'wood'): void {
    if (material === 'metal') {
      this.playTone(1350 + Math.random() * 350, 720, 0.07, 'square', 0.06);
    } else if (material === 'wood') {
      this.playNoise(0.06, 1500, 0.11);
      this.playTone(190, 95, 0.05, 'triangle', 0.07);
    } else {
      this.playNoise(0.055, 1900, 0.1);
      this.playTone(140, 65, 0.045, 'sine', 0.06);
    }
  }

  playExplosion(): void {
    this.playNoise(0.45, 720, 0.42);
    this.playTone(110, 28, 0.38, 'sawtooth', 0.3);
  }
}

export const soundEngine = new SoundEngine();
