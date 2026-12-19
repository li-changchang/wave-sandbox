(function (global) {
  'use strict';

  const MAX_SOURCES = 16;
  const MAX_PROBES_3D = 6;
  const PARTICLE_COUNT = 2400;
  const PROBE_COLORS_LIGHT = [
    [0.02, 0.59, 0.41, 0.98], // emerald
    [0.01, 0.52, 0.78, 0.98], // blue
    [0.85, 0.47, 0.02, 0.98], // amber
    [0.86, 0.15, 0.47, 0.98], // magenta
    [0.49, 0.23, 0.93, 0.98], // purple
    [0.06, 0.46, 0.43, 0.98]  // teal
  ];
  const PROBE_COLORS_DARK = [
    [0.22, 0.95, 0.66, 0.98], // emerald
    [0.22, 0.74, 0.97, 0.98], // sky
    [0.98, 0.75, 0.14, 0.98], // amber
    [1.00, 0.28, 0.60, 0.98], // magenta
    [0.65, 0.55, 0.98, 0.98], // violet
    [0.18, 0.83, 0.75, 0.98]  // cyan-teal
  ];

  function halfToFloat(h) {
    const s = (h & 0x8000) >> 15;
    const e = (h & 0x7c00) >> 10;
    const f = h & 0x03ff;
    if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
    if (e === 0x1f) return f ? NaN : (s ? -Infinity : Infinity);
    return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
  }

  // --- Minimal zero-dependency column-major mat4 helpers ---
  function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function mat4LookAt(eye, target, up) {
    let zx = eye[0] - target[0];
    let zy = eye[1] - target[1];
    let zz = eye[2] - target[2];
    let len = Math.hypot(zx, zy, zz) || 1;
    zx /= len; zy /= len; zz /= len;

    let xx = up[1] * zz - up[2] * zy;
    let xy = up[2] * zx - up[0] * zz;
    let xz = up[0] * zy - up[1] * zx;
    len = Math.hypot(xx, xy, xz) || 1;
    xx /= len; xy /= len; xz /= len;

    const yx = zy * xz - zz * xy;
    const yy = zz * xx - zx * xz;
    const yz = zx * xy - zy * xx;

    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function mat4Mul(a, b) {
    const out = new Float32Array(16);
    for (let col = 0; col < 4; col++) {
      const b0 = b[col * 4];
      const b1 = b[col * 4 + 1];
      const b2 = b[col * 4 + 2];
      const b3 = b[col * 4 + 3];
      out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
      out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
      out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function mat4Invert(m) {
    const out = new Float32Array(16);
    const a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3];
    const a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7];
    const a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (Math.abs(det) < 1e-12) return null;
    det = 1.0 / det;

    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }

  function transformVec4(m, v) {
    return [
      m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12] * v[3],
      m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13] * v[3],
      m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14] * v[3],
      m[3] * v[0] + m[7] * v[1] + m[11] * v[2] + m[15] * v[3]
    ];
  }

  function compileShader(gl, type, source) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'Shader compile error';
      gl.deleteShader(sh);
      throw new Error(log);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'Program link error';
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    return prog;
  }

  class WaveEngine3D {
    constructor(canvas, options) {
      this.canvas = canvas;
      const opts = options || {};
      const initSize = Number(opts.defaultGrid) ? Math.max(24, Math.min(192, Math.round(Number(opts.defaultGrid)))) : 96;
      this.maxDpr = Number(opts.maxDpr) ? Math.max(1, Math.min(2, Number(opts.maxDpr))) : 2;
      this.gl = null;
      this.precisionLabel = 'N/A';
      this.ready = false;
      this.errorMessage = '';

      this.viewW = 1280;
      this.viewH = 720;
      this.dpr = 1;

      this.gridSize = [initSize, initSize, initSize];
      this.layout = window.WavePresets3D.computeAtlasLayout(initSize, initSize, initSize);
      this.stateFormat = null;

      this.time = 0;
      this.currentPreset = 'phased_3d';
      this.sources = [];
      this.materialData = null;
      this.undoStack3d = [];
      this.redoStack3d = [];
      this.maxHistory3d = 30;
      this.shapePreview3d = null;
      const halfSize = Math.floor(initSize / 2);
      const probeZ = Math.min(initSize - 4, Math.round(initSize * 0.65));
      this.probes3d = [{ x: halfSize, y: halfSize, z: probeZ, label: 'P1', value: 0, energy: 0 }];
      this._probeBufF32 = new Float32Array(MAX_PROBES_3D * 4);
      this._probeBufU16 = new Uint16Array(MAX_PROBES_3D * 4);
      this._lineBuf = new Float32Array(2048 * 7);
      this._pboSlots = null;
      this._pboWriteIdx = 0;

      // Simulation & render params (white default canvas background)
      this.params = {
        azimuth: 18,
        elevation: 12,
        frequency: 0.28,
        sourceAmp: 1.0,
        damping: 0.994,
        gain: 1.45,
        renderMode: 0, // 0: vol+slice, 1: vol only, 2: slice only
        sliceAxis: 1,  // 0: X, 1: Y, 2: Z
        slicePos: halfSize,
        cmap: 0,
        showParticles: true,
        showWireframe: true,
        autoRotate: true,
        bgColor: [244 / 255, 246 / 255, 251 / 255],
        isLightBg: true,
        wallAlpha: 0.62,
        cutaway: 0
      };

      // Camera orbit state
      this.cam = {
        yaw: 0.72,
        pitch: 0.40,
        distance: 2.35,
        target: [0, 0, 0],
        defaultYaw: 0.72,
        defaultPitch: 0.40,
        defaultDistance: 2.35
      };

      this.pendingPulse = null;
      this.srcPosBuf = new Float32Array(MAX_SOURCES * 4);
      this.srcCfgBuf = new Float32Array(MAX_SOURCES * 4);
      this.pingPong = 0;
      this.viewProj = new Float32Array(16);
      this.invViewProj = new Float32Array(16);

      this._initGL();
    }

    _initGL() {
      const gl = this.canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      });
      if (!gl) {
        this.errorMessage = '当前浏览器或设备不支持 WebGL2，无法运行 3D GPU 体积波动求解器。';
        return;
      }
      this.gl = gl;
      this.maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      if (this.layout.atlasW > this.maxTexSize || this.layout.atlasH > this.maxTexSize) {
        const fallbacks = [96, 64];
        for (const fb of fallbacks) {
          const fbLayout = window.WavePresets3D.computeAtlasLayout(fb, fb, fb);
          if (fbLayout.atlasW <= this.maxTexSize && fbLayout.atlasH <= this.maxTexSize) {
            this.gridSize = [fb, fb, fb];
            this.layout = fbLayout;
            this.params.slicePos = Math.round((fb - 1) * 0.5);
            break;
          }
        }
      }

      // Negotiate float render target format
      const extColorFloat = gl.getExtension('EXT_color_buffer_float');
      const extColorHalf = gl.getExtension('EXT_color_buffer_half_float');
      const extFloatLinear = gl.getExtension('OES_texture_float_linear');

      const candidates = [];
      if (extColorFloat && extFloatLinear) {
        candidates.push({ internalFormat: gl.RGBA32F, type: gl.FLOAT, label: 'FP32' });
      }
      if (extColorFloat || extColorHalf) {
        candidates.push({ internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT, label: 'FP16' });
      }

      const { atlasW, atlasH } = this.layout;
      let chosen = null;
      for (const c of candidates) {
        const test = this._createStateTarget(c.internalFormat, c.type, atlasW, atlasH);
        if (test.complete) {
          chosen = { ...c, first: test };
          break;
        } else {
          gl.deleteFramebuffer(test.fbo);
          gl.deleteTexture(test.tex);
        }
      }

      if (!chosen) {
        this.errorMessage = '当前 GPU 不支持 WebGL2 浮点帧缓冲（RGBA32F / RGBA16F），请尝试更新显卡驱动或更换 Chrome / Edge。';
        return;
      }

      this.stateFormat = { internalFormat: chosen.internalFormat, type: chosen.type };
      this.stateA = { fbo: chosen.first.fbo, tex: chosen.first.tex };
      const second = this._createStateTarget(chosen.internalFormat, chosen.type, atlasW, atlasH);
      this.stateB = { fbo: second.fbo, tex: second.tex };
      this.precisionLabel = chosen.label;

      // Material atlas texture (RGBA8)
      this.matTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, this.matTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, atlasW, atlasH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

      // Async double-buffered PBOs for non-blocking probe readback
      if (gl.PIXEL_PACK_BUFFER && typeof gl.fenceSync === 'function' && typeof gl.getBufferSubData === 'function') {
        const byteCap = MAX_PROBES_3D * 16;
        this._pboSlots = [0, 1].map(() => {
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
          gl.bufferData(gl.PIXEL_PACK_BUFFER, byteCap, gl.STREAM_READ);
          return { buf, sync: null, count: 0, pending: false };
        });
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      }

      // Compile programs
      const sh = window.WaveShaders3D;
      this.progFDTD = createProgram(gl, sh.FULLSCREEN_VS, sh.FDTD_3D_FS);
      this.progVol = createProgram(gl, sh.FULLSCREEN_VS, sh.VOLUME_FS);
      this.progPart = createProgram(gl, sh.PARTICLE_VS, sh.PARTICLE_FS);
      this.progLine = createProgram(gl, sh.LINE_VS, sh.LINE_FS);

      // Cache uniform locations
      this.uFDTD = {
        uStateTex: gl.getUniformLocation(this.progFDTD, 'uStateTex'),
        uMatTex: gl.getUniformLocation(this.progFDTD, 'uMatTex'),
        uGridSize: gl.getUniformLocation(this.progFDTD, 'uGridSize'),
        uAtlasTiles: gl.getUniformLocation(this.progFDTD, 'uAtlasTiles'),
        uGlobalDamp: gl.getUniformLocation(this.progFDTD, 'uGlobalDamp'),
        uTime: gl.getUniformLocation(this.progFDTD, 'uTime'),
        uSrcPos: gl.getUniformLocation(this.progFDTD, 'uSrcPos[0]'),
        uSrcCfg: gl.getUniformLocation(this.progFDTD, 'uSrcCfg[0]'),
        uPulsePos: gl.getUniformLocation(this.progFDTD, 'uPulsePos'),
        uPulseAmp: gl.getUniformLocation(this.progFDTD, 'uPulseAmp')
      };

      this.uVol = {
        uStateTex: gl.getUniformLocation(this.progVol, 'uStateTex'),
        uMatTex: gl.getUniformLocation(this.progVol, 'uMatTex'),
        uGridSize: gl.getUniformLocation(this.progVol, 'uGridSize'),
        uAtlasTiles: gl.getUniformLocation(this.progVol, 'uAtlasTiles'),
        uAtlasSize: gl.getUniformLocation(this.progVol, 'uAtlasSize'),
        uBoxHalf: gl.getUniformLocation(this.progVol, 'uBoxHalf'),
        uInvViewProj: gl.getUniformLocation(this.progVol, 'uInvViewProj'),
        uRenderMode: gl.getUniformLocation(this.progVol, 'uRenderMode'),
        uSliceAxis: gl.getUniformLocation(this.progVol, 'uSliceAxis'),
        uSlicePos: gl.getUniformLocation(this.progVol, 'uSlicePos'),
        uCmap: gl.getUniformLocation(this.progVol, 'uCmap'),
        uGain: gl.getUniformLocation(this.progVol, 'uGain'),
        uWallAlpha: gl.getUniformLocation(this.progVol, 'uWallAlpha'),
        uCutaway: gl.getUniformLocation(this.progVol, 'uCutaway'),
        uBgColor: gl.getUniformLocation(this.progVol, 'uBgColor'),
        uIsLightBg: gl.getUniformLocation(this.progVol, 'uIsLightBg')
      };

      this.uPart = {
        uStateTex: gl.getUniformLocation(this.progPart, 'uStateTex'),
        uGridSize: gl.getUniformLocation(this.progPart, 'uGridSize'),
        uAtlasTiles: gl.getUniformLocation(this.progPart, 'uAtlasTiles'),
        uAtlasSize: gl.getUniformLocation(this.progPart, 'uAtlasSize'),
        uBoxHalf: gl.getUniformLocation(this.progPart, 'uBoxHalf'),
        uViewProj: gl.getUniformLocation(this.progPart, 'uViewProj'),
        uTime: gl.getUniformLocation(this.progPart, 'uTime'),
        uGain: gl.getUniformLocation(this.progPart, 'uGain'),
        uCmap: gl.getUniformLocation(this.progPart, 'uCmap'),
        uIsLightBg: gl.getUniformLocation(this.progPart, 'uIsLightBg'),
        uDpr: gl.getUniformLocation(this.progPart, 'uDpr')
      };

      this.uLine = {
        uViewProj: gl.getUniformLocation(this.progLine, 'uViewProj'),
        uPointSize: gl.getUniformLocation(this.progLine, 'uPointSize'),
        uIsPoint: gl.getUniformLocation(this.progLine, 'uIsPoint')
      };

      // Empty VAO for gl_VertexID fullscreen triangle
      this.emptyVao = gl.createVertexArray();

      // Particle buffer (2400 particles)
      this._initParticles();

      // Dynamic line/point buffer (wireframe + axes + slice frame + source dots)
      this.lineVao = gl.createVertexArray();
      this.lineVbo = gl.createBuffer();
      gl.bindVertexArray(this.lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVbo);
      gl.bufferData(gl.ARRAY_BUFFER, 2048 * 7 * 4, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
      gl.bindVertexArray(null);

      this.ready = true;
      this.resize();
      this.loadPreset('phased_3d');
    }

    _createStateTarget(internalFormat, type, w, h) {
      const gl = this.gl;
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);

      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fbo, complete };
    }

    _initParticles() {
      const gl = this.gl;
      const data = new Float32Array(PARTICLE_COUNT * 4);
      for (let i = 0; i < PARTICLE_COUNT; i++) {
        data[i * 4] = 0.08 + Math.random() * 0.84;
        data[i * 4 + 1] = 0.08 + Math.random() * 0.84;
        data[i * 4 + 2] = 0.08 + Math.random() * 0.84;
        data[i * 4 + 3] = Math.random() * Math.PI * 2;
      }
      this.partVao = gl.createVertexArray();
      this.partVbo = gl.createBuffer();
      gl.bindVertexArray(this.partVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.partVbo);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 16, 12);
      gl.bindVertexArray(null);
    }

    getCapabilities() {
      return {
        ready: this.ready,
        precision: this.precisionLabel,
        errorMessage: this.errorMessage,
        gridSize: this.gridSize.slice()
      };
    }

    resizeSpace(nx, ny, nz) {
      if (!this.ready) return null;
      const newLayout = window.WavePresets3D.computeAtlasLayout(nx, ny, nz);
      if (newLayout.atlasW > this.maxTexSize || newLayout.atlasH > this.maxTexSize) {
        return null;
      }
      const gl = this.gl;
      const { atlasW, atlasH } = newLayout;
      const { internalFormat, type } = this.stateFormat;

      // Reallocate ping-pong state textures
      for (const target of [this.stateA, this.stateB]) {
        gl.bindTexture(gl.TEXTURE_2D, target.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, atlasW, atlasH, 0, gl.RGBA, type, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.tex, 0);
        const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        if (!ok) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          return null;
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // Reallocate material atlas
      gl.bindTexture(gl.TEXTURE_2D, this.matTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, atlasW, atlasH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);

      this.gridSize = [newLayout.nx, newLayout.ny, newLayout.nz];
      this.layout = newLayout;
      this._resetPboSlots();
      return this.loadPreset(this.currentPreset);
    }

    _resetPboSlots() {
      if (!this._pboSlots || !this.gl) return;
      const gl = this.gl;
      for (let i = 0; i < this._pboSlots.length; i++) {
        const slot = this._pboSlots[i];
        if (slot.sync && typeof gl.deleteSync === 'function') gl.deleteSync(slot.sync);
        slot.sync = null;
        slot.count = 0;
        slot.pending = false;
      }
      this._pboWriteIdx = 0;
    }

    _disablePboFallback() {
      if (!this._pboSlots || !this.gl) return;
      const gl = this.gl;
      for (let i = 0; i < this._pboSlots.length; i++) {
        const slot = this._pboSlots[i];
        if (slot.sync && typeof gl.deleteSync === 'function') gl.deleteSync(slot.sync);
        if (slot.buf && typeof gl.deleteBuffer === 'function') gl.deleteBuffer(slot.buf);
      }
      this._pboSlots = null;
      this._pboWriteIdx = 0;
    }

    resize() {
      if (!this.gl) return;
      this.viewW = Math.max(1, window.innerWidth);
      this.viewH = Math.max(1, window.innerHeight);
      this.dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr || 2);
      this.canvas.width = Math.floor(this.viewW * this.dpr);
      this.canvas.height = Math.floor(this.viewH * this.dpr);
      this._updateMatrices();
    }

    _updateMatrices() {
      const c = this.cam;
      const cp = Math.cos(c.pitch);
      const sp = Math.sin(c.pitch);
      const cy = Math.cos(c.yaw);
      const sy = Math.sin(c.yaw);
      const eye = [
        c.target[0] + c.distance * cp * sy,
        c.target[1] + c.distance * sp,
        c.target[2] + c.distance * cp * cy
      ];
      const view = mat4LookAt(eye, c.target, [0, 1, 0]);
      const aspect = this.viewW / Math.max(1, this.viewH);
      const proj = mat4Perspective((44 * Math.PI) / 180, aspect, 0.1, 25.0);
      this.viewProj = mat4Mul(proj, view);
      const inv = mat4Invert(this.viewProj);
      if (inv) this.invViewProj = inv;
    }

    orbit(dYaw, dPitch) {
      this.cam.yaw += dYaw;
      this.cam.pitch = Math.max(-1.45, Math.min(1.45, this.cam.pitch + dPitch));
      this._updateMatrices();
    }

    pan(dxPx, dyPx) {
      const scale = this.cam.distance * 0.0014;
      const cy = Math.cos(this.cam.yaw);
      const sy = Math.sin(this.cam.yaw);
      const sp = Math.sin(this.cam.pitch);
      const cp = Math.cos(this.cam.pitch);
      const rx = cy, ry = 0, rz = -sy;
      const ux = -sp * sy, uy = cp, uz = -sp * cy;
      this.cam.target[0] += (-dxPx * rx + dyPx * ux) * scale;
      this.cam.target[1] += (-dxPx * ry + dyPx * uy) * scale;
      this.cam.target[2] += (-dxPx * rz + dyPx * uz) * scale;
      for (let i = 0; i < 3; i++) {
        this.cam.target[i] = Math.max(-0.85, Math.min(0.85, this.cam.target[i]));
      }
      this._updateMatrices();
    }

    zoom(factor) {
      this.cam.distance = Math.max(0.95, Math.min(5.0, this.cam.distance * factor));
      this._updateMatrices();
    }

    resetCamera() {
      this.cam.yaw = this.cam.defaultYaw;
      this.cam.pitch = this.cam.defaultPitch;
      this.cam.distance = this.cam.defaultDistance;
      this.cam.target = [0, 0, 0];
      this._updateMatrices();
    }

    setCameraView(view) {
      if (view === 'front') {
        this.cam.yaw = 0;
        this.cam.pitch = 0;
        this.cam.distance = 2.25;
      } else if (view === 'top') {
        this.cam.yaw = 0;
        this.cam.pitch = 1.44;
        this.cam.distance = 2.35;
      } else if (view === 'side') {
        this.cam.yaw = Math.PI * 0.5;
        this.cam.pitch = 0;
        this.cam.distance = 2.25;
      } else {
        // iso / default
        this.cam.yaw = this.cam.defaultYaw;
        this.cam.pitch = this.cam.defaultPitch;
        this.cam.distance = this.cam.defaultDistance;
      }
      this.cam.target = [0, 0, 0];
      this._updateMatrices();
    }

    setParams(partial) {
      Object.assign(this.params, partial);
    }

    clearWaves() {
      if (!this.ready) return;
      const gl = this.gl;
      gl.clearColor(0, 0, 0, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.stateA.fbo);
      gl.viewport(0, 0, this.layout.atlasW, this.layout.atlasH);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.stateB.fbo);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this.time = 0;
    }

    triggerPulse(vx, vy, vz, radius = 3.2, amp = 1.9) {
      const [nx, ny, nz] = this.gridSize;
      const cx = vx !== undefined ? vx : (nx - 1) * 0.5;
      const cy = vy !== undefined ? vy : (ny - 1) * 0.5;
      const cz = vz !== undefined ? vz : (nz - 1) * 0.5;
      this.pendingPulse = {
        x: Math.max(3, Math.min(nx - 4, cx)),
        y: Math.max(3, Math.min(ny - 4, cy)),
        z: Math.max(3, Math.min(nz - 4, cz)),
        radius,
        amp
      };
    }

    pickSliceVoxel(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ndcY = 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2;
      const pNear = transformVec4(this.invViewProj, [ndcX, ndcY, -1, 1]);
      const pFar = transformVec4(this.invViewProj, [ndcX, ndcY, 1, 1]);
      const ro = [pNear[0] / pNear[3], pNear[1] / pNear[3], pNear[2] / pNear[3]];
      const rd = [
        pFar[0] / pFar[3] - ro[0],
        pFar[1] / pFar[3] - ro[1],
        pFar[2] / pFar[3] - ro[2]
      ];
      const len = Math.hypot(rd[0], rd[1], rd[2]) || 1;
      rd[0] /= len; rd[1] /= len; rd[2] /= len;

      const [nx, ny, nz] = this.gridSize;
      const bh = this.layout.boxHalf;

      if (this.params.renderMode === 1) {
        return { x: (nx - 1) * 0.5, y: (ny - 1) * 0.5, z: (nz - 1) * 0.5 };
      }

      const axis = this.params.sliceAxis;
      const axisMax = Math.max(1, this.gridSize[axis] - 1);
      const planeCoord = (this.params.slicePos / axisMax - 0.5) * (2 * bh[axis]);
      if (Math.abs(rd[axis]) > 1e-5) {
        const t = (planeCoord - ro[axis]) / rd[axis];
        if (t > 0) {
          const hx = ro[0] + rd[0] * t;
          const hy = ro[1] + rd[1] * t;
          const hz = ro[2] + rd[2] * t;
          if (Math.abs(hx) <= bh[0] + 0.02 && Math.abs(hy) <= bh[1] + 0.02 && Math.abs(hz) <= bh[2] + 0.02) {
            return {
              x: Math.max(2, Math.min(nx - 3, ((hx + bh[0]) / (2 * bh[0])) * (nx - 1))),
              y: Math.max(2, Math.min(ny - 3, ((hy + bh[1]) / (2 * bh[1])) * (ny - 1))),
              z: Math.max(2, Math.min(nz - 3, ((hz + bh[2]) / (2 * bh[2])) * (nz - 1)))
            };
          }
        }
      }

      const c = [(nx - 1) * 0.5, (ny - 1) * 0.5, (nz - 1) * 0.5];
      c[axis] = Math.max(0, Math.min(this.gridSize[axis] - 1, this.params.slicePos));
      return { x: c[0], y: c[1], z: c[2] };
    }

    loadPreset(name) {
      if (!this.ready) return null;
      const [nx, ny, nz] = this.gridSize;
      const preset = window.WavePresets3D.buildPreset(name, nx, ny, nz);
      this.currentPreset = preset.name;
      this.sources = preset.sources.map((s) => ({ ...s }));
      this.materialData = new Uint8Array(preset.materialData);
      this.undoStack3d = [];
      this.redoStack3d = [];
      this.shapePreview3d = null;
      this.probes3d = [{
        x: Math.round((nx - 1) * 0.5),
        y: Math.round((ny - 1) * 0.5),
        z: Math.max(2, Math.min(nz - 3, Math.round(nz * 0.65))),
        label: 'P1',
        value: 0,
        energy: 0
      }];
      this.layout = preset.layout;

      this.params.azimuth = preset.defaultAzimuth;
      this.params.elevation = preset.defaultElevation;
      this.params.sliceAxis = preset.defaultSliceAxis;
      this.params.slicePos = preset.defaultSlicePos;
      this.params.frequency = preset.defaultFreq;
      this.params.wallAlpha = preset.wallAlpha;
      this.params.cutaway = preset.cutaway;

      this.cam.defaultYaw = preset.defaultCamera.yaw;
      this.cam.defaultPitch = preset.defaultCamera.pitch;
      this.cam.defaultDistance = preset.defaultCamera.distance;
      this.resetCamera();

      this._uploadMaterial();
      this.clearWaves();
      const warmup = nx * ny * nz > 1000000 ? 60 : 45;
      this.step(warmup);
      return preset;
    }

    _uploadMaterial() {
      if (!this.ready || !this.materialData) return;
      const gl = this.gl;
      gl.bindTexture(gl.TEXTURE_2D, this.matTex);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        this.layout.atlasW,
        this.layout.atlasH,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        this.materialData
      );
    }

    _captureDiff(beforeU32, afterU32) {
      let count = 0;
      const len = beforeU32.length;
      for (let i = 0; i < len; i++) {
        if (beforeU32[i] !== afterU32[i]) count++;
      }
      if (count === 0) return null;
      const indices = new Uint32Array(count);
      const prev = new Uint32Array(count);
      const next = new Uint32Array(count);
      let k = 0;
      for (let i = 0; i < len; i++) {
        if (beforeU32[i] !== afterU32[i]) {
          indices[k] = i;
          prev[k] = beforeU32[i];
          next[k] = afterU32[i];
          k++;
        }
      }
      return { indices, prev, next };
    }

    _applyDiff(diff, forward) {
      if (!diff || !this.materialData) return;
      const view = new Uint32Array(this.materialData.buffer, this.materialData.byteOffset, this.materialData.byteLength >> 2);
      const src = forward ? diff.next : diff.prev;
      const indices = diff.indices;
      for (let i = 0; i < indices.length; i++) {
        view[indices[i]] = src[i];
      }
    }

    _pushHistoryEntry(diff, prevSources, nextSources) {
      this.undoStack3d.push({
        diff,
        prevSources: prevSources.map((s) => ({ ...s })),
        nextSources: nextSources.map((s) => ({ ...s }))
      });
      this.redoStack3d = [];
      while (this.undoStack3d.length > this.maxHistory3d) {
        this.undoStack3d.shift();
      }
    }

    pushUndo3d() {
      // Kept for backwards compatibility; prefer _pushHistoryEntry with sparse diffs
      if (!this.materialData) return;
      this._pushHistoryEntry(null, this.sources, this.sources);
    }

    canUndo3d() {
      return this.undoStack3d.length > 0;
    }

    canRedo3d() {
      return this.redoStack3d.length > 0;
    }

    undo3d() {
      if (this.undoStack3d.length === 0) return false;
      const entry = this.undoStack3d.pop();
      this.redoStack3d.push(entry);
      while (this.redoStack3d.length > this.maxHistory3d) {
        this.redoStack3d.shift();
      }
      if (entry.diff) {
        this._applyDiff(entry.diff, false);
        this._uploadMaterial();
      }
      this.sources = entry.prevSources.map((s) => ({ ...s }));
      return true;
    }

    redo3d() {
      if (this.redoStack3d.length === 0) return false;
      const entry = this.redoStack3d.pop();
      this.undoStack3d.push(entry);
      while (this.undoStack3d.length > this.maxHistory3d) {
        this.undoStack3d.shift();
      }
      if (entry.diff) {
        this._applyDiff(entry.diff, true);
        this._uploadMaterial();
      }
      this.sources = entry.nextSources.map((s) => ({ ...s }));
      return true;
    }

    applyShape3d(shape, p0, p1, axis, radius, tool, filled = false, nValue = 1.9) {
      if (!this.ready || !this.materialData) return false;
      const P = window.WavePresets3D;
      const mat =
        tool === 'wall' ? P.MAT_WALL
          : tool === 'dielectric' ? P.MAT_DIELECTRIC
            : tool === 'absorber' ? P.MAT_ABSORBER
              : P.MAT_AIR;
      const beforeU32 = new Uint32Array(this.materialData.slice().buffer);
      if (shape === 'line3d') {
        P.drawLine3d(this.materialData, this.layout, p0, p1, radius, mat, nValue);
      } else if (shape === 'ellipse3d') {
        P.drawEllipse3d(this.materialData, this.layout, p0, p1, axis, radius, mat, nValue, filled);
      } else if (shape === 'ellipsoid3d') {
        P.drawEllipsoid3d(this.materialData, this.layout, p0, p1, axis, radius, mat, nValue, filled);
      } else if (shape === 'box3d') {
        P.drawBox3d(this.materialData, this.layout, p0, p1, axis, radius, mat, nValue, filled);
      }
      const afterU32 = new Uint32Array(this.materialData.buffer, this.materialData.byteOffset, this.materialData.byteLength >> 2);
      const diff = this._captureDiff(beforeU32, afterU32);
      if (diff) {
        this._pushHistoryEntry(diff, this.sources, this.sources);
        this._uploadMaterial();
      }
      return true;
    }

    addSource3d(x, y, z, amp = 1.0, phaseDeg = 0) {
      if (!this.ready) return { ok: false, count: this.sources.length, max: MAX_SOURCES };
      if (this.sources.length >= MAX_SOURCES) {
        return { ok: false, count: this.sources.length, max: MAX_SOURCES };
      }
      const [nx, ny, nz] = this.gridSize;
      const sx = Math.max(2, Math.min(nx - 3, Math.round(Number(x) || 0)));
      const sy = Math.max(2, Math.min(ny - 3, Math.round(Number(y) || 0)));
      const sz = Math.max(2, Math.min(nz - 3, Math.round(Number(z) || 0)));
      const prevSources = this.sources.map((s) => ({ ...s }));
      // Replace any source at the exact same voxel
      this.sources = this.sources.filter((s) => !(s.x === sx && s.y === sy && s.z === sz));
      this.sources.push({
        x: sx,
        y: sy,
        z: sz,
        amp: Math.max(0.05, Math.min(3.0, Number(amp) || 1.0)),
        phaseOffset: ((Number(phaseDeg) || 0) * Math.PI) / 180,
        isPhased: false,
        cx: sx,
        cy: sy,
        cz: sz
      });
      this._pushHistoryEntry(null, prevSources, this.sources);
      return { ok: true, count: this.sources.length, max: MAX_SOURCES };
    }

    clearSources3d() {
      if (!this.ready) return;
      const prevSources = this.sources.map((s) => ({ ...s }));
      this.sources = [];
      this._pushHistoryEntry(null, prevSources, this.sources);
    }

    removeSource3d(index) {
      if (!this.ready || index < 0 || index >= this.sources.length) return false;
      const prevSources = this.sources.map((s) => ({ ...s }));
      this.sources.splice(index, 1);
      this._pushHistoryEntry(null, prevSources, this.sources);
      return true;
    }

    _relabelProbes3d() {
      for (let i = 0; i < this.probes3d.length; i++) {
        this.probes3d[i].label = 'P' + (i + 1);
      }
    }

    addProbe3d(x, y, z) {
      const [nx, ny, nz] = this.gridSize;
      const px = Math.max(2, Math.min(nx - 3, Math.round(Number(x) || 0)));
      const py = Math.max(2, Math.min(ny - 3, Math.round(Number(y) || 0)));
      const pz = Math.max(2, Math.min(nz - 3, Math.round(Number(z) || 0)));
      const dup = this.probes3d.find((p) => p.x === px && p.y === py && p.z === pz);
      if (dup) {
        return { ok: true, probe: { ...dup }, count: this.probes3d.length, max: MAX_PROBES_3D };
      }
      if (this.probes3d.length >= MAX_PROBES_3D) {
        return { ok: false, count: this.probes3d.length, max: MAX_PROBES_3D };
      }
      const probe = { x: px, y: py, z: pz, label: 'P' + (this.probes3d.length + 1), value: 0, energy: 0 };
      this.probes3d.push(probe);
      return { ok: true, probe: { ...probe }, count: this.probes3d.length, max: MAX_PROBES_3D };
    }

    setProbe3d(index, x, y, z) {
      const idx = Math.max(0, Math.min(this.probes3d.length - 1, index | 0));
      if (!this.probes3d[idx]) return null;
      const [nx, ny, nz] = this.gridSize;
      this.probes3d[idx].x = Math.max(2, Math.min(nx - 3, Math.round(Number(x) || 0)));
      this.probes3d[idx].y = Math.max(2, Math.min(ny - 3, Math.round(Number(y) || 0)));
      this.probes3d[idx].z = Math.max(2, Math.min(nz - 3, Math.round(Number(z) || 0)));
      return { ...this.probes3d[idx] };
    }

    removeProbe3d(index) {
      if (index < 0 || index >= this.probes3d.length) return false;
      this.probes3d.splice(index, 1);
      this._relabelProbes3d();
      return true;
    }

    clearProbes3d() {
      this.probes3d = [];
    }

    sampleProbes3d() {
      if (!this.ready || this.probes3d.length === 0) return [];
      const gl = this.gl;
      const { nx, ny, nz, tilesX } = this.layout;
      const strideBytes = 16; // Always read RGBA32F (gl.FLOAT) per WebGL2 spec for both RGBA32F & RGBA16F FBOs

      if (this._pboSlots) {
        // 1. Harvest ALL completed PBO slots (prevents double-buffer deadlock under GPU jitter)
        for (let s = 0; s < this._pboSlots.length; s++) {
          const slot = this._pboSlots[s];
          if (!slot.pending || !slot.sync) continue;
          const status = gl.clientWaitSync(slot.sync, 0, 0);
          if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
            gl.bindBuffer(gl.PIXEL_PACK_BUFFER, slot.buf);
            const cnt = Math.min(slot.count, this.probes3d.length);
            if (cnt > 0) {
              gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this._probeBufF32, 0, cnt * 4);
              for (let i = 0; i < cnt; i++) {
                const u = this._probeBufF32[i * 4];
                const e = this._probeBufF32[i * 4 + 2];
                this.probes3d[i].value = Number.isFinite(u) ? u : 0;
                this.probes3d[i].energy = Number.isFinite(e) && e > 0 ? e : 0;
              }
            }
            gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
            gl.deleteSync(slot.sync);
            slot.sync = null;
            slot.pending = false;
          } else if (status === gl.WAIT_FAILED) {
            gl.deleteSync(slot.sync);
            slot.sync = null;
            slot.pending = false;
          }
        }

        // 2. Find any free PBO slot starting at _pboWriteIdx and queue async RGBA/FLOAT readPixels
        let freeIdx = -1;
        for (let offset = 0; offset < this._pboSlots.length; offset++) {
          const idx = (this._pboWriteIdx + offset) % this._pboSlots.length;
          if (!this._pboSlots[idx].pending) {
            freeIdx = idx;
            break;
          }
        }

        if (freeIdx >= 0) {
          const writeSlot = this._pboSlots[freeIdx];
          const active = this.pingPong === 0 ? this.stateA : this.stateB;
          if (typeof gl.getError === 'function') {
            while (gl.getError() !== gl.NO_ERROR) { /* drain prior errors */ }
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, active.fbo);
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, writeSlot.buf);
          const count = Math.min(MAX_PROBES_3D, this.probes3d.length);
          for (let i = 0; i < count; i++) {
            const p = this.probes3d[i];
            const { px, py } = window.WavePresets3D.voxelToAtlasPixel(p.x, p.y, p.z, nx, ny, nz, tilesX);
            gl.readPixels(px, py, 1, 1, gl.RGBA, gl.FLOAT, i * strideBytes);
          }
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);

          const glErr = typeof gl.getError === 'function' ? gl.getError() : gl.NO_ERROR;
          if (glErr !== gl.NO_ERROR) {
            this._disablePboFallback();
          } else {
            writeSlot.sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            if (typeof gl.flush === 'function') gl.flush();
            writeSlot.count = count;
            writeSlot.pending = true;
            this._pboWriteIdx = (freeIdx + 1) % this._pboSlots.length;
          }
        }

        if (this._pboSlots) {
          return this.probes3d.map((p) => ({ ...p }));
        }
      }

      // Sync fallback (always reads gl.FLOAT for both FP32 & FP16 FBOs)
      const active = this.pingPong === 0 ? this.stateA : this.stateB;
      gl.bindFramebuffer(gl.FRAMEBUFFER, active.fbo);
      const out = [];
      for (let i = 0; i < this.probes3d.length; i++) {
        const p = this.probes3d[i];
        const { px, py } = window.WavePresets3D.voxelToAtlasPixel(p.x, p.y, p.z, nx, ny, nz, tilesX);
        gl.readPixels(px, py, 1, 1, gl.RGBA, gl.FLOAT, this._probeBufF32);
        const u = this._probeBufF32[0];
        const e = this._probeBufF32[2];
        p.value = Number.isFinite(u) ? u : 0;
        p.energy = Number.isFinite(e) && e > 0 ? e : 0;
        out.push({ ...p });
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return out;
    }

    exportState3d() {
      if (!this.ready || !this.materialData) return null;
      const { nx, ny, nz, tilesX, atlasW } = this.layout;
      const voxels = [];
      for (let z = 0; z < nz; z++) {
        const tx = z % tilesX;
        const ty = Math.floor(z / tilesX);
        const tileOffX = tx * nx;
        const tileOffY = ty * ny;
        for (let y = 0; y < ny; y++) {
          const rowBase = (tileOffY + y) * atlasW + tileOffX;
          for (let x = 0; x < nx; x++) {
            const idx = (rowBase + x) * 4;
            const mat = this.materialData[idx];
            if (mat !== 0) {
              voxels.push([x, y, z, mat, this.materialData[idx + 1]]);
            }
          }
        }
      }
      const p = this.params;
      return {
        version: 1,
        mode: '3d',
        gridSize: this.gridSize.slice(),
        currentPreset: this.currentPreset,
        params: {
          azimuth: p.azimuth,
          elevation: p.elevation,
          frequency: p.frequency,
          sourceAmp: p.sourceAmp,
          damping: p.damping,
          gain: p.gain,
          renderMode: p.renderMode,
          sliceAxis: p.sliceAxis,
          slicePos: p.slicePos,
          wallAlpha: p.wallAlpha,
          cutaway: p.cutaway
        },
        sources: this.sources.map((s) => ({ ...s })),
        probes3d: this.probes3d.map((p) => ({ x: p.x, y: p.y, z: p.z, label: p.label })),
        voxels
      };
    }

    importState3d(data) {
      if (!this.ready || !data || data.mode !== '3d' || !Array.isArray(data.gridSize)) return false;
      const [gx, gy, gz] = data.gridSize;
      if (gx !== this.gridSize[0] || gy !== this.gridSize[1] || gz !== this.gridSize[2]) {
        const ok = this.resizeSpace(gx, gy, gz);
        if (!ok) return false;
      }
      const beforeU32 = new Uint32Array(this.materialData.slice().buffer);
      const prevSources = this.sources.map((s) => ({ ...s }));
      const base = window.WavePresets3D.createBaseMaterial(this.layout);
      const { nx, ny, nz, tilesX, atlasW } = this.layout;
      if (Array.isArray(data.voxels)) {
        for (let i = 0; i < data.voxels.length; i++) {
          const v = data.voxels[i];
          if (!Array.isArray(v) || v.length < 4) continue;
          const [x, y, z, mat, invN2Byte] = v;
          if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) continue;
          const tx = z % tilesX;
          const ty = Math.floor(z / tilesX);
          const idx = ((ty * ny + y) * atlasW + tx * nx + x) * 4;
          base[idx] = mat;
          base[idx + 1] = invN2Byte !== undefined ? invN2Byte : 255;
          base[idx + 3] = 255;
        }
      }
      this.materialData = base;
      this.sources = Array.isArray(data.sources)
        ? data.sources.slice(0, MAX_SOURCES).map((s) => ({ ...s }))
        : [];
      const afterU32 = new Uint32Array(this.materialData.buffer, this.materialData.byteOffset, this.materialData.byteLength >> 2);
      const diff = this._captureDiff(beforeU32, afterU32);
      this._pushHistoryEntry(diff, prevSources, this.sources);
      if (data.params && typeof data.params === 'object') {
        const keys = ['azimuth', 'elevation', 'frequency', 'sourceAmp', 'damping', 'gain', 'renderMode', 'sliceAxis', 'slicePos', 'wallAlpha', 'cutaway'];
        for (const k of keys) {
          if (data.params[k] !== undefined) this.params[k] = data.params[k];
        }
      }
      this.currentPreset = data.currentPreset || 'custom';
      if (Array.isArray(data.probes3d)) {
        this.probes3d = [];
        for (const p of data.probes3d.slice(0, MAX_PROBES_3D)) {
          this.addProbe3d(p.x, p.y, p.z);
        }
      } else if (data.probe3d && typeof data.probe3d === 'object') {
        this.probes3d = [];
        this.addProbe3d(data.probe3d.x, data.probe3d.y, data.probe3d.z);
      }
      this._uploadMaterial();
      this.clearWaves();
      return true;
    }

    _updateSourceUniforms() {
      this.srcPosBuf.fill(0);
      this.srcCfgBuf.fill(0);

      const omega = this.params.frequency;
      const ampScale = this.params.sourceAmp;
      const c0 = Math.sqrt(0.28);
      const k = omega / c0;
      const az = (this.params.azimuth * Math.PI) / 180;
      const el = (this.params.elevation * Math.PI) / 180;
      const dirX = Math.sin(az) * Math.cos(el);
      const dirY = Math.sin(el);

      const count = Math.min(MAX_SOURCES, this.sources.length);
      for (let i = 0; i < count; i++) {
        const s = this.sources[i];
        this.srcPosBuf[i * 4] = s.x;
        this.srcPosBuf[i * 4 + 1] = s.y;
        this.srcPosBuf[i * 4 + 2] = s.z;
        this.srcPosBuf[i * 4 + 3] = s.amp * ampScale;

        let phase = s.phaseOffset || 0;
        if (s.isPhased) {
          phase = k * ((s.x - s.cx) * dirX + (s.y - s.cy) * dirY);
        }
        this.srcCfgBuf[i * 4] = omega;
        this.srcCfgBuf[i * 4 + 1] = phase;
        this.srcCfgBuf[i * 4 + 2] = 1.0;
      }
    }

    step(substeps = 1) {
      if (!this.ready) return;
      const gl = this.gl;
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.progFDTD);
      gl.bindVertexArray(this.emptyVao);
      gl.viewport(0, 0, this.layout.atlasW, this.layout.atlasH);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.matTex);
      gl.uniform1i(this.uFDTD.uMatTex, 1);
      gl.uniform1i(this.uFDTD.uStateTex, 0);
      gl.uniform3iv(this.uFDTD.uGridSize, this.gridSize);
      gl.uniform2iv(this.uFDTD.uAtlasTiles, [this.layout.tilesX, this.layout.tilesY]);
      gl.uniform1f(this.uFDTD.uGlobalDamp, this.params.damping);

      this._updateSourceUniforms();
      gl.uniform4fv(this.uFDTD.uSrcPos, this.srcPosBuf);
      gl.uniform4fv(this.uFDTD.uSrcCfg, this.srcCfgBuf);

      const [nx, ny, nz] = this.gridSize;
      for (let i = 0; i < substeps; i++) {
        this.time += 1;
        const src = this.pingPong === 0 ? this.stateA : this.stateB;
        const dst = this.pingPong === 0 ? this.stateB : this.stateA;

        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform1f(this.uFDTD.uTime, this.time);

        if (this.pendingPulse && i === 0) {
          gl.uniform4f(
            this.uFDTD.uPulsePos,
            this.pendingPulse.x,
            this.pendingPulse.y,
            this.pendingPulse.z,
            this.pendingPulse.radius
          );
          gl.uniform1f(this.uFDTD.uPulseAmp, this.pendingPulse.amp);
          this.pendingPulse = null;
        } else {
          gl.uniform4f(this.uFDTD.uPulsePos, (nx - 1) * 0.5, (ny - 1) * 0.5, (nz - 1) * 0.5, 3);
          gl.uniform1f(this.uFDTD.uPulseAmp, 0.0);
        }

        gl.drawArrays(gl.TRIANGLES, 0, 3);
        this.pingPong = 1 - this.pingPong;
      }

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    _drawWireframeAndSources() {
      const gl = this.gl;
      const buf = this._lineBuf;
      let vc = 0;
      const cap = buf.length;
      const push = (x, y, z, r, g, b, a) => {
        if (vc + 7 > cap) return;
        buf[vc++] = x; buf[vc++] = y; buf[vc++] = z;
        buf[vc++] = r; buf[vc++] = g; buf[vc++] = b; buf[vc++] = a;
      };

      const isLight = this.params.isLightBg;
      const boxCol = isLight ? [0.16, 0.25, 0.42, 0.34] : [0.45, 0.72, 1.0, 0.28];
      const [bx, by, bz] = this.layout.boxHalf;
      const [nx, ny, nz] = this.gridSize;

      let lineCount = 0;
      if (this.params.showWireframe) {
        const edges = [
          [-bx, -by, -bz, bx, -by, -bz], [bx, -by, -bz, bx, -by, bz],
          [bx, -by, bz, -bx, -by, bz], [-bx, -by, bz, -bx, -by, -bz],
          [-bx, by, -bz, bx, by, -bz], [bx, by, -bz, bx, by, bz],
          [bx, by, bz, -bx, by, bz], [-bx, by, bz, -bx, by, -bz],
          [-bx, -by, -bz, -bx, by, -bz], [bx, -by, -bz, bx, by, -bz],
          [bx, -by, bz, bx, by, bz], [-bx, -by, bz, -bx, by, bz]
        ];
        for (const e of edges) {
          push(e[0], e[1], e[2], boxCol[0], boxCol[1], boxCol[2], boxCol[3]);
          push(e[3], e[4], e[5], boxCol[0], boxCol[1], boxCol[2], boxCol[3]);
        }

        // Mini RGB axes triad anchored at (-bx, -by, -bz)
        const L = Math.min(0.24, Math.min(bx, by, bz) * 0.55);
        push(-bx, -by, -bz, 1.0, 0.35, 0.45, 0.9); push(-bx + L, -by, -bz, 1.0, 0.35, 0.45, 0.9);
        push(-bx, -by, -bz, 0.12, 0.78, 0.52, 0.9); push(-bx, -by + L, -bz, 0.12, 0.78, 0.52, 0.9);
        push(-bx, -by, -bz, 0.18, 0.62, 0.95, 0.9); push(-bx, -by, -bz + L, 0.18, 0.62, 0.95, 0.9);

        // Slice border frame
        if (this.params.renderMode !== 1) {
          const axis = this.params.sliceAxis;
          const axisMax = Math.max(1, this.gridSize[axis] - 1);
          const sc = (this.params.slicePos / axisMax - 0.5) * (2 * this.layout.boxHalf[axis]);
          const fc = isLight ? [0.0, 0.48, 0.76, 0.85] : [0.0, 0.92, 1.0, 0.85];
          const corners =
            axis === 0
              ? [[sc, -by, -bz], [sc, by, -bz], [sc, by, bz], [sc, -by, bz]]
              : axis === 1
                ? [[-bx, sc, -bz], [bx, sc, -bz], [bx, sc, bz], [-bx, sc, bz]]
                : [[-bx, -by, sc], [bx, -by, sc], [bx, by, sc], [-bx, by, sc]];
          for (let i = 0; i < 4; i++) {
            const a = corners[i];
            const b = corners[(i + 1) & 3];
            push(a[0], a[1], a[2], fc[0], fc[1], fc[2], fc[3]);
            push(b[0], b[1], b[2], fc[0], fc[1], fc[2], fc[3]);
          }
        }
        lineCount = vc / 7;
      }

      // Live 3D shape wireframe preview
      if (this.shapePreview3d) {
        const sp = this.shapePreview3d;
        const toWorld = (pt) => [
          (pt[0] / Math.max(1, nx - 1) - 0.5) * (2 * bx),
          (pt[1] / Math.max(1, ny - 1) - 0.5) * (2 * by),
          (pt[2] / Math.max(1, nz - 1) - 0.5) * (2 * bz)
        ];
        const pc = sp.tool === 'erase' ? [1.0, 0.25, 0.35, 0.95] : [1.0, 0.18, 0.58, 0.95];
        const pushSeg = (a, b) => {
          const wa = toWorld(a);
          const wb = toWorld(b);
          push(wa[0], wa[1], wa[2], pc[0], pc[1], pc[2], pc[3]);
          push(wb[0], wb[1], wb[2], pc[0], pc[1], pc[2], pc[3]);
        };
        const pushEllipseLoop = (center, semi, axA, axB, segs = 36) => {
          const pa = [center[0], center[1], center[2]];
          const pb = [center[0], center[1], center[2]];
          for (let i = 0; i < segs; i++) {
            const t0 = (2 * Math.PI * i) / segs;
            const t1 = (2 * Math.PI * (i + 1)) / segs;
            pa[axA] = center[axA] + Math.cos(t0) * semi[axA];
            pa[axB] = center[axB] + Math.sin(t0) * semi[axB];
            pb[axA] = center[axA] + Math.cos(t1) * semi[axA];
            pb[axB] = center[axB] + Math.sin(t1) * semi[axB];
            pushSeg(pa, pb);
          }
        };

        if (sp.shape === 'line3d') {
          pushSeg(sp.p0, sp.p1);
        } else if (sp.shape === 'ellipse3d') {
          const a0 = sp.axis === 0 ? 1 : 0;
          const a1 = sp.axis === 2 ? 1 : 2;
          const center = [(sp.p0[0] + sp.p1[0]) * 0.5, (sp.p0[1] + sp.p1[1]) * 0.5, (sp.p0[2] + sp.p1[2]) * 0.5];
          const semi = [
            Math.max(1, Math.abs(sp.p1[0] - sp.p0[0]) * 0.5),
            Math.max(1, Math.abs(sp.p1[1] - sp.p0[1]) * 0.5),
            Math.max(1, Math.abs(sp.p1[2] - sp.p0[2]) * 0.5)
          ];
          pushEllipseLoop(center, semi, a0, a1, 40);
        } else if (sp.shape === 'ellipsoid3d') {
          const { center, semi } = window.WavePresets3D.computeEllipsoidParams(sp.p0, sp.p1, sp.axis);
          pushEllipseLoop(center, semi, 0, 1, 36);
          pushEllipseLoop(center, semi, 0, 2, 36);
          pushEllipseLoop(center, semi, 1, 2, 36);
        } else if (sp.shape === 'box3d') {
          const { center, semi } = window.WavePresets3D.computeEllipsoidParams(sp.p0, sp.p1, sp.axis);
          const x0 = center[0] - semi[0], x1 = center[0] + semi[0];
          const y0 = center[1] - semi[1], y1 = center[1] + semi[1];
          const z0 = center[2] - semi[2], z1 = center[2] + semi[2];
          pushSeg([x0, y0, z0], [x1, y0, z0]); pushSeg([x1, y0, z0], [x1, y0, z1]);
          pushSeg([x1, y0, z1], [x0, y0, z1]); pushSeg([x0, y0, z1], [x0, y0, z0]);
          pushSeg([x0, y1, z0], [x1, y1, z0]); pushSeg([x1, y1, z0], [x1, y1, z1]);
          pushSeg([x1, y1, z1], [x0, y1, z1]); pushSeg([x0, y1, z1], [x0, y1, z0]);
          pushSeg([x0, y0, z0], [x0, y1, z0]); pushSeg([x1, y0, z0], [x1, y1, z0]);
          pushSeg([x1, y0, z1], [x1, y1, z1]); pushSeg([x0, y0, z1], [x0, y1, z1]);
        }
        lineCount = vc / 7;
      }

      // 3D probe crosshair lines (multi-probe, always visible)
      const pPalette = isLight ? PROBE_COLORS_LIGHT : PROBE_COLORS_DARK;
      const pArm = 0.036;
      const probePts = [];
      for (let i = 0; i < this.probes3d.length; i++) {
        const pr = this.probes3d[i];
        const pwx = (pr.x / Math.max(1, nx - 1) - 0.5) * (2 * bx);
        const pwy = (pr.y / Math.max(1, ny - 1) - 0.5) * (2 * by);
        const pwz = (pr.z / Math.max(1, nz - 1) - 0.5) * (2 * bz);
        const pCol = pPalette[i % pPalette.length];
        push(pwx - pArm, pwy, pwz, pCol[0], pCol[1], pCol[2], pCol[3]);
        push(pwx + pArm, pwy, pwz, pCol[0], pCol[1], pCol[2], pCol[3]);
        push(pwx, pwy - pArm, pwz, pCol[0], pCol[1], pCol[2], pCol[3]);
        push(pwx, pwy + pArm, pwz, pCol[0], pCol[1], pCol[2], pCol[3]);
        push(pwx, pwy, pwz - pArm, pCol[0], pCol[1], pCol[2], pCol[3]);
        push(pwx, pwy, pwz + pArm, pCol[0], pCol[1], pCol[2], pCol[3]);
        probePts.push([pwx, pwy, pwz, pCol]);
      }
      lineCount = vc / 7;

      // Source glowing points + probe markers
      const pointStart = lineCount;
      const pulse = 0.7 + 0.3 * Math.sin(this.time * this.params.frequency);
      for (const s of this.sources) {
        const x = (s.x / Math.max(1, nx - 1) - 0.5) * (2 * bx);
        const y = (s.y / Math.max(1, ny - 1) - 0.5) * (2 * by);
        const z = (s.z / Math.max(1, nz - 1) - 0.5) * (2 * bz);
        if (s.isPhased) {
          push(x, y, z, isLight ? 0.0 : 0.25, isLight ? 0.54 : 0.96, isLight ? 0.82 : 1.0, 0.92 * pulse);
        } else {
          push(x, y, z, isLight ? 0.82 : 1.0, isLight ? 0.48 : 0.86, isLight ? 0.0 : 0.38, 0.92 * pulse);
        }
      }
      for (const [pwx, pwy, pwz, pCol] of probePts) {
        push(pwx, pwy, pwz, pCol[0], pCol[1], pCol[2], 1.0);
      }
      const pointCount = this.sources.length + probePts.length;

      if (lineCount === 0 && pointCount === 0) return;

      gl.useProgram(this.progLine);
      gl.uniformMatrix4fv(this.uLine.uViewProj, false, this.viewProj);
      gl.bindVertexArray(this.lineVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.lineVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._lineBuf.subarray(0, vc));

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      if (lineCount > 0) {
        gl.uniform1f(this.uLine.uIsPoint, 0.0);
        gl.uniform1f(this.uLine.uPointSize, 1.0);
        gl.drawArrays(gl.LINES, 0, lineCount);
      }

      if (pointCount > 0) {
        gl.uniform1f(this.uLine.uIsPoint, 1.0);
        gl.uniform1f(this.uLine.uPointSize, (9.5 + 3.0 * pulse) * this.dpr);
        gl.drawArrays(gl.POINTS, pointStart, pointCount);
      }

      gl.bindVertexArray(null);
    }

    render(paused = false, isDragging = false) {
      if (!this.ready) return;
      if (!paused && !isDragging && this.params.autoRotate) {
        this.cam.yaw += 0.0022;
        this._updateMatrices();
      }

      const gl = this.gl;
      const curStateTex = this.pingPong === 0 ? this.stateA.tex : this.stateB.tex;
      const tiles = [this.layout.tilesX, this.layout.tilesY];
      const atlasSize = [this.layout.atlasW, this.layout.atlasH];

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);

      // 1. Raymarch volume + obstacles + slice plane
      gl.useProgram(this.progVol);
      gl.bindVertexArray(this.emptyVao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, curStateTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.matTex);

      gl.uniform1i(this.uVol.uStateTex, 0);
      gl.uniform1i(this.uVol.uMatTex, 1);
      gl.uniform3iv(this.uVol.uGridSize, this.gridSize);
      gl.uniform2iv(this.uVol.uAtlasTiles, tiles);
      gl.uniform2iv(this.uVol.uAtlasSize, atlasSize);
      gl.uniform3fv(this.uVol.uBoxHalf, this.layout.boxHalf);
      gl.uniformMatrix4fv(this.uVol.uInvViewProj, false, this.invViewProj);
      gl.uniform1i(this.uVol.uRenderMode, this.params.renderMode);
      gl.uniform1i(this.uVol.uSliceAxis, this.params.sliceAxis);
      gl.uniform1f(this.uVol.uSlicePos, this.params.slicePos);
      gl.uniform1i(this.uVol.uCmap, this.params.cmap);
      gl.uniform1f(this.uVol.uGain, this.params.gain);
      gl.uniform1f(this.uVol.uWallAlpha, this.params.wallAlpha);
      gl.uniform1f(this.uVol.uCutaway, this.params.cutaway);
      gl.uniform3fv(this.uVol.uBgColor, this.params.bgColor);
      gl.uniform1f(this.uVol.uIsLightBg, this.params.isLightBg ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      // 2. 3D wave-driven particles
      if (this.params.showParticles && this.params.renderMode !== 2) {
        gl.enable(gl.BLEND);
        if (this.params.isLightBg) {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        } else {
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
        }
        gl.useProgram(this.progPart);
        gl.bindVertexArray(this.partVao);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, curStateTex);
        gl.uniform1i(this.uPart.uStateTex, 0);
        gl.uniform3iv(this.uPart.uGridSize, this.gridSize);
        gl.uniform2iv(this.uPart.uAtlasTiles, tiles);
        gl.uniform2iv(this.uPart.uAtlasSize, atlasSize);
        gl.uniform3fv(this.uPart.uBoxHalf, this.layout.boxHalf);
        gl.uniformMatrix4fv(this.uPart.uViewProj, false, this.viewProj);
        gl.uniform1f(this.uPart.uTime, this.time);
        gl.uniform1f(this.uPart.uGain, this.params.gain);
        gl.uniform1i(this.uPart.uCmap, this.params.cmap);
        gl.uniform1f(this.uPart.uIsLightBg, this.params.isLightBg ? 1.0 : 0.0);
        gl.uniform1f(this.uPart.uDpr, this.dpr);
        gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);
        gl.bindVertexArray(null);
      }

      // 3. Bounding box, RGB axes, slice frame & pulsing sources
      this._drawWireframeAndSources();
    }
  }

  if (typeof global !== 'undefined') {
    global.WaveEngine3D = WaveEngine3D;
  }
})(typeof window !== 'undefined' ? window : globalThis);
