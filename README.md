# 天际来信 · SkyLetter

**有些话，值得点亮一座城。**

把一句话写进城市的夜空：输入中文、英文、数字或符号，整座城市的窗户会成为像素，一栋栋楼为你亮起一场灯光秀——逐字点亮、整句铺满天际线、或者让文字像星河一样滚过楼群。调好主题、天气与镜头，一键生成可分享的播放页、海报、图片与录像，把这封信寄给想给的人。

在首页写一句话，点「点亮这座城」→「寄出」。也可以添加段落、标记重点、选择城市和六种情绪，再从寄出面板预览收件人拆信的全过程。

## 功能

- **五种播放模式**：逐字 / 逐词 / 整句 / 逐句 / 滚动（四方向、循环、变速），入场 10 种 · 停留 8 种 · 退场 8 种效果自由组合，另有 8 个命名预设（浪漫来信、城市苏醒、未来脉冲、午夜告白……）。
- **八套完整主题**：午夜鎏金 · 未来霓虹 · 月下之城 · 雪夜来信 · 海港灯火 · 极简黑夜 · 夜色油画 · 星月夜——每套是完整的天空、建筑材质、天气、镜头与配色，不是换个滤镜。
- **真实的城市**：种子生成的建筑群（材质、屋顶、天线航空障碍灯）、八层视差、月亮与星空、雨雪雾天气、水面倒影与楼面同帧同步；镜头推拉平移永不裁切正在显示的文字。
- **确定性引擎**：同一配置在任何时刻的画面可精确复现（seek 到哪一帧就是哪一帧）；网站自带字体（思源黑体 Noto Sans SC，SIL OFL 1.1，按需分片加载），收发双方画的是同一套字形，分享链接因此很短；自带字体没有的字（如 emoji）才在链接里附字形快照。
- **编辑器**：文字 / 主题 / 动画 / 城市 / 画面全可视化调节，实时预览；新信自动保存为独立草稿，寄出时生成链接。经典编辑器（`?classic`）保留五种播放模式和地址栏实时同步。移动端底部抽屉 + 竖屏（9:16 / 4:5）构图专门适配。
- **分享与导出**：拆信链接（静音开启、有声开启或直接阅读）、直接播放链接、二维码（本地生成，零外部服务）、海报（1080×1350 / 1080×1080）、当前帧图片（PNG/JPG，×1/×2，离屏精确重绘）、演出录像（WebM，写入时长元数据；Safari 为 MP4）。把新链接粘贴进已打开的标签页也会直接载入。
- **中英双语界面**：跟随浏览器语言自动选择（中文浏览器显示中文，其他显示英文），右上角可手动切换并记住选择；英文用户的经典示例是 “Miss you ♡”；收件人打开播放页时按**自己**浏览器的语言显示，海报文案跟随发件人的界面语言。
- **无障碍与移动端**：所有控件有可读名称，键盘可完成全部操作（含底部抽屉与分享面板焦点管理），尊重系统「减少动态效果」；手机上每个可见控件 ≥44px。
- **PWA**：可安装到主屏幕独立运行；离线壳缓存（导航 network-first，永不卡旧版）。
- **隐私**：零后端、零账号、无 Cookie。应用本身从不上传演出内容：它只存在于链接的 `#` 片段里，浏览器不会把片段发给服务器。线上站点加载了 Cloudflare Web Analytics 的匿名统计脚本（唯一的第三方脚本）。它在页面内运行，技术上读得到页面地址；我们信任它的上报行为，并在每次部署后用 `scripts/check-analytics-privacy.mjs` 抽查完整上报内容中不含信件内容（目前实测只上报不带 `#` 的地址）。

## 本地开发

```bash
npm install
npm run dev        # 开发服务器
npm test           # 单元测试（含引擎确定性、分享编解码、天气不遮字等断言）
npm run build      # 类型检查 + 生产构建（dist/）
npx playwright test  # 端到端测试（自动启动开发服务器；首次需 npx playwright install chromium）
                     # dist-release.spec.mjs 针对真实构建运行，需先 npm run build，否则自动跳过
npm run preview    # 预览生产构建
node scripts/bench.mjs   # 性能基准说明（引擎数字在 tests/unit/bench.test.ts）
```

技术栈：TypeScript + Vite + WebGL2（Canvas 2D 回退），无 UI 框架，无运行时依赖。

## 部署（Cloudflare Pages）

仓库 git 连接 Pages 即可：构建命令 `npm run build`，输出目录 `dist`，构建默认把分享预览图和 canonical 指向 `https://skyletter.orangely.xyz`（换域名时设 `SITE_URL`）。完整清单（自定义域名、图标/OG 资产、安全头、CI、部署后核对、SW 更新与回滚）见 [docs/DEPLOY.md](docs/DEPLOY.md)；发布前逐项核对 [docs/RELEASE.md](docs/RELEASE.md)。

## 文档

[文档导航](docs/README.md) · [当前架构](docs/ARCHITECTURE.md)

- [docs/SHOW-CONFIG.md](docs/SHOW-CONFIG.md) — 演出配置格式（链接里的一切）
- [docs/ANIMATION.md](docs/ANIMATION.md) — 播放模式与动画语义
- [docs/THEMES.md](docs/THEMES.md) — 八套主题的设计表
- [docs/RENDERING.md](docs/RENDERING.md) — 分层渲染、天空/天气/倒影/镜头
- [docs/EDITOR.md](docs/EDITOR.md) — 编辑器结构、草稿与 URL 同步规则
- [docs/SHARING.md](docs/SHARING.md) — 分享链接、播放页、二维码与海报
- [docs/EXPORT.md](docs/EXPORT.md) — 帧图与录像导出、浏览器支持矩阵
- [docs/DEPLOY.md](docs/DEPLOY.md) — Pages 部署清单
- [docs/RELEASE.md](docs/RELEASE.md) — 发布检查清单（CI 自动覆盖 / 需真机或线上确认）
- [U22–U29 路线图](docs/ROADMAP.md) — 书信、城市蓝图与发布验收
- [U30–U38 视觉升级路线图](docs/VISUAL-ROADMAP.md) — 从首次写信到鎏金水岸重制、电影镜头与五城扩展
- [历史归档](docs/archive/README.md) — 早期架构、历次计划、PR 记录与验收证据

## 经典编辑器示例

「我想你了♡」· 午夜鎏金 · 逐字点亮，最后镜头缓缓拉远。
