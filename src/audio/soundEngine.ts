import type { ItemRarity } from '@/data/types';

interface SoftShotPreset {
  dur: number;
  /** Lowpass noise sweep start -> end (kept <= ~1.5kHz so rapid fire never hurts ears) */
  f0: number;
  f1: number;
  /** Warm triangle body thump sweep start -> end */
  p0: number;
  p1: number;
  gain: number;
  /** Optional subtle pitch jitter range */
  jitter?: number;
}

const SOFT_SHOT_PRESETS: Record<string, SoftShotPreset> = {
  // Pistols
  weapon_pistol:   { dur: 0.085, f0: 950,  f1: 260, p0: 190, p1: 58, gain: 0.50, jitter: 0.04 },
  weapon_glock:    { dur: 0.078, f0: 1020, f1: 280, p0: 205, p1: 64, gain: 0.48, jitter: 0.04 },
  // Heavy pistols
  weapon_deagle:   { dur: 0.135, f0: 760,  f1: 185, p0: 150, p1: 44, gain: 0.62, jitter: 0.03 },
  weapon_revolver: { dur: 0.130, f0: 800,  f1: 195, p0: 158, p1: 46, gain: 0.60, jitter: 0.03 },
  // SMGs
  weapon_smg:      { dur: 0.060, f0: 1100, f1: 320, p0: 210, p1: 72, gain: 0.42, jitter: 0.05 },
  weapon_rhino:    { dur: 0.064, f0: 1050, f1: 300, p0: 200, p1: 68, gain: 0.44, jitter: 0.05 },
  weapon_vector:   { dur: 0.055, f0: 1160, f1: 340, p0: 222, p1: 76, gain: 0.38, jitter: 0.05 },
  // Assault rifles / LMG
  weapon_rifle:    { dur: 0.115, f0: 820,  f1: 210, p0: 165, p1: 50, gain: 0.54, jitter: 0.04 },
  weapon_m4a1:     { dur: 0.105, f0: 880,  f1: 230, p0: 175, p1: 54, gain: 0.52, jitter: 0.04 },
  weapon_ar:       { dur: 0.110, f0: 850,  f1: 220, p0: 170, p1: 52, gain: 0.52, jitter: 0.04 },
  weapon_rpk:      { dur: 0.120, f0: 760,  f1: 190, p0: 152, p1: 46, gain: 0.52, jitter: 0.04 },
  // Shotguns
  weapon_shotgun:  { dur: 0.190, f0: 520,  f1: 120, p0: 125, p1: 38, gain: 0.68, jitter: 0.03 },
  weapon_spas12:   { dur: 0.175, f0: 560,  f1: 135, p0: 132, p1: 40, gain: 0.64, jitter: 0.03 },
  // DMR / Sniper
  weapon_dmr:      { dur: 0.170, f0: 740,  f1: 175, p0: 150, p1: 45, gain: 0.60, jitter: 0.03 },
  weapon_sniper:   { dur: 0.220, f0: 680,  f1: 150, p0: 140, p1: 42, gain: 0.68, jitter: 0.02 },
  // Grenade launcher
  weapon_m79:      { dur: 0.260, f0: 440,  f1: 95,  p0: 112, p1: 30, gain: 0.72, jitter: 0.03 },
};

/**
 * Pure Web Audio API soft pixel-tactical sound synthesizer (no external audio files required).
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmUrl: string | null = null;
  private bgmTargetVol = 0.3;
  private bgmFadeTimer: number | null = null;
  private bgmUnlockBound = false;
  public muted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem('infinite_dungeon_muted_v1') === '1';
      } catch {}
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('infinite_dungeon_muted_v1', muted ? '1' : '0');
      } catch {}
    }
    if (this.bgmAudio) {
      if (muted) {
        this.clearBgmFade();
        this.bgmAudio.volume = 0;
        this.bgmAudio.pause();
      } else if (this.bgmUrl) {
        this.fadeBgmTo(this.bgmTargetVol, 400);
        this.bgmAudio.play().catch(() => this.bindBgmUnlock());
      }
    }
  }

  private clearBgmFade(): void {
    if (this.bgmFadeTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.bgmFadeTimer);
      this.bgmFadeTimer = null;
    }
  }

  private fadeBgmTo(target: number, durationMs = 600, pauseAtZero = false): void {
    const audio = this.bgmAudio;
    if (!audio || typeof window === 'undefined') return;
    this.clearBgmFade();
    const start = audio.volume;
    const steps = 16;
    const stepMs = Math.max(16, durationMs / steps);
    let i = 0;
    this.bgmFadeTimer = window.setInterval(() => {
      i++;
      const t = Math.min(1, i / steps);
      audio.volume = Math.max(0, Math.min(1, start + (target - start) * t));
      if (t >= 1) {
        this.clearBgmFade();
        if (pauseAtZero && audio.volume <= 0.001) {
          audio.pause();
        }
      }
    }, stepMs);
  }

  private bindBgmUnlock(): void {
    if (this.bgmUnlockBound || typeof window === 'undefined') return;
    this.bgmUnlockBound = true;
    const unlock = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      this.bgmUnlockBound = false;
      if (!this.muted && this.bgmAudio && this.bgmUrl && this.bgmAudio.paused) {
        this.bgmAudio.volume = 0;
        this.bgmAudio.play().then(() => this.fadeBgmTo(this.bgmTargetVol, 700)).catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  playBgm(url: string, targetVol = 0.3): void {
    if (typeof window === 'undefined') return;
    this.bgmTargetVol = targetVol;
    if (!this.bgmAudio || this.bgmUrl !== url) {
      if (this.bgmAudio) {
        this.clearBgmFade();
        this.bgmAudio.pause();
      }
      this.bgmAudio = new Audio(url);
      this.bgmAudio.loop = true;
      this.bgmAudio.preload = 'auto';
      this.bgmAudio.volume = 0;
      this.bgmUrl = url;
    }
    if (this.muted) return;
    if (!this.bgmAudio.paused) {
      this.fadeBgmTo(targetVol, 500);
      return;
    }
    this.bgmAudio.play().then(() => this.fadeBgmTo(targetVol, 800)).catch(() => this.bindBgmUnlock());
  }

  stopBgm(fadeMs = 600): void {
    this.bgmUrl = null;
    if (!this.bgmAudio || this.bgmAudio.paused) return;
    this.fadeBgmTo(0, fadeMs, true);
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
        compressor.knee.setValueAtTime(16, this.ctx.currentTime);
        compressor.ratio.setValueAtTime(5, this.ctx.currentTime);
        compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
        compressor.release.setValueAtTime(0.1, this.ctx.currentTime);

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);
        this.masterGain.connect(compressor);
        compressor.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOutputNode(ctx: AudioContext): AudioNode {
    return this.masterGain ?? ctx.destination;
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
    gain.connect(this.getOutputNode(ctx));
    src.start();
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainVal: number,
    delaySec = 0,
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
    gain.connect(this.getOutputNode(ctx));
    osc.start(start);
    osc.stop(start + durationSec);
  }

  playShot(weaponId: string): void {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const cfg = SOFT_SHOT_PRESETS[weaponId] ?? SOFT_SHOT_PRESETS.weapon_pistol;
    const now = ctx.currentTime;
    const jitter = 1 + (Math.random() * 2 - 1) * (cfg.jitter ?? 0.04);

    // Layer 1: Warm lowpass-swept noise burst (zero harsh highs)
    const nLen = Math.max(1, Math.floor(ctx.sampleRate * cfg.dur));
    const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
    const d = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / nLen, 2.2);
    }
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = nBuf;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(cfg.f0 * jitter, now);
    lp.frequency.exponentialRampToValueAtTime(Math.max(60, cfg.f1 * jitter), now + cfg.dur);

    const ng = ctx.createGain();
    const gVal = cfg.gain * (0.94 + Math.random() * 0.12);
    ng.gain.setValueAtTime(gVal, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + cfg.dur);

    nSrc.connect(lp);
    lp.connect(ng);
    ng.connect(this.getOutputNode(ctx));
    nSrc.start(now);

    // Layer 2: Soft triangle body thump
    const bodyDur = cfg.dur * 0.8;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(cfg.p0 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, cfg.p1 * jitter), now + bodyDur);

    const og = ctx.createGain();
    og.gain.setValueAtTime(gVal * 0.75, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + bodyDur);

    osc.connect(og);
    og.connect(this.getOutputNode(ctx));
    osc.start(now);
    osc.stop(now + bodyDur + 0.01);
  }

  playKnifeSlash(): void {
    this.playNoise(0.11, 2200, 0.14);
    this.playTone(420, 160, 0.08, 'sine', 0.07);
  }

  playHit(penetrated: boolean): void {
    if (penetrated) {
      this.playTone(170, 62, 0.085, 'triangle', 0.13);
    } else {
      // Soft metallic tap
      this.playTone(1120, 680, 0.065, 'triangle', 0.08);
    }
  }

  playReload(_weaponId?: string): void {
    this.playTone(280, 420, 0.055, 'triangle', 0.075);
    this.playTone(460, 600, 0.055, 'triangle', 0.075, 0.11);
  }

  playDryFire(): void {
    this.playNoise(0.022, 1800, 0.06);
    this.playTone(980, 420, 0.032, 'triangle', 0.07);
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
      this.playTone(523, 523, 0.18, 'triangle', 0.14, 0);
      this.playTone(659, 659, 0.18, 'triangle', 0.14, 0.09);
      this.playTone(784, 784, 0.22, 'triangle', 0.16, 0.18);
      this.playTone(1046, 1046, 0.35, 'sine', 0.18, 0.27);
    } else if (rarity === 'legendary') {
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
      this.playTone(980 + Math.random() * 220, 520, 0.06, 'triangle', 0.06);
    } else if (material === 'wood') {
      this.playNoise(0.055, 1100, 0.1);
      this.playTone(180, 90, 0.045, 'triangle', 0.065);
    } else {
      this.playNoise(0.05, 1200, 0.09);
      this.playTone(135, 60, 0.04, 'sine', 0.055);
    }
  }

  playExplosion(): void {
    this.playNoise(0.36, 540, 0.42);
    this.playTone(105, 28, 0.32, 'triangle', 0.3);
  }
}

export const soundEngine = new SoundEngine();
