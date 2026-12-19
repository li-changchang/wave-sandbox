# 电磁波 · 2D/3D 干涉沙盒 (Wave Sandbox)

零依赖、纯前端离线可运行的实时电磁波与粒子干涉仿真沙盒。

**在线体验**：https://li-changchang.github.io/wave-sandbox/

## 核心特性

- **2D 双求解器实时切换**：
  - 标量波动方程（5 点显式 FDTD + 1 阶 Mur 吸收边界与渐变吸波海绵层）
  - **Maxwell Yee (TMz)** 矢量电磁场交错网格求解器（`Hx`, `Hy`, `Ez`）
- **3D WebGL2 体积光线步进仿真**：
  - 默认 `96³` 大域，支持最高 `192³` 网格体积渲染与切片交互绘制
  - 异步双缓冲 PBO + `fenceSync` 多探针无阻塞采样
- **交互式建模与预设**：
  - 金属墙、折射透镜、吸波棉、几何绘图（直线、椭圆、椭球等）、精确坐标发射源
  - 内置双缝衍射、透镜聚焦、相控阵等 2D/3D 物理预设
  - 支持最多 30 步撤销 / 重做（`Ctrl+Z` / `Ctrl+Y`）与无限稀疏画布视口平移缩放
- **多探针交互示波器**：
  - 2D / 3D 各支持最多 6 个探针同时采集与显示波形
  - 内置 Radix-2 Cooley-Tukey FFT 频谱分析，实时读取瞬时振幅、Vpp、RMS、主频 ω 与瞬时能量
- **场景保存与分享**：支持导出高清 PNG 壁纸及 JSON 场景配置导入/导出，纯静态零外部依赖。

## English Summary

Zero-dependency interactive 2D/3D electromagnetic wave interference sandbox running entirely in the browser:

- **Live Demo**: https://li-changchang.github.io/wave-sandbox/
- **2D Simulation**: Scalar 5-point FDTD and staggered Maxwell Yee (TMz) solver with Mur ABC + sponge absorbing boundaries, infinite sparse chunk canvas, and 30-step undo/redo.
- **3D Simulation**: WebGL2 volumetric raymarching up to `192³` with slice drawing and non-blocking async PBO multi-probe readback.
- **Oscilloscope**: Up to 6 probes per mode with live multi-channel waveform view, zoom/freeze, and Radix-2 FFT peak frequency detection.
- **No build step**: Classic `<script defer>` architecture; works both on GitHub Pages and directly via `file://`.
