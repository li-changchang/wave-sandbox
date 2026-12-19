(function (global) {
  'use strict';

  const CMAP_NAMES = ['neon', 'energy', 'inferno', 'aurora'];

  // Precomputed LUTs to eliminate per-pixel Math.tanh / Math.sqrt calls
  const TANH_SIZE = 2048;
  const TANH_RANGE = 4.0;
  const TANH_SCALE = (TANH_SIZE - 1) / (TANH_RANGE * 2);
  const TANH_LUT = new Float32Array(TANH_SIZE);
  for (let i = 0; i < TANH_SIZE; i++) {
    const x = (i / (TANH_SIZE - 1)) * (TANH_RANGE * 2) - TANH_RANGE;
    TANH_LUT[i] = Math.tanh(x);
  }
  function fastTanh(x) {
    if (x <= -TANH_RANGE) return -1.0;
    if (x >= TANH_RANGE) return 1.0;
    return TANH_LUT[((x + TANH_RANGE) * TANH_SCALE) | 0];
  }

  const SQRT_SIZE = 1024;
  const SQRT_MAX = 4.0;
  const SQRT_SCALE = (SQRT_SIZE - 1) / SQRT_MAX;
  const SQRT_LUT = new Float32Array(SQRT_SIZE);
  for (let i = 0; i < SQRT_SIZE; i++) {
    SQRT_LUT[i] = Math.sqrt((i / (SQRT_SIZE - 1)) * SQRT_MAX);
  }
  function fastSqrt(x) {
    if (x <= 0) return 0;
    if (x >= SQRT_MAX) return 2.0;
    return SQRT_LUT[(x * SQRT_SCALE) | 0];
  }

  const INFERNO_STOPS = [
    [0.0, [5, 7, 18]],
    [0.2, [40, 11, 84]],
    [0.45, [130, 32, 108]],
    [0.7, [224, 92, 46]],
    [0.88, [252, 194, 56]],
    [1.0, [255, 250, 210]]
  ];
  const INFERNO_LUT = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let s0 = INFERNO_STOPS[0];
    let s1 = INFERNO_STOPS[INFERNO_STOPS.length - 1];
    for (let k = 0; k < INFERNO_STOPS.length - 1; k++) {
      if (t >= INFERNO_STOPS[k][0] && t <= INFERNO_STOPS[k + 1][0]) {
        s0 = INFERNO_STOPS[k];
        s1 = INFERNO_STOPS[k + 1];
        break;
      }
    }
    const localT = s1[0] === s0[0] ? 0 : (t - s0[0]) / (s1[0] - s0[0]);
    INFERNO_LUT[i * 3] = Math.round(s0[1][0] + (s1[1][0] - s0[1][0]) * localT);
    INFERNO_LUT[i * 3 + 1] = Math.round(s0[1][1] + (s1[1][1] - s0[1][1]) * localT);
    INFERNO_LUT[i * 3 + 2] = Math.round(s0[1][2] + (s1[1][2] - s0[1][2]) * localT);
  }

  // Detect little-endian byte order for fast Uint32Array RGBA packing
  const LITTLE_ENDIAN = (() => {
    const buf = new ArrayBuffer(4);
    new Uint8Array(buf)[0] = 0xaa;
    return (new Uint32Array(buf)[0] & 0xff) === 0xaa;
  })();

  function packRGBA(r, g, b, a) {
    const ri = r < 0 ? 0 : r > 255 ? 255 : r | 0;
    const gi = g < 0 ? 0 : g > 255 ? 255 : g | 0;
    const bi = b < 0 ? 0 : b > 255 ? 255 : b | 0;
    const ai = a < 0 ? 0 : a > 255 ? 255 : a | 0;
    return LITTLE_ENDIAN
      ? ((ai << 24) | (bi << 16) | (gi << 8) | ri) >>> 0
      : ((ri << 24) | (gi << 16) | (bi << 8) | ai) >>> 0;
  }

  class WaveRenderer2D {
    constructor(canvas, sim) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.sim = sim;
      this.offCanvas = document.createElement('canvas');
      this.offCtx = this.offCanvas.getContext('2d');
      this.chunkCanvasCache = new Map();
      this.resizeBuffer(sim.width, sim.height);
    }

    resizeBuffer(w, h) {
      this.offCanvas.width = w;
      this.offCanvas.height = h;
      this.imgData = this.offCtx.createImageData(w, h);
      this.pixels32 = new Uint32Array(this.imgData.data.buffer);
    }

    clearChunkCache() {
      this.chunkCanvasCache.clear();
    }

    renderFieldToOffscreen(shared) {
      const sim = this.sim;
      const w = sim.width;
      const h = sim.height;
      if (this.offCanvas.width !== w || this.offCanvas.height !== h) {
        this.resizeBuffer(w, h);
      }
      const uCurr = sim.uCurr;
      const energy = sim.energy;
      const material = sim.material;
      const invN2 = sim.invN2;
      const cmap = CMAP_NAMES[shared.cmapIndex] || 'neon';
      const MAT_WALL = global.WaveSim.MAT_WALL;
      const MAT_DIELECTRIC = global.WaveSim.MAT_DIELECTRIC;
      const MAT_ABSORBER = global.WaveSim.MAT_ABSORBER;
      const [bgR, bgG, bgB] = shared.bgRGB;
      const isLight = shared.isLightBg;
      const px32 = this.pixels32;

      const total = w * h;
      for (let i = 0; i < total; i++) {
        const mat = material[i];
        if (mat === MAT_WALL) {
          const y = (i / w) | 0;
          const x = i - y * w;
          const sheen = ((x + y) & 3) === 0 ? 18 : 0;
          const baseR = (isLight ? 46 : 88) + sheen;
          const baseG = (isLight ? 60 : 114) + sheen;
          const baseB = (isLight ? 84 : 148) + sheen;
          px32[i] = packRGBA(baseR, baseG, baseB, 255);
          continue;
        }

        const u = uCurr[i];
        const e = energy[i];
        let r = bgR, g = bgG, b = bgB;

        if (cmap === 'neon') {
          const a = fastTanh(u * 1.15);
          const en = Math.min(1.0, fastSqrt(e) * 0.9);
          if (isLight) {
            if (a >= 0) {
              const k = Math.min(1, a * 0.92 + en * 0.14);
              r = bgR * (1 - k);
              g = bgG * (1 - k) + 150 * k;
              b = bgB * (1 - k) + 215 * k;
            } else {
              const k = Math.min(1, -a * 0.92 + en * 0.14);
              r = bgR * (1 - k) + 225 * k;
              g = bgG * (1 - k) + 32 * k;
              b = bgB * (1 - k) + 125 * k;
            }
          } else if (a >= 0) {
            r = bgR + a * 18 + a * a * 185 + en * 10;
            g = bgG + a * 208 + a * a * 42 + en * 28;
            b = bgB + a * 236 + en * 46;
          } else {
            const m = -a;
            r = bgR + m * 246 + m * m * 8 + en * 28;
            g = bgG + m * 36 + m * m * 145 + en * 8;
            b = bgB + m * 142 + m * m * 92 + en * 38;
          }
        } else if (cmap === 'energy') {
          const en = Math.min(1.0, fastSqrt(e) * 1.35);
          const wave = fastTanh(u * 1.1);
          const fringe = 0.5 + 0.5 * Math.sin(en * 24.0);
          if (isLight) {
            const k = Math.min(1, en * 0.88 + Math.abs(wave) * 0.28);
            const tr = en * 32 + Math.max(0, -wave) * 185 + fringe * 28;
            const tg = en * 120 + Math.max(0, wave) * 95 + fringe * 22;
            const tb = 205 + fringe * 40;
            r = bgR * (1 - k) + tr * k;
            g = bgG * (1 - k) + tg * k;
            b = bgB * (1 - k) + tb * k;
          } else {
            r = bgR + en * en * 215 + Math.max(0, -wave) * 90 + fringe * en * 35;
            g = bgG + 3 + en * 210 + Math.max(0, wave) * 60 + fringe * en * 25;
            b = bgB + 7 + fastSqrt(en) * 200 + fringe * en * 40;
          }
        } else if (cmap === 'inferno') {
          const intensity = Math.min(1.0, fastSqrt(e) * 1.1 + Math.abs(u) * 0.42);
          const lutIdx = Math.min(255, Math.max(0, (intensity * 255) | 0)) * 3;
          const blend = Math.min(1.0, intensity * 2.4);
          r = bgR * (1 - blend) + INFERNO_LUT[lutIdx] * blend;
          g = bgG * (1 - blend) + INFERNO_LUT[lutIdx + 1] * blend;
          b = bgB * (1 - blend) + INFERNO_LUT[lutIdx + 2] * blend;
          if (u > 0.2) b += u * 26;
        } else {
          const a = fastTanh(u * 1.1);
          const en = Math.min(1.0, fastSqrt(e) * 1.0);
          if (isLight) {
            if (a >= 0) {
              const k = Math.min(1, a * 0.9 + en * 0.14);
              r = bgR * (1 - k) + 12 * k;
              g = bgG * (1 - k) + 168 * k;
              b = bgB * (1 - k) + 132 * k;
            } else {
              const k = Math.min(1, -a * 0.9 + en * 0.14);
              r = bgR * (1 - k) + 112 * k;
              g = bgG * (1 - k) + 52 * k;
              b = bgB * (1 - k) + 210 * k;
            }
          } else if (a >= 0) {
            r = bgR + a * 35 + en * 12;
            g = bgG + 3 + a * 230 + en * 35;
            b = bgB + 9 + a * 185 + en * 42;
          } else {
            const m = -a;
            r = bgR + m * 142 + en * 20;
            g = bgG + 3 + m * 68 + en * 20;
            b = bgB + 9 + m * 228 + en * 55;
          }
        }

        if (mat === MAT_DIELECTRIC) {
          const nApprox = 1.0 / fastSqrt(Math.max(0.05, invN2[i]));
          const tint = Math.min(0.45, 0.14 + (nApprox - 1.0) * 0.16);
          r = r * (1 - tint) + 25 * tint;
          g = g * (1 - tint) + 205 * tint;
          b = b * (1 - tint) + 255 * tint;
        } else if (mat === MAT_ABSORBER) {
          const y = (i / w) | 0;
          const x = i - y * w;
          const hatch = ((x - y) & 3) === 0 ? 10 : 0;
          r = r * 0.22 + 18 + hatch;
          g = g * 0.22 + 16 + hatch;
          b = b * 0.22 + 24 + hatch;
        }

        px32[i] = packRGBA(r, g, b, 255);
      }
      this.offCtx.putImageData(this.imgData, 0, 0);
    }

    _getChunkCanvas(chunk, isLight) {
      const key = `${chunk.cx},${chunk.cy}`;
      let entry = this.chunkCanvasCache.get(key);
      if (entry && entry.version === chunk.version && entry.isLight === isLight) {
        return entry.canvas;
      }
      const CS = global.WaveSim.CHUNK_SIZE;
      const c = entry ? entry.canvas : document.createElement('canvas');
      if (!entry) {
        c.width = CS;
        c.height = CS;
      }
      const cctx = c.getContext('2d');
      const id = cctx.createImageData(CS, CS);
      const p32 = new Uint32Array(id.data.buffer);
      const MAT_WALL = global.WaveSim.MAT_WALL;
      const MAT_DIELECTRIC = global.WaveSim.MAT_DIELECTRIC;
      const MAT_ABSORBER = global.WaveSim.MAT_ABSORBER;
      for (let i = 0; i < CS * CS; i++) {
        const m = chunk.mat[i];
        if (m === 0) continue;
        if (m === MAT_WALL) p32[i] = isLight ? packRGBA(48, 62, 86, 225) : packRGBA(92, 118, 152, 220);
        else if (m === MAT_DIELECTRIC) p32[i] = packRGBA(25, 190, 240, 128);
        else if (m === MAT_ABSORBER) p32[i] = packRGBA(42, 34, 62, 190);
      }
      cctx.putImageData(id, 0, 0);
      this.chunkCanvasCache.set(key, { canvas: c, version: chunk.version, isLight });
      return c;
    }

    renderFrame(view) {
      const { viewW, viewH, state2d, shared, getCellPx, worldToScreen, screenToWorld, getComputeBoxScreen, formatDeg } = view;
      const sim = this.sim;
      const ctx = this.ctx;
      const isLight = shared.isLightBg;

      this.renderFieldToOffscreen(shared);
      ctx.fillStyle = shared.bgColor;
      ctx.fillRect(0, 0, viewW, viewH);

      const cellPx = getCellPx();
      const topLeft = worldToScreen(sim.originX, sim.originY);
      const drawRect = { x: topLeft.x, y: topLeft.y, w: sim.width * cellPx, h: sim.height * cellPx };

      // 1. Sparse world chunks outside active window
      const covers = drawRect.x <= 0.5 && drawRect.y <= 0.5 && drawRect.x + drawRect.w >= viewW - 0.5 && drawRect.y + drawRect.h >= viewH - 0.5;
      if (!covers) {
        const CS = global.WaveSim.CHUNK_SIZE;
        const tl = screenToWorld(0, 0);
        const br = screenToWorld(viewW, viewH);
        const minCx = Math.floor(tl.x / CS);
        const maxCx = Math.floor(br.x / CS);
        const minCy = Math.floor(tl.y / CS);
        const maxCy = Math.floor(br.y / CS);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.globalAlpha = 0.72;
        for (let cy = minCy; cy <= maxCy; cy++) {
          for (let cx = minCx; cx <= maxCx; cx++) {
            const chunk = sim.worldChunks.get(cx + ',' + cy);
            if (!chunk || chunk.count <= 0) continue;
            const cCanvas = this._getChunkCanvas(chunk, isLight);
            const pt = worldToScreen(cx * CS, cy * CS);
            ctx.drawImage(cCanvas, pt.x, pt.y, CS * cellPx, CS * cellPx);
          }
        }
        ctx.restore();
      }

      // 2. Active FDTD field
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(this.offCanvas, drawRect.x, drawRect.y, drawRect.w, drawRect.h);

      // 3. Infinite grid
      if (state2d.showOverlay) {
        const step = cellPx < 1.2 ? 64 : cellPx < 3.0 ? 32 : 16;
        const tl = screenToWorld(0, 0);
        const br = screenToWorld(viewW, viewH);
        const startX = Math.floor(tl.x / step) * step;
        const startY = Math.floor(tl.y / step) * step;
        ctx.save();
        ctx.strokeStyle = isLight ? 'rgba(15, 35, 70, 0.08)' : 'rgba(120, 185, 255, 0.09)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let wx = startX; wx <= br.x; wx += step) {
          const sx = Math.round(worldToScreen(wx, 0).x) + 0.5;
          ctx.moveTo(sx, 0); ctx.lineTo(sx, viewH);
        }
        for (let wy = startY; wy <= br.y; wy += step) {
          const sy = Math.round(worldToScreen(0, wy).y) + 0.5;
          ctx.moveTo(0, sy); ctx.lineTo(viewW, sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 4. Particles
      if (state2d.showParticles) {
        const parts = sim.particles;
        ctx.save();
        if (!isLight) ctx.globalCompositeOperation = 'lighter';
        const w = sim.width;
        const energy = sim.energy;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          const px = drawRect.x + p.x * cellPx;
          const py = drawRect.y + p.y * cellPx;
          if (px < -4 || px > viewW + 4 || py < -4 || py > viewH + 4) continue;
          const ix = p.x | 0;
          const iy = p.y | 0;
          const e = energy[iy * w + ix] || 0;
          const intensity = Math.min(1, fastSqrt(e) * 1.45);
          if (intensity < 0.06) continue;
          const radius = 0.8 + intensity * 1.7;
          ctx.fillStyle = isLight
            ? `rgba(12, 90, 165, ${(0.18 + intensity * 0.45).toFixed(2)})`
            : `rgba(140, 235, 255, ${(0.16 + intensity * 0.65).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(px, py, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // 5. Interactive dashed compute-domain box
      {
        const { rect, pill } = getComputeBoxScreen();
        const activeH = state2d.boxDrag ? state2d.boxDrag.handle : state2d.boxHoverHandle;
        ctx.save();
        ctx.setLineDash([7, 6]);
        ctx.strokeStyle = activeH
          ? (isLight ? 'rgba(225, 42, 130, 0.85)' : 'rgba(255, 46, 147, 0.85)')
          : (isLight ? 'rgba(0, 115, 175, 0.48)' : 'rgba(0, 229, 255, 0.42)');
        ctx.lineWidth = activeH ? 1.9 : 1.3;
        ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
        ctx.setLineDash([]);

        const hs = 7;
        const pts = [
          ['nw', rect.x, rect.y], ['ne', rect.x + rect.w, rect.y],
          ['sw', rect.x, rect.y + rect.h], ['se', rect.x + rect.w, rect.y + rect.h],
          ['n', rect.x + rect.w * 0.5, rect.y], ['s', rect.x + rect.w * 0.5, rect.y + rect.h],
          ['w', rect.x, rect.y + rect.h * 0.5], ['e', rect.x + rect.w, rect.y + rect.h * 0.5]
        ];
        for (const [key, hx, hy] of pts) {
          const hot = activeH === key;
          ctx.fillStyle = hot ? '#ff2e93' : (isLight ? '#0077b6' : '#00e5ff');
          ctx.strokeStyle = isLight ? '#ffffff' : '#060913';
          ctx.lineWidth = 1.2;
          const s = hot ? hs + 2 : hs;
          ctx.fillRect(hx - s * 0.5, hy - s * 0.5, s, s);
          ctx.strokeRect(hx - s * 0.5, hy - s * 0.5, s, s);
        }

        const moveHot = activeH === 'move';
        ctx.fillStyle = moveHot
          ? 'rgba(255, 46, 147, 0.90)'
          : (isLight ? 'rgba(11, 23, 46, 0.78)' : 'rgba(10, 22, 46, 0.82)');
        ctx.strokeStyle = moveHot ? '#ff99cc' : 'rgba(0, 229, 255, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(pill.x, pill.y, pill.w, pill.h, 6);
        else ctx.rect(pill.x, pill.y, pill.w, pill.h);
        ctx.fill();
        ctx.stroke();

        ctx.font = '600 10.5px Consolas, "Microsoft YaHei", monospace';
        ctx.fillStyle = '#eaf6ff';
        ctx.fillText(`✥ 计算域 ${sim.width}×${sim.height}`, pill.x + 8, pill.y + 14.5);

        if (state2d.boxDrag && state2d.boxDrag.previewBounds) {
          const pb = state2d.boxDrag.previewBounds;
          const pTL = worldToScreen(pb.ox, pb.oy);
          const pw = pb.w * cellPx;
          const ph = pb.h * cellPx;
          ctx.fillStyle = isLight ? 'rgba(255, 46, 147, 0.08)' : 'rgba(255, 46, 147, 0.12)';
          ctx.fillRect(pTL.x, pTL.y, pw, ph);
          ctx.setLineDash([5, 4]);
          ctx.strokeStyle = '#ff2e93';
          ctx.lineWidth = 2;
          ctx.strokeRect(pTL.x, pTL.y, pw, ph);
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(20, 12, 32, 0.88)';
          ctx.fillRect(pTL.x + pw * 0.5 - 38, pTL.y + ph * 0.5 - 12, 76, 24);
          ctx.fillStyle = '#fff';
          ctx.font = '600 11px Consolas, monospace';
          ctx.fillText(`${pb.w} × ${pb.h}`, pTL.x + pw * 0.5 - 28, pTL.y + ph * 0.5 + 4);
        }
        ctx.restore();
      }

      // 6. Overlays (phased beam vector, preset tags, sources, colored multi-probes, shape preview, brush)
      if (state2d.showOverlay) {
        ctx.save();
        if (sim.currentPreset === 'phased_array' && sim.phasedArrayMeta) {
          const meta = sim.phasedArrayMeta;
          const origin = worldToScreen(meta.centerX, meta.centerY);
          const rad = (sim.beamAngleDeg * Math.PI) / 180;
          const len = 76 * Math.min(1.5, Math.max(0.7, cellPx * 0.6));
          const ex = origin.x + Math.cos(rad) * len;
          const ey = origin.y + Math.sin(rad) * len;
          ctx.strokeStyle = isLight ? 'rgba(0, 125, 180, 0.85)' : 'rgba(0, 229, 255, 0.80)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(origin.x, origin.y); ctx.lineTo(ex, ey); ctx.stroke();
          ctx.setLineDash([]);
          const head = 10;
          const dir = Math.atan2(ey - origin.y, ex - origin.x);
          ctx.fillStyle = isLight ? 'rgba(0, 125, 180, 0.90)' : 'rgba(0, 229, 255, 0.85)';
          ctx.beginPath();
          ctx.moveTo(ex, ey);
          ctx.lineTo(ex - head * Math.cos(dir - 0.42), ey - head * Math.sin(dir - 0.42));
          ctx.lineTo(ex - head * Math.cos(dir + 0.42), ey - head * Math.sin(dir + 0.42));
          ctx.closePath(); ctx.fill();
          ctx.font = '600 11px Consolas, "Microsoft YaHei", monospace';
          ctx.fillText(`θ = ${formatDeg(sim.beamAngleDeg)}`, ex + 8, ey - 6);
        }
        ctx.font = '500 11px "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = isLight ? 'rgba(25, 45, 78, 0.72)' : 'rgba(210, 232, 255, 0.65)';
        if (sim.currentPreset === 'double_slit') {
          const tag = worldToScreen(sim.homeCenter.x * 0.84, sim.homeCenter.y * 0.28);
          ctx.fillText('双缝金属挡板', tag.x - 32, tag.y);
        } else if (sim.currentPreset === 'convex_lens') {
          const tag = worldToScreen(sim.homeCenter.x * 0.84, sim.homeCenter.y * 0.42);
          ctx.fillText(`凸透镜 (n=${sim.refractiveIndex.toFixed(2)})`, tag.x - 44, tag.y - 10);
        } else if (sim.currentPreset === 'parabolic_dish') {
          const tag = worldToScreen(sim.homeCenter.x * 0.28, sim.homeCenter.y * 0.32);
          ctx.fillText('抛物面反射镜 · 焦点馈源', tag.x + 12, tag.y + 8);
        } else if (sim.currentPreset === 'whispering_gallery') {
          const tag = worldToScreen(sim.homeCenter.x, sim.homeCenter.y * 0.22);
          ctx.fillText('回音壁谐振腔', tag.x - 34, tag.y + 12);
        }
        ctx.restore();
      }

      const pulsePhase = 0.5 + 0.5 * Math.sin(sim.time * sim.frequency);
      for (let i = 0; i < sim.sources.length; i++) {
        const s = sim.sources[i];
        if (s.hidden) continue;
        const vp = worldToScreen(s.x, s.y);
        if (vp.x < -30 || vp.x > viewW + 30 || vp.y < -30 || vp.y > viewH + 30) continue;
        ctx.save();
        ctx.strokeStyle = s.isPhasedArray
          ? `rgba(0, 185, 225, ${(0.45 + 0.4 * pulsePhase).toFixed(2)})`
          : `rgba(225, 155, 25, ${(0.5 + 0.45 * pulsePhase).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(vp.x, vp.y, 4.5 + pulsePhase * 3.5, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = s.isPhasedArray ? (isLight ? '#0077a8' : '#e0ffff') : (isLight ? '#c97a00' : '#fff6d6');
        ctx.beginPath(); ctx.arc(vp.x, vp.y, 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      const pPalette = isLight ? global.WaveScope.PROBE_COLORS_LIGHT : global.WaveScope.PROBE_COLORS_DARK;
      for (let i = 0; i < sim.probes.length; i++) {
        const p = sim.probes[i];
        const vp = worldToScreen(p.x, p.y);
        const en = Math.min(1, fastSqrt(Math.max(0, p.energy)) * 1.1);
        const col = pPalette[i % pPalette.length];
        ctx.save();
        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.16 + en * 0.25;
        ctx.beginPath(); ctx.arc(vp.x, vp.y, 12 + en * 14, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1.0;
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(vp.x, vp.y, 7.5, 0, Math.PI * 2);
        ctx.moveTo(vp.x - 13, vp.y); ctx.lineTo(vp.x - 5, vp.y);
        ctx.moveTo(vp.x + 5, vp.y); ctx.lineTo(vp.x + 13, vp.y);
        ctx.moveTo(vp.x, vp.y - 13); ctx.lineTo(vp.x, vp.y - 5);
        ctx.moveTo(vp.x, vp.y + 5); ctx.lineTo(vp.x, vp.y + 13);
        ctx.stroke();
        ctx.font = '600 10px Consolas, monospace';
        ctx.fillText(p.label || ('P' + (i + 1)), vp.x + 12, vp.y - 10);
        ctx.restore();
      }

      if (state2d.shapeDrag) {
        const sd = state2d.shapeDrag;
        const p0 = worldToScreen(sd.startWorld.x, sd.startWorld.y);
        const p1 = worldToScreen(sd.currWorld.x, sd.currWorld.y);
        const strokeCol = sd.tool === 'erase' ? '#e11d48' : sd.tool === 'dielectric' ? '#0284c7' : sd.tool === 'absorber' ? '#7c3aed' : '#ff2e93';
        ctx.save();
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(1.5, state2d.brushRadius * cellPx * 0.6);
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        if (sd.shape === 'line') {
          ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
        } else if (sd.shape === 'rect') {
          ctx.rect(Math.min(p0.x, p1.x), Math.min(p0.y, p1.y), Math.abs(p1.x - p0.x), Math.abs(p1.y - p0.y));
        } else if (sd.shape === 'ellipse') {
          ctx.ellipse((p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5, Math.abs(p1.x - p0.x) * 0.5, Math.abs(p1.y - p0.y) * 0.5, 0, 0, Math.PI * 2);
        } else if (sd.shape === 'parabola') {
          const dx = sd.currWorld.x - sd.startWorld.x;
          const dy = sd.currWorld.y - sd.startWorld.y;
          const horiz = Math.abs(dx) >= Math.abs(dy);
          const steps = 40;
          if (horiz && Math.abs(dx) > 1 && Math.abs(dy) > 1) {
            for (let i = -steps; i <= steps; i++) {
              const t = i / steps;
              const wy = sd.startWorld.y + t * dy;
              const wx = sd.startWorld.x + dx * t * t;
              const sp = worldToScreen(wx, wy);
              if (i === -steps) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
            }
          } else if (!horiz && Math.abs(dx) > 1 && Math.abs(dy) > 1) {
            for (let i = -steps; i <= steps; i++) {
              const t = i / steps;
              const wx = sd.startWorld.x + t * dx;
              const wy = sd.startWorld.y + dy * t * t;
              const sp = worldToScreen(wx, wy);
              if (i === -steps) ctx.moveTo(sp.x, sp.y); else ctx.lineTo(sp.x, sp.y);
            }
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (state2d.hoverGridPos && (state2d.tool === 'wall' || state2d.tool === 'dielectric' || state2d.tool === 'absorber' || state2d.tool === 'erase')) {
        const vp = worldToScreen(state2d.hoverGridPos.x, state2d.hoverGridPos.y);
        const rView = state2d.brushRadius * cellPx;
        ctx.save();
        ctx.strokeStyle =
          state2d.tool === 'erase' ? 'rgba(225, 65, 85, 0.80)'
            : state2d.tool === 'dielectric' ? 'rgba(0, 175, 225, 0.80)'
              : state2d.tool === 'absorber' ? 'rgba(130, 100, 220, 0.80)'
                : isLight ? 'rgba(40, 65, 110, 0.80)' : 'rgba(220, 235, 255, 0.75)';
        ctx.lineWidth = 1.25;
        ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(vp.x, vp.y, rView, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }
    }
  }

  WaveRenderer2D.fastTanh = fastTanh;
  WaveRenderer2D.fastSqrt = fastSqrt;
  if (typeof global !== 'undefined') global.WaveRenderer2D = WaveRenderer2D;
  if (typeof module !== 'undefined' && module.exports) module.exports = WaveRenderer2D;
})(typeof window !== 'undefined' ? window : globalThis);
