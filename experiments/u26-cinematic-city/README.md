# U26 · 午夜鎏金 2.5D 实验

[观看 7 秒短片](https://github.com/mingzhangyang/windowverse/releases/download/media-u26/midnight.mp4) · [U26d 全三维实验](../u26d-city-3d/README.md) · [计划与退出条件](../../docs/ROADMAP.md#u26) · [原始数据](swiftshader.json) · [横移短片](https://github.com/mingzhangyang/windowverse/releases/download/media-u26/pan.mp4)

![午夜鎏金，沿河夜景](midnight.jpg)

**镜头设计**　从万家灯火缓慢拉远，河上的渡船经过近岸相依的两个人。室内灯渐暗，四座楼上的窗格亮成「我想你了」。短片模式把演出时间 1500–5340 ms 舒展到 7 秒，云层、车流和水面保持独立的连续时间。离线渲染 1920×1080、24 fps、168 帧，无音轨。三方测试单独使用同一时间和镜头。

**阶段结论**　U26b 补全天空、街景、水面和前景，并保留七项材质开关。U26c 目前只有软件光栅化数据，生产 WebGL2 和 Canvas 2D 继续保留。此版本加入四倍多重采样和多层着色。720p 同步耗时中位数从[初版](https://github.com/mingzhangyang/windowverse/blob/1d8eac7/experiments/u26-cinematic-city/swiftshader.json)的 85.7 ms 升至 235.0 ms。两次测试独立运行，未交替采样。离线视频帧率无法证明真机播放性能。

## 复现

在仓库根目录运行 `npm ci` 和 `npm run dev`，访问 `/experiments/u26-cinematic-city/`。选择「短片 · 7 秒」并播放，可切换全屏。默认分辨率为 720p，点击 1080p 后选择短片可看高清版本。下拉框也可切换后端或同时显示三幅画面。固定镜头用于像素采样，横移用于观察侧面、遮挡和视差。七个复选框只影响 U26。状态行显示实际后端。需要 WebGL2，生产路径发生回退时会显示原因。

```sh
npx tsc -p experiments/u26-cinematic-city
# 使用已安装的 Playwright Chromium，也可设置 CHROMIUM 指向本地可执行文件。
node experiments/u26-cinematic-city/run.mjs
# 单独导出高清短片
CHROMIUM=/usr/bin/chromium SWIFTSHADER=1 FILM=1 node experiments/u26-cinematic-city/run.mjs
ffmpeg -framerate 24 -i test-results/u26/film-%d.jpg -c:v libx264 -crf 22 -maxrate 7M -bufsize 10M -preset slow -pix_fmt yuv420p -movflags +faststart test-results/u26/midnight.mp4
# 本次 Linux 软件渲染测量，启用计时和连续帧导出
CHROMIUM=/usr/bin/chromium SWIFTSHADER=1 BENCH=1 CLIP=1 node experiments/u26-cinematic-city/run.mjs
ffmpeg -framerate 10 -i test-results/u26/pan-%d.jpg -c:v libx264 -crf 18 -pix_fmt yuv420p -movflags +faststart test-results/u26/pan.mp4
```

脚本自启 Vite，输出到 `test-results/u26/`。默认检查字体、实际后端、[U19e 视觉门槛](../../docs/RENDERING.md#measuring-the-gpu-path-device-bench-and-visual-gates-u19e)、七项独立开关的像素差、跳转确定性、切换城市与上下文恢复。无丢失扩展时 `restored` 为 null。三方横移对照从左到右依次为 Canvas 2D、生产 WebGL2、U26。三者按相同时间点离线采样，2500–5400 ms，每 100 ms 一帧。片源各为 1280×720，缩至 640×360 拼接。10 fps 是编码帧率。

## 实现与成本

- 页面内只有一个待比较的 `CityLightEngineImpl`。每个对照时间点只求一次 `frameAt`，复用同一城市、字形、灯光和 `FrameResult`。两个 `CanvasRenderer` 分别指定生产后端。三方同屏时实验使用参考渲染器限幅后的镜头。固定机位检查要求没有限幅。
- `computeSceneGeometry` 提供正面与窗格。按楼体距离反投影，文字楼保持在焦平面，较远楼体横移幅度更小。楼体向后延伸两侧，深度缓冲遮挡背面的墙和窗。窗格沿用原始键，静态几何只上传一次，复用生产版楼顶裁切和笔画保护后，每帧更新 5,598 个 RGBA 光照实例。三次绘制分别处理楼体、窗户和全屏合成。
- 远景采用三排由种子控制的楼群。码头商铺、树木、栏杆和近岸剪影在加载时绘制到同一张预乘透明度图集，按不同视差取样。天空使用两层随时间漂移的分形噪声，以月亮位置计算云缘亮度。月面、星光和地平线的色温分别处理。
- 楼体由退台、塔冠、灯带和侧墙组成。窗格内的百叶、窗帘和冷暖差异固定在房间上。四倍多重采样稳定移动时的窗格边缘，光晕和墙面溢光按剩余亮度叠加。最初版本的溢光过强，固定机位的窗格可读率降到 92.46%，减弱近距离溢光后恢复到 100%。
- 河面按深度混合长涌、小波和碎波，分别采样建筑与沿岸灯光。两车道的车灯、船舱、航灯、倒影和尾流均由演出时钟驱动。水波、光晕和景深共用纹理金字塔，关闭单项仍保留纹理生成成本。
- 原生 WebGL2 需要自行管理着色器、VAO、帧缓冲和丢失恢复。用 esbuild 0.21.5 的 `--bundle --minify --format=esm` 和 `gzip -n` 测量，`city.ts` 连同着色器（排除已有引擎）为 21,494 / 9,219 字节。临时目录中仅重新导出 three@0.180.0 的 `WebGLRenderer, InstancedMesh, ShaderMaterial` 为 483,535 / 121,253 字节。后者提供资源与场景抽象，仍需适配窗格、镜头与材质。这里只测入口体积，未实现库版或比较运行速度。未引入依赖，生产构建无实验入口。
- 五级 RGBA8 纹理 4,910,400 B、四倍采样颜色和深度 22,118,400 B、图集及各级缩略图 6,291,448 B、实例缓冲 272,256 B，720p 合计约 32.04 MiB。按格式计算，未计默认帧缓冲、CPU 侧画布、浏览器拷贝和驱动开销。交替加载种子 20261129 与 20261130 五轮，回到原场景后缓冲字节数稳定，无 GL 报错。模拟上下文丢失并恢复后，同帧 PNG 字节一致。尚未测量驱动实际显存趋势。

## SwiftShader 初测

基线 `78ebb01`，Linux 云环境，AMD EPYC 9V45，4 核配额，Chromium 156.0.8078.79，ANGLE Vulkan SwiftShader。午夜鎏金，种子 20261129，16:9，1280×720，固定镜头，生产质量 0，U26 全分辨率，内置字体，“我想你了”整句。静帧为 4000 ms，自上而下依次为 Canvas 2D、生产 WebGL2、U26。

![三方同帧缩略对照](comparison.jpg)

| 实际路径 | 窗格对比均值 | 可读率 | 亮部饱和度 | 锐度 | 云层对比度 | 水面边缘一致性 | 同步耗时 p50 / p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Canvas 2D | 0.108 | 4.75% | 0.274 | 7.35 | 7.92 | 0.854 | 139.5 / 173.2 |
| 生产 WebGL2 | 0.413 | 97.21% | 0.249 | 14.23 | 8.96 | 0.578 | 359.7 / 390.3 |
| 实验 WebGL2 | 0.454 | 100.00% | 0.344 | 13.87 | 28.40 | 0.480 | 235.0 / 256.5 |

采样来自字形定义的 358 对相邻强窗格，按 U19e 规则同时检查两格亮度和间隙。可读率是通过窗口对的比例，不能推断整句的主观可读性。门槛只用于实验 WebGL2。云层指标测量左上天空的分块亮度变化，数值更高表示明暗变化更明显。另检查实验版的窗格覆盖率不低于同次生产 WebGL2 样本。

每组预热 5 帧，记录 30 帧（4000 ms 起每帧增加 16 ms），按最近秩取分位数。计时含求帧、渲染、页面状态更新及单像素同步读回。生产 WebGL2 还要拷贝到 2D 舞台。单轮顺序采样，结果不等同于 GPU 时间或真实播放帧率。

| 单独关闭 | 室内 | 玻璃 | 溢光 | 水波 | 曝光 | 景深 | 光晕 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| p50 (ms) | 232.6 | 237.8 | 228.7 | 233.7 | 234.4 | 232.7 | 227.2 |
| p95 (ms) | 251.2 | 260.7 | 250.6 | 253.5 | 251.0 | 247.2 | 244.2 |

七项单独关闭后的 p50 与全开的 235.0 ms 相差都不到 8 ms，关闭玻璃反射后反而更慢，差距落在单轮顺序采样的波动内。这组数据还分不出各项材质的成本，U26b 的成本隔离需要在真机上交替多轮复测。

下一步在桌面和手机硬件上按 U19e 分别记录动画帧间隔、CPU、GPU、资源趋势与导出一致性，验证 60 / 30 fps，并评审移动镜头的笔画闪烁和场景细节。

[U27 累计验收](../../docs/ROADMAP.md#累计性能验收)的 Canvas 2D 历史成本仍开放。桌面午夜鎏金 mixed-scroll 合并 p95 +17.6%、p50 +16.9%。移动海港灯火 mixed-scroll 合并 p95 +10.3%、各轮 p95 增幅中位数 +12.2%。本次整句测试不能替代冻结 U13a 和相邻版本的受控复测。
