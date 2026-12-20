# U26c · 午夜鎏金设备测速

[U26c 决策](../../docs/ROADMAP.md#u26)需要在同一台设备上比较四条路径：Canvas 2D、生产 WebGL2、[U26 · 2.5D](../u26-cinematic-city/README.md) 和 [U26d · 3D](../u26d-city-3d/README.md)。[U19e 设备测速](../../docs/RENDERING.md#measuring-the-gpu-path-device-bench-and-visual-gates-u19e)只覆盖生产版，这个页面把两个实验也放进同一个计时循环。

后来又加了两条路径：[U26e · 鎏金水岸](../u26e-golden-quay/README.md)，以及作为它参照的「生产 WebGL2 · 水岸」。U26e 建在 U27 蓝图城市上，生产参照也用同一座城市（`GOLD_LAYOUT`，停留 11.5 秒），所以 U26e 只和这条参照比，不和默认布局的四条路径比。

[U26f · 世界城市](../u26f-world-city/README.md)（路径 `world`）用同一封信、同一座蓝图城市在世界坐标里重建场景，也只和「生产 WebGL2 · 水岸」比。测速页只测 16:9；U26f 自己的窗格按它的摄像机投影取样（键与 U26e 相同），四种画幅的对照由 [run.mjs](../u26f-world-city/run.mjs) 测。

## 测什么

各路径用种子 20261129、午夜鎏金、“我想你了”，依次全屏播放，生产版固定最高质量档。每段先预热 0.6 秒，再测 6 秒。

- **镜头。** 正面：固定机位，演出时间 2.5–7.5 秒，所有路径相同。运动：生产版和 2.5D 用横移镜头，时间同上；U26d 和 U26e 各用自己的 15 秒航拍，压缩到 6 秒播完全程。
- **尺寸。** 720p，以及播放器在这台设备上实际使用的分辨率：窗口内最大的 16:9 区域，乘以设备像素比，与 `fitCanvasSize` 的上限一致。两者相同时只测一次。
- **计时。** 口径与 U19e 相同。帧间隔是相邻动画帧的间隔，也就是观众看到的帧率。CPU 是求帧加提交绘制的耗时。GPU 取计时查询结果，或上一帧 fence 在下一帧开始时仍未完成的时长，两者取大；没有数据时显示“–”。
- **同步。** 每段计时结束后，在动画帧之外再画 24 帧，每帧画完读回一个像素，读回要等 GPU 画完。这项不受垂直同步影响，也不需要计时查询，iPhone 和 SwiftShader 上也有读数。数值包含读回本身的往返，只能在同一台设备上比较。
- **有效性核对。** 从预热到静帧，每次绘制都核对实际后端、WebGL 上下文及 GPU 计时有效性。生产 WebGL2 不可用、后端回退、上下文意外丢失（即使已恢复）或 GPU timer disjoint 时，整轮作废：仅在 `errors` 记录原因，不输出该轮 `runs`、亮度、静帧或窗格对比。生产参照与实验采用同一计时查询失效规则；主动模拟的上下文恢复测试单独进行。
- **窗格对比。** 在 720p 正面 4 秒处，按 358 对相邻窗格计算对比均值和可读率，算法与 U26 的 `swiftshader.json` 相同。
- **静帧。** 窗格对比用的 720p 画面（每条路径一张）显示在结果下方，可以长按保存，支持的浏览器还能用“保存静帧”一次分享全部。本机运行写入 `test-results/u26c/<LABEL>-<路径>.png`。
- **上下文恢复。** 2.5D 和 3D 丢失上下文后自行重建，比较恢复前后同一帧的像素。释放或重建时出错、15 秒内没有恢复，都记为错误，不会卡住。
- **切场景。** 2.5D、U26d、U26e 和 U26f 在同一个上下文里交替加载种子 20261129 和 20261130 各 5 次，记录建场景耗时、GL 错误、JS 堆，以及上下文上存活的 GL 对象：场景在时有多少（`live`），释放后还剩多少（`leftover`）。计数挂在上下文上，所以上一个场景漏删的对象，下一次读数仍然看得到。three.js 自己的资源计数（`resources`）每次都从新建的渲染器开始，只反映单个场景的规模，不能用来判断有没有泄漏。U26e 和 U26f 与各自的页面一样，只建一次渲染器，换信时只替换城市数据，所以它的 `live` 应当保持不变；`leftover` 在前几轮等于当时的 `live`，最后一轮记录渲染器销毁后的残留，应为 0。
- **显存。** 浏览器不报告显存用量。“≈ MiB”是按格式计算的渲染目标和缓冲大小，不含驱动开销；3D 的估算不含几何与实例缓冲。

结果留在页面上和 `window.__u26c` 里，可以复制或分享 JSON，不会上传。

## 3D 成本拆分

页面加 `?cost=1` 时只测 U26d：先测生产 WebGL2 作为参照，再依次关掉 3D 管线的一部分。默认只测设备的实际画幅，正面和运动两种镜头都测，约 2 分钟。

| 开关 | 关掉什么 |
| --- | --- |
| 无多重采样 | 场景目标的 4 倍多重采样 |
| 无 HDR | 半浮点目标，改用 RGBA8 |
| 无倒影 | 每帧为河面重画半分辨率的场景 |
| 无天空 | 带云层噪声的天空球；反射探针仍含天空 |
| 无缩略图层 | 为整张场景图生成缩略图层，光晕和景深会失真 |
| 全部关闭 | 以上五项都关掉 |
| 完整（复测） | 最后再测一次完整管线，看设备有没有因发热或功耗漂移 |

各项节省的时间不能直接相加。每一项都另记画面的平均亮度，防止某个开关让画面停止绘制、看起来却很省。关掉倒影和天空时，亮度本来就会下降。

原始报告使用的源码版本：WSL 为 [41eadec](https://github.com/mingzhangyang/windowverse/commit/41eadecc3a0cd4b9418bc03695d8a5ba315d34bf)，Windows Edge 为 [03aac67](https://github.com/mingzhangyang/windowverse/commit/03aac6735ecd19d13856726729e62a8f049a0380)。本仓库保留同一组开关、变体顺序、亮度与计时口径；历史 JSON 不重写。成本模式不执行窗格、上下文恢复或切场景测试。报告包含 `mode: "cost"`、3D 行的 `variant` 及有效行的 `luma`（正面 4 秒、0–255）。

## U26e 成本拆分

页面加 `?cost=quay` 时只测 U26e：先测「生产 WebGL2 · 水岸」作为参照，再依次关掉 U26e 管线的一部分。开关在着色器编译时生效，关掉的部分不会在 GPU 上留下分支。其余规则与 `?cost=1` 相同（`?cost=three` 等同于 `?cost=1`）。

| 开关 | 关掉什么 |
| --- | --- |
| 无室内进深 | 亮窗内的视线求交：天花板、窗帘、桌面和后墙，改为固定明暗 |
| 无玻璃反光 | 玻璃里的天空渐变和邻楼剪影近似 |
| 无水面反射 | 世界坐标波纹、反射重投影和沿岸碎光，河面改为固定深色 |
| 无光晕 | 三级降采样（3 次绘制）和合成里的光晕 |
| 无天空 | 全屏天空（星星、月亮、云层），改为清屏成天顶色，所以画面平均亮度反而会变高 |
| 全部关闭 | 以上五项都关掉 |
| 完整（复测） | 最后再测一次完整管线 |

## U26f 成本拆分

页面加 `?cost=world` 时只测 U26f：先测「生产 WebGL2 · 水岸」，再按 U26e 的同一组开关和顺序依次关掉 U26f 管线的一部分（室内进深、玻璃反光、水面反射、光晕、天空、全部关闭、完整复测），两份拆分可以逐行对照。U26f 关掉天空时清屏成主题的上层天空色。SwiftShader 结果见 [U26f 说明](../u26f-world-city/README.md#验收结果swiftshader)。

## 运行

本机自动运行（在仓库根目录先 `npm ci`，再 `npm ci --prefix experiments/u26d-city-3d`）：

```sh
# WSL：有界面的 Chromium 经 WSLg 的 D3D12 驱动使用宿主显卡
CHROMIUM=<chrome> GPU=d3d12 LABEL=wsl-radeon node experiments/u26c-bench/run.mjs
# WSL 成本拆分，原始报告使用 1920x1080
CHROMIUM=/path/to/chromium GPU=d3d12 VIEWPORT=1920x1080 QUERY=cost=1 LABEL=wsl-radeon-cost node experiments/u26c-bench/run.mjs
# SwiftShader，单独报告
CHROMIUM=<chrome> SWIFTSHADER=1 LABEL=swiftshader node experiments/u26c-bench/run.mjs
# U26e 成本拆分
CHROMIUM=<chrome> SWIFTSHADER=1 VIEWPORT=1920x1080 QUERY=cost=quay LABEL=swiftshader-quay-cost node experiments/u26c-bench/run.mjs
# U26f 成本拆分
CHROMIUM=<chrome> SWIFTSHADER=1 VIEWPORT=1920x1080 QUERY=cost=world LABEL=swiftshader-world-cost node experiments/u26c-bench/run.mjs
```

结果写入 `test-results/u26c/<LABEL>.json`。`QUERY` 可以追加页面参数，例如 `paths=webglQuay,quay&shots=motion&run=3000`、`cost=1` 或 `cost=quay`；`VIEWPORT` 设定 CSS 尺寸，默认 1920x1080。页面 30 秒内没启动（`INIT_S`）或 40 分钟内没跑完（`TIMEOUT_MIN`），脚本带着页面错误和最后的状态退出。GPU=d3d12 的数据经过 ANGLE、Mesa 和 D3D12 三层转换，不等于 Windows 原生 Chrome。

手机和其他设备打开预览部署的页面。Windows 原生 Edge 在最大化窗口下打开预览页面的 `?cost=1`、`?cost=quay` 或 `?cost=world`，保留设备实际画幅。先横屏，再点“开始”，期间不要切走页面，结束后点“复制结果”。预览部署的构建方法：

```sh
npx vite build --config experiments/u26c-bench/vite.config.ts
wrangler pages deploy test-results/u26c-site --project-name skyletter --branch u26c-bench
```

构建只包含这个页面，放在站点根目录；内置字形按 `fonts/` 相对页面加载，站点的 CSP 又禁止 `<base>`，所以不能放在子目录。生产构建和正式站不受影响。
