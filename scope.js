(function (global) {
  'use strict';

  const PROBE_COLORS_LIGHT = ['#059669', '#0284c7', '#d97706', '#db2777', '#7c3aed', '#0f766e'];
  const PROBE_COLORS_DARK = ['#38f2a8', '#38bdf8', '#fbbf24', '#ff4799', '#a78bfa', '#2dd4bf'];

  // Cached tables for Radix-2 Cooley-Tukey FFT (power-of-2 sizes: 64, 128, 256, ...)
  const fftCache = new Map();

  function getFftTables(N) {
    let tbl = fftCache.get(N);
    if (tbl) return tbl;

    const bits = Math.round(Math.log2(N));
    const rev = new Uint16Array(N);
    for (let i = 0; i < N; i++) {
      let x = i;
      let r = 0;
      for (let b = 0; b < bits; b++) {
        r = (r << 1) | (x & 1);
        x >>= 1;
      }
      rev[i] = r;
    }

    const hann = new Float32Array(N);
    const twoPiOverN = (2 * Math.PI) / N;
    for (let i = 0; i < N; i++) {
      hann[i] = 0.5 * (1 - Math.cos(twoPiOverN * i));
    }

    const cosT = new Float32Array(N >> 1);
    const sinT = new Float32Array(N >> 1);
    for (let i = 0; i < (N >> 1); i++) {
      const ang = -twoPiOverN * i;
      cosT[i] = Math.cos(ang);
      sinT[i] = Math.sin(ang);
    }

    tbl = {
      rev,
      hann,
      cosT,
      sinT,
      re: new Float32Array(N),
      im: new Float32Array(N)
    };
    fftCache.set(N, tbl);
    return tbl;
  }

  function radix2FFT(N, tbl) {
    const { re, im, cosT, sinT } = tbl;
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1;
      const step = N / size;
      for (let start = 0; start < N; start += size) {
        let tw = 0;
        for (let k = 0; k < half; k++) {
          const i0 = start + k;
          const i1 = i0 + half;
          const wr = cosT[tw];
          const wi = sinT[tw];
          const tr = wr * re[i1] - wi * im[i1];
          const ti = wr * im[i1] + wi * re[i1];
          re[i1] = re[i0] - tr;
          im[i1] = im[i0] - ti;
          re[i0] += tr;
          im[i0] += ti;
          tw += step;
        }
      }
    }
  }

  function analyzeSignal(samples, substepsPerSample, c0Sq) {
    const rawN = samples.length;
    // Round down to power of 2 (min 16)
    let N = 16;
    while ((N << 1) <= rawN) N <<= 1;
    const offset = rawN - N;

    let min = Infinity;
    let max = -Infinity;
    let sumSq = 0;
    for (let i = 0; i < rawN; i++) {
      const v = samples[i];
      if (v < min) min = v;
      if (v > max) max = v;
      sumSq += v * v;
    }
    const inst = rawN > 0 ? samples[rawN - 1] : 0;
    const vpp = rawN > 0 ? max - min : 0;
    const peak = Math.max(Math.abs(min), Math.abs(max));
    const rms = Math.sqrt(sumSq / Math.max(1, rawN));

    const tbl = getFftTables(N);
    const { rev, hann, re, im } = tbl;
    for (let i = 0; i < N; i++) {
      re[rev[i]] = samples[offset + i] * hann[i];
      im[rev[i]] = 0;
    }
    radix2FFT(N, tbl);

    const bins = N >> 1;
    const mag = new Float32Array(bins + 1);
    const norm = 2.0 / (N * 0.5); // compensate Hann coherent gain (0.5)
    let kPeak = 1;
    let maxMag = 0;
    for (let k = 1; k <= bins; k++) {
      const m = Math.hypot(re[k], im[k]) * norm;
      mag[k] = m;
      if (m > maxMag) {
        maxMag = m;
        kPeak = k;
      }
    }

    let omegaMeas = null;
    let lambdaMeas = null;
    if (peak > 0.015 && maxMag > 0.005) {
      let kExact = kPeak;
      if (kPeak > 1 && kPeak < bins) {
        const m0 = mag[kPeak - 1];
        const m1 = mag[kPeak];
        const m2 = mag[kPeak + 1];
        const denom = m0 - 2 * m1 + m2;
        if (Math.abs(denom) > 1e-8) {
          kExact = kPeak + 0.5 * ((m0 - m2) / denom);
        }
      }
      const stepDt = Math.max(1, substepsPerSample);
      omegaMeas = (2 * Math.PI * kExact) / (N * stepDt);
      if (omegaMeas > 1e-4) {
        lambdaMeas = (2 * Math.PI * Math.sqrt(c0Sq)) / omegaMeas;
      }
    }

    return { inst, min, max, vpp, peak, rms, mag, bins, kPeak, maxMag, omegaMeas, lambdaMeas, fftN: N };
  }

  function makeChannel() {
    return { history: new Float32Array(256), head: 0, value: 0, energy: 0 };
  }

  function ensureChannelCount(arr, count) {
    while (arr.length < count) arr.push(makeChannel());
  }

  function clearChannelList(arr) {
    for (let i = 0; i < arr.length; i++) {
      arr[i].history.fill(0);
      arr[i].head = 0;
      arr[i].value = 0;
      arr[i].energy = 0;
    }
  }

  function getOrderedSamples(buf, head, count) {
    const N = Math.min(buf.length, Math.max(16, count | 0));
    const out = new Float32Array(N);
    const start = (head - N + buf.length * 2) % buf.length;
    for (let i = 0; i < N; i++) {
      out[i] = buf[(start + i) % buf.length];
    }
    return out;
  }

  class WaveScope {
    constructor(deps) {
      this.deps = deps;
      this.channels2d = [makeChannel()];
      this.channels3d = [makeChannel()];
      this.substeps3d = 2;

      this.open = false;
      this.view = 'both';
      this.windowLen = 256;
      this.autoScale = true;
      this.fixedScale = 1.5;
      this.hold = false;
      this.frozenChannels = null;
      this.activeIdx2d = 0;
      this.activeIdx3d = 0;
      this.hidden2d = new Set();
      this.hidden3d = new Set();
      this.hoverNormX = null;
      this.hoverNormY = null;

      this._bindDOM();
    }

    _bindDOM() {
      const el = (id) => document.getElementById(id);
      this.elScope2d = el('scopeCanvas');
      this.ctxScope2d = this.elScope2d ? this.elScope2d.getContext('2d') : null;
      this.elScope3d = el('scopeCanvas3d');
      this.ctxScope3d = this.elScope3d ? this.elScope3d.getContext('2d') : null;
      this.elReadout2d = el('probeReadout');
      this.elReadout3d = el('probeReadout3d');

      this.elModal = el('scopeModal');
      this.elHeader = el('scopeModalHeader');
      this.elModeTag = el('scopeModeTag');
      this.elCoordBadge = el('scopeCoordBadge');
      this.elChannelBar = el('scopeChannelBar');
      this.elBtnOpen = el('btnOpenScope');
      this.elBtnOpen2d = el('btnOpenScope2d');
      this.elBtnOpen3d = el('btnOpenScope3d');
      this.elBtnClose = el('btnCloseScope');
      this.elSelectWin = el('selectScopeWindow');
      this.elBtnAuto = el('btnScopeAutoScale');
      this.elBtnZoomIn = el('btnScopeZoomIn');
      this.elBtnZoomOut = el('btnScopeZoomOut');
      this.elBtnHold = el('btnScopeHold');
      this.elBtnClear = el('btnScopeClear');
      this.elAmp = el('smAmp');
      this.elPeak = el('smPeak');
      this.elRms = el('smRms');
      this.elFreqMeas = el('smFreqMeas');
      this.elFreqSrc = el('smFreqSrc');
      this.elEnergy = el('smEnergy');
      this.elMainCanvas = el('scopeMainCanvas');
      this.ctxMain = this.elMainCanvas ? this.elMainCanvas.getContext('2d') : null;
      this.elCursorTip = el('scopeCursorTip');

      if (this.elBtnOpen) this.elBtnOpen.addEventListener('click', () => this.setOpen(!this.open));
      if (this.elBtnOpen2d) this.elBtnOpen2d.addEventListener('click', () => this.setOpen(true));
      if (this.elBtnOpen3d) this.elBtnOpen3d.addEventListener('click', () => this.setOpen(true));
      if (this.elScope2d) this.elScope2d.addEventListener('click', () => this.setOpen(true));
      if (this.elScope3d) this.elScope3d.addEventListener('click', () => this.setOpen(true));
      if (this.elBtnClose) this.elBtnClose.addEventListener('click', () => this.setOpen(false));

      document.querySelectorAll('.scope-view-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.view = btn.dataset.scopeView || 'both';
          document.querySelectorAll('.scope-view-btn').forEach((b) => b.classList.toggle('active', b === btn));
          this.renderInteractive();
        });
      });

      if (this.elSelectWin) {
        this.elSelectWin.addEventListener('change', () => {
          this.windowLen = Number(this.elSelectWin.value) || 256;
          if (this.hold) this._captureFrozen();
          this.renderInteractive();
        });
      }

      if (this.elBtnAuto) {
        this.elBtnAuto.addEventListener('click', () => {
          this.autoScale = !this.autoScale;
          this.elBtnAuto.classList.toggle('active', this.autoScale);
          this.elBtnAuto.textContent = this.autoScale ? '自动量程' : `固定 ±${this.fixedScale.toFixed(1)}`;
          this.renderInteractive();
        });
      }

      if (this.elBtnZoomIn) this.elBtnZoomIn.addEventListener('click', () => this._adjustScale(0.82));
      if (this.elBtnZoomOut) this.elBtnZoomOut.addEventListener('click', () => this._adjustScale(1.22));

      if (this.elBtnHold) {
        this.elBtnHold.addEventListener('click', () => {
          this.hold = !this.hold;
          this.elBtnHold.classList.toggle('active', this.hold);
          this.elBtnHold.textContent = this.hold ? '已冻结' : '冻结';
          if (this.hold) this._captureFrozen();
          else this.frozenChannels = null;
          this.renderInteractive();
        });
      }

      if (this.elBtnClear) {
        this.elBtnClear.addEventListener('click', () => {
          if (this.deps.getMode() === '3d') this.clear3d();
          else this.clear2d();
          if (this.frozenChannels) this.frozenChannels.forEach((fc) => fc.samples.fill(0));
          this.renderInteractive();
          if (this.deps.showToast) this.deps.showToast('已清空示波器波形缓存');
        });
      }

      if (this.elMainCanvas) {
        const updateHoverFromPointer = (e) => {
          const rect = this.elMainCanvas.getBoundingClientRect();
          this.hoverNormX = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          this.hoverNormY = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
          this.renderInteractive();
        };
        this._scrubbing = false;
        this.elMainCanvas.addEventListener('pointerdown', (e) => {
          this._scrubbing = true;
          if (this.elMainCanvas.setPointerCapture) this.elMainCanvas.setPointerCapture(e.pointerId);
          updateHoverFromPointer(e);
        });
        this.elMainCanvas.addEventListener('pointermove', (e) => {
          if (e.pointerType === 'touch' && !this._scrubbing) return;
          updateHoverFromPointer(e);
        });
        const stopScrub = (e) => {
          this._scrubbing = false;
          if (e.pointerId !== undefined && this.elMainCanvas.hasPointerCapture && this.elMainCanvas.hasPointerCapture(e.pointerId)) {
            this.elMainCanvas.releasePointerCapture(e.pointerId);
          }
        };
        this.elMainCanvas.addEventListener('pointerup', stopScrub);
        this.elMainCanvas.addEventListener('pointercancel', stopScrub);
        this.elMainCanvas.addEventListener('pointerleave', (e) => {
          if (e.pointerType === 'touch') return;
          this.hoverNormX = null;
          this.hoverNormY = null;
          this.renderInteractive();
        });
        this.elMainCanvas.addEventListener('wheel', (e) => {
          e.preventDefault();
          this._adjustScale(e.deltaY > 0 ? 1.15 : 0.87);
        }, { passive: false });
      }

      if (this.elHeader && this.elModal) {
        let dragging = false;
        let sx = 0, sy = 0, ox = 0, oy = 0;
        this.elHeader.addEventListener('pointerdown', (e) => {
          if (window.innerWidth <= 720) return;
          if (e.target && e.target.closest('button')) return;
          dragging = true;
          const rect = this.elModal.getBoundingClientRect();
          this.elModal.style.bottom = 'auto';
          this.elModal.style.left = rect.left + 'px';
          this.elModal.style.top = rect.top + 'px';
          sx = e.clientX; sy = e.clientY;
          ox = rect.left; oy = rect.top;
          this.elHeader.setPointerCapture(e.pointerId);
        });
        this.elHeader.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          const nx = Math.max(6, Math.min(window.innerWidth - 120, ox + (e.clientX - sx)));
          const ny = Math.max(6, Math.min(window.innerHeight - 80, oy + (e.clientY - sy)));
          this.elModal.style.left = nx + 'px';
          this.elModal.style.top = ny + 'px';
        });
        const stopDrag = (e) => {
          dragging = false;
          if (e.pointerId !== undefined && this.elHeader.hasPointerCapture(e.pointerId)) {
            this.elHeader.releasePointerCapture(e.pointerId);
          }
        };
        this.elHeader.addEventListener('pointerup', stopDrag);
        this.elHeader.addEventListener('pointercancel', stopDrag);
      }
    }

    _adjustScale(factor) {
      if (this.autoScale) {
        this.autoScale = false;
        if (this.elBtnAuto) this.elBtnAuto.classList.remove('active');
      }
      this.fixedScale = Math.max(0.15, Math.min(8.0, this.fixedScale * factor));
      if (this.elBtnAuto) this.elBtnAuto.textContent = `固定 ±${this.fixedScale.toFixed(2)}`;
      this.renderInteractive();
    }

    _captureFrozen() {
      const is3d = this.deps.getMode() === '3d';
      const srcArr = is3d ? this.channels3d : this.channels2d;
      const probes = is3d ? this.deps.getProbes3d() : this.deps.getProbes2d();
      ensureChannelCount(srcArr, probes.length);
      this.frozenChannels = Array.from({ length: probes.length }, (_, i) => ({
        samples: getOrderedSamples(srcArr[i].history, srcArr[i].head, this.windowLen),
        energy: is3d ? srcArr[i].energy : (probes[i] ? probes[i].energy : 0)
      }));
    }

    setOpen(open) {
      this.open = Boolean(open);
      if (!this.elModal) return;
      this.elModal.hidden = !this.open;
      if (this.elBtnOpen) this.elBtnOpen.classList.toggle('active', this.open);
      if (this.open) this.renderInteractive();
    }

    clear2d() {
      clearChannelList(this.channels2d);
      if (this.elReadout2d) {
        this.elReadout2d.textContent = this.deps.getProbes2d().length > 0 ? 'P1 E=0.00 | A=0.00' : '无探针';
      }
    }

    clear3d() {
      clearChannelList(this.channels3d);
      if (this.elReadout3d) {
        this.elReadout3d.textContent = this.deps.getProbes3d().length > 0 ? 'P1 E=0.00 | A=0.00' : '无探针';
      }
    }

    removeChannel2d(idx) {
      this.channels2d.splice(idx, 1);
      const len = this.deps.getProbes2d().length;
      if (this.activeIdx2d >= len) this.activeIdx2d = Math.max(0, len - 1);
    }

    removeChannel3d(idx) {
      this.channels3d.splice(idx, 1);
      const len = this.deps.getProbes3d().length;
      if (this.activeIdx3d >= len) this.activeIdx3d = Math.max(0, len - 1);
    }

    pushSamples2d(probes) {
      ensureChannelCount(this.channels2d, probes.length);
      for (let i = 0; i < probes.length; i++) {
        const ch = this.channels2d[i];
        ch.history[ch.head] = probes[i].value;
        ch.head = (ch.head + 1) % ch.history.length;
        ch.value = probes[i].value;
        ch.energy = probes[i].energy;
      }
      if (this.elReadout2d) {
        this.elReadout2d.textContent = probes.length > 0
          ? `P1 E=${probes[0].energy.toFixed(2)} | A=${probes[0].value.toFixed(2)}`
          : '无探针';
      }
    }

    pushSamples3d(probes, substeps) {
      this.substeps3d = Math.max(1, substeps || 1);
      ensureChannelCount(this.channels3d, probes.length);
      for (let i = 0; i < probes.length; i++) {
        const ch = this.channels3d[i];
        ch.history[ch.head] = probes[i].value;
        ch.head = (ch.head + 1) % ch.history.length;
        ch.value = probes[i].value;
        ch.energy = probes[i].energy;
      }
      if (this.elReadout3d) {
        this.elReadout3d.textContent = probes.length > 0
          ? `P1 E=${probes[0].energy.toFixed(2)} | A=${probes[0].value.toFixed(2)}`
          : '无探针';
      }
    }

    _renderMini(c, el, channels, count) {
      if (!c || !el) return;
      const isLight = this.deps.isLightBg();
      const sw = el.width;
      const sh = el.height;
      c.fillStyle = isLight ? '#f1f5f9' : '#040914';
      c.fillRect(0, 0, sw, sh);
      c.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(110, 175, 255, 0.16)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(0, sh * 0.5); c.lineTo(sw, sh * 0.5); c.stroke();

      const palette = isLight ? PROBE_COLORS_LIGHT : PROBE_COLORS_DARK;
      const n = Math.min(channels.length, count);
      for (let ch = 0; ch < n; ch++) {
        const item = channels[ch];
        const buf = item.history;
        const len = buf.length;
        c.strokeStyle = palette[ch % palette.length];
        c.lineWidth = ch === 0 ? 1.8 : 1.3;
        c.globalAlpha = ch === 0 ? 1.0 : 0.85;
        c.beginPath();
        for (let i = 0; i < len; i++) {
          const idx = (item.head + i) % len;
          const x = (i / (len - 1)) * sw;
          const y = sh * 0.5 - Math.max(-1, Math.min(1, buf[idx] * 0.65)) * (sh * 0.42);
          if (i === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.stroke();
      }
      c.globalAlpha = 1.0;
    }

    renderMini2d() {
      this._renderMini(this.ctxScope2d, this.elScope2d, this.channels2d, this.deps.getProbes2d().length);
    }

    renderMini3d() {
      this._renderMini(this.ctxScope3d, this.elScope3d, this.channels3d, this.deps.getProbes3d().length);
    }

    _getActiveData() {
      const is3d = this.deps.getMode() === '3d';
      const isLight = this.deps.isLightBg();
      const palette = isLight ? PROBE_COLORS_LIGHT : PROBE_COLORS_DARK;
      if (is3d) {
        const probes = this.deps.getProbes3d();
        ensureChannelCount(this.channels3d, probes.length);
        if (this.activeIdx3d >= probes.length) this.activeIdx3d = Math.max(0, probes.length - 1);
        const channels = probes.map((p, idx) => {
          const frozen = this.hold && this.frozenChannels && this.frozenChannels[idx];
          return {
            idx,
            label: p.label || ('P' + (idx + 1)),
            coord: `(${p.x},${p.y},${p.z})`,
            color: palette[idx % palette.length],
            hidden: this.hidden3d.has(idx),
            samples: frozen ? frozen.samples : getOrderedSamples(this.channels3d[idx].history, this.channels3d[idx].head, this.windowLen),
            energy: frozen ? frozen.energy : this.channels3d[idx].energy
          };
        });
        return {
          is3d: true,
          label: `3D 多探针 (${probes.length})`,
          activeIdx: this.activeIdx3d,
          channels,
          omegaSrc: this.deps.getFreq3d(),
          substeps: this.substeps3d,
          c0Sq: 0.28
        };
      }
      const probes = this.deps.getProbes2d();
      ensureChannelCount(this.channels2d, probes.length);
      if (this.activeIdx2d >= probes.length) this.activeIdx2d = Math.max(0, probes.length - 1);
      const channels = probes.map((p, idx) => {
        const frozen = this.hold && this.frozenChannels && this.frozenChannels[idx];
        return {
          idx,
          label: p.label || ('P' + (idx + 1)),
          coord: `(${Math.round(p.x)},${Math.round(p.y)})`,
          color: palette[idx % palette.length],
          hidden: this.hidden2d.has(idx),
          samples: frozen ? frozen.samples : getOrderedSamples(this.channels2d[idx].history, this.channels2d[idx].head, this.windowLen),
          energy: frozen ? frozen.energy : p.energy
        };
      });
      return {
        is3d: false,
        label: `2D 多探针 (${probes.length})`,
        activeIdx: this.activeIdx2d,
        channels,
        omegaSrc: this.deps.getFreq2d(),
        substeps: 2,
        c0Sq: this.deps.getC0Sq2d()
      };
    }

    _renderChannelBar(d) {
      if (!this.elChannelBar) return;
      const hiddenSet = d.is3d ? this.hidden3d : this.hidden2d;
      const sig = d.channels.map((ch) => `${ch.idx}:${ch.label}:${ch.hidden ? 1 : 0}:${ch.idx === d.activeIdx ? 1 : 0}:${ch.color}`).join('|');
      if (this.elChannelBar.dataset.sig === sig) return;
      this.elChannelBar.dataset.sig = sig;
      this.elChannelBar.innerHTML = '';
      d.channels.forEach((ch) => {
        const pill = document.createElement('button');
        pill.className = 'channel-pill' + (ch.idx === d.activeIdx ? ' active' : '') + (ch.hidden ? ' muted' : '');
        pill.title = '单击切换主测通道；再次点击或 Shift+单击显隐通道';
        const dot = document.createElement('span');
        dot.className = 'probe-dot';
        dot.style.background = ch.color;
        const txt = document.createElement('span');
        txt.textContent = `${ch.label} ${ch.coord}`;
        pill.appendChild(dot);
        pill.appendChild(txt);
        pill.addEventListener('click', (e) => {
          const isCurrentActive = (d.is3d ? this.activeIdx3d : this.activeIdx2d) === ch.idx;
          if (e.shiftKey || isCurrentActive) {
            if (hiddenSet.has(ch.idx)) hiddenSet.delete(ch.idx);
            else hiddenSet.add(ch.idx);
          } else {
            if (d.is3d) this.activeIdx3d = ch.idx;
            else this.activeIdx2d = ch.idx;
            hiddenSet.delete(ch.idx);
          }
          this.elChannelBar.dataset.sig = '';
          this.renderInteractive();
        });
        this.elChannelBar.appendChild(pill);
      });
    }

    renderInteractive() {
      if (!this.open || !this.ctxMain || !this.elMainCanvas) return;
      const d = this._getActiveData();
      this._renderChannelBar(d);
      const activeCh = d.channels[d.activeIdx] || d.channels[0] || {
        label: '--',
        coord: '--',
        samples: new Float32Array(this.windowLen),
        energy: 0,
        color: '#38f2a8'
      };
      const analyses = d.channels.map((ch) => analyzeSignal(ch.samples, d.substeps, d.c0Sq));
      const activeInfo = analyses[d.activeIdx] || analyzeSignal(activeCh.samples, d.substeps, d.c0Sq);
      const isLight = this.deps.isLightBg();

      if (this.elModeTag) this.elModeTag.textContent = d.label + (this.hold ? ' · 冻结' : '');
      if (this.elCoordBadge) this.elCoordBadge.textContent = `${activeCh.label} ${activeCh.coord}`;
      if (this.elAmp) this.elAmp.textContent = activeInfo.inst.toFixed(3);
      if (this.elPeak) this.elPeak.textContent = `${activeInfo.peak.toFixed(2)} / ${activeInfo.vpp.toFixed(2)}`;
      if (this.elRms) this.elRms.textContent = activeInfo.rms.toFixed(3);
      if (this.elFreqMeas) {
        this.elFreqMeas.textContent = activeInfo.omegaMeas !== null
          ? `${activeInfo.omegaMeas.toFixed(3)} (λ≈${activeInfo.lambdaMeas.toFixed(1)})`
          : '--';
      }
      if (this.elFreqSrc) this.elFreqSrc.textContent = d.omegaSrc.toFixed(3);
      if (this.elEnergy) this.elEnergy.textContent = activeCh.energy.toFixed(3);

      const w = this.elMainCanvas.width;
      const h = this.elMainCanvas.height;
      const c = this.ctxMain;
      c.fillStyle = isLight ? '#f8fafc' : '#040914';
      c.fillRect(0, 0, w, h);

      const gridCol = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(120, 175, 255, 0.14)';
      const zeroCol = isLight ? 'rgba(15, 23, 42, 0.25)' : 'rgba(120, 175, 255, 0.28)';
      const textCol = isLight ? '#334155' : '#9ab2d4';
      const peakCol = isLight ? '#d81b60' : '#ff2e93';

      const visibleList = d.channels.map((ch, i) => ({ ch, info: analyses[i] })).filter((x) => !x.ch.hidden);
      let maxPeakAll = 0.25;
      let maxMagAll = 0.05;
      for (const item of visibleList) {
        if (item.info.peak > maxPeakAll) maxPeakAll = item.info.peak;
        if (item.info.maxMag > maxMagAll) maxMagAll = item.info.maxMag;
      }

      const drawTime = (x0, y0, pw, ph) => {
        const yScale = this.autoScale ? Math.max(0.25, maxPeakAll * 1.18) : this.fixedScale;
        c.save();
        c.strokeStyle = gridCol;
        c.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
          const gy = y0 + (ph * i) / 4;
          c.beginPath(); c.moveTo(x0, gy); c.lineTo(x0 + pw, gy); c.stroke();
        }
        for (let i = 1; i < 6; i++) {
          const gx = x0 + (pw * i) / 6;
          c.beginPath(); c.moveTo(gx, y0); c.lineTo(gx, y0 + ph); c.stroke();
        }
        c.strokeStyle = zeroCol;
        c.beginPath(); c.moveTo(x0, y0 + ph * 0.5); c.lineTo(x0 + pw, y0 + ph * 0.5); c.stroke();

        for (const { ch } of visibleList) {
          const isMain = ch.idx === d.activeIdx;
          c.strokeStyle = ch.color;
          c.lineWidth = isMain ? 2.2 : 1.35;
          c.globalAlpha = isMain ? 1.0 : 0.72;
          c.beginPath();
          const N = ch.samples.length;
          for (let i = 0; i < N; i++) {
            const px = x0 + (i / Math.max(1, N - 1)) * pw;
            const norm = Math.max(-1, Math.min(1, ch.samples[i] / yScale));
            const py = y0 + ph * 0.5 - norm * (ph * 0.44);
            if (i === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.stroke();
        }
        c.globalAlpha = 1.0;

        c.fillStyle = textCol;
        c.font = '10.5px Consolas, monospace';
        c.fillText(`时域多通道 (±${yScale.toFixed(2)})`, x0 + 6, y0 + 13);
        c.fillText(`+${yScale.toFixed(2)}`, x0 + pw - 42, y0 + 13);
        c.fillText(`-${yScale.toFixed(2)}`, x0 + pw - 42, y0 + ph - 6);

        if (this.hoverNormX !== null && visibleList.length > 0 && this.view !== 'both') {
          const N = activeCh.samples.length;
          const idx = Math.max(0, Math.min(N - 1, Math.round(this.hoverNormX * (N - 1))));
          const cx = x0 + (idx / Math.max(1, N - 1)) * pw;
          c.strokeStyle = peakCol;
          c.setLineDash([4, 3]);
          c.lineWidth = 1;
          c.beginPath(); c.moveTo(cx, y0); c.lineTo(cx, y0 + ph); c.stroke();
          c.setLineDash([]);
          const summary = visibleList.map(({ ch }) => `${ch.label}:${ch.samples[idx].toFixed(2)}`).join(' | ');
          if (this.elCursorTip) this.elCursorTip.textContent = `#${idx - N + 1} · ${summary}`;
        }
        c.restore();
      };

      const drawFft = (x0, y0, pw, ph) => {
        const mMax = Math.max(0.05, maxMagAll * 1.18);
        const nyquistOmega = Math.PI / Math.max(1, d.substeps);
        c.save();
        c.strokeStyle = gridCol;
        c.lineWidth = 1;
        for (let i = 1; i < 4; i++) {
          const gy = y0 + (ph * i) / 4;
          c.beginPath(); c.moveTo(x0, gy); c.lineTo(x0 + pw, gy); c.stroke();
        }
        const bins = activeInfo.bins;
        for (const { ch, info } of visibleList) {
          const isMain = ch.idx === d.activeIdx;
          c.strokeStyle = ch.color;
          c.lineWidth = isMain ? 2.1 : 1.3;
          c.globalAlpha = isMain ? 1.0 : 0.72;
          c.beginPath();
          for (let k = 1; k <= bins; k++) {
            const frac = (k - 1) / Math.max(1, bins - 1);
            const bx = x0 + frac * pw;
            const by = y0 + ph - 16 - Math.min(1, info.mag[k] / mMax) * (ph - 22);
            if (k === 1) c.moveTo(bx, by);
            else c.lineTo(bx, by);
          }
          c.stroke();
        }
        c.globalAlpha = 1.0;

        c.fillStyle = textCol;
        c.font = '10.5px Consolas, monospace';
        c.fillText(`Radix-2 FFT (0 → ${nyquistOmega.toFixed(2)} rad/步)`, x0 + 6, y0 + 13);
        if (activeInfo.omegaMeas !== null) {
          c.fillStyle = activeCh.color;
          c.fillText(`${activeCh.label} ω≈${activeInfo.omegaMeas.toFixed(3)}`, x0 + pw - 110, y0 + 13);
        }

        if (this.hoverNormX !== null && this.view === 'fft' && visibleList.length > 0) {
          const kHover = Math.max(1, Math.min(bins, Math.round(1 + this.hoverNormX * (bins - 1))));
          const hx = x0 + ((kHover - 1) / Math.max(1, bins - 1)) * pw;
          const omegaH = (2 * Math.PI * kHover) / (activeInfo.fftN * Math.max(1, d.substeps));
          c.strokeStyle = peakCol;
          c.setLineDash([4, 3]);
          c.beginPath(); c.moveTo(hx, y0); c.lineTo(hx, y0 + ph - 16); c.stroke();
          c.setLineDash([]);
          const summary = visibleList.map(({ ch, info }) => `${ch.label}:${info.mag[kHover].toFixed(3)}`).join(' | ');
          if (this.elCursorTip) this.elCursorTip.textContent = `ω=${omegaH.toFixed(3)} · ${summary}`;
        }
        c.restore();
      };

      if (this.view === 'time') {
        drawTime(8, 6, w - 16, h - 12);
      } else if (this.view === 'fft') {
        drawFft(8, 6, w - 16, h - 12);
      } else {
        const splitY = Math.round(h * 0.52);
        drawTime(8, 4, w - 16, splitY - 8);
        c.strokeStyle = zeroCol;
        c.lineWidth = 1;
        c.beginPath(); c.moveTo(8, splitY); c.lineTo(w - 8, splitY); c.stroke();
        drawFft(8, splitY + 4, w - 16, h - splitY - 8);
        if (this.hoverNormX !== null && this.elCursorTip && visibleList.length > 0) {
          const N = activeCh.samples.length;
          const idx = Math.max(0, Math.min(N - 1, Math.round(this.hoverNormX * (N - 1))));
          const kHover = Math.max(1, Math.min(activeInfo.bins, Math.round(1 + this.hoverNormX * (activeInfo.bins - 1))));
          const omegaH = (2 * Math.PI * kHover) / (activeInfo.fftN * Math.max(1, d.substeps));
          if (this.hoverNormY !== null && this.hoverNormY < 0.52) {
            const summary = visibleList.map(({ ch }) => `${ch.label}:${ch.samples[idx].toFixed(2)}`).join(' | ');
            this.elCursorTip.textContent = `时域 #${idx - N + 1} · ${summary}`;
          } else {
            const summary = visibleList.map(({ ch, info }) => `${ch.label}:${info.mag[kHover].toFixed(3)}`).join(' | ');
            this.elCursorTip.textContent = `频谱 ω=${omegaH.toFixed(3)} · ${summary}`;
          }
        }
      }
      if (this.hoverNormX === null && this.elCursorTip) {
        this.elCursorTip.textContent = '单击通道胶囊设为主测 · Shift+单击显隐 · 悬停查看多通道实时读数';
      }
    }
  }

  WaveScope.analyzeSignal = analyzeSignal;
  WaveScope.PROBE_COLORS_LIGHT = PROBE_COLORS_LIGHT;
  WaveScope.PROBE_COLORS_DARK = PROBE_COLORS_DARK;

  if (typeof global !== 'undefined') global.WaveScope = WaveScope;
  if (typeof module !== 'undefined' && module.exports) module.exports = WaveScope;
})(typeof window !== 'undefined' ? window : globalThis);
