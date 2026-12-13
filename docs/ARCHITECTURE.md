# 当前架构与代码入口

早期的 [M0–M1 架构说明](archive/ARCHITECTURE-M0.md) 和下一阶段的 [U22–U29 方案](ROADMAP.md) 分别记录历史和计划。

## 从写信到收信

1. [应用入口](../src/main.ts) 连接[写信首页](../src/app/composer.ts)、经典编辑器和播放页。[书信草稿](../src/app/composition.ts)保存作者选择和编辑位置。[编辑器状态](../src/app/editorState.ts) 负责草稿和表单值与 [ShowConfig](../src/engine/config/showConfig.ts) 的转换。
2. [分享编解码器](../src/sharing/codec/codec.ts) 把演出配置编码到 URL 片段。[收信页](../src/app/playView.ts) 解码拆信和直接播放链接，处理静态阅读、首轮揭晓、跳过、回信和低动态偏好。兼容格式见[分享说明](SHARING.md)。
3. [播放器](../src/app/player.ts) 驱动[引擎](../src/engine/engine.ts)，负责帧循环、尺寸和可见性。[声音](../src/app/sound.ts) 跟随演出时钟，默认静音。

## 从时间到画面

[版本化书信与导演](LETTER.md)将段落、重点和情绪编排为五轨演出，并生成引擎使用的 ShowConfig。旧配置直接加载。

- 引擎加载配置后生成城市、准备字形和映射。区分[正文时间表](../src/engine/animation/schedule.ts)和[包含开场、收尾的演出时间](../src/engine/animation/presentation.ts)。跳转和导出需要明确使用哪一条时间轴，参见[导出说明](EXPORT.md)。
- [渲染入口](../src/engine/renderer/renderer.ts) 支持 WebGL2 与 Canvas 2D。主题、运行环境和性能会影响选择，见 [GPU 支持检测](../src/engine/renderer/gl/glSupport.ts)与[渲染说明](RENDERING.md)。
- 调试时可用 `?renderer=2d` 和 `?renderer=webgl` 对照同一时刻，检查舞台的 `data-renderer` 确认实际后端。用 `?bench` 记录真实设备数据，区分软件光栅化和硬件结果。
