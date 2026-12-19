(function () {
  'use strict';

  const PREFS_KEY = 'wave_sandbox_prefs_v1';
  const DEFAULT_2D_W = 640;
  const DEFAULT_2D_H = 480;
  const isMobileViewport = () => window.matchMedia && window.matchMedia('(max-width: 768px), (pointer: coarse) and (max-width: 980px)').matches;
  const isMobile = isMobileViewport();
  const INITIAL_2D_W = isMobile ? 400 : DEFAULT_2D_W;
  const INITIAL_2D_H = isMobile ? 300 : DEFAULT_2D_H;
  const MAX_DPR_2D = isMobile ? 1.5 : 2;
  const MAX_DPR_3D = isMobile ? 1.5 : 2;
  const DEFAULT_3D_GRID = isMobile ? 64 : 96;
  const TOOL_KEYS = { '1': 'pulse', '2': 'source', '3': 'wall', '4': 'dielectric', '5': 'absorber', '6': 'erase' };

  const el = (id) => document.getElementById(id);

  // ==================== DOM References ====================
  const appShell = el('appShell');
  const waveCanvas = el('waveCanvas');
  const glCanvas = el('glCanvas');
  const fallbackBanner = el('fallbackBanner');
  const fallbackMessage = el('fallbackMessage');
  const statusBadge = el('statusBadge');
  const modeBadge = el('modeBadge');
  const fpsBadge = el('fpsBadge');
  const controlPanel = el('controlPanel');
  const toastBanner = el('toastBanner');

  const btnUndo = el('btnUndo');
  const btnRedo = el('btnRedo');
  const btnResetView = el('btnResetView');
  const btnCenterCompute = el('btnCenterCompute');
  const btnResetCompute = el('btnResetCompute');
  const btnUndo3dTop = el('btnUndo3dTop');
  const btnRedo3dTop = el('btnRedo3dTop');
  const btnPulse3d = el('btnPulse3d');
  const btnResetCam3d = el('btnResetCam3d');
  const btnPause = el('btnPause');
  const btnClearWaves = el('btnClearWaves');
  const btnSnapshot = el('btnSnapshot');
  const btnTogglePanel = el('btnTogglePanel');
  const btnDrawerClose = el('btnDrawerClose');
  const btnMobileOpenPanel = el('btnMobileOpenPanel');

  // 2D DOM
  const btnSolverScalar = el('btnSolverScalar');
  const btnSolverMaxwell = el('btnSolverMaxwell');
  const sliderBeamAngle = el('sliderBeamAngle');
  const valBeamAngle = el('valBeamAngle');
  const sliderFreq = el('sliderFreq');
  const valFreq = el('valFreq');
  const sliderAmp = el('sliderAmp');
  const valAmp = el('valAmp');
  const sliderRefractive = el('sliderRefractive');
  const valRefractive = el('valRefractive');
  const sliderBrush = el('sliderBrush');
  const valBrush = el('valBrush');
  const sliderDamping = el('sliderDamping');
  const valDamping = el('valDamping');
  const valGridSize = el('valGridSize');
  const inputGridW = el('inputGridW');
  const inputGridH = el('inputGridH');
  const btnApplySize = el('btnApplySize');
  const togglePreserveScene = el('togglePreserveScene');
  const toggleParticles = el('toggleParticles');
  const toggleOverlay = el('toggleOverlay');
  const toggleShapeFill = el('toggleShapeFill');
  const valSrcCount2d = el('valSrcCount2d');
  const inputSrcX2d = el('inputSrcX2d');
  const inputSrcY2d = el('inputSrcY2d');
  const inputSrcAmp2d = el('inputSrcAmp2d');
  const inputSrcPhase2d = el('inputSrcPhase2d');
  const btnPlaceSrc2d = el('btnPlaceSrc2d');
  const btnClearSrc2d = el('btnClearSrc2d');
  const sourceList2d = el('sourceList2d');
  const valProbeCount2d = el('valProbeCount2d');
  const inputProbeX2d = el('inputProbeX2d');
  const inputProbeY2d = el('inputProbeY2d');
  const btnAddProbe2d = el('btnAddProbe2d');
  const btnPickProbe2d = el('btnPickProbe2d');
  const btnClearProbes2d = el('btnClearProbes2d');
  const probeList2d = el('probeList2d');
  const btnAudioToggle = el('btnAudioToggle');
  const sliderVolume = el('sliderVolume');
  const valVolume = el('valVolume');
  const selectSynthMode = el('selectSynthMode');

  // 3D DOM
  const sliderSlicePos3d = el('sliderSlicePos3d');
  const valSlicePos3d = el('valSlicePos3d');
  const sliderAzimuth3d = el('sliderAzimuth3d');
  const valAzimuth3d = el('valAzimuth3d');
  const sliderElevation3d = el('sliderElevation3d');
  const valElevation3d = el('valElevation3d');
  const sliderFreq3d = el('sliderFreq3d');
  const valFreq3d = el('valFreq3d');
  const sliderAmp3d = el('sliderAmp3d');
  const valAmp3d = el('valAmp3d');
  const sliderGain3d = el('sliderGain3d');
  const valGain3d = el('valGain3d');
  const sliderDamping3d = el('sliderDamping3d');
  const valDamping3d = el('valDamping3d');
  const valSpaceSize3d = el('valSpaceSize3d');
  const inputSpaceX3d = el('inputSpaceX3d');
  const inputSpaceY3d = el('inputSpaceY3d');
  const inputSpaceZ3d = el('inputSpaceZ3d');
  const btnApplySpace3d = el('btnApplySpace3d');
  const toggleParticles3d = el('toggleParticles3d');
  const toggleWireframe3d = el('toggleWireframe3d');
  const sliderBrush3d = el('sliderBrush3d');
  const valBrush3d = el('valBrush3d');
  const toggleShapeFill3d = el('toggleShapeFill3d');
  const btnUndo3d = el('btnUndo3d');
  const btnRedo3d = el('btnRedo3d');
  const valSrcCount3d = el('valSrcCount3d');
  const inputSrcX3d = el('inputSrcX3d');
  const inputSrcY3d = el('inputSrcY3d');
  const inputSrcZ3d = el('inputSrcZ3d');
  const inputSrcAmp3d = el('inputSrcAmp3d');
  const inputSrcPhase3d = el('inputSrcPhase3d');
  const btnPlaceSrc3d = el('btnPlaceSrc3d');
  const btnClearSrc3d = el('btnClearSrc3d');
  const sourceList3d = el('sourceList3d');
  const valProbeCount3d = el('valProbeCount3d');
  const inputProbeX3d = el('inputProbeX3d');
  const inputProbeY3d = el('inputProbeY3d');
  const inputProbeZ3d = el('inputProbeZ3d');
  const btnAddProbe3d = el('btnAddProbe3d');
  const btnPickProbe3d = el('btnPickProbe3d');
  const btnClearProbes3d = el('btnClearProbes3d');
  const probeList3d = el('probeList3d');

  // Shared HUD DOM
  const inputBgColor = el('inputBgColor');
  const colorbarGradient = el('colorbarGradient');
  const cbMin = el('cbMin');
  const cbMid = el('cbMid');
  const cbMax = el('cbMax');
  const wavelengthReadout = el('wavelengthReadout');
  const coordHud = el('coordHud');
  const btnExportScene = el('btnExportScene');
  const btnImportScene = el('btnImportScene');
  const inputImportScene = el('inputImportScene');

  // ==================== State & Modules ====================
  const shared = {
    activeMode: '2d',
    paused: false,
    panelCollapsed: false,
    cmapIndex: 0,
    bgColor: '#f4f6fb',
    bgRGB: [244, 246, 251],
    isLightBg: true
  };

  const sim = new window.WaveSim(INITIAL_2D_W, INITIAL_2D_H, isMobile ? 1200 : 1900);
  const audio = new window.WaveAudio();
  const renderer2d = new window.WaveRenderer2D(waveCanvas, sim);

  const state2d = {
    tool: 'pulse',
    drawShape: 'freehand',
    shapeFill: false,
    shapeDrag: null,
    brushRadius: 6,
    showParticles: true,
    showOverlay: true,
    pointerDown: false,
    pointerButton: 0,
    draggingProbe: null,
    lastGridPos: null,
    hoverGridPos: null,
    lastSourceTime: 0,
    lastPulseTime: 0,
    viewScale: 1,
    camX: sim.homeCenter.x,
    camY: sim.homeCenter.y,
    computeMode: 'locked',
    isPanning: false,
    panStartClient: null,
    panStartCam: null,
    boxDrag: null,
    boxHoverHandle: null
  };

  let engine3d = null;
  let caps3d = null;
  let init3dTried = false;
  let camMode3d = 'auto';
  let interactMode3d = 'orbit';
  let mat3d = 'wall';
  let shape3d = 'line3d';
  let brush3d = 2;
  let fill3d = false;
  let shapeDrag3d = null;
  let drag3d = false;
  let dragMode3d = 'orbit';
  let lastX3d = 0;
  let lastY3d = 0;
  let movedDist3d = 0;
  let pickProbe2d = false;
  let pickProbe3d = false;
  let toastTimer = null;
  let hiddenPaused = Boolean(document.hidden);
  const activePointers2d = new Map();
  const pinch2d = { active: false, prevDist: 0, prevMidX: 0, prevMidY: 0, downTime: 0, pushedUndo: false, movedSingle: false };
  const activePointers3d = new Map();
  const pinch3d = { active: false, prevDist: 0, prevMidX: 0, prevMidY: 0 };

  function loadPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function savePrefs(partial) {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(Object.assign(loadPrefs(), partial)));
    } catch (_) { /* ignore */ }
  }

  function showToast(msg, kind = 'info', durationMs = 2400) {
    if (!toastBanner) return;
    toastBanner.textContent = msg;
    toastBanner.className = 'toast-banner glass' + (kind === 'warn' ? ' toast-warn' : kind === 'error' ? ' toast-error' : '');
    toastBanner.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastBanner.hidden = true; }, durationMs);
  }

  const scope = new window.WaveScope({
    getMode: () => shared.activeMode,
    isLightBg: () => shared.isLightBg,
    getProbes2d: () => sim.probes,
    getProbes3d: () => (engine3d && caps3d && caps3d.ready ? engine3d.probes3d : []),
    getFreq2d: () => sim.frequency,
    getFreq3d: () => (engine3d ? engine3d.params.frequency : 0.28),
    getC0Sq2d: () => sim.c0Sq,
    showToast
  });

  // ==================== Helpers & UI Sync ====================
  const formatDeg = (v) => (v > 0 ? '+' : '') + v + '°';

  function parseHexRGB(hex) {
    const clean = String(hex || '').replace('#', '').trim();
    if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [244, 246, 251];
    return [parseInt(clean.slice(0, 2), 16), parseInt(clean.slice(2, 4), 16), parseInt(clean.slice(4, 6), 16)];
  }

  function updateColorbarUI() {
    if (!colorbarGradient) return;
    const isLight = shared.isLightBg;
    const midCol = isLight ? '#f4f6fb' : '#0b1122';
    const gradients = [
      isLight ? `linear-gradient(90deg, #e1207d, ${midCol}, #0096d7)` : `linear-gradient(90deg, #ff2e93, ${midCol}, #00e5ff)`,
      isLight ? `linear-gradient(90deg, ${midCol}, #1d5ec7, #f24773)` : `linear-gradient(90deg, #0b1122, #1b9cf0, #38f2a8, #fff099)`,
      `linear-gradient(90deg, #050712, #280b54, #82206c, #e05c2e, #fcc238, #fffad2)`,
      isLight ? `linear-gradient(90deg, #702ed1, ${midCol}, #059e7a)` : `linear-gradient(90deg, #6b2ee0, ${midCol}, #38f2c8)`
    ];
    colorbarGradient.style.background = gradients[shared.cmapIndex] || gradients[0];
    if (shared.cmapIndex === 1 || shared.cmapIndex === 2) {
      if (cbMin) cbMin.textContent = '0';
      if (cbMid) cbMid.textContent = '场强 E';
      if (cbMax) cbMax.textContent = '高';
    } else {
      if (cbMin) cbMin.textContent = '- 谷';
      if (cbMid) cbMid.textContent = '0';
      if (cbMax) cbMax.textContent = '+ 峰';
    }
    if (wavelengthReadout) {
      const is3d = shared.activeMode === '3d' && engine3d && caps3d && caps3d.ready;
      const c = Math.sqrt(is3d ? 0.28 : sim.c0Sq);
      const omega = Math.max(0.01, is3d ? engine3d.params.frequency : sim.frequency);
      wavelengthReadout.textContent = `λ ≈ ${((2 * Math.PI * c) / omega).toFixed(1)} 格`;
    }
  }

  function updateSolverUI2d() {
    if (btnSolverScalar) btnSolverScalar.classList.toggle('active', sim.solverMode === 'scalar');
    if (btnSolverMaxwell) btnSolverMaxwell.classList.toggle('active', sim.solverMode === 'maxwell_tmz');
  }

  function updateModeBadge() {
    if (shared.activeMode === '2d') {
      const dx = Math.round(state2d.camX - sim.homeCenter.x);
      const dy = Math.round(state2d.camY - sim.homeCenter.y);
      const ox = dx === 0 ? '0' : (dx > 0 ? '+' + dx : String(dx));
      const oy = dy === 0 ? '0' : (dy > 0 ? '+' + dy : String(dy));
      const eq = sim.solverMode === 'maxwell_tmz' ? 'Yee' : '标量';
      modeBadge.textContent = `2D ${eq} · (${ox}, ${oy})`;
    } else if (engine3d && caps3d && caps3d.ready) {
      const [nx, ny, nz] = engine3d.gridSize;
      modeBadge.textContent = `3D ${nx}×${ny}×${nz} · ${caps3d.precision}`;
    } else {
      modeBadge.textContent = '3D 不可用';
    }
  }

  function renderSourceList2d() {
    if (valSrcCount2d) valSrcCount2d.textContent = `${sim.sources.length} 源`;
    if (!sourceList2d) return;
    sourceList2d.innerHTML = '';
    sim.sources.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'source-item';
      const meta = document.createElement('span');
      meta.className = 'source-meta mono';
      const deg = Math.round(((s.phaseOffset || 0) * 180) / Math.PI);
      meta.textContent = `#${idx + 1} (${Math.round(s.x)}, ${Math.round(s.y)}) · ${(s.amp || 1).toFixed(1)} · ${deg}°`;
      meta.addEventListener('click', () => {
        inputSrcX2d.value = String(Math.round(s.x));
        inputSrcY2d.value = String(Math.round(s.y));
        inputSrcAmp2d.value = String((s.amp || 1).toFixed(1));
        inputSrcPhase2d.value = String(deg);
      });
      const del = document.createElement('button');
      del.className = 'source-del-btn';
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (sim.removeSource(idx)) {
          updateHistoryButtons2d();
          showToast(`已删除 2D 发射源 #${idx + 1}`);
        }
      });
      row.appendChild(meta);
      row.appendChild(del);
      sourceList2d.appendChild(row);
    });
  }

  function renderSourceList3d() {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    if (valSrcCount3d) valSrcCount3d.textContent = `${engine3d.sources.length} / 16`;
    if (!sourceList3d) return;
    sourceList3d.innerHTML = '';
    engine3d.sources.forEach((s, idx) => {
      const row = document.createElement('div');
      row.className = 'source-item';
      const meta = document.createElement('span');
      meta.className = 'source-meta mono';
      const deg = Math.round(((s.phaseOffset || 0) * 180) / Math.PI);
      meta.textContent = `#${idx + 1} (${Math.round(s.x)},${Math.round(s.y)},${Math.round(s.z)}) · ${(s.amp || 1).toFixed(1)}`;
      meta.addEventListener('click', () => {
        inputSrcX3d.value = String(Math.round(s.x));
        inputSrcY3d.value = String(Math.round(s.y));
        inputSrcZ3d.value = String(Math.round(s.z));
        inputSrcAmp3d.value = String((s.amp || 1).toFixed(1));
        inputSrcPhase3d.value = String(deg);
      });
      const del = document.createElement('button');
      del.className = 'source-del-btn';
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (engine3d.removeSource3d(idx)) {
          updateSourceUI3d();
          showToast(`已删除 3D 发射源 #${idx + 1}`);
        }
      });
      row.appendChild(meta);
      row.appendChild(del);
      sourceList3d.appendChild(row);
    });
  }

  function renderProbeList2d() {
    if (valProbeCount2d) valProbeCount2d.textContent = `${sim.probes.length} / 6`;
    if (!probeList2d) return;
    const palette = shared.isLightBg ? window.WaveScope.PROBE_COLORS_LIGHT : window.WaveScope.PROBE_COLORS_DARK;
    probeList2d.innerHTML = '';
    sim.probes.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'source-item';
      const dot = document.createElement('span');
      dot.className = 'probe-dot';
      dot.style.background = palette[idx % palette.length];
      const meta = document.createElement('span');
      meta.className = 'source-meta mono';
      meta.textContent = `${p.label || 'P' + (idx + 1)} (${Math.round(p.x)}, ${Math.round(p.y)})`;
      meta.addEventListener('click', () => {
        inputProbeX2d.value = String(Math.round(p.x));
        inputProbeY2d.value = String(Math.round(p.y));
        scope.activeIdx2d = idx;
        if (scope.open) scope.renderInteractive();
      });
      const del = document.createElement('button');
      del.className = 'source-del-btn';
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (sim.removeProbe(idx)) {
          scope.removeChannel2d(idx);
          updateHistoryButtons2d();
          showToast('已删除 2D 探针');
        }
      });
      row.appendChild(dot);
      row.appendChild(meta);
      row.appendChild(del);
      probeList2d.appendChild(row);
    });
  }

  function renderProbeList3d() {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    if (valProbeCount3d) valProbeCount3d.textContent = `${engine3d.probes3d.length} / 6`;
    if (!probeList3d) return;
    const palette = shared.isLightBg ? window.WaveScope.PROBE_COLORS_LIGHT : window.WaveScope.PROBE_COLORS_DARK;
    probeList3d.innerHTML = '';
    engine3d.probes3d.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'source-item';
      const dot = document.createElement('span');
      dot.className = 'probe-dot';
      dot.style.background = palette[idx % palette.length];
      const meta = document.createElement('span');
      meta.className = 'source-meta mono';
      meta.textContent = `${p.label || 'P' + (idx + 1)} (${p.x},${p.y},${p.z})`;
      meta.addEventListener('click', () => {
        inputProbeX3d.value = String(p.x);
        inputProbeY3d.value = String(p.y);
        inputProbeZ3d.value = String(p.z);
        scope.activeIdx3d = idx;
        if (scope.open) scope.renderInteractive();
      });
      const del = document.createElement('button');
      del.className = 'source-del-btn';
      del.textContent = '×';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        if (engine3d.removeProbe3d(idx)) {
          scope.removeChannel3d(idx);
          renderProbeList3d();
          showToast('已删除 3D 探针');
        }
      });
      row.appendChild(dot);
      row.appendChild(meta);
      row.appendChild(del);
      probeList3d.appendChild(row);
    });
  }

  function setPickProbe2d(active) {
    pickProbe2d = Boolean(active);
    if (btnPickProbe2d) {
      btnPickProbe2d.classList.toggle('active', pickProbe2d);
      btnPickProbe2d.textContent = pickProbe2d ? '取消点选' : '画布点选';
    }
    waveCanvas.style.cursor = pickProbe2d ? 'cell' : '';
  }

  function setPickProbe3d(active) {
    pickProbe3d = Boolean(active);
    if (btnPickProbe3d) {
      btnPickProbe3d.classList.toggle('active', pickProbe3d);
      btnPickProbe3d.textContent = pickProbe3d ? '取消点选' : '切片点选';
    }
    if (pickProbe3d) {
      setInteractMode3d('orbit');
      glCanvas.classList.add('mode-draw');
      glCanvas.style.cursor = 'cell';
    } else {
      const isDraw = interactMode3d === 'draw';
      glCanvas.classList.toggle('mode-draw', isDraw);
      glCanvas.style.cursor = isDraw ? 'crosshair' : 'grab';
    }
  }

  function setPanelTab(tab) {
    const valid = tab === 'physics' || tab === 'view' ? tab : 'draw';
    if (valid !== 'physics') {
      if (pickProbe2d) setPickProbe2d(false);
      if (pickProbe3d) setPickProbe3d(false);
    }
    controlPanel.dataset.panelTab = valid;
    document.querySelectorAll('.panel-tab').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === valid));
    savePrefs({ panelTab: valid });
  }

  function updateHistoryButtons2d() {
    btnUndo.disabled = !sim.canUndo();
    btnRedo.disabled = !sim.canRedo();
    document.querySelectorAll('.preset-btn-2d').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === sim.currentPreset);
    });
    renderSourceList2d();
    renderProbeList2d();
  }

  function updateSourceUI3d() {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    const canUndo = engine3d.canUndo3d();
    const canRedo = engine3d.canRedo3d();
    if (btnUndo3d) btnUndo3d.disabled = !canUndo;
    if (btnRedo3d) btnRedo3d.disabled = !canRedo;
    if (btnUndo3dTop) btnUndo3dTop.disabled = !canUndo;
    if (btnRedo3dTop) btnRedo3dTop.disabled = !canRedo;
    renderSourceList3d();
    renderProbeList3d();
  }

  function setInteractMode3d(mode) {
    interactMode3d = mode === 'draw' ? 'draw' : 'orbit';
    if (pickProbe3d && mode === 'draw') {
      pickProbe3d = false;
      if (btnPickProbe3d) {
        btnPickProbe3d.classList.remove('active');
        btnPickProbe3d.textContent = '切片点选';
      }
    }
    document.querySelectorAll('.interact-btn-3d').forEach((btn) => btn.classList.toggle('active', btn.dataset.interact === interactMode3d));
    document.querySelectorAll('[data-mq-interact]').forEach((btn) => btn.classList.toggle('active', btn.dataset.mqInteract === interactMode3d));
    const isCross = interactMode3d === 'draw' || pickProbe3d;
    glCanvas.classList.toggle('mode-draw', isCross);
    glCanvas.style.cursor = pickProbe3d ? 'cell' : interactMode3d === 'draw' ? 'crosshair' : 'grab';
  }

  function setCameraMode3d(mode) {
    camMode3d = mode === 'fixed' ? 'fixed' : 'auto';
    document.querySelectorAll('.cam-mode-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.camMode === camMode3d));
    if (camMode3d === 'auto') document.querySelectorAll('.cam-view-btn').forEach((btn) => btn.classList.remove('active'));
    if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ autoRotate: camMode3d === 'auto' });
  }

  function updateSpaceUI3d() {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    const [nx, ny, nz] = engine3d.gridSize;
    valSpaceSize3d.textContent = `${nx} × ${ny} × ${nz}`;
    inputSpaceX3d.value = String(nx);
    inputSpaceY3d.value = String(ny);
    inputSpaceZ3d.value = String(nz);
    document.querySelectorAll('.space-btn-3d').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.x) === nx && Number(btn.dataset.y) === ny && Number(btn.dataset.z) === nz);
    });
    const maxSlice = engine3d.gridSize[engine3d.params.sliceAxis] - 1;
    sliderSlicePos3d.max = String(maxSlice);
    if (engine3d.params.slicePos > maxSlice) engine3d.setParams({ slicePos: maxSlice });
    sliderSlicePos3d.value = String(engine3d.params.slicePos);
    valSlicePos3d.textContent = `${engine3d.params.slicePos} / ${maxSlice}`;
    if (inputSrcX3d) inputSrcX3d.max = String(Math.max(2, nx - 3));
    if (inputSrcY3d) inputSrcY3d.max = String(Math.max(2, ny - 3));
    if (inputSrcZ3d) inputSrcZ3d.max = String(Math.max(2, nz - 3));
    if (inputProbeX3d) { inputProbeX3d.max = String(Math.max(2, nx - 3)); if (engine3d.probes3d[0]) inputProbeX3d.value = String(engine3d.probes3d[0].x); }
    if (inputProbeY3d) { inputProbeY3d.max = String(Math.max(2, ny - 3)); if (engine3d.probes3d[0]) inputProbeY3d.value = String(engine3d.probes3d[0].y); }
    if (inputProbeZ3d) { inputProbeZ3d.max = String(Math.max(2, nz - 3)); if (engine3d.probes3d[0]) inputProbeZ3d.value = String(engine3d.probes3d[0].z); }
    updateSourceUI3d();
    updateModeBadge();
  }

  function syncSliders3d() {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    const p = engine3d.params;
    sliderAzimuth3d.value = String(p.azimuth);
    valAzimuth3d.textContent = formatDeg(p.azimuth);
    sliderElevation3d.value = String(p.elevation);
    valElevation3d.textContent = formatDeg(p.elevation);
    sliderFreq3d.value = p.frequency.toFixed(2);
    valFreq3d.textContent = p.frequency.toFixed(2);
    sliderAmp3d.value = p.sourceAmp.toFixed(2);
    valAmp3d.textContent = p.sourceAmp.toFixed(2) + '×';
    sliderGain3d.value = p.gain.toFixed(2);
    valGain3d.textContent = p.gain.toFixed(2);
    sliderDamping3d.value = p.damping.toFixed(3);
    valDamping3d.textContent = p.damping.toFixed(3);
    document.querySelectorAll('.mode-btn-3d').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.mode) === p.renderMode));
    document.querySelectorAll('.axis-btn-3d').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.axis) === p.sliceAxis));
    document.querySelectorAll('.preset-btn-3d').forEach((btn) => btn.classList.toggle('active', btn.dataset.preset === engine3d.currentPreset));
    updateSpaceUI3d();
    updateColorbarUI();
  }

  function ensureEngine3D() {
    if (init3dTried) {
      if (caps3d && !caps3d.ready) fallbackBanner.hidden = false;
      return engine3d;
    }
    init3dTried = true;
    engine3d = new window.WaveEngine3D(glCanvas, { defaultGrid: DEFAULT_3D_GRID, maxDpr: MAX_DPR_3D });
    caps3d = engine3d.getCapabilities();
    if (!caps3d.ready) {
      fallbackBanner.hidden = false;
      if (caps3d.errorMessage) fallbackMessage.textContent = caps3d.errorMessage;
      return engine3d;
    }
    fallbackBanner.hidden = true;
    engine3d.setParams({
      cmap: shared.cmapIndex,
      bgColor: [shared.bgRGB[0] / 255, shared.bgRGB[1] / 255, shared.bgRGB[2] / 255],
      isLightBg: shared.isLightBg,
      showParticles: toggleParticles3d.checked,
      autoRotate: camMode3d === 'auto',
      showWireframe: toggleWireframe3d.checked
    });
    syncSliders3d();
    return engine3d;
  }

  function setBgColor(hex, skipSave = false) {
    const normalized = /^#[0-9a-fA-F]{6}$/.test(String(hex || '')) ? String(hex).toLowerCase() : '#f4f6fb';
    const rgb = parseHexRGB(normalized);
    shared.bgColor = normalized;
    shared.bgRGB = rgb;
    shared.isLightBg = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) >= 140;
    appShell.classList.toggle('theme-light', shared.isLightBg);
    if (inputBgColor.value.toLowerCase() !== normalized) inputBgColor.value = normalized;
    appShell.style.background = normalized;
    document.querySelectorAll('.bg-swatch').forEach((btn) => btn.classList.toggle('active', (btn.dataset.bg || '').toLowerCase() === normalized));
    if (engine3d && caps3d && caps3d.ready) {
      engine3d.setParams({ bgColor: [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255], isLightBg: shared.isLightBg });
    }
    updateColorbarUI();
    if (!skipSave) savePrefs({ bgColor: normalized });
  }

  function setCmapIndex(idx, skipSave = false) {
    const clamped = Math.max(0, Math.min(3, Number(idx) || 0));
    shared.cmapIndex = clamped;
    document.querySelectorAll('.cmap-btn').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.cmap) === clamped));
    if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ cmap: clamped });
    updateColorbarUI();
    if (!skipSave) savePrefs({ cmapIndex: clamped });
  }

  function setActiveMode(mode) {
    if (mode !== '2d' && mode !== '3d') return;
    if (pickProbe2d) setPickProbe2d(false);
    if (pickProbe3d) setPickProbe3d(false);
    shared.activeMode = mode;
    appShell.classList.toggle('mode-2d', mode === '2d');
    appShell.classList.toggle('mode-3d', mode === '3d');
    document.querySelectorAll('.dim-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.dim === mode));
    if (mode === '3d') {
      if (audio.enabled) {
        audio.disable();
        btnAudioToggle.classList.remove('active');
        btnAudioToggle.textContent = '开启声场合成';
      }
      ensureEngine3D();
      if (engine3d && caps3d && caps3d.ready) engine3d.resize();
    } else {
      fallbackBanner.hidden = true;
      resizeViewport();
    }
    updateModeBadge();
    updateColorbarUI();
    if (coordHud) coordHud.textContent = mode === '3d' ? '3D (--, --, --)' : '2D (--, --)';
  }

  function togglePause() {
    shared.paused = !shared.paused;
    btnPause.querySelector('.btn-label').textContent = shared.paused ? '继续' : '暂停';
    btnPause.title = shared.paused ? '继续 (Space)' : '暂停 (Space)';
    statusBadge.textContent = shared.paused ? '已暂停' : '运行中';
    statusBadge.className = shared.paused ? 'badge badge-paused' : 'badge badge-live';
  }

  // ==================== 2D Viewport & Camera ====================
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  const getCellPx2d = () => Math.min(viewW / Math.max(1, sim.width), viewH / Math.max(1, sim.height)) * state2d.viewScale;
  const worldToScreen2d = (wx, wy) => {
    const cellPx = getCellPx2d();
    return { x: viewW * 0.5 + (wx - state2d.camX) * cellPx, y: viewH * 0.5 + (wy - state2d.camY) * cellPx };
  };
  const screenToWorld2d = (sx, sy) => {
    const cellPx = Math.max(1e-6, getCellPx2d());
    return { x: state2d.camX + (sx - viewW * 0.5) / cellPx, y: state2d.camY + (sy - viewH * 0.5) / cellPx };
  };

  function resizeViewport() {
    const vv = window.visualViewport;
    viewW = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
    viewH = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
    dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR_2D);
    waveCanvas.width = Math.floor(viewW * dpr);
    waveCanvas.height = Math.floor(viewH * dpr);
    renderer2d.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (engine3d && caps3d && caps3d.ready) engine3d.resize();
  }
  resizeViewport();
  window.addEventListener('resize', resizeViewport);
  window.addEventListener('orientationchange', () => setTimeout(resizeViewport, 120));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resizeViewport);

  function updateZoomLabel2d() {
    const lbl = btnResetView.querySelector('.btn-label');
    if (lbl) lbl.textContent = Math.round(state2d.viewScale * 100) + '%';
  }

  function syncWindowToCamera() {
    sim.setWindowOrigin(Math.round(state2d.camX - sim.width * 0.5), Math.round(state2d.camY - sim.height * 0.5));
    updateModeBadge();
  }

  function setComputeMode2d(mode) {
    state2d.computeMode = mode === 'follow' ? 'follow' : 'locked';
    document.querySelectorAll('.compute-mode-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.computeMode === state2d.computeMode));
    updateModeBadge();
  }

  function resetView2d() {
    state2d.viewScale = 1;
    state2d.camX = sim.originX + sim.width * 0.5;
    state2d.camY = sim.originY + sim.height * 0.5;
    updateZoomLabel2d();
    updateModeBadge();
  }

  function zoomAt2d(clientX, clientY, factor) {
    const rect = waveCanvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const newScale = Math.max(0.25, Math.min(6.0, state2d.viewScale * factor));
    if (Math.abs(newScale - state2d.viewScale) < 1e-6) return;
    const anchor = screenToWorld2d(sx, sy);
    state2d.viewScale = newScale;
    const cellPx = Math.max(1e-6, getCellPx2d());
    state2d.camX = anchor.x - (sx - viewW * 0.5) / cellPx;
    state2d.camY = anchor.y - (sy - viewH * 0.5) / cellPx;
    updateZoomLabel2d();
    updateModeBadge();
  }

  function clientToGrid2d(clientX, clientY) {
    const rect = waveCanvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const w = screenToWorld2d(sx, sy);
    return { x: w.x, y: w.y, nx: Math.max(0, Math.min(1, sx / Math.max(1, rect.width))), ny: Math.max(0, Math.min(1, sy / Math.max(1, rect.height))) };
  }

  function getComputeBoxScreen2d() {
    const cellPx = getCellPx2d();
    const tl = worldToScreen2d(sim.originX, sim.originY);
    const rect = { x: tl.x, y: tl.y, w: sim.width * cellPx, h: sim.height * cellPx };
    const pillW = 128, pillH = 22;
    const pillX = Math.max(12, Math.min(viewW - pillW - 12, rect.x + 6));
    const pillY = rect.y >= 34 ? rect.y - pillH - 4 : Math.max(66, rect.y + 8);
    return { rect, pill: { x: pillX, y: pillY, w: pillW, h: pillH } };
  }

  function hitTestComputeBox2d(sx, sy, isTouch = false) {
    const { rect, pill } = getComputeBoxScreen2d();
    const pad = isTouch ? 8 : 0;
    if (sx >= pill.x - pad && sx <= pill.x + pill.w + pad && sy >= pill.y - pad && sy <= pill.y + pill.h + pad) return 'move';
    const cr = isTouch ? 22 : 11;
    const nearL = Math.abs(sx - rect.x) <= cr;
    const nearR = Math.abs(sx - (rect.x + rect.w)) <= cr;
    const nearT = Math.abs(sy - rect.y) <= cr;
    const nearB = Math.abs(sy - (rect.y + rect.h)) <= cr;
    if (nearL && nearT) return 'nw';
    if (nearR && nearT) return 'ne';
    if (nearL && nearB) return 'sw';
    if (nearR && nearB) return 'se';
    const eb = isTouch ? 18 : 8;
    const inX = sx >= rect.x - eb && sx <= rect.x + rect.w + eb;
    const inY = sy >= rect.y - eb && sy <= rect.y + rect.h + eb;
    if (inX && Math.abs(sy - rect.y) <= eb) return 'n';
    if (inX && Math.abs(sy - (rect.y + rect.h)) <= eb) return 's';
    if (inY && Math.abs(sx - rect.x) <= eb) return 'w';
    if (inY && Math.abs(sx - (rect.x + rect.w)) <= eb) return 'e';
    return null;
  }

  function cursorForBoxHandle(h) {
    if (h === 'move') return 'move';
    if (h === 'nw' || h === 'se') return 'nwse-resize';
    if (h === 'ne' || h === 'sw') return 'nesw-resize';
    if (h === 'n' || h === 's') return 'ns-resize';
    if (h === 'e' || h === 'w') return 'ew-resize';
    return '';
  }

  function computeResizedBounds(start, handle, dw, dh) {
    let left = start.ox, right = start.ox + start.w, top = start.oy, bottom = start.oy + start.h;
    if (handle.includes('w')) { left = Math.round(start.ox + dw); const w = right - left; if (w < 120) left = right - 120; else if (w > 640) left = right - 640; }
    if (handle.includes('e')) { right = Math.round(start.ox + start.w + dw); const w = right - left; if (w < 120) right = left + 120; else if (w > 640) right = left + 640; }
    if (handle.includes('n')) { top = Math.round(start.oy + dh); const h = bottom - top; if (h < 90) top = bottom - 90; else if (h > 480) top = bottom - 480; }
    if (handle.includes('s')) { bottom = Math.round(start.oy + start.h + dh); const h = bottom - top; if (h < 90) bottom = top + 90; else if (h > 480) bottom = top + 480; }
    return { ox: left, oy: top, w: right - left, h: bottom - top };
  }

  function updateSizeUI2d() {
    valGridSize.textContent = `${sim.width} × ${sim.height}`;
    inputGridW.value = String(sim.width);
    inputGridH.value = String(sim.height);
    document.querySelectorAll('.size-btn').forEach((btn) => btn.classList.toggle('active', Number(btn.dataset.w) === sim.width && Number(btn.dataset.h) === sim.height));
    updateModeBadge();
  }

  function applyCanvasSize2d(newW, newH) {
    const w = Math.max(120, Math.min(640, Math.round(Number(newW) || sim.width)));
    const h = Math.max(90, Math.min(480, Math.round(Number(newH) || sim.height)));
    if (w === sim.width && h === sim.height) { updateSizeUI2d(); return; }
    if (togglePreserveScene.checked) {
      sim.resizeWindow(w, h);
    } else {
      sim.resizeGrid(w, h);
      sim.clearHistory();
      sim.loadPreset(sim.currentPreset, false);
      renderer2d.clearChunkCache();
      state2d.camX = sim.homeCenter.x;
      state2d.camY = sim.homeCenter.y;
      scope.clear2d();
    }
    renderer2d.resizeBuffer(sim.width, sim.height);
    if (state2d.computeMode === 'follow') syncWindowToCamera();
    else updateModeBadge();
    updateHistoryButtons2d();
    updateSizeUI2d();
  }

  function setTool2d(tool) {
    if (pickProbe2d) setPickProbe2d(false);
    state2d.tool = tool;
    document.querySelectorAll('.tool-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.tool === tool));
    document.querySelectorAll('[data-mq-tool]').forEach((btn) => btn.classList.toggle('active', btn.dataset.mqTool === tool));
  }

  const performUndo2d = () => { if (sim.undo()) updateHistoryButtons2d(); };
  const performRedo2d = () => { if (sim.redo()) updateHistoryButtons2d(); };
  const performUndo3d = () => { if (engine3d && caps3d && caps3d.ready && engine3d.undo3d()) { updateSourceUI3d(); showToast('已撤销 3D 操作'); } };
  const performRedo3d = () => { if (engine3d && caps3d && caps3d.ready && engine3d.redo3d()) { updateSourceUI3d(); showToast('已重做 3D 操作'); } };

  const renderFrame2d = () => {
    renderer2d.renderFrame({
      viewW, viewH, state2d, shared,
      getCellPx: getCellPx2d,
      worldToScreen: worldToScreen2d,
      screenToWorld: screenToWorld2d,
      getComputeBoxScreen: getComputeBoxScreen2d,
      formatDeg
    });
    scope.renderMini2d();
  };

  // ==================== Bind Shared Controls ====================
  document.querySelectorAll('.dim-btn').forEach((btn) => btn.addEventListener('click', () => setActiveMode(btn.dataset.dim)));
  document.querySelectorAll('.cmap-btn').forEach((btn) => btn.addEventListener('click', () => setCmapIndex(Number(btn.dataset.cmap))));
  document.querySelectorAll('.bg-swatch').forEach((btn) => btn.addEventListener('click', () => setBgColor(btn.dataset.bg)));
  inputBgColor.addEventListener('input', () => setBgColor(inputBgColor.value));
  btnPause.addEventListener('click', togglePause);

  btnClearWaves.addEventListener('click', () => {
    if (shared.activeMode === '2d') {
      sim.clearWaves();
      scope.clear2d();
    } else if (engine3d && caps3d && caps3d.ready) {
      engine3d.clearWaves();
      scope.clear3d();
    }
  });

  function setPanelCollapsed(collapsed) {
    shared.panelCollapsed = Boolean(collapsed);
    controlPanel.classList.toggle('collapsed', shared.panelCollapsed);
    appShell.classList.toggle('panel-is-collapsed', shared.panelCollapsed);
    btnTogglePanel.querySelector('.btn-label').textContent = shared.panelCollapsed ? '展开面板' : '收起面板';
    btnTogglePanel.title = shared.panelCollapsed ? '展开控制台' : '收起控制台';
  }
  btnTogglePanel.addEventListener('click', () => setPanelCollapsed(!shared.panelCollapsed));
  if (btnDrawerClose) btnDrawerClose.addEventListener('click', () => setPanelCollapsed(true));
  if (btnMobileOpenPanel) btnMobileOpenPanel.addEventListener('click', () => setPanelCollapsed(false));
  document.querySelectorAll('[data-mq-tool]').forEach((btn) => {
    btn.addEventListener('click', () => setTool2d(btn.dataset.mqTool));
  });
  document.querySelectorAll('[data-mq-interact]').forEach((btn) => {
    btn.addEventListener('click', () => setInteractMode3d(btn.dataset.mqInteract));
  });

  document.querySelectorAll('.panel-tab').forEach((btn) => btn.addEventListener('click', () => setPanelTab(btn.dataset.tab)));
  document.querySelectorAll('.panel-section > .section-title').forEach((title) => {
    title.addEventListener('click', () => title.parentElement && title.parentElement.classList.toggle('section-collapsed'));
  });

  btnSnapshot.addEventListener('click', () => {
    const link = document.createElement('a');
    const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    if (shared.activeMode === '2d') {
      renderFrame2d();
      link.download = `wave-sandbox-2d-${sim.currentPreset}-${ts}.png`;
      link.href = waveCanvas.toDataURL('image/png');
    } else if (engine3d && caps3d && caps3d.ready) {
      engine3d.render(true);
      link.download = `wave-sandbox-3d-${engine3d.currentPreset}-${ts}.png`;
      link.href = glCanvas.toDataURL('image/png');
    } else return;
    link.click();
    showToast('已导出高清 PNG 壁纸');
  });

  if (btnExportScene) {
    btnExportScene.addEventListener('click', () => {
      const data = shared.activeMode === '2d' ? sim.exportState() : (engine3d && caps3d && caps3d.ready ? engine3d.exportState3d() : null);
      if (!data) { showToast('当前模式暂无可导出的场景数据', 'warn'); return; }
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `wave-sandbox-${data.mode}-scene-${ts}.json`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`已导出 ${data.mode.toUpperCase()} 场景 JSON`);
    });
  }

  if (btnImportScene && inputImportScene) {
    btnImportScene.addEventListener('click', () => { inputImportScene.value = ''; inputImportScene.click(); });
    inputImportScene.addEventListener('change', () => {
      const file = inputImportScene.files && inputImportScene.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(String(reader.result || ''));
          if (data && data.mode === '2d') {
            setActiveMode('2d');
            if (!sim.importState(data)) throw new Error('2D 场景格式无效');
            renderer2d.resizeBuffer(sim.width, sim.height);
            renderer2d.clearChunkCache();
            scope.clear2d();
            sliderFreq.value = sim.frequency.toFixed(2); valFreq.textContent = sim.frequency.toFixed(2);
            sliderAmp.value = sim.sourceAmp.toFixed(2); valAmp.textContent = sim.sourceAmp.toFixed(2) + '×';
            sliderDamping.value = sim.damping.toFixed(3); valDamping.textContent = sim.damping.toFixed(3);
            sliderBeamAngle.value = String(sim.beamAngleDeg); valBeamAngle.textContent = formatDeg(sim.beamAngleDeg);
            sliderRefractive.value = sim.refractiveIndex.toFixed(2); valRefractive.textContent = sim.refractiveIndex.toFixed(2);
            updateSolverUI2d(); resetView2d(); updateSizeUI2d(); updateHistoryButtons2d(); updateColorbarUI();
            showToast('已成功导入 2D 场景');
          } else if (data && data.mode === '3d') {
            setActiveMode('3d');
            if (!engine3d || !caps3d || !caps3d.ready) throw new Error('3D 引擎未就绪');
            if (!engine3d.importState3d(data)) { showToast('导入失败：空间尺寸超出显卡上限或数据无效', 'error'); return; }
            scope.clear3d();
            syncSliders3d();
            showToast('已成功导入 3D 场景');
          } else throw new Error('未知的场景类型');
        } catch (err) {
          showToast('导入失败：' + (err && err.message ? err.message : 'JSON 无效'), 'error');
        }
      };
      reader.readAsText(file);
    });
  }

  // ==================== Bind 2D Events ====================
  document.querySelectorAll('.preset-btn-2d').forEach((btn) => {
    btn.addEventListener('click', () => {
      sim.loadPreset(btn.dataset.preset, true);
      renderer2d.clearChunkCache();
      scope.clear2d();
      resetView2d();
      updateHistoryButtons2d();
    });
  });

  document.querySelectorAll('.solver-btn-2d').forEach((btn) => {
    btn.addEventListener('click', () => {
      sim.setSolverMode(btn.dataset.solver);
      updateSolverUI2d();
      updateModeBadge();
      showToast(sim.solverMode === 'maxwell_tmz' ? '已切换至 2D Maxwell Yee (TMz) 矢量求解器' : '已切换至 2D 标量波动求解器');
    });
  });

  document.querySelectorAll('.tool-btn').forEach((btn) => btn.addEventListener('click', () => setTool2d(btn.dataset.tool)));
  document.querySelectorAll('.shape-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const shape = btn.dataset.shape || 'freehand';
      state2d.drawShape = shape;
      document.querySelectorAll('.shape-btn').forEach((b) => b.classList.toggle('active', b === btn));
      if (shape !== 'freehand' && !['wall', 'dielectric', 'absorber', 'erase'].includes(state2d.tool)) setTool2d('wall');
    });
  });
  if (toggleShapeFill) toggleShapeFill.addEventListener('change', () => { state2d.shapeFill = toggleShapeFill.checked; });

  btnPlaceSrc2d.addEventListener('click', () => {
    const x = Number(inputSrcX2d.value) || 0, y = Number(inputSrcY2d.value) || 0;
    const amp = Math.max(0.05, Math.min(3.0, Number(inputSrcAmp2d.value) || 1.0));
    const phaseDeg = Number(inputSrcPhase2d.value) || 0;
    sim.pushUndo();
    sim.addSource(x, y, { amp, phaseOffset: (phaseDeg * Math.PI) / 180, exact: true });
    updateHistoryButtons2d();
    showToast(`已放置 2D 发射源 (${Math.round(x)}, ${Math.round(y)})`);
  });
  btnClearSrc2d.addEventListener('click', () => { sim.pushUndo(); sim.sources = []; sim.phasedArrayMeta = null; updateHistoryButtons2d(); });

  if (btnAddProbe2d) {
    btnAddProbe2d.addEventListener('click', () => {
      const x = Math.round(Number(inputProbeX2d.value) || 0), y = Math.round(Number(inputProbeY2d.value) || 0);
      const added = sim.addProbe(x, y);
      if (added) { renderProbeList2d(); showToast(`已添加 2D 探针 ${added.label} (${x}, ${y})`); }
      else showToast('2D 探针已达上限（6 个）', 'warn');
    });
  }
  if (btnPickProbe2d) btnPickProbe2d.addEventListener('click', () => setPickProbe2d(!pickProbe2d));
  if (btnClearProbes2d) {
    btnClearProbes2d.addEventListener('click', () => {
      sim.clearProbes(); scope.clear2d(); scope.activeIdx2d = 0; scope.hidden2d.clear();
      renderProbeList2d(); showToast('已清空 2D 探针');
    });
  }

  btnUndo.addEventListener('click', performUndo2d);
  btnRedo.addEventListener('click', performRedo2d);
  btnResetView.addEventListener('click', resetView2d);
  btnCenterCompute.addEventListener('click', syncWindowToCamera);
  btnResetCompute.addEventListener('click', () => {
    const changed = sim.width !== DEFAULT_2D_W || sim.height !== DEFAULT_2D_H;
    sim.setWindowBounds(0, 0, DEFAULT_2D_W, DEFAULT_2D_H);
    if (changed) renderer2d.resizeBuffer(sim.width, sim.height);
    setComputeMode2d('locked'); state2d.viewScale = 1; state2d.camX = DEFAULT_2D_W * 0.5; state2d.camY = DEFAULT_2D_H * 0.5;
    updateZoomLabel2d(); updateSizeUI2d();
    showToast('已重置 2D 计算域至默认范围');
  });
  document.querySelectorAll('.compute-mode-btn').forEach((btn) => btn.addEventListener('click', () => setComputeMode2d(btn.dataset.computeMode)));
  document.querySelectorAll('.size-btn').forEach((btn) => btn.addEventListener('click', () => applyCanvasSize2d(Number(btn.dataset.w), Number(btn.dataset.h))));
  btnApplySize.addEventListener('click', () => applyCanvasSize2d(Number(inputGridW.value), Number(inputGridH.value)));
  const onEnterSize2d = (e) => { if (e.key === 'Enter') applyCanvasSize2d(Number(inputGridW.value), Number(inputGridH.value)); };
  inputGridW.addEventListener('keydown', onEnterSize2d);
  inputGridH.addEventListener('keydown', onEnterSize2d);

  sliderBeamAngle.addEventListener('input', () => { const v = Number(sliderBeamAngle.value); sim.setBeamAngle(v); valBeamAngle.textContent = formatDeg(v); });
  sliderFreq.addEventListener('input', () => { const v = Number(sliderFreq.value); sim.setFrequency(v); valFreq.textContent = v.toFixed(2); updateColorbarUI(); });
  sliderAmp.addEventListener('input', () => { const v = Number(sliderAmp.value); sim.setSourceAmp(v); valAmp.textContent = v.toFixed(2) + '×'; });
  sliderRefractive.addEventListener('input', () => { const v = Number(sliderRefractive.value); sim.setRefractiveIndex(v); valRefractive.textContent = v.toFixed(2); });
  sliderBrush.addEventListener('input', () => { const v = Number(sliderBrush.value); state2d.brushRadius = v; valBrush.textContent = String(v); });
  sliderDamping.addEventListener('input', () => { const v = Number(sliderDamping.value); sim.setDamping(v); valDamping.textContent = v.toFixed(3); });
  toggleParticles.addEventListener('change', () => { state2d.showParticles = toggleParticles.checked; });
  toggleOverlay.addEventListener('change', () => { state2d.showOverlay = toggleOverlay.checked; });

  btnAudioToggle.addEventListener('click', () => {
    if (!audio.enabled) {
      if (audio.enable()) {
        btnAudioToggle.classList.add('active'); btnAudioToggle.textContent = '关闭声场合成';
        audio.triggerPulsePing(0.5, 0.5, 0.35);
      }
    } else {
      audio.disable(); btnAudioToggle.classList.remove('active'); btnAudioToggle.textContent = '开启声场合成';
    }
  });
  sliderVolume.addEventListener('input', () => { const v = Number(sliderVolume.value); audio.setVolume(v); valVolume.textContent = Math.round(v * 100) + '%'; });
  selectSynthMode.addEventListener('change', () => audio.setMode(selectSynthMode.value));

  function findProbeNear2d(clientX, clientY, isTouch = false) {
    const rect = waveCanvas.getBoundingClientRect();
    const px = clientX - rect.left, py = clientY - rect.top;
    const hitR = isTouch ? 26 : 18;
    for (let i = 0; i < sim.probes.length; i++) {
      const vp = worldToScreen2d(sim.probes[i].x, sim.probes[i].y);
      if (Math.hypot(vp.x - px, vp.y - py) <= hitR) return sim.probes[i];
    }
    return null;
  }

  function paintLine2d(g0, g1, radius, tool, nValue) {
    const dx = g1.x - g0.x, dy = g1.y - g0.y;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(0.8, radius * 0.35)));
    for (let i = 0; i <= steps; i++) { const t = i / steps; sim.paintBrush(g0.x + dx * t, g0.y + dy * t, radius, tool, nValue); }
  }

  function applyToolAt2d(g, isDrag) {
    const t = state2d.pointerButton === 2 ? 'erase' : state2d.tool;
    const now = performance.now();
    if (t === 'pulse') {
      if (!isDrag || now - state2d.lastPulseTime > 28) {
        state2d.lastPulseTime = now;
        sim.addPulse(g.x, g.y, Math.max(2.5, state2d.brushRadius * 0.7), isDrag ? 1.1 : 2.1);
        if (!isDrag) audio.triggerPulsePing(g.nx, g.ny, 0.48);
      }
    } else if (t === 'source') {
      if (!isDrag || now - state2d.lastSourceTime > 160) {
        state2d.lastSourceTime = now;
        const prev = sim.sources.length;
        const snap = sim.createSnapshot();
        sim.addSource(g.x, g.y, { amp: 1.0 });
        if (sim.sources.length > prev) {
          sim.undoStack.push(snap);
          if (sim.undoStack.length > sim.maxHistory) sim.undoStack.shift();
          sim.redoStack = [];
          updateHistoryButtons2d();
          audio.triggerPulsePing(g.nx, g.ny, 0.32);
        }
      }
    } else if (t === 'wall' || t === 'dielectric' || t === 'absorber' || t === 'erase') {
      if (isDrag && state2d.lastGridPos) paintLine2d(state2d.lastGridPos, g, state2d.brushRadius, t, sim.refractiveIndex);
      else sim.paintBrush(g.x, g.y, state2d.brushRadius, t, sim.refractiveIndex);
    }
  }

  function snapShapeEnd2d(start, raw, shape, altKey) {
    if (!altKey) return { x: raw.x, y: raw.y };
    const dx = raw.x - start.x, dy = raw.y - start.y;
    if (shape === 'line') {
      const len = Math.hypot(dx, dy);
      const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      return { x: start.x + Math.cos(ang) * len, y: start.y + Math.sin(ang) * len };
    }
    if (shape === 'rect' || shape === 'ellipse') {
      const m = Math.max(Math.abs(dx), Math.abs(dy));
      return { x: start.x + (dx >= 0 ? m : -m), y: start.y + (dy >= 0 ? m : -m) };
    }
    return { x: raw.x, y: raw.y };
  }

  waveCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  waveCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomAt2d(e.clientX, e.clientY, Math.max(0.75, Math.min(1.35, Math.exp(-e.deltaY * 0.0014))));
  }, { passive: false });

  function readTwoPointers(map) {
    const iter = map.values();
    const p1 = iter.next().value;
    const p2 = iter.next().value;
    return {
      midX: (p1.x + p2.x) * 0.5,
      midY: (p1.y + p2.y) * 0.5,
      dist: Math.hypot(p2.x - p1.x, p2.y - p1.y)
    };
  }

  waveCanvas.addEventListener('pointerdown', (e) => {
    waveCanvas.setPointerCapture(e.pointerId);
    const isTouch = e.pointerType === 'touch';
    if (isTouch) {
      activePointers2d.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers2d.size >= 2) {
        if (!pinch2d.active && pinch2d.pushedUndo && !pinch2d.movedSingle && (performance.now() - pinch2d.downTime < 220)) {
          sim.undo();
          updateHistoryButtons2d();
        }
        state2d.pointerDown = false;
        state2d.draggingProbe = null;
        state2d.shapeDrag = null;
        state2d.boxDrag = null;
        state2d.isPanning = false;
        state2d.lastGridPos = null;
        waveCanvas.classList.remove('panning');
        const pair = readTwoPointers(activePointers2d);
        pinch2d.active = true;
        pinch2d.prevDist = pair.dist;
        pinch2d.prevMidX = pair.midX;
        pinch2d.prevMidY = pair.midY;
        return;
      }
      if (pinch2d.active) return;
    }
    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      e.preventDefault();
      state2d.isPanning = true;
      state2d.panStartClient = { x: e.clientX, y: e.clientY };
      state2d.panStartCam = { x: state2d.camX, y: state2d.camY };
      waveCanvas.classList.add('panning');
      return;
    }
    const g = clientToGrid2d(e.clientX, e.clientY);
    state2d.hoverGridPos = g;
    if (e.button === 0) {
      const hitProbe = findProbeNear2d(e.clientX, e.clientY, isTouch);
      if (hitProbe) {
        state2d.pointerDown = true; state2d.pointerButton = e.button; state2d.lastGridPos = g;
        sim.pushUndo(); updateHistoryButtons2d();
        state2d.draggingProbe = hitProbe;
        pinch2d.downTime = performance.now(); pinch2d.pushedUndo = true; pinch2d.movedSingle = false;
        return;
      }
      if (pickProbe2d) {
        const added = sim.addProbe(Math.round(g.x), Math.round(g.y));
        if (added) {
          if (inputProbeX2d) inputProbeX2d.value = String(Math.round(added.x));
          if (inputProbeY2d) inputProbeY2d.value = String(Math.round(added.y));
          renderProbeList2d();
          showToast(`已添加 2D 探针 ${added.label} (${Math.round(added.x)}, ${Math.round(added.y)})`);
        } else showToast('2D 探针已达上限（6 个）', 'warn');
        return;
      }
      const rect = waveCanvas.getBoundingClientRect();
      const hitHandle = hitTestComputeBox2d(e.clientX - rect.left, e.clientY - rect.top, isTouch);
      if (hitHandle) {
        const startBounds = { ox: sim.originX, oy: sim.originY, w: sim.width, h: sim.height };
        state2d.boxDrag = { handle: hitHandle, startClient: { x: e.clientX, y: e.clientY }, startBounds, previewBounds: hitHandle === 'move' ? null : { ...startBounds } };
        waveCanvas.style.cursor = cursorForBoxHandle(hitHandle);
        return;
      }
    }
    state2d.pointerDown = true; state2d.pointerButton = e.button; state2d.lastGridPos = g;
    const eff = e.button === 2 ? 'erase' : state2d.tool;
    const isMat = eff === 'wall' || eff === 'dielectric' || eff === 'absorber' || eff === 'erase';
    if (isMat && state2d.drawShape !== 'freehand') {
      state2d.shapeDrag = { shape: state2d.drawShape, tool: eff, startWorld: { x: g.x, y: g.y }, currWorld: { x: g.x, y: g.y } };
      return;
    }
    pinch2d.downTime = performance.now();
    pinch2d.movedSingle = false;
    pinch2d.pushedUndo = isMat;
    if (isMat) { sim.pushUndo(); updateHistoryButtons2d(); }
    applyToolAt2d(g, false);
  });

  waveCanvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && activePointers2d.has(e.pointerId)) {
      activePointers2d.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinch2d.active) {
      if (activePointers2d.size >= 2) {
        const pair = readTwoPointers(activePointers2d);
        const cellPx = Math.max(1e-6, getCellPx2d());
        state2d.camX -= (pair.midX - pinch2d.prevMidX) / cellPx;
        state2d.camY -= (pair.midY - pinch2d.prevMidY) / cellPx;
        if (pinch2d.prevDist > 4 && pair.dist > 4) {
          zoomAt2d(pair.midX, pair.midY, Math.max(0.7, Math.min(1.4, pair.dist / pinch2d.prevDist)));
        }
        if (state2d.computeMode === 'follow') syncWindowToCamera();
        else updateModeBadge();
        pinch2d.prevDist = pair.dist;
        pinch2d.prevMidX = pair.midX;
        pinch2d.prevMidY = pair.midY;
      }
      return;
    }
    if (state2d.pointerDown) pinch2d.movedSingle = true;
    if (state2d.shapeDrag) {
      const g = clientToGrid2d(e.clientX, e.clientY);
      state2d.shapeDrag.currWorld = snapShapeEnd2d(state2d.shapeDrag.startWorld, g, state2d.shapeDrag.shape, e.altKey);
      state2d.hoverGridPos = g;
      if (coordHud) coordHud.textContent = `2D (${Math.round(g.x)}, ${Math.round(g.y)})`;
      return;
    }
    if (state2d.boxDrag) {
      const drag = state2d.boxDrag;
      const cellPx = Math.max(1e-6, getCellPx2d());
      const dw = (e.clientX - drag.startClient.x) / cellPx;
      const dh = (e.clientY - drag.startClient.y) / cellPx;
      if (drag.handle === 'move') { sim.setWindowOrigin(drag.startBounds.ox + dw, drag.startBounds.oy + dh); updateModeBadge(); }
      else drag.previewBounds = computeResizedBounds(drag.startBounds, drag.handle, dw, dh);
      return;
    }
    if (state2d.isPanning && state2d.panStartClient && state2d.panStartCam) {
      const cellPx = Math.max(1e-6, getCellPx2d());
      state2d.camX = state2d.panStartCam.x - (e.clientX - state2d.panStartClient.x) / cellPx;
      state2d.camY = state2d.panStartCam.y - (e.clientY - state2d.panStartClient.y) / cellPx;
      if (state2d.computeMode === 'follow') syncWindowToCamera(); else updateModeBadge();
      return;
    }
    const g = clientToGrid2d(e.clientX, e.clientY);
    state2d.hoverGridPos = g;
    if (coordHud) coordHud.textContent = `2D (${Math.round(g.x)}, ${Math.round(g.y)})`;
    if (!state2d.pointerDown) {
      const rect = waveCanvas.getBoundingClientRect();
      const handle = hitTestComputeBox2d(e.clientX - rect.left, e.clientY - rect.top);
      state2d.boxHoverHandle = handle;
      waveCanvas.style.cursor = pickProbe2d ? 'cell' : cursorForBoxHandle(handle);
      return;
    }
    if (state2d.draggingProbe) {
      state2d.draggingProbe.x = g.x; state2d.draggingProbe.y = g.y;
      state2d.lastGridPos = g;
      renderProbeList2d();
      return;
    }
    applyToolAt2d(g, true);
    state2d.lastGridPos = g;
  });

  function endPointer2d(e) {
    if (e && e.pointerId !== undefined) activePointers2d.delete(e.pointerId);
    if (pinch2d.active) {
      if (activePointers2d.size === 0) pinch2d.active = false;
      pinch2d.pushedUndo = false;
      if (e && e.pointerId !== undefined && waveCanvas.hasPointerCapture(e.pointerId)) waveCanvas.releasePointerCapture(e.pointerId);
      return;
    }
    pinch2d.pushedUndo = false;
    if (state2d.shapeDrag) {
      const sd = state2d.shapeDrag;
      const { x: x0, y: y0 } = sd.startWorld, { x: x1, y: y1 } = sd.currWorld;
      if (Math.hypot(x1 - x0, y1 - y0) >= 1.5 || sd.shape === 'rect' || sd.shape === 'ellipse') {
        sim.pushUndo();
        if (sd.shape === 'line') sim.drawLine(x0, y0, x1, y1, state2d.brushRadius, sd.tool, sim.refractiveIndex);
        else if (sd.shape === 'rect') sim.drawRect(x0, y0, x1, y1, state2d.brushRadius, sd.tool, sim.refractiveIndex, state2d.shapeFill);
        else if (sd.shape === 'ellipse') sim.drawEllipse(x0, y0, x1, y1, state2d.brushRadius, sd.tool, sim.refractiveIndex, state2d.shapeFill);
        else if (sd.shape === 'parabola') sim.drawParabola(x0, y0, x1, y1, state2d.brushRadius, sd.tool, sim.refractiveIndex);
        updateHistoryButtons2d();
      }
      state2d.shapeDrag = null;
    }
    if (state2d.boxDrag) {
      const drag = state2d.boxDrag;
      if (drag.handle !== 'move' && drag.previewBounds) {
        const b = drag.previewBounds;
        const sizeChanged = b.w !== sim.width || b.h !== sim.height;
        sim.setWindowBounds(b.ox, b.oy, b.w, b.h);
        if (sizeChanged) renderer2d.resizeBuffer(sim.width, sim.height);
        updateSizeUI2d();
      }
      state2d.boxDrag = null;
      waveCanvas.style.cursor = pickProbe2d ? 'cell' : '';
    }
    state2d.pointerDown = false; state2d.draggingProbe = null; state2d.lastGridPos = null;
    state2d.isPanning = false; state2d.panStartClient = null; state2d.panStartCam = null;
    waveCanvas.classList.remove('panning');
    if (e && e.pointerId !== undefined && waveCanvas.hasPointerCapture(e.pointerId)) waveCanvas.releasePointerCapture(e.pointerId);
  }
  waveCanvas.addEventListener('pointerup', endPointer2d);
  waveCanvas.addEventListener('pointercancel', endPointer2d);
  waveCanvas.addEventListener('pointerleave', () => {
    state2d.hoverGridPos = null; state2d.boxHoverHandle = null;
    if (coordHud) coordHud.textContent = '2D (--, --)';
    if (!state2d.boxDrag && !pickProbe2d) waveCanvas.style.cursor = '';
  });

  // ==================== Bind 3D Events ====================
  document.querySelectorAll('.preset-btn-3d').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!engine3d || !caps3d || !caps3d.ready) return;
      engine3d.loadPreset(btn.dataset.preset);
      scope.clear3d();
      syncSliders3d();
    });
  });
  document.querySelectorAll('.mode-btn-3d').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!engine3d || !caps3d || !caps3d.ready) return;
      const m = Number(btn.dataset.mode);
      engine3d.setParams({ renderMode: m });
      document.querySelectorAll('.mode-btn-3d').forEach((b) => b.classList.toggle('active', Number(b.dataset.mode) === m));
    });
  });
  document.querySelectorAll('.axis-btn-3d').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!engine3d || !caps3d || !caps3d.ready) return;
      const axis = Number(btn.dataset.axis);
      const maxSlice = engine3d.gridSize[axis] - 1;
      engine3d.setParams({ sliceAxis: axis, slicePos: Math.min(maxSlice, Math.max(0, engine3d.params.slicePos)) });
      document.querySelectorAll('.axis-btn-3d').forEach((b) => b.classList.toggle('active', Number(b.dataset.axis) === axis));
      updateSpaceUI3d();
    });
  });

  function applySpaceSize3d(x, y, z) {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    if (engine3d.resizeSpace(x, y, z)) {
      scope.clear3d();
      syncSliders3d();
      showToast(`3D 空间已调整为 ${engine3d.gridSize.join(' × ')}`);
    } else showToast('超出显卡最大纹理尺寸，已保持原空间', 'warn');
  }
  document.querySelectorAll('.space-btn-3d').forEach((btn) => btn.addEventListener('click', () => applySpaceSize3d(Number(btn.dataset.x), Number(btn.dataset.y), Number(btn.dataset.z))));
  btnApplySpace3d.addEventListener('click', () => applySpaceSize3d(Number(inputSpaceX3d.value), Number(inputSpaceY3d.value), Number(inputSpaceZ3d.value)));
  const onEnterSpace3d = (e) => { if (e.key === 'Enter') applySpaceSize3d(Number(inputSpaceX3d.value), Number(inputSpaceY3d.value), Number(inputSpaceZ3d.value)); };
  inputSpaceX3d.addEventListener('keydown', onEnterSpace3d); inputSpaceY3d.addEventListener('keydown', onEnterSpace3d); inputSpaceZ3d.addEventListener('keydown', onEnterSpace3d);

  btnPulse3d.addEventListener('click', () => {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    const [nx, ny, nz] = engine3d.gridSize;
    const p = [Math.round((nx - 1) * 0.5), Math.round((ny - 1) * 0.5), Math.round((nz - 1) * 0.5)];
    p[engine3d.params.sliceAxis] = engine3d.params.slicePos;
    engine3d.triggerPulse(p[0], p[1], p[2], 3.4, 2.2);
  });
  btnResetCam3d.addEventListener('click', () => { if (engine3d && caps3d && caps3d.ready) engine3d.resetCamera(); });
  sliderSlicePos3d.addEventListener('input', () => {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    const v = Number(sliderSlicePos3d.value);
    engine3d.setParams({ slicePos: v });
    valSlicePos3d.textContent = `${v} / ${engine3d.gridSize[engine3d.params.sliceAxis] - 1}`;
  });
  sliderAzimuth3d.addEventListener('input', () => { const v = Number(sliderAzimuth3d.value); valAzimuth3d.textContent = formatDeg(v); if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ azimuth: v }); });
  sliderElevation3d.addEventListener('input', () => { const v = Number(sliderElevation3d.value); valElevation3d.textContent = formatDeg(v); if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ elevation: v }); });
  sliderFreq3d.addEventListener('input', () => { const v = Number(sliderFreq3d.value); valFreq3d.textContent = v.toFixed(2); if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ frequency: v }); updateColorbarUI(); });
  sliderAmp3d.addEventListener('input', () => { const v = Number(sliderAmp3d.value); valAmp3d.textContent = v.toFixed(2) + '×'; if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ sourceAmp: v }); });
  sliderGain3d.addEventListener('input', () => { const v = Number(sliderGain3d.value); valGain3d.textContent = v.toFixed(2); if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ gain: v }); });
  sliderDamping3d.addEventListener('input', () => { const v = Number(sliderDamping3d.value); valDamping3d.textContent = v.toFixed(3); if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ damping: v }); });
  document.querySelectorAll('.cam-mode-btn').forEach((btn) => btn.addEventListener('click', () => setCameraMode3d(btn.dataset.camMode)));
  document.querySelectorAll('.cam-view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCameraMode3d('fixed');
      document.querySelectorAll('.cam-view-btn').forEach((b) => b.classList.toggle('active', b === btn));
      if (engine3d && caps3d && caps3d.ready) engine3d.setCameraView(btn.dataset.camView);
    });
  });
  toggleParticles3d.addEventListener('change', () => { if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ showParticles: toggleParticles3d.checked }); });
  toggleWireframe3d.addEventListener('change', () => { if (engine3d && caps3d && caps3d.ready) engine3d.setParams({ showWireframe: toggleWireframe3d.checked }); });
  document.querySelectorAll('.interact-btn-3d').forEach((btn) => btn.addEventListener('click', () => setInteractMode3d(btn.dataset.interact)));
  document.querySelectorAll('.mat-btn-3d').forEach((btn) => {
    btn.addEventListener('click', () => { mat3d = btn.dataset.mat || 'wall'; document.querySelectorAll('.mat-btn-3d').forEach((b) => b.classList.toggle('active', b === btn)); setInteractMode3d('draw'); });
  });
  document.querySelectorAll('.shape-btn-3d').forEach((btn) => {
    btn.addEventListener('click', () => { shape3d = btn.dataset.shape3d || 'line3d'; document.querySelectorAll('.shape-btn-3d').forEach((b) => b.classList.toggle('active', b === btn)); setInteractMode3d('draw'); });
  });
  sliderBrush3d.addEventListener('input', () => { brush3d = Number(sliderBrush3d.value) || 2; valBrush3d.textContent = String(brush3d); });
  toggleShapeFill3d.addEventListener('change', () => { fill3d = toggleShapeFill3d.checked; });

  btnUndo3d.addEventListener('click', performUndo3d);
  if (btnUndo3dTop) btnUndo3dTop.addEventListener('click', performUndo3d);
  if (btnRedo3d) btnRedo3d.addEventListener('click', performRedo3d);
  if (btnRedo3dTop) btnRedo3dTop.addEventListener('click', performRedo3d);

  btnPlaceSrc3d.addEventListener('click', () => {
    if (!engine3d || !caps3d || !caps3d.ready) return;
    const x = Number(inputSrcX3d.value) || 0, y = Number(inputSrcY3d.value) || 0, z = Number(inputSrcZ3d.value) || 0;
    const res = engine3d.addSource3d(x, y, z, Number(inputSrcAmp3d.value) || 1.0, Number(inputSrcPhase3d.value) || 0);
    updateSourceUI3d();
    showToast(res.ok ? `已放置 3D 发射源 (${Math.round(x)}, ${Math.round(y)}, ${Math.round(z)})` : `3D 发射源已达上限（${res.max} 个）`, res.ok ? 'info' : 'warn');
  });
  btnClearSrc3d.addEventListener('click', () => { if (engine3d && caps3d && caps3d.ready) { engine3d.clearSources3d(); updateSourceUI3d(); } });

  if (btnAddProbe3d) {
    btnAddProbe3d.addEventListener('click', () => {
      if (!engine3d || !caps3d || !caps3d.ready) return;
      const res = engine3d.addProbe3d(inputProbeX3d.value, inputProbeY3d.value, inputProbeZ3d.value);
      if (res.ok && res.probe) {
        inputProbeX3d.value = String(res.probe.x); inputProbeY3d.value = String(res.probe.y); inputProbeZ3d.value = String(res.probe.z);
        renderProbeList3d();
        showToast(`已添加 3D 探针 ${res.probe.label} (${res.probe.x}, ${res.probe.y}, ${res.probe.z})`);
      } else showToast(`3D 探针已达上限（${res.max} 个）`, 'warn');
    });
  }
  if (btnPickProbe3d) btnPickProbe3d.addEventListener('click', () => setPickProbe3d(!pickProbe3d));
  if (btnClearProbes3d) {
    btnClearProbes3d.addEventListener('click', () => {
      if (!engine3d || !caps3d || !caps3d.ready) return;
      engine3d.clearProbes3d(); scope.clear3d(); scope.activeIdx3d = 0; scope.hidden3d.clear();
      renderProbeList3d(); showToast('已清空 3D 探针');
    });
  }

  glCanvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    showToast('3D 渲染上下文已暂时释放，切换回页面将自动恢复', 'warn', 3500);
  });
  glCanvas.addEventListener('webglcontextrestored', () => {
    showToast('3D 渲染上下文已恢复');
    if (engine3d && caps3d && caps3d.ready) engine3d.resize();
  });
  glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  glCanvas.addEventListener('pointerdown', (e) => {
    glCanvas.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      activePointers3d.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers3d.size >= 2) {
        drag3d = false;
        shapeDrag3d = null;
        if (engine3d) engine3d.shapePreview3d = null;
        const pair = readTwoPointers(activePointers3d);
        pinch3d.active = true;
        pinch3d.prevDist = pair.dist;
        pinch3d.prevMidX = pair.midX;
        pinch3d.prevMidY = pair.midY;
        return;
      }
      if (pinch3d.active) return;
    }
    if (pickProbe3d && e.button === 0 && !e.shiftKey && engine3d && caps3d && caps3d.ready) {
      const hit = engine3d.pickSliceVoxel(e.clientX, e.clientY);
      const res = engine3d.addProbe3d(hit.x, hit.y, hit.z);
      if (res.ok && res.probe) {
        if (inputProbeX3d) inputProbeX3d.value = String(res.probe.x);
        if (inputProbeY3d) inputProbeY3d.value = String(res.probe.y);
        if (inputProbeZ3d) inputProbeZ3d.value = String(res.probe.z);
        renderProbeList3d();
        showToast(`已添加 3D 探针 ${res.probe.label} (${res.probe.x}, ${res.probe.y}, ${res.probe.z})`);
      } else showToast(`3D 探针已达上限（${res.max} 个）`, 'warn');
      return;
    }
    if (interactMode3d === 'draw' && e.button === 0 && !e.shiftKey && engine3d && caps3d && caps3d.ready) {
      const hit = engine3d.pickSliceVoxel(e.clientX, e.clientY);
      const p0 = [hit.x, hit.y, hit.z];
      shapeDrag3d = { shape: shape3d, tool: mat3d, axis: engine3d.params.sliceAxis, p0, p1: p0.slice() };
      engine3d.shapePreview3d = shapeDrag3d;
      drag3d = true; dragMode3d = 'draw'; lastX3d = e.clientX; lastY3d = e.clientY; movedDist3d = 0;
      return;
    }
    drag3d = true;
    dragMode3d = (e.button === 2 || e.button === 1 || e.shiftKey) ? 'pan' : 'orbit';
    lastX3d = e.clientX; lastY3d = e.clientY; movedDist3d = 0;
  });

  glCanvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' && activePointers3d.has(e.pointerId)) {
      activePointers3d.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (pinch3d.active) {
      if (activePointers3d.size >= 2 && engine3d && caps3d && caps3d.ready) {
        const pair = readTwoPointers(activePointers3d);
        engine3d.pan(pair.midX - pinch3d.prevMidX, pair.midY - pinch3d.prevMidY);
        if (pinch3d.prevDist > 4 && pair.dist > 4) {
          engine3d.zoom(Math.max(0.75, Math.min(1.35, pinch3d.prevDist / pair.dist)));
        }
        pinch3d.prevDist = pair.dist;
        pinch3d.prevMidX = pair.midX;
        pinch3d.prevMidY = pair.midY;
      }
      return;
    }
    if (!engine3d || !caps3d || !caps3d.ready) return;
    if (coordHud) {
      const hh = engine3d.pickSliceVoxel(e.clientX, e.clientY);
      coordHud.textContent = `3D (${Math.round(hh.x)}, ${Math.round(hh.y)}, ${Math.round(hh.z)})`;
    }
    if (!drag3d) return;
    if (dragMode3d === 'draw' && shapeDrag3d) {
      const hit = engine3d.pickSliceVoxel(e.clientX, e.clientY);
      shapeDrag3d.p1 = [hit.x, hit.y, hit.z];
      movedDist3d += Math.hypot(e.clientX - lastX3d, e.clientY - lastY3d);
      lastX3d = e.clientX; lastY3d = e.clientY;
      return;
    }
    const dx = e.clientX - lastX3d, dy = e.clientY - lastY3d;
    lastX3d = e.clientX; lastY3d = e.clientY; movedDist3d += Math.hypot(dx, dy);
    if (dragMode3d === 'pan') engine3d.pan(dx, dy);
    else { document.querySelectorAll('.cam-view-btn').forEach((btn) => btn.classList.remove('active')); engine3d.orbit(-dx * 0.0068, dy * 0.0068); }
  });

  function endDrag3d(e) {
    if (e && e.pointerId !== undefined) activePointers3d.delete(e.pointerId);
    if (pinch3d.active) {
      if (activePointers3d.size === 0) pinch3d.active = false;
      if (e && e.pointerId !== undefined && glCanvas.hasPointerCapture(e.pointerId)) glCanvas.releasePointerCapture(e.pointerId);
      return;
    }
    if (!drag3d) return;
    if (dragMode3d === 'draw' && shapeDrag3d && engine3d && caps3d && caps3d.ready) {
      const sd = shapeDrag3d;
      if (Math.hypot(sd.p1[0] - sd.p0[0], sd.p1[1] - sd.p0[1], sd.p1[2] - sd.p0[2]) >= 1.5) {
        engine3d.applyShape3d(sd.shape, sd.p0, sd.p1, sd.axis, brush3d, sd.tool, fill3d, 1.9);
        updateSourceUI3d();
      }
      engine3d.shapePreview3d = null; shapeDrag3d = null; drag3d = false;
      if (e.pointerId !== undefined && glCanvas.hasPointerCapture(e.pointerId)) glCanvas.releasePointerCapture(e.pointerId);
      return;
    }
    drag3d = false;
    if (engine3d && caps3d && caps3d.ready && e.button === 0 && movedDist3d < 5 && !e.shiftKey) {
      const hit = engine3d.pickSliceVoxel(e.clientX, e.clientY);
      engine3d.triggerPulse(hit.x, hit.y, hit.z, 3.2, 2.1);
    }
    if (e.pointerId !== undefined && glCanvas.hasPointerCapture(e.pointerId)) glCanvas.releasePointerCapture(e.pointerId);
  }
  glCanvas.addEventListener('pointerup', endDrag3d);
  glCanvas.addEventListener('pointercancel', endDrag3d);
  glCanvas.addEventListener('pointerleave', () => { if (coordHud && shared.activeMode === '3d') coordHud.textContent = '3D (--, --, --)'; });
  glCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (engine3d && caps3d && caps3d.ready) engine3d.zoom(Math.max(0.80, Math.min(1.25, Math.exp(e.deltaY * 0.0012))));
  }, { passive: false });

  // ==================== Unified Keyboard Shortcuts ====================
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'Shift' && shared.activeMode === '2d') waveCanvas.classList.add('pan-ready');
    if (e.key === 'Tab') { e.preventDefault(); setActiveMode(shared.activeMode === '2d' ? '3d' : '2d'); return; }
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (shared.activeMode === '2d') {
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); performUndo2d(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); performRedo2d(); }
      } else {
        if (k === 'z' && !e.shiftKey) { e.preventDefault(); performUndo3d(); }
        else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); performRedo3d(); }
      }
      return;
    }
    if (e.altKey) return;
    if (e.code === 'Space') { e.preventDefault(); togglePause(); }
    else if (e.key === 'c' || e.key === 'C') {
      if (shared.activeMode === '2d') { sim.clearWaves(); scope.clear2d(); }
      else if (engine3d && caps3d && caps3d.ready) { engine3d.clearWaves(); scope.clear3d(); }
    } else if (e.key === '0') {
      if (shared.activeMode === '2d') resetView2d();
      else if (engine3d && caps3d && caps3d.ready) engine3d.resetCamera();
    } else if (e.key === 'o' || e.key === 'O') scope.setOpen(!scope.open);
    else if (e.key === 'Escape' && scope.open) scope.setOpen(false);
    else if ((e.key === 'f' || e.key === 'F') && shared.activeMode === '2d') syncWindowToCamera();
    else if (shared.activeMode === '2d' && TOOL_KEYS[e.key]) setTool2d(TOOL_KEYS[e.key]);
  });
  window.addEventListener('keyup', (e) => { if (e.key === 'Shift') waveCanvas.classList.remove('pan-ready'); });
  window.addEventListener('blur', () => waveCanvas.classList.remove('pan-ready'));

  // ==================== Mobile Power Saving & Audio Unlock ====================
  document.addEventListener('visibilitychange', () => {
    hiddenPaused = Boolean(document.hidden);
  });
  window.addEventListener('pointerdown', () => {
    if (audio && audio.enabled && audio.ctx && audio.ctx.state === 'suspended') {
      audio.ctx.resume().catch(() => {});
    }
  }, { passive: true });

  // ==================== Startup & Main Loop ====================
  const savedPrefs = loadPrefs();
  setBgColor(savedPrefs.bgColor || '#f4f6fb', true);
  setCmapIndex(savedPrefs.cmapIndex !== undefined ? savedPrefs.cmapIndex : 0, true);
  setPanelTab(savedPrefs.panelTab || 'draw');
  if (isMobile) {
    setPanelCollapsed(true);
    setTimeout(() => showToast('单指绘制/旋转 · 双指捏合缩放与平移', 'info', 4000), 350);
  }
  updateSolverUI2d();
  updateHistoryButtons2d();
  updateZoomLabel2d();
  updateSizeUI2d();
  updateColorbarUI();
  if (coordHud) coordHud.textContent = '2D (--, --)';

  let lastFpsTime = performance.now();
  let frameCount = 0;

  function tick(now) {
    if (shared.activeMode === '2d') {
      if (!shared.paused && !hiddenPaused) {
        sim.step(2);
        scope.pushSamples2d(sim.probes);
        const pVals = sim.probes.map((p) => p.value);
        const eVals = sim.probes.map((p) => p.energy);
        const pans = sim.probes.map((p) => Math.max(-1, Math.min(1, ((p.x - sim.originX) / sim.width) * 2 - 1)));
        audio.updateFromProbes(pVals, eVals, pans, (sim.frequency - 0.08) / (0.42 - 0.08));
      }
      renderFrame2d();
      if (scope.open) scope.renderInteractive();
    } else if (engine3d && caps3d && caps3d.ready) {
      if (!shared.paused && !hiddenPaused) {
        const [gx, gy, gz] = engine3d.gridSize;
        const substeps = gx * gy * gz > 1000000 ? 1 : 2;
        engine3d.step(substeps);
        scope.pushSamples3d(engine3d.sampleProbes3d(), substeps);
      }
      scope.renderMini3d();
      if (scope.open) scope.renderInteractive();
      engine3d.render(shared.paused, drag3d);
    }

    frameCount++;
    if (now - lastFpsTime >= 500) {
      fpsBadge.textContent = `${Math.round((frameCount * 1000) / (now - lastFpsTime))} FPS`;
      frameCount = 0;
      lastFpsTime = now;
    }
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
