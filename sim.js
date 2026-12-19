(function (global) {
  'use strict';

  const MAT_AIR = 0;
  const MAT_WALL = 1;
  const MAT_DIELECTRIC = 2;
  const MAT_ABSORBER = 3;
  const CHUNK_SIZE = 64;
  const MAX_PROBES = 6;

  function invN2For(mat, nValue) {
    if (mat === MAT_WALL) return 0.0;
    if (mat === MAT_DIELECTRIC) {
      const n = Math.max(1.0, Number(nValue) || 1.8);
      return 1.0 / (n * n);
    }
    if (mat === MAT_ABSORBER) return 0.92;
    return 1.0;
  }

  class WaveSim {
    constructor(width = 320, height = 200, particleCount = 1900) {
      this.c0Sq = 0.45; // strictly < 0.5 for 2D FDTD CFL stability
      this.solverMode = 'scalar'; // 'scalar' | 'maxwell_tmz'
      this.frequency = 0.22; // angular freq (rad / substep)
      this.sourceAmp = 1.0;  // global multiplier for CW source amplitude
      this.damping = 0.998;
      this.beamAngleDeg = 15;
      this.refractiveIndex = 1.8;
      this.time = 0;
      this.currentPreset = 'phased_array';
      this.particleCount = particleCount;

      this.originX = 0;
      this.originY = 0;
      this.homeCenter = { x: width * 0.5, y: height * 0.5 };
      this.worldChunks = new Map();

      this.sources = [];
      this.probes = [];
      this.particles = [];
      this.phasedArrayMeta = null;

      this.undoStack = [];
      this.redoStack = [];
      this.maxHistory = 30;

      this.resizeGrid(width, height);
      this.initParticles(particleCount);
      this.loadPreset('phased_array');
    }

    resizeGrid(width, height) {
      this.width = Math.max(120, Math.min(640, Math.floor(width)));
      this.height = Math.max(90, Math.min(480, Math.floor(height)));
      const size = this.width * this.height;

      this.uPrev = new Float32Array(size);
      this.uCurr = new Float32Array(size);
      this.uNext = new Float32Array(size);
      this.Hx = new Float32Array(size);
      this.Hy = new Float32Array(size);
      this.energy = new Float32Array(size);
      this._shiftBuf = new Float32Array(size);
      this.material = new Uint8Array(size);
      this.invN2 = new Float32Array(size);
      this.invN2.fill(1.0);
      this.borderDamp = new Float32Array(size);
      this._buildBorderDamping();
    }

    resizeWindow(newWidth, newHeight) {
      const targetW = Math.max(120, Math.min(640, Math.floor(newWidth)));
      const targetH = Math.max(90, Math.min(480, Math.floor(newHeight)));
      if (targetW === this.width && targetH === this.height) return;

      const centerX = this.originX + this.width * 0.5;
      const centerY = this.originY + this.height * 0.5;
      this.setWindowBounds(
        Math.round(centerX - targetW * 0.5),
        Math.round(centerY - targetH * 0.5),
        targetW,
        targetH
      );
    }

    setWindowBounds(newOX, newOY, newW, newH) {
      const ox = Math.round(newOX);
      const oy = Math.round(newOY);
      const targetW = Math.max(120, Math.min(640, Math.round(newW)));
      const targetH = Math.max(90, Math.min(480, Math.round(newH)));

      if (targetW === this.width && targetH === this.height) {
        this.setWindowOrigin(ox, oy);
        return;
      }

      const oldOX = this.originX;
      const oldOY = this.originY;
      const oldW = this.width;
      const oldH = this.height;
      const oldPrev = this.uPrev;
      const oldCurr = this.uCurr;
      const oldHx = this.Hx;
      const oldHy = this.Hy;
      const oldEnergy = this.energy;

      this.resizeGrid(targetW, targetH);
      this.originX = ox;
      this.originY = oy;

      // Preserve overlapping live wave cells in world coordinates
      const wx0 = Math.max(oldOX, ox);
      const wx1 = Math.min(oldOX + oldW, ox + targetW);
      const wy0 = Math.max(oldOY, oy);
      const wy1 = Math.min(oldOY + oldH, oy + targetH);
      for (let wy = wy0; wy < wy1; wy++) {
        const oldRow = (wy - oldOY) * oldW;
        const newRow = (wy - oy) * targetW;
        for (let wx = wx0; wx < wx1; wx++) {
          const oIdx = oldRow + (wx - oldOX);
          const nIdx = newRow + (wx - ox);
          this.uPrev[nIdx] = oldPrev[oIdx];
          this.uCurr[nIdx] = oldCurr[oIdx];
          this.Hx[nIdx] = oldHx[oIdx];
          this.Hy[nIdx] = oldHy[oIdx];
          this.energy[nIdx] = oldEnergy[oIdx];
        }
      }

      this.syncWindowMaterials();

      // Remap particles cleanly into the new window bounds
      const dx = ox - oldOX;
      const dy = oy - oldOY;
      const spanX = targetW - 6;
      const spanY = targetH - 6;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.x = (((p.x - dx - 3) % spanX) + spanX) % spanX + 3;
        p.y = (((p.y - dy - 3) % spanY) + spanY) % spanY + 3;
      }
    }

    // Backwards-compatible alias
    resizeGridPreserve(newWidth, newHeight) {
      this.resizeWindow(newWidth, newHeight);
    }

    _buildBorderDamping() {
      const w = this.width;
      const h = this.height;
      const pad = 16;
      for (let y = 0; y < h; y++) {
        const dy = Math.min(y, h - 1 - y);
        for (let x = 0; x < w; x++) {
          const dx = Math.min(x, w - 1 - x);
          const d = Math.min(dx, dy);
          if (d < pad) {
            const ratio = (pad - d) / pad;
            this.borderDamp[y * w + x] = 1.0 - 0.12 * ratio * ratio;
          } else {
            this.borderDamp[y * w + x] = 1.0;
          }
        }
      }
    }

    // --- Sparse infinite chunk storage ---
    _chunkCoords(wx, wy) {
      const xi = Math.floor(wx);
      const yi = Math.floor(wy);
      const cx = Math.floor(xi / CHUNK_SIZE);
      const cy = Math.floor(yi / CHUNK_SIZE);
      const lx = xi - cx * CHUNK_SIZE;
      const ly = yi - cy * CHUNK_SIZE;
      return { xi, yi, cx, cy, lx, ly, key: cx + ',' + cy };
    }

    getWorldCell(wx, wy) {
      const { cx, cy, lx, ly, key } = this._chunkCoords(wx, wy);
      const chunk = this.worldChunks.get(key);
      if (!chunk) return { mat: MAT_AIR, invN2: 1.0 };
      const idx = ly * CHUNK_SIZE + lx;
      return { mat: chunk.mat[idx], invN2: chunk.invN2[idx] };
    }

    setWorldCell(wx, wy, mat, nValue = this.refractiveIndex) {
      const { xi, yi, cx, cy, lx, ly, key } = this._chunkCoords(wx, wy);
      const idx = ly * CHUNK_SIZE + lx;
      const nextInv = invN2For(mat, nValue);

      let chunk = this.worldChunks.get(key);
      if (mat === MAT_AIR) {
        if (chunk && chunk.mat[idx] !== MAT_AIR) {
          chunk.mat[idx] = MAT_AIR;
          chunk.invN2[idx] = 1.0;
          chunk.count -= 1;
          chunk.version += 1;
          if (chunk.count <= 0) {
            this.worldChunks.delete(key);
          }
        }
      } else {
        if (!chunk) {
          chunk = {
            cx,
            cy,
            mat: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE),
            invN2: new Float32Array(CHUNK_SIZE * CHUNK_SIZE),
            count: 0,
            version: 0
          };
          chunk.invN2.fill(1.0);
          this.worldChunks.set(key, chunk);
        }
        if (chunk.mat[idx] === MAT_AIR) {
          chunk.count += 1;
        }
        chunk.mat[idx] = mat;
        chunk.invN2[idx] = nextInv;
        chunk.version += 1;
      }

      // Mirror immediately into active sliding window if inside bounds
      const sx = xi - this.originX;
      const sy = yi - this.originY;
      if (sx >= 0 && sx < this.width && sy >= 0 && sy < this.height) {
        const lIdx = sy * this.width + sx;
        this.material[lIdx] = mat;
        this.invN2[lIdx] = nextInv;
        if (mat === MAT_WALL) {
          this.uPrev[lIdx] = 0;
          this.uCurr[lIdx] = 0;
          this.uNext[lIdx] = 0;
          this.energy[lIdx] = 0;
        }
      }
    }

    syncWindowMaterials() {
      const w = this.width;
      const h = this.height;
      const ox = this.originX;
      const oy = this.originY;

      this.material.fill(MAT_AIR);
      this.invN2.fill(1.0);

      const minCx = Math.floor(ox / CHUNK_SIZE);
      const maxCx = Math.floor((ox + w - 1) / CHUNK_SIZE);
      const minCy = Math.floor(oy / CHUNK_SIZE);
      const maxCy = Math.floor((oy + h - 1) / CHUNK_SIZE);

      for (let cy = minCy; cy <= maxCy; cy++) {
        const cBaseY = cy * CHUNK_SIZE;
        const wy0 = Math.max(oy, cBaseY);
        const wy1 = Math.min(oy + h - 1, cBaseY + CHUNK_SIZE - 1);
        for (let cx = minCx; cx <= maxCx; cx++) {
          const chunk = this.worldChunks.get(cx + ',' + cy);
          if (!chunk) continue;
          const cBaseX = cx * CHUNK_SIZE;
          const wx0 = Math.max(ox, cBaseX);
          const wx1 = Math.min(ox + w - 1, cBaseX + CHUNK_SIZE - 1);

          for (let wy = wy0; wy <= wy1; wy++) {
            const cRow = (wy - cBaseY) * CHUNK_SIZE;
            const lRow = (wy - oy) * w;
            for (let wx = wx0; wx <= wx1; wx++) {
              const cIdx = cRow + (wx - cBaseX);
              const m = chunk.mat[cIdx];
              if (m === MAT_AIR) continue;
              const lIdx = lRow + (wx - ox);
              this.material[lIdx] = m;
              this.invN2[lIdx] = chunk.invN2[cIdx];
              if (m === MAT_WALL) {
                this.uPrev[lIdx] = 0;
                this.uCurr[lIdx] = 0;
                this.uNext[lIdx] = 0;
                this.energy[lIdx] = 0;
              }
            }
          }
        }
      }
    }

    _shiftField(field, dx, dy) {
      const w = this.width;
      const h = this.height;
      const buf = this._shiftBuf;
      buf.fill(0);

      const dstY0 = Math.max(0, -dy);
      const dstY1 = Math.min(h, h - dy);
      const dstX0 = Math.max(0, -dx);
      const dstX1 = Math.min(w, w - dx);

      for (let y = dstY0; y < dstY1; y++) {
        const srcRow = (y + dy) * w;
        const dstRow = y * w;
        for (let x = dstX0; x < dstX1; x++) {
          buf[dstRow + x] = field[srcRow + (x + dx)];
        }
      }
      field.set(buf);
    }

    shiftWindow(dx, dy) {
      const sdx = Math.round(dx);
      const sdy = Math.round(dy);
      if (sdx === 0 && sdy === 0) return;

      const w = this.width;
      const h = this.height;

      if (Math.abs(sdx) >= w || Math.abs(sdy) >= h) {
        this.uPrev.fill(0);
        this.uCurr.fill(0);
        this.uNext.fill(0);
        this.Hx.fill(0);
        this.Hy.fill(0);
        this.energy.fill(0);
      } else {
        this._shiftField(this.uPrev, sdx, sdy);
        this._shiftField(this.uCurr, sdx, sdy);
        this._shiftField(this.Hx, sdx, sdy);
        this._shiftField(this.Hy, sdx, sdy);
        this._shiftField(this.energy, sdx, sdy);
        this.uNext.fill(0);
      }

      this.originX += sdx;
      this.originY += sdy;
      this.syncWindowMaterials();

      // Shift particles inversely so they stay anchored in world coordinates and wrap into window
      const spanX = w - 6;
      const spanY = h - 6;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.x = (((p.x - sdx - 3) % spanX) + spanX) % spanX + 3;
        p.y = (((p.y - sdy - 3) % spanY) + spanY) % spanY + 3;
      }
    }

    setWindowOrigin(newOX, newOY) {
      const dx = Math.round(newOX) - this.originX;
      const dy = Math.round(newOY) - this.originY;
      if (dx !== 0 || dy !== 0) {
        this.shiftWindow(dx, dy);
      }
    }

    initParticles(count = this.particleCount) {
      this.particleCount = count;
      this.particles = new Array(count);
      for (let i = 0; i < count; i++) {
        this.particles[i] = {
          x: Math.random() * (this.width - 6) + 3,
          y: Math.random() * (this.height - 6) + 3,
          vx: (Math.random() - 0.5) * 0.15,
          vy: (Math.random() - 0.5) * 0.15,
          baseHue: Math.random()
        };
      }
    }

    clearWaves() {
      this.uPrev.fill(0);
      this.uCurr.fill(0);
      this.uNext.fill(0);
      this.Hx.fill(0);
      this.Hy.fill(0);
      this.energy.fill(0);
      this.time = 0;
    }

    setSolverMode(mode) {
      const next = mode === 'maxwell_tmz' ? 'maxwell_tmz' : 'scalar';
      if (this.solverMode === next) return;
      this.solverMode = next;
      this.Hx.fill(0);
      this.Hy.fill(0);
      this.uNext.fill(0);
      this.uPrev.set(this.uCurr);
    }

    clearAll() {
      this.clearWaves();
      this.worldChunks.clear();
      this.material.fill(MAT_AIR);
      this.invN2.fill(1.0);
      this.sources = [];
      this.probes = [];
      this.phasedArrayMeta = null;
    }

    // --- Infinite-world Undo / Redo ---
    createSnapshot() {
      const chunks = [];
      for (const [key, ch] of this.worldChunks.entries()) {
        chunks.push({
          key,
          cx: ch.cx,
          cy: ch.cy,
          mat: new Uint8Array(ch.mat),
          invN2: new Float32Array(ch.invN2),
          count: ch.count,
          version: ch.version
        });
      }
      return {
        chunks,
        sources: this.sources.map((s) => ({ ...s })),
        probes: this.probes.map((p) => ({ ...p })),
        phasedArrayMeta: this.phasedArrayMeta ? { ...this.phasedArrayMeta } : null,
        currentPreset: this.currentPreset
      };
    }

    restoreSnapshot(snap) {
      if (!snap || !Array.isArray(snap.chunks)) return;
      this.worldChunks.clear();
      for (const c of snap.chunks) {
        this.worldChunks.set(c.key, {
          cx: c.cx,
          cy: c.cy,
          mat: new Uint8Array(c.mat),
          invN2: new Float32Array(c.invN2),
          count: c.count,
          version: c.version + 1
        });
      }
      this.sources = snap.sources.map((s) => ({ ...s }));
      this.probes = snap.probes.map((p) => ({ ...p }));
      this.phasedArrayMeta = snap.phasedArrayMeta ? { ...snap.phasedArrayMeta } : null;
      this.currentPreset = snap.currentPreset;
      this.syncWindowMaterials();
    }

    pushUndo() {
      this.undoStack.push(this.createSnapshot());
      if (this.undoStack.length > this.maxHistory) {
        this.undoStack.shift();
      }
      this.redoStack = [];
    }

    canUndo() {
      return this.undoStack.length > 0;
    }

    canRedo() {
      return this.redoStack.length > 0;
    }

    clearHistory() {
      this.undoStack = [];
      this.redoStack = [];
    }

    undo() {
      if (this.undoStack.length === 0) return false;
      this.redoStack.push(this.createSnapshot());
      this.restoreSnapshot(this.undoStack.pop());
      return true;
    }

    redo() {
      if (this.redoStack.length === 0) return false;
      this.undoStack.push(this.createSnapshot());
      this.restoreSnapshot(this.redoStack.pop());
      return true;
    }

    setFrequency(freq) {
      this.frequency = Math.max(0.04, Math.min(0.48, Number(freq) || 0.22));
    }

    setSourceAmp(amp) {
      this.sourceAmp = Math.max(0.0, Math.min(3.5, Number(amp)));
      if (!Number.isFinite(this.sourceAmp)) this.sourceAmp = 1.0;
    }

    setDamping(d) {
      this.damping = Math.max(0.95, Math.min(1.0, Number(d) || 0.998));
    }

    setBeamAngle(deg) {
      this.beamAngleDeg = Math.max(-75, Math.min(75, Number(deg) || 0));
    }

    setRefractiveIndex(n) {
      this.refractiveIndex = Math.max(1.05, Math.min(3.5, Number(n) || 1.8));
    }

    _setCellMaterial(wx, wy, mat, nValue = this.refractiveIndex) {
      this.setWorldCell(wx, wy, mat, nValue);
    }

    paintBrush(wx, wy, radius, tool, nValue = this.refractiveIndex) {
      const r = Math.max(1, radius);
      const r2 = r * r;
      const x0 = Math.floor(wx - r);
      const x1 = Math.ceil(wx + r);
      const y0 = Math.floor(wy - r);
      const y1 = Math.ceil(wy + r);

      if (tool === 'erase') {
        for (let y = y0; y <= y1; y++) {
          const dy = y - wy;
          for (let x = x0; x <= x1; x++) {
            const dx = x - wx;
            if (dx * dx + dy * dy <= r2) {
              this.setWorldCell(x, y, MAT_AIR);
            }
          }
        }
        this.removeSourceNear(wx, wy, r + 2);
        return;
      }

      let mat = MAT_AIR;
      if (tool === 'wall') mat = MAT_WALL;
      else if (tool === 'dielectric') mat = MAT_DIELECTRIC;
      else if (tool === 'absorber') mat = MAT_ABSORBER;
      else return;

      for (let y = y0; y <= y1; y++) {
        const dy = y - wy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - wx;
          if (dx * dx + dy * dy <= r2) {
            this.setWorldCell(x, y, mat, nValue);
          }
        }
      }
    }

    _matForTool(tool) {
      if (tool === 'wall') return MAT_WALL;
      if (tool === 'dielectric') return MAT_DIELECTRIC;
      if (tool === 'absorber') return MAT_ABSORBER;
      return MAT_AIR;
    }

    drawLine(x0, y0, x1, y1, radius, tool, nValue = this.refractiveIndex) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      const stepLen = Math.max(0.7, Math.max(1, radius) * 0.3);
      const steps = Math.max(1, Math.ceil(dist / stepLen));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        this.paintBrush(x0 + dx * t, y0 + dy * t, radius, tool, nValue);
      }
    }

    drawRect(x0, y0, x1, y1, radius, tool, nValue = this.refractiveIndex, filled = false) {
      const minX = Math.min(x0, x1);
      const maxX = Math.max(x0, x1);
      const minY = Math.min(y0, y1);
      const maxY = Math.max(y0, y1);

      if (filled) {
        const mat = this._matForTool(tool);
        const ix0 = Math.floor(minX);
        const ix1 = Math.ceil(maxX);
        const iy0 = Math.floor(minY);
        const iy1 = Math.ceil(maxY);
        for (let y = iy0; y <= iy1; y++) {
          for (let x = ix0; x <= ix1; x++) {
            this.setWorldCell(x, y, mat, nValue);
          }
        }
        if (tool === 'erase') {
          this.sources = this.sources.filter(
            (s) => s.x < ix0 || s.x > ix1 || s.y < iy0 || s.y > iy1
          );
        }
        return;
      }

      this.drawLine(minX, minY, maxX, minY, radius, tool, nValue);
      this.drawLine(maxX, minY, maxX, maxY, radius, tool, nValue);
      this.drawLine(maxX, maxY, minX, maxY, radius, tool, nValue);
      this.drawLine(minX, maxY, minX, minY, radius, tool, nValue);
    }

    drawEllipse(x0, y0, x1, y1, radius, tool, nValue = this.refractiveIndex, filled = false) {
      const cx = (x0 + x1) * 0.5;
      const cy = (y0 + y1) * 0.5;
      const rx = Math.max(0.5, Math.abs(x1 - x0) * 0.5);
      const ry = Math.max(0.5, Math.abs(y1 - y0) * 0.5);

      if (filled) {
        const mat = this._matForTool(tool);
        const ix0 = Math.floor(cx - rx);
        const ix1 = Math.ceil(cx + rx);
        const iy0 = Math.floor(cy - ry);
        const iy1 = Math.ceil(cy + ry);
        const invRx2 = 1.0 / (rx * rx);
        const invRy2 = 1.0 / (ry * ry);
        for (let y = iy0; y <= iy1; y++) {
          const dy = y - cy;
          const dyTerm = dy * dy * invRy2;
          for (let x = ix0; x <= ix1; x++) {
            const dx = x - cx;
            if (dx * dx * invRx2 + dyTerm <= 1.0) {
              this.setWorldCell(x, y, mat, nValue);
            }
          }
        }
        if (tool === 'erase') {
          this.sources = this.sources.filter((s) => {
            const dx = s.x - cx;
            const dy = s.y - cy;
            return dx * dx * invRx2 + dy * dy * invRy2 > 1.0;
          });
        }
        return;
      }

      const maxR = Math.max(rx, ry);
      const steps = Math.max(72, Math.ceil(2 * Math.PI * maxR * 1.5));
      for (let i = 0; i <= steps; i++) {
        const theta = (2 * Math.PI * i) / steps;
        const px = cx + Math.cos(theta) * rx;
        const py = cy + Math.sin(theta) * ry;
        this.paintBrush(px, py, radius, tool, nValue);
      }
    }

    drawParabola(x0, y0, x1, y1, radius, tool, nValue = this.refractiveIndex) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const span = horizontal ? Math.max(4, Math.abs(dy)) : Math.max(4, Math.abs(dx));
      const depth = horizontal ? dx : dy;
      const arcEst = Math.max(20, 2 * span + Math.abs(depth) * 2);
      const steps = Math.max(80, Math.ceil(arcEst * 1.8));
      for (let i = 0; i <= steps; i++) {
        const s = -1 + (2 * i) / steps;
        let px, py;
        if (horizontal) {
          px = x0 + s * s * depth;
          py = y0 + s * span;
        } else {
          px = x0 + s * span;
          py = y0 + s * s * depth;
        }
        this.paintBrush(px, py, radius, tool, nValue);
      }
    }

    addPulse(wx, wy, radius = 4, strength = 1.4) {
      const lgx = wx - this.originX;
      const lgy = wy - this.originY;
      const r = Math.max(1.5, radius);
      const sigma2 = Math.max(1.2, r * r * 0.35);
      const x0 = Math.max(2, Math.floor(lgx - r * 1.5));
      const x1 = Math.min(this.width - 3, Math.ceil(lgx + r * 1.5));
      const y0 = Math.max(2, Math.floor(lgy - r * 1.5));
      const y1 = Math.min(this.height - 3, Math.ceil(lgy + r * 1.5));
      const w = this.width;

      for (let y = y0; y <= y1; y++) {
        const dy = y - lgy;
        for (let x = x0; x <= x1; x++) {
          const idx = y * w + x;
          if (this.material[idx] === MAT_WALL) continue;
          const dx = x - lgx;
          const d2 = dx * dx + dy * dy;
          if (d2 <= r * r * 2.25) {
            const val = strength * Math.exp(-d2 / sigma2);
            this.uCurr[idx] = Math.max(-4, Math.min(4, this.uCurr[idx] + val));
            this.uPrev[idx] = Math.max(-4, Math.min(4, this.uPrev[idx] + val * 0.65));
          }
        }
      }
    }

    addSource(wx, wy, options = {}) {
      const x = Math.round(wx);
      const y = Math.round(wy);
      if (options.exact) {
        this.sources = this.sources.filter((s) => !(s.x === x && s.y === y));
      } else {
        for (const s of this.sources) {
          if (!s.isPhasedArray && Math.hypot(s.x - x, s.y - y) < 4) {
            return s;
          }
        }
      }
      const src = {
        x,
        y,
        freq: options.freq !== undefined ? options.freq : null,
        phaseOffset: options.phaseOffset || 0,
        amp: options.amp !== undefined ? options.amp : 1.0,
        isPhasedArray: Boolean(options.isPhasedArray),
        arrayIndex: options.arrayIndex !== undefined ? options.arrayIndex : -1,
        centerY: options.centerY !== undefined ? options.centerY : this.homeCenter.y,
        hidden: Boolean(options.hidden)
      };
      this.sources.push(src);
      return src;
    }

    removeSourceNear(wx, wy, radius = 6) {
      const r2 = radius * radius;
      this.sources = this.sources.filter((s) => {
        const dx = s.x - wx;
        const dy = s.y - wy;
        return dx * dx + dy * dy > r2;
      });
    }

    addProbe(wx, wy, label) {
      if (this.probes.length >= MAX_PROBES) return null;
      const lbl = label || ('P' + (this.probes.length + 1));
      const probe = { x: wx, y: wy, label: lbl, value: 0, energy: 0 };
      this.probes.push(probe);
      return probe;
    }

    relabelProbes() {
      for (let i = 0; i < this.probes.length; i++) {
        this.probes[i].label = 'P' + (i + 1);
      }
    }

    removeProbe(index) {
      if (index < 0 || index >= this.probes.length) return false;
      this.pushUndo();
      this.probes.splice(index, 1);
      this.relabelProbes();
      return true;
    }

    clearProbes() {
      if (this.probes.length === 0) return false;
      this.pushUndo();
      this.probes = [];
      return true;
    }

    getProbeValue(probe) {
      const lx = Math.round(probe.x) - this.originX;
      const ly = Math.round(probe.y) - this.originY;
      if (lx < 1 || lx >= this.width - 1 || ly < 1 || ly >= this.height - 1) {
        probe.value = 0;
        probe.energy = 0;
        return { value: 0, energy: 0 };
      }
      const idx = ly * this.width + lx;
      probe.value = this.uCurr[idx];
      probe.energy = this.energy[idx];
      return { value: probe.value, energy: probe.energy };
    }

    loadPreset(name, recordUndo = false) {
      if (recordUndo) {
        this.pushUndo();
      }
      this.originX = 0;
      this.originY = 0;
      this.clearAll();
      this.currentPreset = name;
      const w = this.width;
      const h = this.height;
      const cy = h * 0.5;
      this.homeCenter = { x: w * 0.5, y: cy };

      if (name === 'phased_array') {
        const arrayX = Math.round(w * 0.18);
        const count = 8;
        const spacing = 9;
        const startY = cy - (count - 1) * spacing * 0.5;
        for (let i = 0; i < count; i++) {
          this.addSource(arrayX, Math.round(startY + i * spacing), {
            amp: 0.72,
            isPhasedArray: true,
            arrayIndex: i,
            centerY: cy
          });
        }
        this.phasedArrayMeta = { x: arrayX, y: cy, count, spacing };
        const angleRad = (this.beamAngleDeg * Math.PI) / 180;
        const dist = w * 0.54;
        this.addProbe(arrayX + Math.cos(angleRad) * dist, cy - Math.sin(angleRad) * dist, 'P1');
        for (let i = 0; i < 65; i++) this.stepSingle();
      } else if (name === 'double_slit') {
        const srcX = Math.round(w * 0.14);
        for (let y = Math.round(h * 0.16); y <= Math.round(h * 0.84); y += 6) {
          this.addSource(srcX, y, { amp: 0.36, hidden: true });
        }
        const wallX = Math.round(w * 0.42);
        const slitOffset = 18;
        const slitHalf = 5;
        for (let y = 12; y < h - 12; y++) {
          const inSlit1 = Math.abs(y - (cy - slitOffset)) <= slitHalf;
          const inSlit2 = Math.abs(y - (cy + slitOffset)) <= slitHalf;
          if (!inSlit1 && !inSlit2) {
            this.paintBrush(wallX, y, 2.1, 'wall');
          }
        }
        this.addProbe(w * 0.78, cy, 'P1');
        for (let i = 0; i < 90; i++) this.stepSingle();
      } else if (name === 'convex_lens') {
        const srcX = Math.round(w * 0.12);
        for (let y = Math.round(h * 0.18); y <= Math.round(h * 0.82); y += 5) {
          this.addSource(srcX, y, { amp: 0.30, hidden: true });
        }
        for (let x = Math.round(w * 0.38); x <= Math.round(w * 0.46); x++) {
          for (let y = 10; y < Math.round(h * 0.19); y++) {
            this.setWorldCell(x, y, MAT_ABSORBER);
          }
          for (let y = Math.round(h * 0.81); y < h - 10; y++) {
            this.setWorldCell(x, y, MAT_ABSORBER);
          }
        }
        const cx = Math.round(w * 0.42);
        const lensHalfH = Math.round(h * 0.30);
        const sagitta = Math.max(10, Math.round(h * 0.065));
        const nLens = this.refractiveIndex || 1.85;
        const R = (lensHalfH * lensHalfH + sagitta * sagitta) / (2 * sagitta);
        const cLeftX = cx + sagitta - R;
        const cRightX = cx - sagitta + R;
        const r2 = R * R;
        for (let y = Math.round(cy - lensHalfH); y <= Math.round(cy + lensHalfH); y++) {
          const dy = y - cy;
          const dy2 = dy * dy;
          for (let x = cx - sagitta - 1; x <= cx + sagitta + 1; x++) {
            const dxL = x - cLeftX;
            const dxR = x - cRightX;
            if (dxL * dxL + dy2 <= r2 && dxR * dxR + dy2 <= r2) {
              this.setWorldCell(x, y, MAT_DIELECTRIC, nLens);
            }
          }
        }
        const fApprox = R / (2 * Math.max(0.25, nLens - 1));
        this.addProbe(cx + fApprox, cy, 'P1');
        for (let i = 0; i < 95; i++) this.stepSingle();
      } else if (name === 'parabolic_dish') {
        const vx = Math.round(w * 0.14);
        const vy = cy;
        const f = Math.max(24, Math.round(h * 0.17));
        const halfSpan = Math.round(h * 0.36);
        const steps = Math.max(260, Math.round(halfSpan * 4));
        for (let i = 0; i <= steps; i++) {
          const y = vy - halfSpan + (2 * halfSpan * i) / steps;
          const dy = y - vy;
          const x = vx + (dy * dy) / (4 * f);
          this.paintBrush(x, y, 2.0, 'wall');
        }
        this.addSource(vx + f, vy, { amp: 1.25 });
        this.addProbe(w * 0.76, cy, 'P1');
        for (let i = 0; i < 85; i++) this.stepSingle();
      } else if (name === 'whispering_gallery') {
        const cx = w * 0.5;
        const R = Math.min(w, h) * 0.40;
        const steps = 360;
        for (let i = 0; i < steps; i++) {
          const theta = (2 * Math.PI * i) / steps;
          this.paintBrush(cx + Math.cos(theta) * R, cy + Math.sin(theta) * R, 2.4, 'wall');
        }
        this.addSource(cx + R * 0.72, cy, { amp: 1.0 });
        this.addProbe(cx - R * 0.70, cy, 'P1');
        for (let i = 0; i < 110; i++) this.stepSingle();
      } else {
        this.addProbe(w * 0.62, cy, 'P1');
        this.addPulse(w * 0.36, cy, 5, 2.0);
        for (let i = 0; i < 12; i++) this.stepSingle();
      }

      this.initParticles(this.particleCount);
    }

    step(substeps = 2) {
      const n = Math.max(1, substeps);
      for (let i = 0; i < n; i++) {
        this.stepSingle();
      }
      this.updateParticles(n);
      for (const p of this.probes) {
        this.getProbeValue(p);
      }
    }

    stepSingle() {
      if (this.solverMode === 'maxwell_tmz') {
        this._stepMaxwellTMz();
        return;
      }
      const w = this.width;
      const h = this.height;
      const uPrev = this.uPrev;
      const uCurr = this.uCurr;
      const uNext = this.uNext;
      const energy = this.energy;
      const material = this.material;
      const invN2 = this.invN2;
      const borderDamp = this.borderDamp;
      const c0Sq = this.c0Sq;
      const c0 = Math.sqrt(c0Sq);
      const globalDamp = this.damping;

      this.time += 1;

      // Interior 5-point FDTD update
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const idx = row + x;
          const mat = material[idx];
          if (mat === MAT_WALL) {
            uNext[idx] = 0;
            energy[idx] *= 0.85;
            continue;
          }
          const lap =
            uCurr[idx - 1] +
            uCurr[idx + 1] +
            uCurr[idx - w] +
            uCurr[idx + w] -
            4.0 * uCurr[idx];
          const matDamp = mat === MAT_ABSORBER ? 0.86 : 1.0;
          const damp = borderDamp[idx] * globalDamp * matDamp;
          let val = (2.0 * uCurr[idx] - uPrev[idx] + c0Sq * invN2[idx] * lap) * damp;
          if (val > 4.0) val = 4.0;
          else if (val < -4.0) val = -4.0;
          uNext[idx] = val;
          energy[idx] = energy[idx] * 0.94 + val * val * 0.06;
        }
      }

      // Open-space 1st-order Mur outflow ABC on all 4 outer edges
      const murScale = 0.94;
      for (let x = 1; x < w - 1; x++) {
        // Top edge y = 0
        let vTop = (uCurr[x] + c0 * (uCurr[w + x] - uCurr[x])) * murScale;
        if (vTop > 4.0) vTop = 4.0; else if (vTop < -4.0) vTop = -4.0;
        uNext[x] = vTop;
        energy[x] = energy[x] * 0.94 + vTop * vTop * 0.06;

        // Bottom edge y = h - 1
        const bIdx = (h - 1) * w + x;
        let vBot = (uCurr[bIdx] + c0 * (uCurr[bIdx - w] - uCurr[bIdx])) * murScale;
        if (vBot > 4.0) vBot = 4.0; else if (vBot < -4.0) vBot = -4.0;
        uNext[bIdx] = vBot;
        energy[bIdx] = energy[bIdx] * 0.94 + vBot * vBot * 0.06;
      }
      for (let y = 1; y < h - 1; y++) {
        const lIdx = y * w;
        let vL = (uCurr[lIdx] + c0 * (uCurr[lIdx + 1] - uCurr[lIdx])) * murScale;
        if (vL > 4.0) vL = 4.0; else if (vL < -4.0) vL = -4.0;
        uNext[lIdx] = vL;
        energy[lIdx] = energy[lIdx] * 0.94 + vL * vL * 0.06;

        const rIdx = lIdx + (w - 1);
        let vR = (uCurr[rIdx] + c0 * (uCurr[rIdx - 1] - uCurr[rIdx])) * murScale;
        if (vR > 4.0) vR = 4.0; else if (vR < -4.0) vR = -4.0;
        uNext[rIdx] = vR;
        energy[rIdx] = energy[rIdx] * 0.94 + vR * vR * 0.06;
      }
      // Corner damping average
      uNext[0] = (uNext[1] + uNext[w]) * 0.45;
      uNext[w - 1] = (uNext[w - 2] + uNext[2 * w - 1]) * 0.45;
      uNext[(h - 1) * w] = (uNext[(h - 1) * w + 1] + uNext[(h - 2) * w]) * 0.45;
      uNext[h * w - 1] = (uNext[h * w - 2] + uNext[(h - 1) * w - 1]) * 0.45;

      // Apply CW sources that fall inside the active sliding window
      const angleRad = (this.beamAngleDeg * Math.PI) / 180;
      const sinTheta = Math.sin(angleRad);
      const ox = this.originX;
      const oy = this.originY;

      for (let i = 0; i < this.sources.length; i++) {
        const src = this.sources[i];
        const sx = Math.round(src.x) - ox;
        const sy = Math.round(src.y) - oy;
        if (sx < 1 || sx >= w - 1 || sy < 1 || sy >= h - 1) continue;
        const idx = sy * w + sx;
        if (material[idx] === MAT_WALL) continue;

        const omega = src.freq !== null ? src.freq : this.frequency;
        let phase = src.phaseOffset || 0;
        if (src.isPhasedArray) {
          const k = omega / c0;
          phase = -k * (src.y - src.centerY) * sinTheta;
        }
        const drive = Math.sin(omega * this.time - phase) * src.amp * this.sourceAmp;
        let nv = uNext[idx] + drive;
        if (nv > 4.0) nv = 4.0;
        else if (nv < -4.0) nv = -4.0;
        uNext[idx] = nv;
        energy[idx] = energy[idx] * 0.90 + nv * nv * 0.10;
      }

      // Swap buffers
      this.uPrev = uCurr;
      this.uCurr = uNext;
      this.uNext = uPrev;
    }

    _stepMaxwellTMz() {
      const w = this.width;
      const h = this.height;
      const Ez = this.uCurr;
      const EzNext = this.uNext;
      const Hx = this.Hx;
      const Hy = this.Hy;
      const energy = this.energy;
      const material = this.material;
      const invN2 = this.invN2;
      const borderDamp = this.borderDamp;
      const c0 = Math.sqrt(this.c0Sq);
      const cYee = c0 * 0.92; // strictly < 1/sqrt(2) ≈ 0.7071 for 2D Yee CFL stability
      const globalDamp = this.damping;

      this.time += 1;

      // 1. Update Hx(i, j+1/2) and Hy(i+1/2, j) from curl(Ez)
      for (let y = 0; y < h - 1; y++) {
        const row = y * w;
        for (let x = 0; x < w - 1; x++) {
          const idx = row + x;
          const damp = borderDamp[idx] * globalDamp;
          Hx[idx] = (Hx[idx] - cYee * (Ez[idx + w] - Ez[idx])) * damp;
          Hy[idx] = (Hy[idx] + cYee * (Ez[idx + 1] - Ez[idx])) * damp;
        }
      }

      // 2. Update Ez(i, j) from curl(H)
      for (let y = 1; y < h - 1; y++) {
        const row = y * w;
        for (let x = 1; x < w - 1; x++) {
          const idx = row + x;
          const mat = material[idx];
          if (mat === MAT_WALL) {
            EzNext[idx] = 0;
            energy[idx] *= 0.85;
            continue;
          }
          const curlH = (Hy[idx] - Hy[idx - 1]) - (Hx[idx] - Hx[idx - w]);
          const matDamp = mat === MAT_ABSORBER ? 0.86 : 1.0;
          const damp = borderDamp[idx] * globalDamp * matDamp;
          const invEps = invN2[idx];
          let eVal = (Ez[idx] + cYee * invEps * curlH) * damp;
          if (eVal > 4.0) eVal = 4.0;
          else if (eVal < -4.0) eVal = -4.0;
          EzNext[idx] = eVal;
          const hx = Hx[idx];
          const hy = Hy[idx];
          const emE = 0.5 * (eVal * eVal / Math.max(0.1, invEps) + hx * hx + hy * hy);
          energy[idx] = energy[idx] * 0.94 + emE * 0.06;
        }
      }

      // 3. First-order Mur outflow ABC on all 4 outer edges
      const murScale = 0.94;
      for (let x = 1; x < w - 1; x++) {
        let vTop = (Ez[x] + cYee * (Ez[w + x] - Ez[x])) * murScale;
        if (vTop > 4.0) vTop = 4.0; else if (vTop < -4.0) vTop = -4.0;
        EzNext[x] = vTop;
        const bIdx = (h - 1) * w + x;
        let vBot = (Ez[bIdx] + cYee * (Ez[bIdx - w] - Ez[bIdx])) * murScale;
        if (vBot > 4.0) vBot = 4.0; else if (vBot < -4.0) vBot = -4.0;
        EzNext[bIdx] = vBot;
      }
      for (let y = 1; y < h - 1; y++) {
        const lIdx = y * w;
        let vL = (Ez[lIdx] + cYee * (Ez[lIdx + 1] - Ez[lIdx])) * murScale;
        if (vL > 4.0) vL = 4.0; else if (vL < -4.0) vL = -4.0;
        EzNext[lIdx] = vL;
        const rIdx = lIdx + (w - 1);
        let vR = (Ez[rIdx] + cYee * (Ez[rIdx - 1] - Ez[rIdx])) * murScale;
        if (vR > 4.0) vR = 4.0; else if (vR < -4.0) vR = -4.0;
        EzNext[rIdx] = vR;
      }
      EzNext[0] = (EzNext[1] + EzNext[w]) * 0.45;
      EzNext[w - 1] = (EzNext[w - 2] + EzNext[2 * w - 1]) * 0.45;
      EzNext[(h - 1) * w] = (EzNext[(h - 1) * w + 1] + EzNext[(h - 2) * w]) * 0.45;
      EzNext[h * w - 1] = (EzNext[h * w - 2] + EzNext[(h - 1) * w - 1]) * 0.45;

      // 4. Soft CW sources on Ez
      const angleRad = (this.beamAngleDeg * Math.PI) / 180;
      const sinTheta = Math.sin(angleRad);
      const ox = this.originX;
      const oy = this.originY;
      for (let i = 0; i < this.sources.length; i++) {
        const src = this.sources[i];
        const sx = Math.round(src.x) - ox;
        const sy = Math.round(src.y) - oy;
        if (sx < 1 || sx >= w - 1 || sy < 1 || sy >= h - 1) continue;
        const idx = sy * w + sx;
        if (material[idx] === MAT_WALL) continue;
        const omega = src.freq !== null ? src.freq : this.frequency;
        let phase = src.phaseOffset || 0;
        if (src.isPhasedArray) {
          const k = omega / cYee;
          phase = -k * (src.y - src.centerY) * sinTheta;
        }
        const drive = Math.sin(omega * this.time - phase) * src.amp * this.sourceAmp * 0.65;
        let nv = EzNext[idx] + drive;
        if (nv > 4.0) nv = 4.0; else if (nv < -4.0) nv = -4.0;
        EzNext[idx] = nv;
        energy[idx] = energy[idx] * 0.90 + 0.5 * nv * nv * 0.10;
      }

      // 5. Swap buffers (keep 3 distinct Float32Array instances)
      const oldPrev = this.uPrev;
      this.uPrev = Ez;
      this.uCurr = EzNext;
      this.uNext = oldPrev;
    }

    updateParticles(dtFactor = 2) {
      const w = this.width;
      const h = this.height;
      const uCurr = this.uCurr;
      const energy = this.energy;
      const material = this.material;
      const particles = this.particles;
      const driftScale = 0.22 * dtFactor;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const ix = p.x | 0;
        const iy = p.y | 0;
        if (ix < 2 || ix >= w - 2 || iy < 2 || iy >= h - 2) {
          p.x = 6 + Math.random() * (w - 12);
          p.y = 6 + Math.random() * (h - 12);
          p.vx *= 0.2;
          p.vy *= 0.2;
          continue;
        }

        const idx = iy * w + ix;
        if (material[idx] === MAT_WALL) {
          p.x = 6 + Math.random() * (w - 12);
          p.y = 6 + Math.random() * (h - 12);
          p.vx = 0;
          p.vy = 0;
          continue;
        }

        const duDx = (uCurr[idx + 1] - uCurr[idx - 1]) * 0.5;
        const duDy = (uCurr[idx + w] - uCurr[idx - w]) * 0.5;
        const e = energy[idx];
        const deDx = (energy[idx + 1] - energy[idx - 1]) * 0.5;
        const deDy = (energy[idx + w] - energy[idx - w]) * 0.5;

        p.vx = p.vx * 0.91 + (duDx * driftScale + deDx * 0.08);
        p.vy = p.vy * 0.91 + (duDy * driftScale + deDy * 0.08);

        const spd2 = p.vx * p.vx + p.vy * p.vy;
        if (spd2 > 4.0) {
          const inv = 2.0 / Math.sqrt(spd2);
          p.vx *= inv;
          p.vy *= inv;
        }

        p.x += p.vx + (e < 0.002 ? (Math.random() - 0.5) * 0.06 : 0);
        p.y += p.vy + (e < 0.002 ? (Math.random() - 0.5) * 0.06 : 0);

        if (p.x < 3) p.x = w - 4;
        else if (p.x > w - 4) p.x = 3;
        if (p.y < 3) p.y = h - 4;
        else if (p.y > h - 4) p.y = 3;
      }
    }

    removeSource(index) {
      if (index < 0 || index >= this.sources.length) return false;
      this.pushUndo();
      this.sources.splice(index, 1);
      this.phasedArrayMeta = null;
      return true;
    }

    exportState() {
      const cells = [];
      for (const chunk of this.worldChunks.values()) {
        const baseX = chunk.cx * CHUNK_SIZE;
        const baseY = chunk.cy * CHUNK_SIZE;
        for (let ly = 0; ly < CHUNK_SIZE; ly++) {
          const row = ly * CHUNK_SIZE;
          for (let lx = 0; lx < CHUNK_SIZE; lx++) {
            const idx = row + lx;
            const mat = chunk.mat[idx];
            if (mat !== MAT_AIR) {
              cells.push([baseX + lx, baseY + ly, mat, Number(chunk.invN2[idx].toFixed(4))]);
            }
          }
        }
      }
      return {
        version: 1,
        mode: '2d',
        width: this.width,
        height: this.height,
        originX: this.originX,
        originY: this.originY,
        frequency: this.frequency,
        sourceAmp: this.sourceAmp,
        damping: this.damping,
        beamAngleDeg: this.beamAngleDeg,
        refractiveIndex: this.refractiveIndex,
        solverMode: this.solverMode,
        currentPreset: this.currentPreset,
        sources: this.sources.map((s) => ({ ...s })),
        probes: this.probes.map((p) => ({ ...p })),
        cells
      };
    }

    importState(data) {
      if (!data || data.mode !== '2d') return false;
      this.pushUndo();
      this.clearAll();
      this.resizeGrid(data.width || 640, data.height || 480);
      this.originX = Math.round(data.originX || 0);
      this.originY = Math.round(data.originY || 0);
      this.homeCenter = { x: this.originX + this.width * 0.5, y: this.originY + this.height * 0.5 };
      if (Number.isFinite(Number(data.frequency))) this.frequency = Number(data.frequency);
      if (Number.isFinite(Number(data.sourceAmp))) this.sourceAmp = Number(data.sourceAmp);
      if (Number.isFinite(Number(data.damping))) this.damping = Number(data.damping);
      if (Number.isFinite(Number(data.beamAngleDeg))) this.beamAngleDeg = Number(data.beamAngleDeg);
      if (Number.isFinite(Number(data.refractiveIndex))) this.refractiveIndex = Number(data.refractiveIndex);
      if (data.solverMode === 'maxwell_tmz' || data.solverMode === 'scalar') this.solverMode = data.solverMode;
      this.currentPreset = data.currentPreset || 'custom';

      if (Array.isArray(data.cells)) {
        for (let i = 0; i < data.cells.length; i++) {
          const c = data.cells[i];
          if (!Array.isArray(c) || c.length < 3) continue;
          const [wx, wy, mat, invN2] = c;
          const n = mat === MAT_DIELECTRIC && invN2 > 0 ? Math.sqrt(1 / invN2) : this.refractiveIndex;
          this.setWorldCell(wx, wy, mat, n);
        }
      }
      if (Array.isArray(data.sources)) {
        this.sources = data.sources.map((s) => ({ ...s }));
      }
      if (Array.isArray(data.probes)) {
        this.probes = data.probes.map((p) => ({ ...p }));
      }
      this.phasedArrayMeta = null;
      this.syncWindowMaterials();
      this.clearWaves();
      return true;
    }
  }

  WaveSim.MAT_AIR = MAT_AIR;
  WaveSim.MAT_WALL = MAT_WALL;
  WaveSim.MAT_DIELECTRIC = MAT_DIELECTRIC;
  WaveSim.MAT_ABSORBER = MAT_ABSORBER;
  WaveSim.CHUNK_SIZE = CHUNK_SIZE;
  WaveSim.MAX_PROBES = MAX_PROBES;

  if (typeof global !== 'undefined') {
    global.WaveSim = WaveSim;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WaveSim;
  }
})(typeof window !== 'undefined' ? window : globalThis);
