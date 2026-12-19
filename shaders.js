(function (global) {
  'use strict';

  const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 pos = vec2((gl_VertexID == 1) ? 3.0 : -1.0, (gl_VertexID == 2) ? 3.0 : -1.0);
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}`;

  const FDTD_3D_FS = `#version 300 es
precision highp float;

uniform sampler2D uStateTex;
uniform sampler2D uMatTex;
uniform ivec3 uGridSize;
uniform ivec2 uAtlasTiles;
uniform float uGlobalDamp;
uniform float uTime;
uniform vec4 uSrcPos[16];
uniform vec4 uSrcCfg[16];
uniform vec4 uPulsePos;
uniform float uPulseAmp;

out vec4 outState;

ivec2 voxelCoord(ivec3 p) {
  ivec3 q = clamp(p, ivec3(0), uGridSize - 1);
  int tx = q.z % uAtlasTiles.x;
  int ty = q.z / uAtlasTiles.x;
  return ivec2(tx * uGridSize.x + q.x, ty * uGridSize.y + q.y);
}

vec4 fetchState(ivec3 p) {
  return texelFetch(uStateTex, voxelCoord(p), 0);
}

void main() {
  ivec2 fp = ivec2(gl_FragCoord.xy);
  int tx = fp.x / uGridSize.x;
  int ty = fp.y / uGridSize.y;
  int z = ty * uAtlasTiles.x + tx;
  if (z >= uGridSize.z || tx >= uAtlasTiles.x || ty >= uAtlasTiles.y) {
    outState = vec4(0.0);
    return;
  }
  ivec3 p = ivec3(fp.x - tx * uGridSize.x, fp.y - ty * uGridSize.y, z);

  vec4 curS = texelFetch(uStateTex, fp, 0);
  float uCurr = curS.r;
  float uPrev = curS.g;
  float energy = curS.b;

  float c0Sq = 0.28; // strictly < 1/3 for 3D FDTD CFL stability
  float c0 = sqrt(c0Sq);
  float uNext = 0.0;

  ivec3 maxIdx = uGridSize - 1;
  bool onBorder = (p.x == 0 || p.x == maxIdx.x || p.y == 0 || p.y == maxIdx.y || p.z == 0 || p.z == maxIdx.z);
  if (onBorder) {
    ivec3 inner = p;
    if (p.x == 0) inner.x = 1;
    else if (p.x == maxIdx.x) inner.x = maxIdx.x - 1;
    if (p.y == 0) inner.y = 1;
    else if (p.y == maxIdx.y) inner.y = maxIdx.y - 1;
    if (p.z == 0) inner.z = 1;
    else if (p.z == maxIdx.z) inner.z = maxIdx.z - 1;
    float uInner = fetchState(inner).r;
    // Explicit 1st-order Mur outflow ABC
    uNext = (uCurr + c0 * (uInner - uCurr)) * 0.94;
    uNext = clamp(uNext, -4.0, 4.0);
    energy = mix(energy, uNext * uNext, 0.08);
    outState = vec4(uNext, uCurr, energy, 1.0);
    return;
  }

  vec4 mat = texelFetch(uMatTex, fp, 0);
  if (mat.r > 0.75) {
    // PEC metal wall
    outState = vec4(0.0, 0.0, energy * 0.85, 1.0);
    return;
  }

  float sumN =
    fetchState(p + ivec3(1, 0, 0)).r +
    fetchState(p + ivec3(-1, 0, 0)).r +
    fetchState(p + ivec3(0, 1, 0)).r +
    fetchState(p + ivec3(0, -1, 0)).r +
    fetchState(p + ivec3(0, 0, 1)).r +
    fetchState(p + ivec3(0, 0, -1)).r;

  float lap = sumN - 6.0 * uCurr;
  float invN2 = mat.g;
  float spongeDamp = 0.80 + 0.20 * mat.b;
  float matDamp = (mat.r > 0.15 && mat.r < 0.35) ? 0.85 : 1.0;

  uNext = (2.0 * uCurr - uPrev + c0Sq * invN2 * lap) * uGlobalDamp * spongeDamp * matDamp;

  // Soft-inject up to 16 CW sources
  vec3 pf = vec3(p);
  for (int i = 0; i < 16; i++) {
    vec4 cfg = uSrcCfg[i];
    if (cfg.z < 0.5) continue;
    vec4 sp = uSrcPos[i];
    vec3 diff = pf - sp.xyz;
    float d2 = dot(diff, diff);
    if (d2 < 4.5) {
      float kernel = exp(-d2 * 0.9);
      float drive = sin(cfg.x * uTime - cfg.y) * sp.w * kernel;
      uNext += drive;
    }
  }

  // Soft-inject triggered 3D Gaussian pulse
  if (abs(uPulseAmp) > 0.0001) {
    vec3 dp = pf - uPulsePos.xyz;
    float d2 = dot(dp, dp);
    float r = max(1.2, uPulsePos.w);
    if (d2 < r * r * 3.2) {
      float sigma2 = max(1.0, r * r * 0.45);
      uNext += uPulseAmp * exp(-d2 / sigma2);
    }
  }

  uNext = clamp(uNext, -4.0, 4.0);
  energy = mix(energy, uNext * uNext, 0.08);
  outState = vec4(uNext, uCurr, energy, 1.0);
}`;

  const VOLUME_FS = `#version 300 es
precision highp float;

in vec2 vUv;

uniform sampler2D uStateTex;
uniform sampler2D uMatTex;
uniform ivec3 uGridSize;
uniform ivec2 uAtlasTiles;
uniform ivec2 uAtlasSize;
uniform vec3 uBoxHalf;
uniform mat4 uInvViewProj;
uniform int uRenderMode; // 0: vol+slice, 1: vol only, 2: slice only
uniform int uSliceAxis;  // 0: X, 1: Y, 2: Z
uniform float uSlicePos; // 0..uGridSize[axis]-1
uniform int uCmap;       // 0: neon, 1: energy, 2: inferno, 3: aurora
uniform float uGain;
uniform float uWallAlpha;
uniform float uCutaway;
uniform vec3 uBgColor;
uniform float uIsLightBg;

out vec4 fragColor;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec4 sampleAtlasSlice(sampler2D tex, vec2 xyPix, float zIdx) {
  vec2 gxy = vec2(uGridSize.xy);
  float tilesX = float(uAtlasTiles.x);
  float zi = clamp(zIdx, 0.0, float(uGridSize.z - 1));
  float tx = mod(zi, tilesX);
  float ty = floor(zi / tilesX);
  vec2 clamped = clamp(xyPix, vec2(0.5), gxy - vec2(0.5));
  vec2 uv = (vec2(tx * gxy.x, ty * gxy.y) + clamped) / vec2(uAtlasSize);
  return texture(tex, uv);
}

vec4 sampleAtlas(sampler2D tex, vec3 uvw) {
  vec3 maxIdx = vec3(uGridSize - 1);
  vec3 p = clamp(uvw, 0.0, 1.0) * maxIdx;
  float z0 = floor(p.z);
  float z1 = min(maxIdx.z, z0 + 1.0);
  float fz = p.z - z0;
  vec2 xyPix = p.xy + 0.5;
  return mix(sampleAtlasSlice(tex, xyPix, z0), sampleAtlasSlice(tex, xyPix, z1), fz);
}

bool intersectBox(vec3 ro, vec3 rd, out float tNear, out float tFar) {
  vec3 invD = 1.0 / (rd + vec3(1e-7) * sign(rd + 1e-12));
  vec3 t0 = (-uBoxHalf - ro) * invD;
  vec3 t1 = (uBoxHalf - ro) * invD;
  vec3 tmin = min(t0, t1);
  vec3 tmax = max(t0, t1);
  tNear = max(max(tmin.x, tmin.y), tmin.z);
  tFar = min(min(tmax.x, tmax.y), tmax.z);
  return tFar >= max(tNear, 0.0);
}

vec3 infernoColor(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.03, 0.03, 0.09);
  vec3 c1 = vec3(0.28, 0.05, 0.40);
  vec3 c2 = vec3(0.74, 0.19, 0.34);
  vec3 c3 = vec3(0.98, 0.56, 0.14);
  vec3 c4 = vec3(1.00, 0.96, 0.72);
  if (t < 0.25) return mix(c0, c1, t * 4.0);
  if (t < 0.50) return mix(c1, c2, (t - 0.25) * 4.0);
  if (t < 0.78) return mix(c2, c3, (t - 0.50) / 0.28);
  return mix(c3, c4, (t - 0.78) / 0.22);
}

vec3 waveColor(float u, float e, out float strength) {
  float a = tanh(u * 1.35 * uGain);
  float en = clamp(sqrt(max(e, 0.0)) * 1.15 * uGain, 0.0, 1.0);
  strength = clamp(max(abs(a) * 0.92, en * 0.85), 0.0, 1.0);

  if (uCmap == 0) {
    // 赛博霓虹
    if (uIsLightBg > 0.5) {
      return a >= 0.0 ? mix(vec3(0.02, 0.50, 0.84), vec3(0.0, 0.70, 0.92), abs(a))
                      : mix(vec3(0.78, 0.08, 0.42), vec3(0.92, 0.16, 0.55), abs(a));
    }
    vec3 pos = mix(vec3(0.0, 0.55, 1.0), vec3(0.45, 0.98, 1.0), abs(a));
    vec3 neg = mix(vec3(0.95, 0.10, 0.56), vec3(1.0, 0.48, 0.84), abs(a));
    vec3 col = a >= 0.0 ? pos : neg;
    return mix(col, vec3(1.0), a * a * 0.35 + en * 0.12);
  } else if (uCmap == 1) {
    // 能量密度
    float fringe = 0.5 + 0.5 * sin(en * 20.0);
    if (uIsLightBg > 0.5) {
      return mix(vec3(0.10, 0.36, 0.78), vec3(0.95, 0.28, 0.45), en) * (0.85 + 0.15 * fringe);
    }
    vec3 col = mix(vec3(0.05, 0.38, 0.88), vec3(0.18, 0.95, 0.85), smoothstep(0.0, 0.55, en));
    col = mix(col, vec3(1.0, 0.95, 0.65), smoothstep(0.55, 1.0, en));
    return col + fringe * en * 0.14;
  } else if (uCmap == 2) {
    // 热成像
    float t = clamp(en * 0.78 + abs(a) * 0.42, 0.0, 1.0);
    return infernoColor(t);
  } else {
    // 极光
    if (uIsLightBg > 0.5) {
      return a >= 0.0 ? vec3(0.02, 0.62, 0.48) : vec3(0.44, 0.18, 0.82);
    }
    vec3 pos = mix(vec3(0.02, 0.65, 0.62), vec3(0.35, 1.0, 0.78), abs(a));
    vec3 neg = mix(vec3(0.42, 0.18, 0.88), vec3(0.75, 0.45, 1.0), abs(a));
    return a >= 0.0 ? pos : neg;
  }
}

vec3 evalMatNormal(vec3 uvw) {
  vec3 eps = vec3(1.5) / vec3(uGridSize);
  float nx = sampleAtlas(uMatTex, uvw + vec3(eps.x, 0.0, 0.0)).r - sampleAtlas(uMatTex, uvw - vec3(eps.x, 0.0, 0.0)).r;
  float ny = sampleAtlas(uMatTex, uvw + vec3(0.0, eps.y, 0.0)).r - sampleAtlas(uMatTex, uvw - vec3(0.0, eps.y, 0.0)).r;
  float nz = sampleAtlas(uMatTex, uvw + vec3(0.0, 0.0, eps.z)).r - sampleAtlas(uMatTex, uvw - vec3(0.0, 0.0, eps.z)).r;
  vec3 n = -vec3(nx, ny, nz);
  float len = length(n);
  return len > 1e-4 ? n / len : vec3(0.0, 1.0, 0.0);
}

void compositeSlice(vec3 hitPos, inout vec3 accRgb, inout float accAlpha) {
  vec3 uvw = clamp((hitPos + uBoxHalf) / (2.0 * uBoxHalf), 0.0, 1.0);
  vec4 st = sampleAtlas(uStateTex, uvw);
  vec4 mat = sampleAtlas(uMatTex, uvw);

  float edgeDist = 1.0;
  if (uSliceAxis == 0) {
    edgeDist = min(min(uvw.y, 1.0 - uvw.y), min(uvw.z, 1.0 - uvw.z));
  } else if (uSliceAxis == 1) {
    edgeDist = min(min(uvw.x, 1.0 - uvw.x), min(uvw.z, 1.0 - uvw.z));
  } else {
    edgeDist = min(min(uvw.x, 1.0 - uvw.x), min(uvw.y, 1.0 - uvw.y));
  }

  vec3 col = uBgColor;
  float alpha = uRenderMode == 2 ? 0.90 : 0.42;

  if (mat.r > 0.75) {
    col = uIsLightBg > 0.5 ? vec3(0.18, 0.24, 0.34) : vec3(0.50, 0.62, 0.78);
    alpha = 0.85;
  } else {
    float strength;
    vec3 wCol = waveColor(st.r, st.b, strength);
    vec3 baseCol = uIsLightBg > 0.5 ? mix(uBgColor, vec3(0.84, 0.88, 0.95), 0.16) : mix(uBgColor, vec3(0.05, 0.10, 0.20), 0.35);
    col = mix(baseCol, wCol, clamp(strength * 1.15, 0.0, 1.0));
    alpha = clamp((uRenderMode == 2 ? 0.72 : 0.22) + strength * 0.72, 0.0, 0.95);
    if (mat.r > 0.40 && mat.r < 0.65) {
      col = mix(col, vec3(0.08, 0.72, 0.96), 0.28);
      alpha = max(alpha, 0.36);
    }
  }

  if (edgeDist < 0.014) {
    col = uIsLightBg > 0.5 ? vec3(0.0, 0.48, 0.74) : vec3(0.0, 0.92, 1.0);
    alpha = 0.92;
  }

  accRgb += (1.0 - accAlpha) * col * alpha;
  accAlpha += (1.0 - accAlpha) * alpha;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 pNear = uInvViewProj * vec4(ndc, -1.0, 1.0);
  vec4 pFar = uInvViewProj * vec4(ndc, 1.0, 1.0);
  vec3 ro = pNear.xyz / pNear.w;
  vec3 rd = normalize(pFar.xyz / pFar.w - ro);

  // Subtle radial vignette matching user background color
  float vig = smoothstep(1.35, 0.15, length(ndc * vec2(0.85, 1.0)));
  vec3 bg = uIsLightBg > 0.5
    ? mix(uBgColor * 0.93, uBgColor, vig)
    : mix(uBgColor * 0.65, uBgColor + vec3(0.02, 0.035, 0.07), vig);

  float tNear, tFar;
  if (!intersectBox(ro, rd, tNear, tFar)) {
    fragColor = vec4(bg, 1.0);
    return;
  }

  float tStart = max(0.0, tNear);
  float tEnd = tFar;

  // Compute slice plane hit inside box
  vec3 gridF = vec3(uGridSize);
  float axisMax = uSliceAxis == 0 ? (gridF.x - 1.0) : (uSliceAxis == 1 ? (gridF.y - 1.0) : (gridF.z - 1.0));
  float axisHalf = uSliceAxis == 0 ? uBoxHalf.x : (uSliceAxis == 1 ? uBoxHalf.y : uBoxHalf.z);
  float sliceCoord = ((uSlicePos / max(1.0, axisMax)) - 0.5) * (2.0 * axisHalf);

  float tSlice = 1e9;
  bool hasSlice = (uRenderMode == 0 || uRenderMode == 2);
  if (hasSlice) {
    float rComp = uSliceAxis == 0 ? ro.x : (uSliceAxis == 1 ? ro.y : ro.z);
    float dComp = uSliceAxis == 0 ? rd.x : (uSliceAxis == 1 ? rd.y : rd.z);
    if (abs(dComp) > 1e-5) {
      float tHit = (sliceCoord - rComp) / dComp;
      if (tHit >= tStart && tHit <= tEnd) {
        tSlice = tHit;
      }
    }
  }

  vec3 accRgb = vec3(0.0);
  float accAlpha = 0.0;

  if (uRenderMode == 2) {
    if (tSlice < 1e8) {
      compositeSlice(ro + rd * tSlice, accRgb, accAlpha);
    }
    vec3 finalRgb = accRgb + (1.0 - accAlpha) * bg;
    fragColor = vec4(finalRgb, 1.0);
    return;
  }

  // Volumetric raymarching (front-to-back with mid-volume slice compositing)
  const int STEPS = 128;
  float segLen = tEnd - tStart;
  float dt = segLen / float(STEPS);
  float jitter = (hash12(gl_FragCoord.xy) - 0.5) * dt;
  bool sliceDone = (tSlice >= 1e8);
  vec3 lightDir = normalize(vec3(0.6, 0.8, 0.55));
  vec3 viewDir = -rd;
  vec3 invBoxSize = 1.0 / (2.0 * uBoxHalf);

  for (int i = 0; i < STEPS; i++) {
    float t = tStart + (float(i) + 0.5) * dt + jitter;
    if (t < tStart || t > tEnd) continue;

    if (!sliceDone && t >= tSlice) {
      compositeSlice(ro + rd * tSlice, accRgb, accAlpha);
      sliceDone = true;
      if (accAlpha > 0.96) break;
    }

    vec3 pos = ro + rd * t;
    vec3 uvw = (pos + uBoxHalf) * invBoxSize;
    vec4 mat = sampleAtlas(uMatTex, uvw);

    bool clipped = false;
    if (uCutaway > 0.5 && hasSlice) {
      float pComp = uSliceAxis == 0 ? pos.x : (uSliceAxis == 1 ? pos.y : pos.z);
      if (pComp > sliceCoord + 0.015) clipped = true;
    }

    if (mat.r > 0.72 && !clipped) {
      vec3 n = evalMatNormal(uvw);
      float diff = max(0.0, abs(dot(n, lightDir)));
      vec3 h = normalize(lightDir + viewDir);
      float spec = pow(max(0.0, abs(dot(n, h))), 24.0);
      float fres = pow(1.0 - max(0.0, abs(dot(n, viewDir))), 2.5);
      vec3 metalCol = uIsLightBg > 0.5
        ? vec3(0.24, 0.31, 0.42) * (0.55 + 0.45 * diff) + vec3(0.75) * spec * 0.45
        : vec3(0.32, 0.44, 0.62) * (0.45 + 0.55 * diff) + vec3(0.55, 0.85, 1.0) * (spec * 0.55 + fres * 0.35);
      float aWall = clamp(uWallAlpha * dt * 26.0, 0.0, 0.65);
      accRgb += (1.0 - accAlpha) * metalCol * aWall;
      accAlpha += (1.0 - accAlpha) * aWall;
    } else if (mat.r > 0.40 && mat.r < 0.62) {
      vec3 n = evalMatNormal(uvw);
      float fres = pow(1.0 - max(0.0, abs(dot(n, viewDir))), 3.0);
      vec3 glassCol = uIsLightBg > 0.5 ? vec3(0.0, 0.58, 0.86) : vec3(0.08, 0.82, 1.0);
      float aGlass = (0.04 + 0.32 * fres) * dt * 8.5;
      accRgb += (1.0 - accAlpha) * glassCol * aGlass;
      accAlpha += (1.0 - accAlpha) * aGlass * 0.55;
    }

    vec4 st = sampleAtlas(uStateTex, uvw);
    float strength;
    vec3 wCol = waveColor(st.r, st.b, strength);
    if (strength > 0.025) {
      float density = pow(strength, 1.35) * dt * 3.8 * uGain;
      if (uIsLightBg > 0.5) {
        accRgb += (1.0 - accAlpha) * wCol * min(density, 0.55);
        accAlpha += (1.0 - accAlpha) * min(density * 0.78, 0.45);
      } else {
        accRgb += (1.0 - accAlpha) * wCol * min(density * 1.18, 0.65);
        accAlpha += (1.0 - accAlpha) * min(density * 0.48, 0.35);
      }
    }

    if (accAlpha > 0.96) break;
  }

  if (!sliceDone) {
    compositeSlice(ro + rd * tSlice, accRgb, accAlpha);
  }

  vec3 finalRgb = accRgb + (1.0 - accAlpha) * bg;
  fragColor = vec4(finalRgb, 1.0);
}`;

  const PARTICLE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aSeedPos;
layout(location = 1) in float aPhase;

uniform sampler2D uStateTex;
uniform ivec3 uGridSize;
uniform ivec2 uAtlasTiles;
uniform ivec2 uAtlasSize;
uniform vec3 uBoxHalf;
uniform mat4 uViewProj;
uniform float uTime;
uniform float uGain;
uniform int uCmap;
uniform float uIsLightBg;
uniform float uDpr;

out vec3 vColor;
out float vAlpha;

vec4 sampleAtlasSlice(sampler2D tex, vec2 xyPix, float zIdx) {
  vec2 gxy = vec2(uGridSize.xy);
  float tilesX = float(uAtlasTiles.x);
  float zi = clamp(zIdx, 0.0, float(uGridSize.z - 1));
  float tx = mod(zi, tilesX);
  float ty = floor(zi / tilesX);
  vec2 clamped = clamp(xyPix, vec2(0.5), gxy - vec2(0.5));
  vec2 uv = (vec2(tx * gxy.x, ty * gxy.y) + clamped) / vec2(uAtlasSize);
  return texture(tex, uv);
}

vec4 sampleAtlas(sampler2D tex, vec3 uvw) {
  vec3 maxIdx = vec3(uGridSize - 1);
  vec3 p = clamp(uvw, 0.0, 1.0) * maxIdx;
  float z0 = floor(p.z);
  float z1 = min(maxIdx.z, z0 + 1.0);
  float fz = p.z - z0;
  vec2 xyPix = p.xy + 0.5;
  return mix(sampleAtlasSlice(tex, xyPix, z0), sampleAtlasSlice(tex, xyPix, z1), fz);
}

void main() {
  vec3 uvw = aSeedPos;
  vec4 st = sampleAtlas(uStateTex, uvw);
  vec3 eps = vec3(1.5) / vec3(uGridSize);
  float gx = sampleAtlas(uStateTex, uvw + vec3(eps.x, 0.0, 0.0)).r - sampleAtlas(uStateTex, uvw - vec3(eps.x, 0.0, 0.0)).r;
  float gy = sampleAtlas(uStateTex, uvw + vec3(0.0, eps.y, 0.0)).r - sampleAtlas(uStateTex, uvw - vec3(0.0, eps.y, 0.0)).r;
  float gz = sampleAtlas(uStateTex, uvw + vec3(0.0, 0.0, eps.z)).r - sampleAtlas(uStateTex, uvw - vec3(0.0, 0.0, eps.z)).r;
  vec3 grad = vec3(gx, gy, gz);

  float energy = sqrt(max(st.b, 0.0)) * uGain;
  float drift = 0.008 * sin(uTime * 0.02 + aPhase);
  vec3 worldPos = (uvw - 0.5) * (2.0 * uBoxHalf) + grad * 0.045 + vec3(drift, -drift * 0.6, drift * 0.4);

  vec4 clipPos = uViewProj * vec4(worldPos, 1.0);
  gl_Position = clipPos;

  float dist = max(0.5, clipPos.w);
  float intensity = clamp(energy * 1.15, 0.0, 1.0);
  gl_PointSize = clamp((2.0 + intensity * 6.5) * uDpr * (2.2 / dist), 1.0, 14.0);

  if (uCmap == 2) {
    vColor = uIsLightBg > 0.5 ? vec3(0.82, 0.28, 0.08) : vec3(1.0, 0.68, 0.28);
  } else if (uCmap == 3) {
    vColor = st.r >= 0.0 ? (uIsLightBg > 0.5 ? vec3(0.0, 0.62, 0.48) : vec3(0.32, 1.0, 0.80))
                         : (uIsLightBg > 0.5 ? vec3(0.45, 0.18, 0.80) : vec3(0.75, 0.48, 1.0));
  } else {
    vColor = st.r >= 0.0 ? (uIsLightBg > 0.5 ? vec3(0.0, 0.50, 0.80) : vec3(0.30, 0.94, 1.0))
                         : (uIsLightBg > 0.5 ? vec3(0.82, 0.12, 0.45) : vec3(1.0, 0.36, 0.78));
  }
  vAlpha = (0.08 + intensity * 0.75);
}`;

  const PARTICLE_FS = `#version 300 es
precision highp float;

in vec3 vColor;
in float vAlpha;
out vec4 fragColor;

void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r2 = dot(c, c);
  if (r2 > 0.25) discard;
  float soft = pow(max(0.0, 1.0 - r2 * 4.0), 1.8);
  fragColor = vec4(vColor, vAlpha * soft);
}`;

  const LINE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec4 aCol;

uniform mat4 uViewProj;
uniform float uPointSize;

out vec4 vCol;

void main() {
  gl_Position = uViewProj * vec4(aPos, 1.0);
  gl_PointSize = uPointSize;
  vCol = aCol;
}`;

  const LINE_FS = `#version 300 es
precision highp float;

in vec4 vCol;
uniform float uIsPoint;
out vec4 fragColor;

void main() {
  if (uIsPoint > 0.5) {
    vec2 c = gl_PointCoord - 0.5;
    float r2 = dot(c, c);
    if (r2 > 0.25) discard;
    float glow = pow(max(0.0, 1.0 - r2 * 4.0), 1.4);
    fragColor = vec4(vCol.rgb, vCol.a * glow);
    return;
  }
  fragColor = vCol;
}`;

  const api = {
    FULLSCREEN_VS,
    FDTD_3D_FS,
    VOLUME_FS,
    PARTICLE_VS,
    PARTICLE_FS,
    LINE_VS,
    LINE_FS
  };

  if (typeof global !== 'undefined') {
    global.WaveShaders3D = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
