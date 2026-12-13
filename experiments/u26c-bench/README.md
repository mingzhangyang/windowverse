# U26c · 午夜鎏金设备测速

[U26c 决策](../../docs/ROADMAP.md#u26)需要在同一台设备上比较四条路径：Canvas 2D、生产 WebGL2、[U26 · 2.5D](../u26-cinematic-city/README.md) 和 [U26d · 3D](../u26d-city-3d/README.md)。[U19e 设备测速](../../docs/RENDERING.md#measuring-the-gpu-path-device-bench-and-visual-gates-u19e)只覆盖生产版，这个页面把两个实验也放进同一个计时循环。

## 测什么

四条路径用同一座城市（种子 20261129，午夜鎏金，“我想你了”），依次全屏播放，生产版固定最高质量档。每段先预热 0.6 秒，再测 6 秒。

- **镜头。** 正面：固定机位，演出时间 2.5–7.5 秒，四条路径完全相同。运动：生产版和 2.5D 用横移镜头，时间同上；3D 用 U26d 的 15 秒航拍，压缩到 6 秒播完全程。
- **尺寸。** 720p，以及播放器在这台设备上实际使用的分辨率：窗口内最大的 16:9 区域，乘以设备像素比，与 `fitCanvasSize` 的上限一致。两者相同时只测一次。
- **计时。** 口径与 U19e 相同。帧间隔是相邻动画帧的间隔，也就是观众看到的帧率。CPU 是求帧加提交绘制的耗时。GPU 取计时查询结果，或上一帧 fence 在下一帧开始时仍未完成的时长，两者取大；没有数据时显示“–”。
- **后端核对。** 两条生产路径每帧记录实际绘制的后端。生产 WebGL2 不可用时整轮跳过；中途回退到其他后端的一轮标为作废（`fallback`），`backend` 按顺序列出用过的后端，也不留静帧、不做窗格对比。
- **窗格对比。** 在 720p 正面 4 秒处，按 358 对相邻窗格计算对比均值和可读率，算法与 U26 的 `swiftshader.json` 相同。
- **静帧。** 窗格对比用的四张 720p 画面显示在结果下方，可以长按保存，支持的浏览器还能用“保存静帧”一次分享四张。本机运行写入 `test-results/u26c/<LABEL>-<路径>.png`。
- **上下文恢复。** 2.5D 和 3D 丢失上下文后自行重建，比较恢复前后同一帧的像素。释放或重建时出错、15 秒内没有恢复，都记为错误，不会卡住。
- **切场景。** 2.5D 和 3D 在同一个上下文里交替加载种子 20261129 和 20261130 各 5 次，记录建场景耗时、GL 错误、JS 堆，以及上下文上存活的 GL 对象：场景在时有多少（`live`），释放后还剩多少（`leftover`）。计数挂在上下文上，所以上一个场景漏删的对象，下一次读数仍然看得到。three.js 自己的资源计数（`resources`）每次都从新建的渲染器开始，只反映单个场景的规模，不能用来判断有没有泄漏。
- **显存。** 浏览器不报告显存用量。“≈ MiB”是按格式计算的渲染目标和缓冲大小，不含驱动开销；3D 的估算不含几何与实例缓冲。

结果留在页面上和 `window.__u26c` 里，可以复制或分享 JSON，不会上传。

## 运行

本机自动运行（先 `npm ci --prefix experiments/u26d-city-3d`）：

```sh
# WSL：有界面的 Chromium 经 WSLg 的 D3D12 驱动使用宿主显卡
CHROMIUM=<chrome> GPU=d3d12 LABEL=wsl-radeon node experiments/u26c-bench/run.mjs
# SwiftShader，单独报告
CHROMIUM=<chrome> SWIFTSHADER=1 LABEL=swiftshader node experiments/u26c-bench/run.mjs
```

结果写入 `test-results/u26c/<LABEL>.json`。`QUERY` 可以追加页面参数，例如 `paths=three&shots=motion&run=3000`；`VIEWPORT` 设定 CSS 尺寸，默认 1920x1080。页面 30 秒内没启动（`INIT_S`）或 40 分钟内没跑完（`TIMEOUT_MIN`），脚本带着页面错误和最后的状态退出。GPU=d3d12 的数据经过 ANGLE、Mesa 和 D3D12 三层转换，不等于 Windows 原生 Chrome。

手机和其他设备打开预览部署的页面。先横屏，再点“开始”，期间不要切走页面，结束后点“复制结果”。预览部署的构建方法：

```sh
npx vite build --config experiments/u26c-bench/vite.config.ts
wrangler pages deploy test-results/u26c-site --project-name skyletter --branch u26c-bench
```

构建只包含这个页面，放在站点根目录；内置字形按 `fonts/` 相对页面加载，站点的 CSP 又禁止 `<base>`，所以不能放在子目录。生产构建和正式站不受影响。
