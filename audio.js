(function (global) {
  'use strict';

  const PENTATONIC = [130.81, 146.83, 164.81, 196.0, 220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
  const CYBER_SCALE = [110.0, 130.81, 146.83, 164.81, 196.0, 246.94, 293.66, 329.63, 392.0, 493.88];
  const RADAR_SCALE = [220.0, 277.18, 329.63, 440.0, 554.37, 659.25];

  class WaveAudio {
    constructor() {
      this.ctx = null;
      this.enabled = false;
      this.volume = 0.4;
      this.mode = 'pentatonic';
      this.masterGain = null;
      this.filter = null;
      this.panner = null;
      this.osc1 = null;
      this.osc2 = null;
      this.oscSub = null;
      this.droneGain = null;
      this.lastRadarPing = 0;
    }

    _ensureContext() {
      if (this.ctx) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.masterGain = master;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 600;
      filter.Q.value = 3.2;

      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.0;

      droneGain.connect(filter);
      if (panner) {
        filter.connect(panner);
        panner.connect(master);
      } else {
        filter.connect(master);
      }

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const oscSub = ctx.createOscillator();

      osc1.type = 'sine';
      osc2.type = 'triangle';
      oscSub.type = 'sine';

      osc1.frequency.value = 196;
      osc2.frequency.value = 196 * 1.005;
      oscSub.frequency.value = 98;

      const g1 = ctx.createGain();
      const g2 = ctx.createGain();
      const gSub = ctx.createGain();
      g1.gain.value = 0.45;
      g2.gain.value = 0.25;
      gSub.gain.value = 0.22;

      osc1.connect(g1);
      osc2.connect(g2);
      oscSub.connect(gSub);
      g1.connect(droneGain);
      g2.connect(droneGain);
      gSub.connect(droneGain);

      osc1.start();
      osc2.start();
      oscSub.start();

      this.filter = filter;
      this.panner = panner;
      this.droneGain = droneGain;
      this.osc1 = osc1;
      this.osc2 = osc2;
      this.oscSub = oscSub;
      this._applyTimbre();
    }

    _applyTimbre() {
      if (!this.osc1) return;
      if (this.mode === 'pentatonic') {
        this.osc1.type = 'sine';
        this.osc2.type = 'triangle';
        this.oscSub.type = 'sine';
        this.filter.Q.value = 2.0;
      } else if (this.mode === 'cyber') {
        this.osc1.type = 'sawtooth';
        this.osc2.type = 'triangle';
        this.oscSub.type = 'sine';
        this.filter.Q.value = 5.5;
      } else {
        this.osc1.type = 'sine';
        this.osc2.type = 'sine';
        this.oscSub.type = 'triangle';
        this.filter.Q.value = 4.0;
      }
    }

    enable() {
      this._ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.enabled = true;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.volume * 0.55, now, 0.08);
      return true;
    }

    disable() {
      this.enabled = false;
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0, now, 0.08);
    }

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v) || 0));
      if (this.enabled && this.ctx && this.masterGain) {
        this.masterGain.gain.setTargetAtTime(this.volume * 0.55, this.ctx.currentTime, 0.06);
      }
    }

    setMode(mode) {
      this.mode = mode || 'pentatonic';
      this._applyTimbre();
    }

    _pickScale() {
      if (this.mode === 'cyber') return CYBER_SCALE;
      if (this.mode === 'radar') return RADAR_SCALE;
      return PENTATONIC;
    }

    updateFromProbes(probeValues, energyValues, panValues, baseFreqRatio = 0.5) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const val = probeValues.length ? probeValues[0] : 0;
      const energy = energyValues.length ? energyValues[0] : 0;
      const pan = panValues.length ? Math.max(-1, Math.min(1, panValues[0])) : 0;

      const energyNorm = Math.min(1, Math.sqrt(Math.max(0, energy)) * 1.15);
      const scale = this._pickScale();
      const idxFloat = Math.max(0, Math.min(scale.length - 1, Math.round(baseFreqRatio * (scale.length - 1) + energyNorm * 2.2)));
      const targetFreq = scale[Math.min(scale.length - 1, Math.max(0, idxFloat))];

      if (this.mode === 'radar') {
        // Subtle ambient bed + periodic sonar-like ping scaled by probe energy
        this.droneGain.gain.setTargetAtTime(0.05 + energyNorm * 0.16, now, 0.12);
        this.osc1.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.15);
        this.osc2.frequency.setTargetAtTime(targetFreq * 1.003, now, 0.15);
        this.oscSub.frequency.setTargetAtTime(targetFreq * 0.25, now, 0.15);
        this.filter.frequency.setTargetAtTime(320 + energyNorm * 1400, now, 0.08);
        const nowMs = performance.now();
        if (energyNorm > 0.18 && nowMs - this.lastRadarPing > 420 - energyNorm * 220) {
          this.lastRadarPing = nowMs;
          this.triggerPulsePing(0.5 + pan * 0.45, 0.5 - energyNorm * 0.35, 0.22);
        }
      } else {
        const mod = 1 + Math.max(-0.08, Math.min(0.08, val * 0.035));
        this.osc1.frequency.setTargetAtTime(targetFreq * mod, now, 0.09);
        const detuneRatio = this.mode === 'cyber' ? 1.008 : 1.003;
        this.osc2.frequency.setTargetAtTime(targetFreq * detuneRatio * (1 + Math.sin(now * 0.7) * 0.002), now, 0.12);
        this.oscSub.frequency.setTargetAtTime(targetFreq * 0.5, now, 0.12);

        const cutoff =
          this.mode === 'cyber'
            ? 240 + energyNorm * 2400 + Math.abs(val) * 320
            : 280 + energyNorm * 1500 + Math.abs(val) * 180;
        this.filter.frequency.setTargetAtTime(Math.max(120, Math.min(4800, cutoff)), now, 0.06);

        const level = Math.min(0.75, 0.04 + energyNorm * 0.58);
        this.droneGain.gain.setTargetAtTime(level, now, 0.08);
      }

      if (this.panner) {
        this.panner.pan.setTargetAtTime(pan * 0.75, now, 0.08);
      }
    }

    triggerPulsePing(xNorm = 0.5, yNorm = 0.5, gainScale = 0.45) {
      if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const scale = this._pickScale();
      const idx = Math.max(0, Math.min(scale.length - 1, Math.floor((1 - Math.max(0, Math.min(1, yNorm))) * scale.length)));
      const freq = scale[idx] * (this.mode === 'radar' ? 1.5 : 2.0);

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = this.mode === 'cyber' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.992, now + 0.42);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.26 * gainScale, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-0.9, Math.min(0.9, (xNorm - 0.5) * 1.6));
        osc.connect(gain);
        gain.connect(panner);
        panner.connect(this.masterGain);
      } else {
        osc.connect(gain);
        gain.connect(this.masterGain);
      }

      osc.start(now);
      osc.stop(now + 0.52);
    }
  }

  if (typeof global !== 'undefined') {
    global.WaveAudio = WaveAudio;
  }
})(typeof window !== 'undefined' ? window : globalThis);
