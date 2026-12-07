# U14 · 综合验收报告（工程 + 美术证据）

**U14f 历史验收记录（非 U14g 最终结论）：工程验收记录及遗留问题裁定如下；仍有 1 项累计性能成本需要评审明确批准，以及无法由代理完成的人工/真机关卡。** 本报告不是自评美术分数，也不把 U14 勾为完成；最终 U14 验收按 [U14 计划](U14-CINEMATOGRAPHY.md) 仍需人工盲评和真机记录。

> **U14g 更新（#42）：** 540×960 性能视口会覆盖 golden 镜头的 16:9 比例，三个 mixed-scroll 镜头的建筑节奏已经改变。以下 2.1–2.4 节是 U14f 的历史测量，不能证明 U14g 的移动端滚动工作量或计时不变。见 [U14g 性能跟进](U14G-COMPACT-COMPOSITION.md#performance-follow-up-not-accepted) 中原候选的 CI 单次结果、未改动的复现命令及仍待执行的 Canvas 工作量和受控重复测量；最终工程与美术验收仍开放。

- 被验收代码（合并前）：分支 `claude/youthful-franklin-33aj5a` = 未合并的 U14f 候选（[#41](https://github.com/mingzhangyang/windowverse/pull/41)，`a465e5a`）+ 本次修正。渲染器 0.4.13，share-wire ID 15（未改动）。
- 对照：main `d5f99ff`（U14e 合并后，0.4.12）；U14 入口 `c8217c6`（0.4.6）；冻结的 U13a 性能参照 `2769765`（未改动）。
- 证据图：[彩色](../assets/art-of-light/u14-acceptance-color.jpg) · [灰度](../assets/art-of-light/u14-acceptance-gray.jpg)（六主题 × word-hold / mixed-scroll；列：U14 入口 → main → U14 最终版。由真实引擎 + @napi-rs/canvas 渲染，非概念图）。

## 1. 发现并修复的问题

### 1.1 #41 CI 失败（单元测试）
`review-regressions.test.ts` 把 U14f 之前的 Midnight Gold `farSkyline` 色值写死，U14f 调色后必然失败。改为从主题表读取该色值。测试语义（近景天际线矩形为正、有界、有限）不变。

### 1.2 美术回归：U14f 调色削弱了文字与立面的局部分离（已修复）
#41 新增的原生本地文字分离守卫在本地完整运行中 **15/42 失败**：Moonlit、Winter、Harbor 各 5 个文字场景，p90 损失 1.19–1.98（上限 1.0），且有严重单窗损失（例如 Winter word-hold `b3:8:5` 分离度 18.9 → 5.9）。原因：U14f 把这三个主题的立面材质亮度提高了 +40% ~ +66% luma（如 Winter concrete `#26222a`→`#48373a`），使暗立面与亮字之间的距离缩小。

> **合并说明：** #41 最终合并时采用了另一种修复（Moonlit/Winter/Harbor 材质与灯光整体压暗，Gold/Neon 保留原 U14f 值），以 main `710048c` 为准；下文的 1.15 倍亮度上限方案已被替代，保留作为分析记录。立面亮度上限单元测试仍保留，main 的取值满足它。

本分支当时的修复：保留 U14f 的色相方向（青铜金、柔和霓虹、银蓝、玫瑰暖砖、海港灰绿），只把各材质 top/bottom 的亮度限制在调色前 luma 的 1.15 倍以内（只降不升）；Midnight Gold、Neon Future 同样处理以留出余量（Neon mixed-scroll 原本 p90=0.99，贴近上限）。Noir 未动。天空、水面、灯光、文字发光、几何、相机、缓存结构均未改动。

| 检查（0.4.12 → 0.4.13，42 场景） | 修复前 | 修复后 |
| --- | --- | --- |
| 严格失败数 | 15 | **0** |
| 本地文字分离最差 p90 / 严重单窗 | 1.98 / 27 | **0.60 / 0** |
| 采样文字亮度比 | — | 0.9997–1.0013 |
| 变化场景（像素） | 42 | 42（304,195–517,588） |
| 结构强 alpha 支撑不一致 | 0 | 0 |

同时新增单元测试：任何主题的立面材质 top luma ≤ 58、bottom ≤ 32（原 U14f 违规值为 62–69），防止后续调色在 PR golden 之外悄悄提亮立面。

累计语义（`c8217c6` → 最终版，42 场景）：city、mapping、时间/时长、文字窗数与哈希、完整点亮图、烟花、phase 全部一致，安全相机 42/42。

## 2. 遗留性能问题的裁定

历次报告（#34–#41）累计有十余条 >10% p95 警报，许多在相邻 PR 间符号翻转。本次新增两件工具并在同一台机器上做受控测量（4 vCPU，@napi-rs/canvas，原协议：每侧 30 帧 / 10 次导出，交替顺序；阈值 10% 不变，冻结参照不变）：

- `scripts/u14-perf-repeat.mjs`：把**未修改**的相邻协议和冻结 U13a 协议各跑 N 次（每次独立进程），合并原始样本裁定。规则：合并 p95 与各次 p95 变化中位数**都** >10% 才算"确认"。
- `scripts/u14-canvas-ops.mjs`：对同样的性能镜头统计每帧/每次导出的 Canvas2D 调用（按方法）和 drawImage/fillRect 像素面积。确定性，不受计时噪声影响。

### 2.1 测量噪声底（A/A：两侧完全相同代码，5 次）
- 单次运行中 **23/60 行（38%）** 触发 >10% 警报。
- 即使 5 次合并规则，仍"确认"了 mobile winter-letter firework-hold +21.8%（合并 p95）——而它正是历史上反复出现的 Winter 烟花警报。
- 结论：在共享托管主机上，30 样本 p95 协议无法在 10% 精度上区分相同代码。单次运行警报不能作为回归证据，也不能作为排除证据；应以确定性工作量 + 多次 p50 为准。

### 2.2 相邻（U14f vs main）：**关闭**
12/12 性能镜头在 main 与最终版之间的 Canvas2D 工作量**逐方法、逐像素面积完全相同**（例：desktop gold scroll 每 30 帧 144,803 次调用，导出 9,606 次）。调色只改颜色值，不增加任何绘制。因此 #40/#41 记录的相邻警报（mobile moonlit PNG +12.05%、winter frame +10.86%、noir PNG +150.71% 以及 #41 本地探索性数据）均裁定为测量噪声。5 次受控重复中出现的 3 条"确认"行同样落在 A/A 噪声范围内（A/A 同样出现 +20% 级假阳性）。

### 2.3 累计（冻结 U13a 参照 → U14 最终版）：1 项真实成本，需评审批准
A/A 运行中的冻结参照部分（5 次，150 帧/50 次导出每侧）：

| 镜头 | 帧 p50 | 帧 p95 | 导出 p50 | 导出 p95 |
| --- | --- | --- | --- | --- |
| desktop midnight-gold mixed-scroll | **+19.2%（34.1→40.6 ms）** | +13.8% | −3.9% | −6.1% |
| desktop neon-future firework-hold | +8.5% | +13.1% | +3.2% | +3.7% |
| desktop moonlit-city mixed-scroll | +0.7% | −5.6% | −3.5% | +2.6% |
| desktop winter-letter firework-hold | −2.9% | +24.2% | −2.6% | −3.1% |
| desktop harbor-lights mixed-scroll | +1.3% | +6.1% | −6.6% | −0.8% |
| desktop minimal-noir firework-hold | −25.6% | −27.9% | −10.6% | +0.6% |
| mobile midnight-gold mixed-scroll | +6.0% | −4.3% | −13.5% | −8.8% |
| mobile neon-future firework-hold | −8.3% | −23.2% | −6.0% | −6.8% |
| mobile moonlit-city mixed-scroll | −2.1% | −11.5% | −10.8% | −11.9% |
| mobile winter-letter firework-hold | −0.2% | +43.6% | −12.8% | −7.2% |
| mobile harbor-lights mixed-scroll | +4.7% | +17.2% | −10.2% | +3.3% |
| mobile minimal-noir firework-hold | −4.3% | +36.0% | −9.8% | −7.0% |

- p50 稳定而 p95 剧烈跳动的行（Winter/Noir 烟花 p95 +24%~+44%、p50 ≈ 0）与 A/A 噪声特征一致，裁定为噪声。
- **desktop Midnight Gold mixed-scroll 是唯一在每次运行中 p50 都上升的行**（三组独立运行：+10.0%、+13.7%、+19.2%），属于真实的累计成本。工作量统计确认：相对 U13a，该镜头每帧 Canvas2D 调用 +59%，drawImage 面积 +64%，clip 从 4 次增至约 353 次（U14d 每个发光窗在倒影深度带间的已登记裁剪传输）。去掉这些裁剪的试验变体只节省约 1.9 ms（共 +6.5 ms），其余分散在 U14 新增的天空、水面、天气等各阶段，没有单一热点。
- 已尝试的优化：倒影每个深度带只 blit 能到达的缓存行（严格同版本 42/42 像素一致），3 次重复测得 p50 变化在 ±5% 内——Skia 已按裁剪区限制光栅化，无实际收益，**已回退**，不保留无效复杂度。
- 按 U14 计划，"确认的 >10% 回归在无明确评审批准时阻止验收"。此项需要你决定：(a) 作为 U14 电影化的已知代价批准（导出无回归，移动视口 p50 +6%）；或 (b) 另开一个性能 PR 处理倒影/天气在密集文字滚动场景的成本。代理不自行批准。

### 2.4 内存
单个性能进程峰值 RSS 约 8 GB（原生画布未及时释放）；同一进程连续跑多轮会被 OOM 杀死。重复工具已改为每轮独立进程。CI 的单次运行不受影响，但这是测量工具本身的问题，记录在此。

## 3. 工程检查（本地）

| 检查 | 结果 |
| --- | --- |
| typecheck | 通过 |
| vitest | 404/406；2 个失败为 `m4` 竖屏文字宽度断言，在未改动的 main `d5f99ff` 上同样复现（本容器字体环境），main CI 通过，非回归 |
| node 回归测试（SW、U13a 参照、U14c 结构、U14f 文字分离、U13b 评审） | 106/106 |
| build + gzip 预算 | 124,928 B ≤ 153,600 B |
| Playwright E2E（含生产构建、录制器状态机、分享/接收、海报） | 139/139（本地预装 Chromium 1243） |
| 42 场景原生 golden（0.4.12→0.4.13 + U14 入口累计） | 0 失败 |
| U13b 隔离试验 | 未在本地运行，由 PR CI 执行 |

## 4. 仍然开放（代理无法关闭）

- 三名独立评审者的盲评（U13b 素材对比）与 U14 整体美术评审：请查看上面的彩色/灰度证据图及 CI 产物中的全部 42 场景对照，按构图、纵深、材质、光照、情绪、主题识别、文字可读性分别评判。
- 真实桌面与中端手机：亮度/日光可读性、冷启动、真实录制器视频、自动播放/循环/跳转。托管视口不是手机。
- 竖屏下四座对齐的显示塔仍主导画面——这是 U13 显示建筑的结构限制，调色无法解决，也不应通过缩小字形规避。
- 2.3 节的累计性能成本需要明确批准或单独处理。

## 5. 复现

```
node scripts/u13a-golden.mjs --baseline d5f99ff --no-perf      # 42 场景 + 文字分离 + 累计语义
node scripts/u14-canvas-ops.mjs --baseline d5f99ff             # 相邻确定性工作量（应全部 IDENTICAL）
node scripts/u14-canvas-ops.mjs --baseline 27697659efb6ff801cabe95aad83499fc41bdbf6   # 相对 U13a 的累计工作量
node scripts/u14-perf-repeat.mjs --baseline HEAD --repeats 5   # A/A 噪声底 + 冻结参照累计
node scripts/u14-perf-repeat.mjs --baseline d5f99ff --repeats 5
```
输出位于 `test-results/`（已忽略，不提交）。
