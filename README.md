# MANTIS VISION · 螳螂虾仿生视觉相机

**在线使用：https://mantis-vision.sj9292008133.workers.dev**

一个在手机浏览器里运行的计算摄影实验平台：用摄像头实时采集画面，在显卡（WebGL2 / GLSL）上模拟螳螂虾那种不同于人眼的视觉——多光谱、偏振、复眼和超视觉。不用安装 App，不需要账号；所有画面只在本机处理，不上传、不存储。

![四种视觉模式](docs/modes.jpg)

## 真实能力与算法模拟

这一点在界面上处处标明，这里再说清楚：

| | 手机摄像头的真实数据 | 本平台的算法模拟 |
|---|---|---|
| 光谱 | 可见光的红、绿、蓝三个宽波段（带红外截止滤镜） | 由 RGB 推算「伪近红外」「伪紫外」等伪波段，再做伪彩色映射 |
| 偏振 | 没有偏振滤镜阵列，测不到偏振 | 由亮度梯度推算偏振角、由反光与边缘推算偏振度，再按马吕斯定律模拟偏振片 |
| 复眼 | 普通单镜头成像 | 用六边形小眼阵列与「中带」对画面重采样，展示复眼的空间采样方式 |
| 超视觉 | — | 边缘、纹理、运动、高动态范围等计算结果的多通道融合 |

本平台不声称普通手机摄像头获得了真实的紫外线、红外线或偏振光数据。

## 视觉模式

### A 多光谱视觉（模拟）
- 红外风格：伪近红外（偏红通道 + 植被绿色过量的强提升）→ 红，红 → 绿，绿 → 蓝，类似彩色红外胶片里植被发红的效果。
- 紫外风格：强调短波的伪紫外波段，做成紫色单色映射，天空、反光变亮，暖色饱和物体变暗。
- 多光谱伪彩色：五个伪波段（紫外、蓝、绿、红、近红外）投影到三个显示轴，把「近红外过量」（植被、皮肤）显示为橙色、「短波过量」（天空、塑料、反光）显示为紫色、可见光色差显示为青色，用来区分材质与表面。

### B 偏振视觉（模拟）
- 虚拟偏振片：0°、45°、90°、135° 四个角度；未偏振部分按一半通过，偏振部分按马吕斯定律 I = I₀·cos²(φ − AoP) 通过。
- 反光区域增强：亮且低饱和的区域（可能是镜面反光）在偏振片放行时发青光，被挡住时变暗变紫；局部对比度随偏振片变化。
- AoP / DoLP 伪彩：偏振相机常用的显示方式，色相 = 偏振角，饱和度 = 偏振度。

### C 复眼视觉（结构模拟）
- 蜂窝：规则六边形小眼阵列，每个小眼通过自己的透镜看一小块世界。
- 多视窗：每个小眼显示一个更宽、略有位移的小视野。
- 径向：对数极坐标排列，中心密集、向外逐渐变大。
- 中带：螳螂虾复眼中间有六排特化小眼——四排颜色通道（不同光谱调谐，这里用不同色调表示）和两排偏振通道（这里用 0° / 90° 虚拟偏振片表示）。
- 可调：复眼密度（短边小眼数 8–80）、小眼大小（透镜填充）、动态复眼（扫视与呼吸）。

### D 超视觉（计算增强）
- 局部边缘增强：Sobel 梯度，按方向着色（青色系）。
- 纹理分析：局部亮度方差（紫色）。
- 运动检测：与上一帧比较（橙色）。上一帧保存在显卡里的低分辨率缓冲中，不回传 CPU。
- 高动态范围风格：按邻域平均亮度做局部色调映射，提亮暗部、压住高光、增强细节。

## 控制台与摄影
- 视觉模式选择、各模式专属参数、视觉强度、亮度、对比度、饱和度、R/G/B 通道增益、一键恢复默认。
- 实时原图 / 处理图分屏对比（拖动画面移动分割线），或按住「HOLD 原图」临时看原始画面。
- 拍照：按摄像头原始分辨率重新渲染（最长 4096 像素），可保存特效图、原图、并排比较图，格式 JPEG 或 PNG；并排图下方自动印上拍摄时间、摄像头、分辨率和全部参数，并注明「算法模拟」。
- 录像：录下处理后的画面（iOS / 新版 Chrome 为 MP4，其他浏览器为 WebM）。
- 保存：手机上会打开系统分享菜单，选「存储图像」（iPhone）或「相册 / 图库」（安卓）即可存入相册；不支持的浏览器直接下载。
- 手机上像相机 App 一样全屏取景：模式、照片 / 视频、快门和镜头切换浮在画面上，「调节」「数据」从底部滑出；安卓上点开始时自动全屏隐藏地址栏。
- 电脑上是三栏控制台，可切换全屏相机模式（FULL）；低性能设备模式（ECO：降低分辨率、限制 30 帧）。

| 电脑 | 手机 | 拍摄结果 |
|---|---|---|
| ![电脑界面](docs/desktop.jpg) | ![手机界面](docs/mobile.jpg) | ![并排比较](docs/review.jpg) |

## 技术架构
- React 19 + TypeScript + Vite + Tailwind CSS 4，纯静态网站，部署在 Cloudflare。
- 原生 WebGL2：`src/gl/Renderer.ts`。可复用的 GLSL 模块在 `src/gl/shaders/`：`common`（坐标、颜色空间、Sobel、环形均值）、`multispectral`、`polarization`、`compoundEye`、`hypervision`，由 `index.ts` 组合成主着色器和分析着色器。
- 只在摄像头送来新帧时上传和绘制（requestVideoFrameCallback，收不到回调时自动退回每帧绘制）；摄像头请求 60 帧。
- 每种视觉模式是单独的着色器程序，第一次使用时编译。
- 半分辨率特征纹理（亮度、亮度平方，半精度浮点，生成 mipmap）：局部均值、局部方差、运动比较各只需一次取样，超视觉每像素约 14 次纹理采样。
- 160×120 的分析通道（亮度、帧间变化、边缘）留在显卡里：超视觉用作运动检测的「上一帧」；每秒 3 次经 PBO + fence 异步读回，交给 Web Worker（`src/workers/stats.worker.ts`）计算直方图、对比度、动态范围、运动和边缘密度。完整画面从不逐帧回传 CPU。
- 性能：预览按总像素封顶（2.1 百万像素），`src/lib/quality.ts` 按实际帧率在固定档位间调整渲染分辨率（目标为摄像头帧率）；页面隐藏时释放摄像头，离开页面时释放 MediaStream。可选低性能模式（ECO）。
- 拍照：支持 ImageCapture 的浏览器（安卓 Chrome）用传感器全分辨率静态照片处理；结果在显卡里翻转、异步读回；结果页按需加载。
- Service Worker 离线缓存：第二次打开秒开，离线也能用。
- 安全：`public/_headers` 设置内容安全策略，只允许使用摄像头，不允许麦克风和定位。

```
src/
  App.tsx                 主界面布局与拍摄流程
  components/             TopBar · Viewport · ModeBar · CaptureBar · ControlPanel · DataPanel · CaptureReview · StartScreen · ui
  hooks/                  useCamera（权限、前后切换、页面隐藏时释放）· useVisionEngine（渲染循环、自适应分辨率、统计）· useRecorder
  gl/                     Renderer.ts · shaders/*.ts（GLSL 模块）
  lib/                    settings · quality · stats · media · compose
  workers/stats.worker.ts
e2e/run.mjs               无界面 Chromium + 虚拟摄像头的端到端测试
```

## 本地运行

需要 Node.js 20 以上。

```bash
npm install
npm run dev        # 开发服务器，手机和电脑在同一网络时可用 https 隧道访问（摄像头需要 https 或 localhost）
npm test           # 单元测试（设置、自适应画质、统计、文件与参数信息）
npm run build      # 类型检查 + 生产构建，输出到 dist/
npm run preview    # 预览构建结果
```

端到端测试（需要本机安装 Chromium，用一段 y4m 视频当虚拟摄像头）：

```bash
ffmpeg -loop 1 -i photo.jpg -vf "scale=1920:1080,format=yuv420p" -t 2 -r 10 cam.y4m
npm run build && npm run preview &
node e2e/run.mjs http://127.0.0.1:4173/ cam.y4m /tmp/mantis-e2e   # 逐个切换所有模式、拍照、录像并截图
```

## 部署

部署为 Cloudflare Workers 静态网站（配置在 `wrangler.jsonc`）：

```bash
npm run build
npx wrangler deploy
```

也可以把 `dist/` 放到任何静态网站托管上（需要 https，摄像头才能使用）。

## 许可

MIT

---

## English

**MANTIS VISION** — a bio-inspired computational photography lab in the phone browser: https://mantis-vision.sj9292008133.workers.dev

Real-time camera processing on the GPU (WebGL2/GLSL) simulating aspects of mantis shrimp vision: multispectral false colour (IR-style, UV-style, five pseudo-bands), polarization (virtual polarizer at 0/45/90/135° via Malus's law, AoP/DoLP visualization), compound eye (honeycomb, multi-window and radial ommatidia, with the six-row midband), and hypervision (edges, texture, motion, HDR-style local tone mapping). Photos at full camera resolution (effect, original, side by side with a parameter sheet; JPEG/PNG), video recording, split-screen compare, adaptive resolution and a low-power mode. A phone camera records only visible RGB; every UV, IR and polarization view here is an algorithmic simulation and is labelled as such. Nothing leaves the device. React + TypeScript + Vite + Tailwind, MIT licensed.
