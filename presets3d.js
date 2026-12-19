(function (global) {
  'use strict';

  const GRID_N = 64;
  const MIN_GRID = 24;
  const MAX_GRID = 192;
  const TILES = 8;
  const ATLAS_SIZE = GRID_N * TILES; // default 512

  const MAT_AIR = 0;
  const MAT_WALL = 255;
  const MAT_DIELECTRIC = 128;
  const MAT_ABSORBER = 64;

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function computeAtlasLayout(nx = 64, ny = 64, nz = 64) {
    const gx = Math.round(clamp(Number(nx) || 64, MIN_GRID, MAX_GRID));
    const gy = Math.round(clamp(Number(ny) || 64, MIN_GRID, MAX_GRID));
    const gz = Math.round(clamp(Number(nz) || 64, MIN_GRID, MAX_GRID));
    const tilesX = Math.ceil(Math.sqrt(gz));
    const tilesY = Math.ceil(gz / tilesX);
    const atlasW = tilesX * gx;
    const atlasH = tilesY * gy;
    const maxDim = Math.max(gx, gy, gz);
    const boxHalf = [
      gx / (2 * maxDim),
      gy / (2 * maxDim),
      gz / (2 * maxDim)
    ];
    return {
      nx: gx,
      ny: gy,
      nz: gz,
      tilesX,
      tilesY,
      atlasW,
      atlasH,
      maxDim,
      boxHalf
    };
  }

  function voxelToAtlasPixel(x, y, z, nx = 64, ny = 64, nz = 64, tilesX = 8) {
    const xi = clamp(x | 0, 0, nx - 1);
    const yi = clamp(y | 0, 0, ny - 1);
    const zi = clamp(z | 0, 0, nz - 1);
    const tx = zi % tilesX;
    const ty = Math.floor(zi / tilesX);
    return {
      px: tx * nx + xi,
      py: ty * ny + yi
    };
  }

  function createBaseMaterial(layout) {
    const { nx, ny, nz, tilesX, atlasW, atlasH } = layout;
    const data = new Uint8Array(atlasW * atlasH * 4);
    const minDim = Math.min(nx, ny, nz);
    const pad = Math.max(3, Math.min(12, Math.round(minDim * 0.10)));
    for (let z = 0; z < nz; z++) {
      const dz = Math.min(z, nz - 1 - z);
      const tx = z % tilesX;
      const ty = Math.floor(z / tilesX);
      const tileOffX = tx * nx;
      const tileOffY = ty * ny;
      for (let y = 0; y < ny; y++) {
        const dy = Math.min(y, ny - 1 - y);
        const dzy = dz < dy ? dz : dy;
        const rowBase = (tileOffY + y) * atlasW + tileOffX;
        for (let x = 0; x < nx; x++) {
          const dx = Math.min(x, nx - 1 - x);
          const d = dzy < dx ? dzy : dx;
          let damp = 1.0;
          if (d < pad) {
            const ratio = (pad - d) / pad;
            damp = 1.0 - 0.10 * ratio * ratio; // [0.90, 1.00]
          }
          const dampByte = Math.round(clamp((damp - 0.80) / 0.20, 0, 1) * 255);
          const idx = (rowBase + x) * 4;
          data[idx] = MAT_AIR;
          data[idx + 1] = 255; // invN2 = 1.0
          data[idx + 2] = dampByte;
          data[idx + 3] = 255;
        }
      }
    }
    return data;
  }

  function setVoxel(data, layout, x, y, z, mat, n = 1.0) {
    const { nx, ny, nz, tilesX, atlasW } = layout;
    if (x < 0 || x >= nx || y < 0 || y >= ny || z < 0 || z >= nz) return;
    const { px, py } = voxelToAtlasPixel(x, y, z, nx, ny, nz, tilesX);
    const idx = (py * atlasW + px) * 4;
    data[idx] = mat;
    if (mat === MAT_WALL) {
      data[idx + 1] = 0;
    } else if (mat === MAT_DIELECTRIC) {
      const invN2 = clamp(1.0 / (n * n), 0, 1);
      data[idx + 1] = Math.round(invN2 * 255);
    } else if (mat === MAT_ABSORBER) {
      data[idx + 1] = 235; // ~0.92
    } else {
      data[idx + 1] = 255;
    }
    data[idx + 3] = 255;
  }

  function clampInterior(v, n) {
    return Math.round(clamp(v, 2, n - 3));
  }

  function buildPreset(name, gridX = 64, gridY = 64, gridZ = 64) {
    const layout = computeAtlasLayout(gridX, gridY, gridZ);
    const { nx, ny, nz } = layout;
    const minDim = Math.min(nx, ny, nz);
    const cx = Math.round((nx - 1) * 0.5);
    const cy = Math.round((ny - 1) * 0.5);
    const cz = Math.round((nz - 1) * 0.5);

    const materialData = createBaseMaterial(layout);
    let label = '';
    let sources = [];
    let defaultAzimuth = 0;
    let defaultElevation = 0;
    let defaultSliceAxis = 1; // 0:X, 1:Y, 2:Z
    let defaultFreq = 0.28;
    let defaultCamera = { yaw: 0.65, pitch: 0.42, distance: 2.35 };
    let wallAlpha = 0.62;
    let cutaway = 0;

    if (name === 'phased_3d') {
      label = '3D 平面相控阵';
      const zEmit = clampInterior(Math.round(nz * 0.17), nz);
      const spacing = Math.max(3, Math.round(minDim * 0.125));
      const offsets = [-1.5, -0.5, 0.5, 1.5];
      for (const oy of offsets) {
        for (const ox of offsets) {
          sources.push({
            x: clampInterior(cx + ox * spacing, nx),
            y: clampInterior(cy + oy * spacing, ny),
            z: zEmit,
            amp: 0.45,
            isPhased: true,
            cx,
            cy,
            cz: zEmit
          });
        }
      }
      defaultAzimuth = 18;
      defaultElevation = 12;
      defaultSliceAxis = 1;
      defaultFreq = 0.28;
      defaultCamera = { yaw: 0.72, pitch: 0.40, distance: 2.35 };
      wallAlpha = 0.62;
    } else if (name === 'double_slit_3d') {
      label = '3D 双孔衍射';
      const zWall = clampInterior(Math.round(nz * 0.41), nz);
      const zStart = Math.max(2, zWall - 1);
      const zEnd = Math.min(nz - 3, zWall);
      const marginX = Math.max(3, Math.round(nx * 0.12));
      const marginY = Math.max(3, Math.round(ny * 0.12));
      const slitSep = Math.max(4, Math.round(nx * 0.125));
      const holeR = Math.max(2.0, minDim * 0.056);
      const holeR2 = holeR * holeR;
      const sx1 = cx - slitSep;
      const sx2 = cx + slitSep;

      for (let z = zStart; z <= zEnd; z++) {
        for (let y = marginY; y <= ny - 1 - marginY; y++) {
          const dy = y - cy;
          for (let x = marginX; x <= nx - 1 - marginX; x++) {
            const dx1 = x - sx1;
            const dx2 = x - sx2;
            const inHole1 = dx1 * dx1 + dy * dy <= holeR2;
            const inHole2 = dx2 * dx2 + dy * dy <= holeR2;
            if (!inHole1 && !inHole2) {
              setVoxel(materialData, layout, x, y, z, MAT_WALL);
            }
          }
        }
      }
      const zEmit = clampInterior(Math.round(nz * 0.19), nz);
      const eyOff = Math.max(2, Math.round(ny * 0.06));
      const emitCoords = [
        [sx1, cy - eyOff, zEmit],
        [sx2, cy - eyOff, zEmit],
        [sx1, cy + eyOff, zEmit],
        [sx2, cy + eyOff, zEmit]
      ];
      for (const [x, y, z] of emitCoords) {
        sources.push({
          x: clampInterior(x, nx),
          y: clampInterior(y, ny),
          z,
          amp: 0.72,
          isPhased: false,
          cx,
          cy,
          cz: zEmit
        });
      }
      defaultSliceAxis = 1;
      defaultFreq = 0.30;
      defaultCamera = { yaw: 0.76, pitch: 0.46, distance: 2.40 };
      wallAlpha = 0.56;
    } else if (name === 'sphere_lens_3d') {
      label = '3D 球面透镜聚焦';
      const czLens = clampInterior(Math.round(nz * 0.47), nz);
      const r = Math.max(5, Math.round(minDim * 0.20));
      const r2 = r * r;
      for (let z = czLens - r; z <= czLens + r; z++) {
        const dz = z - czLens;
        for (let y = cy - r; y <= cy + r; y++) {
          const dy = y - cy;
          for (let x = cx - r; x <= cx + r; x++) {
            const dx = x - cx;
            if (dx * dx + dy * dy + dz * dz <= r2) {
              setVoxel(materialData, layout, x, y, z, MAT_DIELECTRIC, 1.9);
            }
          }
        }
      }
      const zEmit = clampInterior(Math.round(nz * 0.16), nz);
      const spacing = Math.max(3, Math.round(minDim * 0.125));
      const offsets = [-1.5, -0.5, 0.5, 1.5];
      for (const oy of offsets) {
        for (const ox of offsets) {
          sources.push({
            x: clampInterior(cx + ox * spacing, nx),
            y: clampInterior(cy + oy * spacing, ny),
            z: zEmit,
            amp: 0.42,
            isPhased: false,
            cx,
            cy,
            cz: zEmit
          });
        }
      }
      defaultSliceAxis = 1;
      defaultFreq = 0.28;
      defaultCamera = { yaw: 0.74, pitch: 0.36, distance: 2.35 };
      wallAlpha = 0.62;
    } else if (name === 'parabolic_3d') {
      label = '3D 抛物面雷达';
      const vz = Math.max(4, Math.round(nz * 0.15));
      const f = Math.max(5, Math.round(minDim * 0.17));
      const maxR = Math.max(6, Math.round(minDim * 0.33));
      const zLimit = Math.min(nz - 3, Math.ceil(vz + (maxR * maxR) / (4 * f) + 2));
      for (let z = Math.max(2, vz - 2); z <= zLimit; z++) {
        for (let y = Math.max(2, cy - maxR - 1); y <= Math.min(ny - 3, cy + maxR + 1); y++) {
          const dy = y - cy;
          for (let x = Math.max(2, cx - maxR - 1); x <= Math.min(nx - 3, cx + maxR + 1); x++) {
            const dx = x - cx;
            const r = Math.hypot(dx, dy);
            if (r > maxR) continue;
            const zDish = vz + (dx * dx + dy * dy) / (4 * f);
            if (Math.abs(z - zDish) <= 1.2) {
              setVoxel(materialData, layout, x, y, z, MAT_WALL);
            }
          }
        }
      }
      const fz = clampInterior(vz + f, nz);
      sources.push({ x: cx, y: cy, z: fz, amp: 1.15, isPhased: false, cx, cy, cz: fz });
      defaultSliceAxis = 1;
      defaultFreq = 0.29;
      defaultCamera = { yaw: 0.85, pitch: 0.40, distance: 2.38 };
      wallAlpha = 0.50;
    } else if (name === 'cavity_3d') {
      label = '3D 球形谐振腔';
      const rIn = Math.max(7, minDim * 0.32);
      const rOut = rIn + 2.4;
      const bound = Math.ceil(rOut) + 1;
      for (let z = Math.max(2, cz - bound); z <= Math.min(nz - 3, cz + bound); z++) {
        const dz = z - cz;
        for (let y = Math.max(2, cy - bound); y <= Math.min(ny - 3, cy + bound); y++) {
          const dy = y - cy;
          for (let x = Math.max(2, cx - bound); x <= Math.min(nx - 3, cx + bound); x++) {
            const dx = x - cx;
            const r = Math.hypot(dx, dy, dz);
            if (r >= rIn && r <= rOut) {
              setVoxel(materialData, layout, x, y, z, MAT_WALL);
            }
          }
        }
      }
      const fx = clampInterior(cx + Math.round(rIn * 0.48), nx);
      sources.push({ x: fx, y: cy, z: cz, amp: 0.95, isPhased: false, cx, cy, cz });
      defaultSliceAxis = 1;
      defaultFreq = 0.26;
      defaultCamera = { yaw: 0.58, pitch: 0.50, distance: 2.28 };
      wallAlpha = 0.30;
      cutaway = 1;
    } else {
      // dipole_pair_3d
      name = 'dipole_pair_3d';
      label = '3D 双源空间干涉';
      const sep = Math.max(4, Math.round(nx * 0.14));
      sources.push({ x: clampInterior(cx - sep, nx), y: cy, z: cz, amp: 0.92, isPhased: false, cx, cy, cz });
      sources.push({ x: clampInterior(cx + sep, nx), y: cy, z: cz, amp: 0.92, isPhased: false, cx, cy, cz });
      defaultSliceAxis = 1;
      defaultFreq = 0.28;
      defaultCamera = { yaw: 0.62, pitch: 0.44, distance: 2.25 };
      wallAlpha = 0.62;
    }

    const gridSize = [nx, ny, nz];
    const defaultSlicePos = Math.round((gridSize[defaultSliceAxis] - 1) * 0.5);

    return {
      name,
      label,
      materialData,
      sources,
      gridSize,
      layout,
      defaultAzimuth,
      defaultElevation,
      defaultSliceAxis,
      defaultSlicePos,
      defaultFreq,
      defaultCamera,
      wallAlpha,
      cutaway
    };
  }

  const PRESET_LIST = [
    { id: 'phased_3d', label: '3D 平面相控阵' },
    { id: 'double_slit_3d', label: '3D 双孔衍射' },
    { id: 'sphere_lens_3d', label: '3D 球面透镜聚焦' },
    { id: 'parabolic_3d', label: '3D 抛物面雷达' },
    { id: 'cavity_3d', label: '3D 球形谐振腔' },
    { id: 'dipole_pair_3d', label: '3D 双源空间干涉' }
  ];

  // --- Pure 3D Voxel Shape Rasterizers (strictly interior [1..n-2] to protect Mur ABC faces) ---
  function setInteriorVoxel(data, layout, x, y, z, mat, n = 1.9) {
    const xi = Math.round(x);
    const yi = Math.round(y);
    const zi = Math.round(z);
    if (xi < 1 || xi >= layout.nx - 1 || yi < 1 || yi >= layout.ny - 1 || zi < 1 || zi >= layout.nz - 1) return;
    setVoxel(data, layout, xi, yi, zi, mat, n);
  }

  function paintSphere(data, layout, cx, cy, cz, radius, mat, n = 1.9) {
    const r = Math.max(0.5, Number(radius) || 1);
    const r2 = r * r;
    const x0 = Math.max(1, Math.floor(cx - r));
    const x1 = Math.min(layout.nx - 2, Math.ceil(cx + r));
    const y0 = Math.max(1, Math.floor(cy - r));
    const y1 = Math.min(layout.ny - 2, Math.ceil(cy + r));
    const z0 = Math.max(1, Math.floor(cz - r));
    const z1 = Math.min(layout.nz - 2, Math.ceil(cz + r));
    for (let z = z0; z <= z1; z++) {
      const dz = z - cz;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          if (dx * dx + dy * dy + dz * dz <= r2) {
            setVoxel(data, layout, x, y, z, mat, n);
          }
        }
      }
    }
  }

  function drawLine3d(data, layout, p0, p1, radius, mat, nValue = 1.9) {
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const dz = p1[2] - p0[2];
    const dist = Math.hypot(dx, dy, dz);
    const stepLen = Math.max(0.6, Math.max(1, radius) * 0.45);
    const steps = Math.max(1, Math.ceil(dist / stepLen));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      paintSphere(data, layout, p0[0] + dx * t, p0[1] + dy * t, p0[2] + dz * t, radius, mat, nValue);
    }
  }

  function getPlaneAxes(axis) {
    if (axis === 0) return [1, 2]; // YZ plane
    if (axis === 1) return [0, 2]; // XZ plane
    return [0, 1];                 // XY plane
  }

  function drawEllipse3d(data, layout, p0, p1, axis, radius, mat, nValue = 1.9, filled = false) {
    const [a0, a1] = getPlaneAxes(axis);
    const center = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5];
    const r0 = Math.max(1.0, Math.abs(p1[a0] - p0[a0]) * 0.5);
    const r1 = Math.max(1.0, Math.abs(p1[a1] - p0[a1]) * 0.5);
    const halfThick = Math.max(0.5, (Number(radius) || 1.5) * 0.6);

    if (filled) {
      const invR0Sq = 1.0 / (r0 * r0);
      const invR1Sq = 1.0 / (r1 * r1);
      const cA = Math.round(center[axis]);
      const slab0 = Math.max(1, Math.floor(cA - halfThick));
      const slab1 = Math.min([layout.nx, layout.ny, layout.nz][axis] - 2, Math.ceil(cA + halfThick));
      const lim = [layout.nx - 2, layout.ny - 2, layout.nz - 2];
      const u0 = Math.max(1, Math.floor(center[a0] - r0));
      const u1 = Math.min(lim[a0], Math.ceil(center[a0] + r0));
      const v0 = Math.max(1, Math.floor(center[a1] - r1));
      const v1 = Math.min(lim[a1], Math.ceil(center[a1] + r1));
      const pt = [0, 0, 0];
      for (let s = slab0; s <= slab1; s++) {
        pt[axis] = s;
        for (let v = v0; v <= v1; v++) {
          const dv = v - center[a1];
          const dvTerm = dv * dv * invR1Sq;
          for (let u = u0; u <= u1; u++) {
            const du = u - center[a0];
            if (du * du * invR0Sq + dvTerm <= 1.0) {
              pt[a0] = u;
              pt[a1] = v;
              setInteriorVoxel(data, layout, pt[0], pt[1], pt[2], mat, nValue);
            }
          }
        }
      }
      return;
    }

    const steps = Math.max(64, Math.ceil(2 * Math.PI * Math.max(r0, r1) * 1.5));
    const pt = [center[0], center[1], center[2]];
    for (let i = 0; i <= steps; i++) {
      const theta = (2 * Math.PI * i) / steps;
      pt[a0] = center[a0] + Math.cos(theta) * r0;
      pt[a1] = center[a1] + Math.sin(theta) * r1;
      paintSphere(data, layout, pt[0], pt[1], pt[2], Math.max(0.9, radius * 0.75), mat, nValue);
    }
  }

  function computeEllipsoidParams(p0, p1, axis) {
    const [a0, a1] = getPlaneAxes(axis);
    const center = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5, (p0[2] + p1[2]) * 0.5];
    const semi = [
      Math.abs(p1[0] - p0[0]) * 0.5,
      Math.abs(p1[1] - p0[1]) * 0.5,
      Math.abs(p1[2] - p0[2]) * 0.5
    ];
    semi[a0] = Math.max(1.5, semi[a0]);
    semi[a1] = Math.max(1.5, semi[a1]);
    if (semi[axis] < 1.0) {
      semi[axis] = Math.max(1.5, (semi[a0] + semi[a1]) * 0.5);
    }
    return { center, semi };
  }

  function drawEllipsoid3d(data, layout, p0, p1, axis, radius, mat, nValue = 1.9, filled = false) {
    const { center, semi } = computeEllipsoidParams(p0, p1, axis);
    const [cx, cy, cz] = center;
    const [rx, ry, rz] = semi;
    const thick = Math.max(1.0, Number(radius) || 1.8);

    const outRx = filled ? rx : rx + thick * 0.5;
    const outRy = filled ? ry : ry + thick * 0.5;
    const outRz = filled ? rz : rz + thick * 0.5;
    const inRx = Math.max(0.5, rx - thick * 0.5);
    const inRy = Math.max(0.5, ry - thick * 0.5);
    const inRz = Math.max(0.5, rz - thick * 0.5);

    const x0 = Math.max(1, Math.floor(cx - outRx));
    const x1 = Math.min(layout.nx - 2, Math.ceil(cx + outRx));
    const y0 = Math.max(1, Math.floor(cy - outRy));
    const y1 = Math.min(layout.ny - 2, Math.ceil(cy + outRy));
    const z0 = Math.max(1, Math.floor(cz - outRz));
    const z1 = Math.min(layout.nz - 2, Math.ceil(cz + outRz));

    for (let z = z0; z <= z1; z++) {
      const dz = z - cz;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dOut = (dx * dx) / (outRx * outRx) + (dy * dy) / (outRy * outRy) + (dz * dz) / (outRz * outRz);
          if (dOut > 1.0) continue;
          if (filled) {
            setVoxel(data, layout, x, y, z, mat, nValue);
          } else {
            const dIn = (dx * dx) / (inRx * inRx) + (dy * dy) / (inRy * inRy) + (dz * dz) / (inRz * inRz);
            if (dIn >= 1.0) {
              setVoxel(data, layout, x, y, z, mat, nValue);
            }
          }
        }
      }
    }
  }

  function drawBox3d(data, layout, p0, p1, axis, radius, mat, nValue = 1.9, filled = false) {
    const { center, semi } = computeEllipsoidParams(p0, p1, axis);
    const minX = Math.max(1, Math.floor(center[0] - semi[0]));
    const maxX = Math.min(layout.nx - 2, Math.ceil(center[0] + semi[0]));
    const minY = Math.max(1, Math.floor(center[1] - semi[1]));
    const maxY = Math.min(layout.ny - 2, Math.ceil(center[1] + semi[1]));
    const minZ = Math.max(1, Math.floor(center[2] - semi[2]));
    const maxZ = Math.min(layout.nz - 2, Math.ceil(center[2] + semi[2]));
    const t = Math.max(1, Math.round(Number(radius) || 1.5));

    for (let z = minZ; z <= maxZ; z++) {
      const nearZ = (z - minZ < t) || (maxZ - z < t);
      for (let y = minY; y <= maxY; y++) {
        const nearY = (y - minY < t) || (maxY - y < t);
        for (let x = minX; x <= maxX; x++) {
          if (filled || nearZ || nearY || (x - minX < t) || (maxX - x < t)) {
            setVoxel(data, layout, x, y, z, mat, nValue);
          }
        }
      }
    }
  }

  const api = {
    GRID_N,
    MIN_GRID,
    MAX_GRID,
    TILES,
    ATLAS_SIZE,
    MAT_AIR,
    MAT_WALL,
    MAT_DIELECTRIC,
    MAT_ABSORBER,
    PRESET_LIST,
    computeAtlasLayout,
    voxelToAtlasPixel,
    createBaseMaterial,
    computeEllipsoidParams,
    drawLine3d,
    drawEllipse3d,
    drawEllipsoid3d,
    drawBox3d,
    buildPreset
  };

  if (typeof global !== 'undefined') {
    global.WavePresets3D = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
