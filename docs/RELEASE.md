# 发布检查清单（Release）

天际来信 · SkyLetter 是纯静态站点，部署在 Cloudflare Pages（设置见 [DEPLOY.md](DEPLOY.md)）。本清单分三部分：

1. **CI 已自动覆盖** —— 每个 PR 都检查文档链接。仅涉及根目录 `README.md` 和 `docs/` 下 Markdown 的变更跳过应用测试，其余变更走完整流程。
2. **只能在真机 / 线上确认** —— 容器与无头浏览器无法替代，发布前或上线当天由人逐项勾选。
3. **发布操作步骤**。

## 1. CI 已自动覆盖（`.github/workflows/ci.yml`）

| 范围 | 怎么验证的 |
| --- | --- |
| 类型检查、单元测试 | `npm run build` 先执行 TypeScript 检查，`npm test` 运行单元和回归测试 |
| U26 实验的类型检查 | 用各自的 `tsconfig.json` 检查 `experiments/u26-cinematic-city`、`experiments/u26d-city-3d` 和 `experiments/u26c-bench`，先安装 U26d 锁定的 three.js |
| 生产构建与产物清单 | `npm run build`；检查 `dist/` 里 index / sw / sw-build / `_headers` / manifest / 全部图标 / `og-image.jpg` |
| 包体预算 | 首屏 HTML + JS + CSS gzip ≤150 KiB，单个懒加载块 ≤32 KiB |
| 社交预览图 | `og-image.jpg` ≤200 KiB（当前 76 KB）且被 `og:image` 引用；构建默认以正式域名生成绝对地址与 canonical，非法的 `SITE_URL` 让构建失败，均有单测 |
| 编辑器、主题、播放模式、画幅、草稿与 URL 同步 | Playwright 分 3 片并行，`Playwright e2e` 汇总结果与 U2、U4、U5 截图 |
| 粘贴新链接到已打开的标签页（hashchange）、前进/后退 | `release-regressions.spec.ts`（编辑后 0 / 450 / 800 ms 三种时机） |
| 手机 390×844：所有可见控件 ≥44×44 px，竖屏画幅不被底部抽屉遮挡 | `release-regressions.spec.ts` |
| 可访问性：控件名称、地标、h1、`aria-pressed`、键盘可操作的抽屉把手与坏链接提示 | `release-regressions.spec.ts`；发布前另用 axe-core 扫过五个视图，零违规 |
| 控制台零错误 / 零警告（编辑器、分享面板、播放页） | `release-regressions.spec.ts` |
| 分享链接、二维码、海报、帧图、录制（含 WebM 时长元数据）、坏链接友好报错 | `smoke.spec.ts`、`m6-regressions.spec.ts`、`release-regressions.spec.ts` |
| iPhone / iPad 存图和录像走分享面板（模拟）：取消、再点一次、退回下载 | `save-to-photos.spec.ts`、`save-image.test.ts` |
| 真实构建 + `_headers`：安全头与缓存头、CSP 零违规（本地服务，无 Cloudflare 边缘注入）、canonical 与绝对 `og:image`、SW 注册后**断网**重开编辑器与播放页 | `dist-release.spec.mjs` |
| SW 在 `/index.html` → `/` 重定向的主机上首次离线启动 | `sw-offline.spec.mjs` |

完整 PR 检查继续生成 U3 评审图、U13a 黄金帧和性能对照。U13b 图像实验已退役。纯文档流程也适用于 main 推送。发布时请确认最近一次影响应用的提交已完成全量检查。

## 2. 只能在真机 / 线上确认

这些项依赖真实 GPU、真实编码器、真实 CDN 或第三方爬虫，CI 无法证明。每项写下设备 / 浏览器版本和结果。

### 2.1 真机渲染与帧率

容器内的无头 Chromium 用软件光栅：1280×800 / 390×844 稳定 60 fps、零长任务，1920×1080 大雨约 53 fps。真机 GPU 的结果需要人确认。

- [ ] 中端 Android（Chrome）：默认演出、「海港灯火」+ 大雨，开 DevTools 远程调试看 Performance，帧率 ≥30 fps（§14 移动端目标），画质自动降档后不再掉帧。
- [ ] iPhone（Safari，近两个大版本）：同上；竖屏 9:16 画幅完整显示在底部抽屉上方；旋转屏幕后舞台重新排版。
- [ ] 桌面 Chrome / Safari / Firefox：1080p 及 4K 外接屏全屏 60 fps；`F` 全屏、`H` 沉浸模式、空闲隐藏光标。
- [ ] 开启系统「减少动态效果」：编辑器自动降低动态，直接播放链接停在大播放按钮后，拆信链接可直接静态阅读。
- [ ] 真机触控：抽屉把手、滑块、复选框好点中，无误触；横竖屏切换不出现横向滚动。

### 2.2 录制成片

容器内已验证：Chromium 录 15 秒演出得到 450 帧 VP9 WebM，ffprobe 时长 15.05 s，可完整解码。

- [ ] Chrome 桌面：录完的 `.webm` 用 VLC / 系统播放器 / Chrome 打开，显示总时长、可拖动；画面与舞台一致、无黑帧。
- [ ] Firefox 桌面：同上。
- [ ] 分别导出有声和无声版本，核对音轨、点灯同步和回退提示。反复暂停、跳转、重播和切后台后，听检残音、重复配乐和爆音。
- [ ] Safari 16+（macOS 与 iOS）：得到 `.mp4`（macOS 新版可能是 `.webm`），能正常播放。
- [ ] 老版 Safari（无 MediaRecorder）：「录制演出」按钮禁用并显示说明，帧图 / 海报照常可用。
- [ ] 上传到常用渠道（微信、微博、X 等）一次，确认能被接收且有时长。

#### iPhone / iPad 存到「照片」

e2e 只用模拟的分享面板验证了代码路径，面板本身需要真机确认。

- [ ] 寄出面板「保存海报」（4:5、1:1）和「导出当前帧」（PNG、JPG，×1、×2）：弹出系统分享面板，点「存储图像」后图片在「照片」里，画面完整。
- [ ] 收信页看完一封信后「保存海报」：同上。
- [ ] 取消面板：没有「已保存」提示，「文件」里没有新图片。
- [ ] 出现「请再点一次」时：再点一次即弹出面板。「导出当前帧」存下的是第一次点击时的那一帧。
- [ ] 「录制演出」录完后出现「保存录像」：点它弹出面板，点「存储视频」后录像在「照片」里能播放，时长与画面完整。有声、无声各一次；取消后可以再点一次保存。
- [ ] 录一场一分钟以上的演出，确认页面不因内存重新加载，且能存进「照片」。
- [ ] iPad（默认的桌面版网站模式）重复一次海报保存。

### 2.3 线上 Service Worker 与离线

- [ ] 首次访问后 DevTools → Application → Service Workers 显示 `sw.js` activated；刷新后 `/assets/*` 来自 ServiceWorker。
- [ ] 关闭标签页 → 断网 → 重新打开站点：编辑器与一条播放链接都能离线打开。
- [ ] 再发布一个新版本：旧标签页不被强制刷新；关闭所有旧标签页后再打开得到新版本（无 `skipWaiting`，见 [DEPLOY.md](DEPLOY.md)）。
- [ ] 浏览器标签页、书签显示「窗户拼成的心」favicon（Chrome / Safari / Firefox 各看一次）；iOS「添加到主屏幕」用的是 180×180 满版图标，四角没有黑边。
- [ ] 手机「添加到主屏幕」：图标正确（maskable 不被裁切），以独立窗口打开，无地址栏；断网后从主屏幕打开可用。

### 2.4 线上响应头与社交预览

- [ ] `curl -sI https://skyletter.orangely.xyz/`：`cache-control: no-cache`、`content-security-policy`、`x-content-type-options: nosniff`、`x-frame-options: DENY`。
- [ ] `curl -sI https://skyletter.orangely.xyz/assets/<任一文件>`：`cache-control: public, max-age=31536000, immutable`。
- [ ] 页面源代码里 `og:image` 是 `https://skyletter.orangely.xyz/og-image.jpg`，并有 `<link rel="canonical" href="https://skyletter.orangely.xyz/">`。
- [ ] 控制台 CSP 报错只允许一类：Bot Fight Mode 注入的 `/cdn-cgi/challenge-platform` 内联脚本被拦截（预期，见 [DEPLOY.md](DEPLOY.md#cloudflare-区域设置orangelyxyz)）；`static.cloudflareinsights.com` 的统计脚本能加载，Web Analytics 面板有访问数据。不要为消除该报错放宽 `script-src`。
- [ ] 部署后对正式域名运行 `node scripts/check-analytics-privacy.mjs`，以退出码 0 结束并输出 `RESULT: PASS`：统计脚本在线上 CSP 下能加载，写信页（写信、点亮、寄出）、经典编辑器、粘贴分享链接、拆信等待页和直接播放页五个场景各有上报，且所有上报都不含信件内容。`--bypass-csp` 是诊断模式，不算验收。
- [ ] `curl -sI https://skyletter-7pq.pages.dev/` 返回 `301` 跳到 `https://skyletter.orangely.xyz/`（若暂未配置跳转，至少应带 `x-robots-tag: noindex`）；`curl -sI https://skyletter.orangely.xyz/` 不带 `x-robots-tag`；`/robots.txt` 与 `/sitemap.xml` 返回文本而不是首页 HTML。
- [ ] `curl -sI https://skyletter.orangely.xyz/sw.js` 应为 `cache-control: no-cache`；若是 `max-age=14400`，把区域的浏览器缓存 TTL 改为遵循现有标头。
- [ ] 用各平台的分享调试工具（Facebook Sharing Debugger、X Card Validator）及微信内发送链接，预览图与标题正确。

### 2.5 跨设备分享

- [ ] 在 A 设备生成播放链接，B 设备（不同系统、未装相同字体）打开：字形与 A 一致（字形快照生效）。
- [ ] 长文本（接近 500 字）：分享面板提示「链接过长，已省略字形快照」，二维码不可用时有说明。
- [ ] 扫描海报上的二维码能打开拆信等待页。
- [ ] 复查署名与匿名信件。暂停后跳过序章，多次切后台、拖到结尾再拖回，确认进度保留且没有提前落款。播完检查重播、海报二维码和回信入口，循环播放不重复序章。
- [ ] 保留一份本地草稿，分别从落款和直接阅读进入回信。检查背景是来信的城市，正文和署名为空。输入后立即返回、前进、刷新和撤销，再切换到编辑同款。确认原信、本地草稿、回信与同款副本互不覆盖。
- [ ] 重新分享回信并在另一台设备打开。核对城市和亮窗，解码确认标题、正文、署名、字形快照只来自新信。检查标签页草稿地址未进入分享链接。
- [ ] 在手机和桌面用键盘与读屏操作拆信。确认标题、焦点和画布名称不提前透露正文，静音开启和直接阅读没有声音，有声开启后可静音。

## 3. 发布步骤

1. 确认 main 上最新提交 CI 全绿。
2. Pages 构建环境变量设置 `NODE_VERSION=22`（只需一次；`SITE_URL` 默认即正式域名，无需设置）。
3. 合并到 main → Pages 自动构建并部署。
4. 部署完成后按第 2 节逐项核对，记录设备与结果。
5. 出问题：Pages → Deployments → 上一个成功部署 → Rollback（见 [DEPLOY.md](DEPLOY.md#回滚)）。
