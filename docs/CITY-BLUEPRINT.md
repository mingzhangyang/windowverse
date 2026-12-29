# U27 · 城市蓝图与分画幅构图

在写信页选择「城市 → 午夜鎏金 → 城市、灯光与文字 → 布局 → 鎏金水岸」。经典编辑器的入口在「场景 → 更多设置 → 城市布局」。切回「天际线」可恢复原布局。鎏金水岸固定建筑数量，切换主题会回到天际线。2026-12-28 起，新信默认使用鎏金水岸，换主题会换成对应的城市，见[六城联动](U30b.md)。

## 午夜鎏金 · 鎏金水岸

[午夜鎏金第一版](../src/engine/city/midnightGoldBlueprint.ts)用一座尖顶地标引出阶梯塔冠的文字主楼，在月亮下方保留低矮水岸。每个画幅按从左到右的顺序读字。

| 画幅 | 地平线距顶 | 文字楼数 | 构图 |
| --- | ---: | ---: | --- |
| 16:9 | 75.5% | 4 | 左岸楼群逐级升高，中央连排立面可放下默认字号的「我想你了」 |
| 1:1 | 77.5% | 3 | 中央主楼由两侧低楼衬托，东岸留出间隔 |
| 9:16 | 80.5% | 2 | 西侧低楼起读，右侧高楼收尾，保留塔尖和前景 |
| 4:5 | 79% | 2 | 加宽两岸，增加低楼，保持和竖屏相同的阅读顺序 |

分享沿用现有布局字符串字段，保存 `midnight-gold-v1`。三维舞台把它画成[蓝调住宅](WATERFRONT.md)，Canvas 2D 和 WebGL2 回退仍按这份蓝图。回信继承这个选项。后续如需改动已发布的几何，应保留该标识对应的数据，为新构图分配新标识。

## 雪夜来信 · 雪岸夜车

写信页选择「城市 → 雪夜来信 → 城市、灯光与文字 → 布局 → 雪岸夜车」。经典编辑器选择同名主题和布局。分享、草稿和回信沿用 `winter-letter-v1`，切换到其他主题会恢复天际线。

[雪夜来信蓝图](../src/engine/city/winterLetterBlueprint.ts)把文字放在中央的宽坡顶住宅上，右侧车站和两岸小屋用尖顶。近岸的[三节列车](../src/engine/renderer/winterTrain.ts)沿水平方向驶过。两个渲染器共用列车几何和装饰时钟，减少动态效果时停在开场位置。

![雪岸夜车四种画幅的心形窗灯与近岸列车](assets/u27c-winter.jpg)

从左至右为 16:9、1:1、9:16、4:5。横屏四栋住宅由西向东升高再回落，方形保留中央三栋。竖屏两栋住宅从左往右读，海报加宽两岸并降低主楼。评审时关闭天气、隐藏文字并去色，检查能否凭雪顶轮廓和列车认出这座城市。独立美术评审与真机性能仍待记录。

## 月下之城 · 月落长阶

写信页选择「城市 → 月下之城 → 城市、灯光与文字 → 布局 → 月落长阶」。经典编辑器在「场景 → 更多设置 → 城市布局」选择同名布局。分享、草稿和回信保存 `moonlit-city-v1`。原有天际线仍是默认布局。

[月落长阶蓝图](../src/engine/city/moonlitCityBlueprint.ts)以西侧尖塔为最高点，向东逐级降低屋顶，用楼群轮廓表现坡势。沿岸基线保持水平。文字楼之间的高度差是 28 个世界单位的整数倍，窗灯能跨楼对齐。右侧留出月盘和光晕的空间。月盘位置和半径按画幅单独设定，烟花避让沿用同一组参数。水面银光在两种渲染器中保持在月亮下方，Canvas 2D 用短光带表现波峰，WebGL2 复用水面着色器的波纹。

![月落长阶四画幅的汉字窗灯、月亮和水面反光](assets/u27c-moon.jpg)

| 画幅 | 地平线距顶 | 文字楼数 | 预览文字 | 月心位置（距左、距顶） |
| --- | ---: | ---: | --- | --- |
| 16:9 | 76% | 4 | 我想你了 | 74.2%、25.5% |
| 1:1 | 77% | 3 | 我想你 | 76.8%、22.5% |
| 9:16 | 79.5% | 2 | 想你 | 71.7%、23.2% |
| 4:5 | 78% | 2 | 想你 | 72.6%、23.4% |

预览按各画幅分别选取样本。实际播放保留原文，整句放不下时沿用已有的分段逻辑。独立美术评审和真机性能仍待记录。

## 海港灯火 · 归航灯塔

写信页选择「城市 → 海港灯火 → 城市、灯光与文字 → 布局 → 归航灯塔」。经典编辑器在「场景 → 更多设置 → 城市布局」选择同名布局。原有天际线仍是默认布局。分享、草稿和回信使用 `harbor-lights-v1`。

[归航灯塔蓝图](../src/engine/city/harborLightsBlueprint.ts)在右岸防波堤上留出一座红白灯塔。灯塔左边是港口入口，锯齿顶仓库沿岸排列。中央码头大楼承载文字，灯塔和低仓库只亮环境窗灯。新布局将水面反射强度从 0.60 调至 0.36，让正文比倒影更亮。

![归航灯塔四画幅的码头窗灯、港口入口与灯塔](assets/u27c-harbor.jpg)

| 画幅 | 地平线距顶 | 预览文字 | 构图 |
| --- | ---: | --- | --- |
| 16:9 | 66% | 我想你了 | 四栋码头大楼，两侧各有低仓库，灯塔右边保留引航站 |
| 1:1 | 68% | 我想你 | 三栋码头大楼，中间略高，东侧留出宽阔入口 |
| 9:16 | 72% | 想你 | 两栋码头大楼，压窄塔基并抬高灯室 |
| 4:5 | 70% | 想你 | 加宽入口，西侧增加低仓库 |

两种渲染器按同一个[八秒周期](../src/engine/renderer/harborBeam.ts)计算光束方向。第 2 秒向右，第 6 秒向左，预览采用第 6 秒。灯室和光束保持在文字楼屋顶上方。去色、隐藏文字并关闭天气后，可检查灯塔和锯齿屋顶是否仍清晰可辨。独立美术评审与真机性能仍待记录。

## 未来霓虹 · 霓虹天轨

写信页选择「城市 → 未来霓虹 → 城市、灯光与文字 → 布局 → 霓虹天轨」。经典编辑器在「场景 → 更多设置 → 城市布局」选择同名选项。默认布局仍是天际线。分享、草稿和回信保存 `neon-future-v1`。

[霓虹天轨蓝图](../src/engine/city/neonFutureBlueprint.ts)以两侧错层高塔夹持中央较低的文字广场，斜刃楼顶与错层塔冠向中轴对望。早期的高架轨道、三节空中列车与塔顶换乘站厅已在 U26h 移除，两座地标塔仅保留原有错层塔冠。三维画面默认使用[雨夜广场](NEON.md)的材质，沿用同一份蓝图。

![霓虹天轨四画幅的两侧高塔、斜刃塔冠与青色窗灯](assets/u27c-neon.jpg)

从左至右依次为 16:9、1:1、9:16 和 4:5。横屏四栋文字楼，方形三栋，竖屏和海报各两栋。图中使用主题青色和 24 点阵，取第 8 秒。去色检查会关闭天气并隐藏文字，供独立评审对照。真机性能和独立美术评审仍待记录。

## 极简黑夜 · 静夜留白

写信页选择「城市 → 极简黑夜 → 城市、灯光与文字 → 布局 → 静夜留白」。经典编辑器在「场景 → 更多设置 → 城市布局」选择同名选项。分享、草稿和回信沿用 `minimal-noir-v1`。默认天际线保持原样。

[静夜留白蓝图](../src/engine/city/minimalNoirBlueprint.ts)在左侧放一座无窗高塔，岸边只留低台。中央的等高楼面在横屏、方形、竖屏和海报中分别容纳四、三、二、二个字。镜头固定，楼间的细缝透出灰色天光。Canvas 2D 和 WebGL2 都省去自动生成的远景楼群与岸灯，水面保留较淡的文字倒影。三维画面默认使用[暗湖孤窗](NOIR.md)的材质，沿用同一份蓝图。

![静夜留白四画幅的无窗高塔、中央窗灯与水面倒影](assets/u27c-noir.jpg)

## U27d · 文字适配

在任一编辑器选用蓝图布局时，新作品会保存 `city.textFit: "1"`。已有分享和草稿按保存的参数复现构图。经典编辑器和写信页都可切回「天际线」。

[构图选择](../src/engine/city/textComposition.ts)先按画幅选用已有蓝图，再一次性评估全信，选定同一组楼高、楼距和窗格供整场播放、跳转和导出使用。候选只改文字楼，每侧最多拓宽 10 个世界单位，楼高最多改 28 个单位，窗格最多缩小 8%，窗格中心间距保持不变。地标、地平线和画幅的镜头边界沿用原蓝图。

选型优先保留整字和整段，随后比较横向滚动全程经过楼缝的额外距离、密集字的光晕风险、画面重心和可见边距。竖向滚动检查最宽文字楼上从第一行到最后一行的路径。评分使用字模和快照尺寸、比例拉丁字母的名义宽度及光晕估计，实际字形和烟花位置仍由播放引擎绘制。过长内容继续用现有的逐字或烟花路径。

回归样本包含密集汉字、英文、符号、混合长句和烟花，覆盖六套蓝图的四种画幅、四向滚动、旧分享和导出。可运行 `npx vitest run tests/unit/u27d-text-composition.test.ts`。真实设备的窗格可读性、去色轮廓评审和 [U27 累计性能](ROADMAP.md#累计性能验收)仍是验收项。

## 从蓝图生成城市

```ts
const { city, theme, composition, revision } = cityFromBlueprint(MIDNIGHT_GOLD_V1, {
  seed: 20261129, aspect: 16 / 9, matrixSize: 24,
});
```

- [CityBlueprint](../src/engine/city/cityBlueprint.ts) 的 version 表示数据结构版本，revision 表示该主题的构图修订号。需要保留旧构图时，新增修订并保留旧数据。蓝图不包含运行时窗格或渲染资源。
- 水岸为地面原点。x 从左向右，楼高从地面向上，setback 是正立面到水岸的距离，footprintDepth 是向内陆延伸的长度。两者与楼宽、楼高同单位。现有 Building.depth 是视差系数，不能直接用作三维进深。
- 天际线从左向右排列。district 标记街区，landmark 标记地标，display 的整个正立面参与文字映射。第一版所有文字楼高度差都是 28 的整数倍，五档字模下都能跨楼对齐。剩余不足一行的高度留在墙脚。
- [适配器](../src/engine/city/cityFromBlueprint.ts)为每栋楼按主题、修订号、楼宇 ID 和种子生成独立窗灯。相邻楼的窗格数量不影响本楼。重叠、越界、重复 ID、窗格不足和跨楼行错位会报错。长句仍由现有排版处理。
- 宽高比达到 1.24 选横屏，不超过 1/1.24 选竖屏，中间选方形。竖屏宽高比达到 0.75 时优先使用海报变体。画幅决定楼群与地平线，改变分辨率不会重新选楼。

## 离线检查

在仓库根目录安装依赖后运行以下命令。预览脚本使用独立 Canvas 2D 渲染器，按 16:9、1:1、9:16、4:5 顺序输出到 `test-results/u27a.png`。内置心形用于对比窗格和构图。

```sh
npx vitest run tests/unit/u27a-city-blueprint.test.ts tests/unit/u27b-midnight-gold.test.ts
npx playwright test tests/e2e/u27b-midnight-gold.spec.ts
npx esbuild scripts/render-u27a.ts --bundle --platform=node --format=esm --external:@napi-rs/canvas --outfile=test-results/u27a.mjs
node test-results/u27a.mjs
# 雪岸夜车四画幅输出至 test-results/u27c.png
node test-results/u27a.mjs --winter
# 去色、关闭天气、隐藏文字，分别对照两座城市
node test-results/u27a.mjs --winter --silhouette
node test-results/u27a.mjs --silhouette
npx vitest run tests/unit/u27c-winter-letter.test.ts
# 月落长阶，24 点阵使用本机字体，去色图关闭天气与文字
node test-results/u27a.mjs --moon --words
node test-results/u27a.mjs --moon --silhouette
npx vitest run tests/unit/u27c-moonlit-city.test.ts
# 归航灯塔，输出至 test-results/u27c-harbor-words.png 和 u27c-harbor-silhouette.png
node test-results/u27a.mjs --harbor --words
node test-results/u27a.mjs --harbor --silhouette
npx vitest run tests/unit/u27c-harbor-lights.test.ts
node test-results/u27a.mjs --neon --words
node test-results/u27a.mjs --neon --silhouette
npx vitest run tests/unit/u27c-neon-future.test.ts
node test-results/u27a.mjs --noir --words
node test-results/u27a.mjs --noir --silhouette
npx vitest run tests/unit/u27c-minimal-noir.test.ts
npx playwright test tests/e2e/u27c-city-family.spec.ts
```

## 播放与导出

[cityForShow](../src/engine/animation/schedule.ts)为导演、预估时长和引擎提供同一套生成规则。引擎先用 limitCityCamera 限制运动范围，渲染器再按文字安全区收紧。Canvas 2D 的背景和建筑缓存键含构图与修订号。WebGL2 保留蓝图中的楼高与塔冠，跳过旧布局的随机楼顶裁切。两条路径共用地平线、窗格与烟花避让范围。

单元测试覆盖四画幅的时长、屋顶范围、回信和镜头限制，并在 4:5 下对照 Canvas 2D 舞台和独立导出的像素。浏览器测试检查两个编辑器、草稿与分享链接。硬件性能和独立美术评审仍需单独记录。
