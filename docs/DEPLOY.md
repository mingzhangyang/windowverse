# Deploy（部署到 Cloudflare Pages）

天际来信 · SkyLetter 是纯静态站点：无后端、无数据库、无第三方运行时依赖（运行时只从本站按需加载字体分片）。分享链接是 URL fragment（`#c=...` / `#p=...`），服务器看不到演出内容；按需加载的字体分片请求最多透露粗略的字符范围（详见 docs/SHARING.md）。

## Pages 设置清单

1. **连接仓库**：Cloudflare Dashboard → Pages → Create → Connect to Git，选择 `mingzhangyang/windowverse`。
2. **构建设置**：
   - Framework preset：Vite（或 None 亦可）
   - Build command：`npm run build`
   - Build output directory：`dist`
   - Node 版本：20+（仓库 `wrangler.toml` 已声明 `pages_build_output_dir = "dist"` 与兼容日期）
   - 环境变量（Production）：`SITE_URL=https://skyletter.orangely.xyz`。构建时把 `og:image` / `twitter:image` 改写为绝对地址并补上 `og:url`——微信、Facebook、X 等爬虫要求绝对地址。未设置时保持根相对路径（预览部署可不设）。
3. **自定义域名**：正式地址是 `skyletter.orangely.xyz`。Pages 项目 → Custom domains → 添加 `skyletter.orangely.xyz`；`orangely.xyz` 的 DNS 在 Cloudflare 时会自动建 CNAME，否则在 DNS 服务商处添加 `skyletter` → `<项目名>.pages.dev` 的 CNAME。项目名建议用 `skyletter`（与 `wrangler.toml` 一致）；GitHub 仓库名仍是 `windowverse`，不影响部署。
4. **不需要 `_redirects`**：路由全在 fragment 里（`#c=` 编辑链接 / `#p=` 播放链接），服务器只发一个 `index.html`，没有 SPA 回退问题。

## 二进制资产

以下图片已提交在仓库中（`public/`），构建时原样复制进 `dist/`；CI 会检查它们存在于构建产物里：

| 文件 | 用途 | 重新生成 |
| --- | --- | --- |
| `public/og-image.jpg` | 社交分享预览图（1200×630，JPEG q85，约 76 KB；CI 限制 ≤200 KiB） | `node scripts/render-m5.mjs`（需要 Noto CJK 字体：系统已装即可；否则用 `CJK_SANS_FONT=… CJK_SERIF_FONT=…` 指定字体文件，不然标题会变成豆腐块） |
| `public/favicon.svg` / `public/favicon.ico` | 浏览器标签页图标：只保留「窗户拼成的心」，16/32/48 px 也清晰（`.ico` 给不支持 SVG favicon 的浏览器和默认的 `/favicon.ico` 请求） | `favicon.svg` 手写；`.ico` 由 `node scripts/render-m6.mjs` 生成 |
| `public/apple-touch-icon.png` | iOS 主屏幕图标（180×180，满版不透明，圆角由 iOS 处理） | `node scripts/render-m6.mjs` |
| `public/icon.svg` | 完整图标（夜空 + 亮出心形窗户的高楼），manifest 的矢量图标 | 手写 |
| `public/icon-192.png` | PWA 图标 192 | `node scripts/render-m6.mjs` |
| `public/icon-512.png` | PWA 图标 512 | `node scripts/render-m6.mjs` |
| `public/icon-maskable-512.png` | PWA maskable 图标 | `node scripts/render-m6.mjs` |

自带字形字体不进仓库：构建时 `vite.config.ts` 从 `node_modules/@fontsource/noto-sans-sc` 把思源黑体粗体的 101 个分片（约 2.5 MB，按需加载）和 OFL 授权文本复制到 `dist/fonts/noto-sans-sc-700-<版本>/`。升级该包后运行 `node scripts/gen-bundled-font.mjs` 重新生成字符覆盖表，否则构建会报错提示。

## 持续集成

`.github/workflows/ci.yml` 在每个 PR 与 main 推送上运行：

- **check**：`npm run typecheck`、`npm test`、`npm run build`（与 Pages 相同的构建命令）；产物清单检查（`index.html`、`sw.js`、`sw-build.js`、`_headers`、manifest、全部图标、`og-image.jpg`）；`og-image.jpg` ≤200 KiB 且被 `og:image` 引用；首屏包体（HTML + JS + CSS）gzip ≤150 KiB。
- **e2e**：先 `npm run build`，再 `npx playwright test`。多数用例跑在 Vite 开发服务器上；`dist-release.spec.mjs` 用 Node 起静态服务器按 `_headers` 下发真实 `dist/`（含 Pages 的 `/index.html` → `/` 308），检查安全/缓存头、无控制台错误与 CSP 违规、分享与导出可用，并在 Service Worker 接管后断网重开编辑器与播放页。

## 部署后核对

> 完整的发布检查清单（区分 CI 已自动覆盖的项与只能在真机 / 线上确认的项）见 [RELEASE.md](RELEASE.md)。下面是每次部署后的快速核对。

- [ ] 打开站点：默认演出自动播放（午夜鎏金，我想你了♡）。
- [ ] 分享一篇：复制播放链接 → 无痕窗口打开 → 进入播放页且字形一致。
- [ ] 海报与当前帧导出各下载一次，检查文件名与画面。
- [ ] DevTools → Application → Manifest：名称「天际来信 · SkyLetter」、图标可加载（icon.svg 至少应 200）。
- [ ] Application → Service Workers：`sw.js` 已 activated；刷新页面后 Network 中 `/assets/*` 出现 `(ServiceWorker)` / 磁盘缓存命中。
- [ ] 安全头：`curl -sI https://skyletter.orangely.xyz/` 应含 `content-security-policy`（仅同源脚本，`object-src 'none'`、`frame-ancestors 'none'`）、`x-content-type-options: nosniff`、`x-frame-options: DENY`；DevTools Console 无 CSP 报错。
- [ ] 响应头：`curl -sI https://skyletter.orangely.xyz/assets/<任一文件>` 应有 `cache-control: public, max-age=31536000, immutable`；`/` 应为 `no-cache`（来自 `public/_headers`，已随构建进入 dist）。
- [ ] 首次访问后等待 SW 安装及激活，关闭页面、禁用网络后重新打开（确认页面和 JS 均来自 Service Worker）。
- [ ] 手机安装（添加到主屏幕）：以独立窗口打开，无浏览器地址栏。

## Service Worker 更新策略

- 缓存名含版本与构建指纹（`skyletter-shell-v4-<build>`）；Vite 生成 `sw-build.js`，安装时验证并预缓存实际构建资产图。激活时删除旧版本缓存。
- 导航请求 network-first：在线返回部署的响应；网络不可达时回退已安装且完整预缓存的壳，不用新部署的 HTML 覆盖旧离线资产图。只预缓存无重定向的规范路径 `/`，避免 Pages 将 `/index.html` 重定向后产生不能用于离线导航的响应。首次安装成功后即可离线打开。失败响应、错误 MIME 的 JS/CSS 不进入缓存。
- 新 worker **不** `skipWaiting`：等所有旧页面关闭后自然接管，不做强制刷新。改版后用户最多多留一个旧版本会话。
- 改名迁移：缓存名从 `windowverse-shell-*` 改为 `skyletter-shell-*`（`SW_VERSION` 4），激活时两种前缀的旧缓存都会删除；编辑器草稿从 `windowverse.draft.v1` 一次性迁移到 `skyletter.draft.v1`。
- 若需紧急失效：把 `SW_VERSION` +1 并同步 `public/sw.js` 的缓存名（单测有漂移钉），重新部署。

## 回滚

Pages → Deployments → 选上一个成功部署 → Rollback。纯静态 + 无状态，回滚即时生效；已装 PWA 的用户在下次导航时经 network-first 自动回到回滚版本。
