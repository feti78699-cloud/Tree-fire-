import { WeaponId } from './types';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;
  private planeOsc: OscillatorNode | null = null;
  private planeGain: GainNode | null = null;

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.planeGain && this.ctx) {
      this.planeGain.gain.setTargetAtTime(m ? 0 : 0.045, this.ctx.currentTime, 0.08);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  public setPlaneHum(active: boolean): void {
    if (!this.ctx) return;
    if (active && !this.planeOsc) {
      const osc = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 68;
      osc2.type = 'triangle';
      osc2.frequency.value = 136;
      filter.type = 'lowpass';
      filter.frequency.value = 210;
      gain.gain.value = 0;
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc2.start();
      this.planeOsc = osc;
      this.planeGain = gain;
      gain.gain.setTargetAtTime(this.muted ? 0 : 0.045, this.ctx.currentTime, 0.25);
      osc.onended = () => {
        osc2.stop();
        osc2.disconnect();
      };
    } else if (!active && this.planeOsc && this.planeGain) {
      const g = this.planeGain;
      const o = this.planeOsc;
      g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      setTimeout(() => {
        try {
          o.stop();
          o.disconnect();
          g.disconnect();
        } catch {
          // ignore
        }
      }, 280);
      this.planeOsc = null;
      this.planeGain = null;
    }
  }

  public playGunshot(weaponId: WeaponId, volume = 1.0): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || volume <= 0.03) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(1, volume);

    // Filtered noise burst for crisp ballistic crack
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();

    if (weaponId === 'awm') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, t);
      filter.frequency.exponentialRampToValueAtTime(190, t + 0.36);
      filter.Q.value = 0.8;
      gain.gain.setValueAtTime(0.42 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.28);
      oscGain.gain.setValueAtTime(0.32 * vol, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      noise.start(t);
      noise.stop(t + 0.45);
      osc.start(t);
      osc.stop(t + 0.32);
    } else if (weaponId === 'm1014') {
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, t);
      filter.frequency.exponentialRampToValueAtTime(260, t + 0.24);
      gain.gain.setValueAtTime(0.38 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(135, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      oscGain.gain.setValueAtTime(0.28 * vol, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      noise.start(t);
      noise.stop(t + 0.28);
      osc.start(t);
      osc.stop(t + 0.2);
    } else if (weaponId === 'ak47') {
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, t);
      filter.frequency.exponentialRampToValueAtTime(320, t + 0.14);
      filter.Q.value = 0.7;
      gain.gain.setValueAtTime(0.28 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195, t);
      osc.frequency.exponentialRampToValueAtTime(52, t + 0.09);
      oscGain.gain.setValueAtTime(0.2 * vol, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
      noise.start(t);
      noise.stop(t + 0.18);
      osc.start(t);
      osc.stop(t + 0.12);
    } else if (weaponId === 'mp40') {
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(950, t);
      gain.gain.setValueAtTime(0.18 * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.type = 'square';
      osc.frequency.setValueAtTime(280, t);
      osc.frequency.exponentialRampToValueAtTime(90, t + 0.045);
      oscGain.gain.setValueAtTime(0.08 * vol, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      noise.start(t);
      noise.stop(t + 0.08);
      osc.start(t);
      osc.stop(t + 0.06);
    } else {
      // M4A1 / Pistol
      const isPistol = weaponId === 'pistol';
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isPistol ? 2200 : 1850, t);
      filter.frequency.exponentialRampToValueAtTime(420, t + 0.1);
      filter.Q.value = 0.85;
      gain.gain.setValueAtTime((isPistol ? 0.19 : 0.24) * vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (isPistol ? 0.09 : 0.12));
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(isPistol ? 260 : 220, t);
      osc.frequency.exponentialRampToValueAtTime(64, t + 0.07);
      oscGain.gain.setValueAtTime(0.14 * vol, t);
      oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      noise.start(t);
      noise.stop(t + 0.14);
      osc.start(t);
      osc.stop(t + 0.09);
    }

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
  }

  public playHit(headshot: boolean): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    if (headshot) {
      // Signature metallic headshot ding
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1480, t);
      osc.frequency.exponentialRampToValueAtTime(2220, t + 0.045);
      gain.gain.setValueAtTime(0.24, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);

      const ping = this.ctx.createOscillator();
      const pingGain = this.ctx.createGain();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(2960, t);
      pingGain.gain.setValueAtTime(0.13, t);
      pingGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      ping.connect(pingGain);
      pingGain.connect(this.ctx.destination);
      ping.start(t);
      ping.stop(t + 0.24);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.055);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    }
  }

  public playKill(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, t + i * 0.045);
      gain.gain.linearRampToValueAtTime(0.16, t + i * 0.045 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.045 + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t + i * 0.045);
      osc.stop(t + i * 0.045 + 0.3);
    });
  }

  public playGlooDeploy(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(85, t + 0.22);
    gain.gain.setValueAtTime(0.28, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.26);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2400;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.18);
  }

  public playExplosion(volume = 1.0): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || volume <= 0.04) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(920, t);
    f.frequency.exponentialRampToValueAtTime(65, t + 0.72);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.5 * Math.min(1, volume), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.78);
    n.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.8);

    const o = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(24, t + 0.45);
    og.gain.setValueAtTime(0.45 * Math.min(1, volume), t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    o.connect(og);
    og.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.5);
  }

  public playPickup(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(620, t);
    o.frequency.exponentialRampToValueAtTime(980, t + 0.08);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.12);
  }

  public playReload(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    [0, 0.18].forEach((offset, idx) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(idx === 0 ? 480 : 760, t + offset);
      o.frequency.exponentialRampToValueAtTime(idx === 0 ? 220 : 380, t + offset + 0.05);
      g.gain.setValueAtTime(0.055, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.06);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t + offset);
      o.stop(t + offset + 0.07);
    });
  }

  public playHealDone(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    [440, 554.37, 659.25].forEach((freq, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.001, t + i * 0.06);
      g.gain.linearRampToValueAtTime(0.12, t + i * 0.06 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.06 + 0.3);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start(t + i * 0.06);
      o.stop(t + i * 0.06 + 0.32);
    });
  }

  public playFootstep(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 340 + Math.random() * 140;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.045, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(f);
    f.connect(g);
    g.connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.06);
  }

  public playBooyah(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, i) => {
      if (!this.ctx) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = i < 3 ? 'sawtooth' : 'triangle';
      o.frequency.value = freq;
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 2400;
      const start = t + i * 0.08;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.08, start + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, start + 1.15);
      o.connect(f);
      f.connect(g);
      g.connect(this.ctx.destination);
      o.start(start);
      o.stop(start + 1.2);
    });
  }

  public playHurt(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    o.connect(g);
    g.connect(this.ctx.destination);
    o.start(t);
    o.stop(t + 0.16);
  }
}
