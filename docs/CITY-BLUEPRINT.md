# U27a · 城市蓝图

[午夜鎏金第一版](../src/engine/city/midnightGoldBlueprint.ts)提供三套构图，供 U27b 评审，也可作为 U26e 的空间参考。播放器、分享格式、旧信回放和导出仍沿用原有生成器。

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
- 宽高比达到 1.24 选横屏，不超过 1/1.24 选竖屏，中间选方形。4:5 暂用竖屏，需单独评审字形比例。画幅决定楼群与地平线，改变分辨率不会重新选楼。

## 离线检查

在仓库根目录安装依赖后运行以下命令。预览脚本使用独立 Canvas 2D 渲染器，按 16:9、1:1、9:16、4:5 顺序输出到 `test-results/u27a.png`。内置心形用于对比窗格和构图。

```sh
npx vitest run tests/unit/u27a-city-blueprint.test.ts
npx esbuild scripts/render-u27a.ts --bundle --platform=node --format=esm --external:@napi-rs/canvas --outfile=test-results/u27a.mjs
node test-results/u27a.mjs
```

## U27b 接入时

播放器与时长预估需要选用相同的城市。将返回的 city 和 theme 配套传给各渲染路径，仅传主题 ID 会丢失构图地平线和气氛覆盖。切换构图或修订时要同步更新场景缓存。镜头先用 limitCityCamera 限制运动范围，再按当前文字安全区收紧。保留旧构图入口，另外验证 WebGL2、导出一致性和真机表现。
