# 鎏金水岸 · 蓝调住宅预览

![我想你了，第 17 秒，1920 × 1080](assets/waterfront-17s.jpg)

## 查看效果

在项目根目录执行 `npm ci` 和 `npm run dev`。在开发服务器地址后加上以下路径。

- `/?waterfront=1` 启用新信的蓝图入口。选择鎏金水岸，使用 16:9 和自动镜头，输入「我想你了」。
- `/?waterfront=1&renderer=world#p=n.i6SA0oMYBAMBDOaIkeaDs-S9oOS6hgGgHwADUxcCABBtaWRuaWdodC1nb2xkLXYxAwKIJ6AfoB8BAg` 直接播放图中的测试信。种子 20261129，导演 3，晴天，镜头 2。第 17 秒四字同屏。去掉 `waterfront=1&` 可查看同一封信的老版。
- `renderer=world` 用于画面对照，会强制三维路径并关闭自适应降档。日常使用请去掉这个参数。在 WebGL2 不可用或自动降档回退时，保留原有 WebGL2 或 Canvas 2D 场景。

`waterfront=1` 只控制当前页面的预览，分享链接不携带该参数。已保存的天际线草稿需另选鎏金水岸。含天空烟花文字的演出沿用原来的屋顶轮廓，以保留天空排字空间。竖屏使用现有的滑入排程。

## 实现与复查

- `world.ts` 将原窗格行列映射到新住宅正面。四楼共享裙楼高度，字模和灯光图集索引保持一致。`waterfront.ts` 添加楼冠、石材边框、阳台、岸边住宅、树木、码头和渡轮。
- `waterfrontShaders.ts` 在本楼的行列边界内读取相邻窗光，渲染窗洞、山雾和江面光带。渡轮和尾流共用演出时间，低动态下停在初始位置。
- `camera.ts` 和 `track.ts` 对横竖幅分别取景。主楼铺满四字时，镜头围绕楼群中心移动。单字和短句仍跟随文字。
- `npx vitest run tests/unit/waterfront.test.ts` 复查窗格索引、四种字模密度、四种画幅的文字边界、渡轮时钟与其他城市隔离。运行 `npm test` 与 `npm run build` 检查整体回归。

附图由 Chromium 的 SwiftShader 渲染。软件渲染能够复查构图与同帧重现，移动设备上的帧率和持续运行温度仍需真机测量。
