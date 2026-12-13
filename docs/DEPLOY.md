# Deploy（部署到 Cloudflare Pages）

天际来信 · SkyLetter 是纯静态站点：无后端、无数据库、无第三方运行时依赖（运行时只从本站按需加载字体分片）。分享链接是 URL fragment（`#c=...` / `#p=...` / `#l=...`，以及 v4 之前的 `#p=...&letter=1`），服务器看不到演出内容；按需加载的字体分片请求最多透露粗略的字符范围（详见 docs/SHARING.md）。

## Pages 设置清单

1. **连接仓库**：Cloudflare Dashboard → Pages → Create → Connect to Git，选择 `mingzhangyang/windowverse`。
2. **构建设置**：
   - Framework preset：Vite（或 None 亦可）
   - Build command：`npm run build`
   - Build output directory：`dist`
   - Node 版本：20+（仓库 `wrangler.toml` 已声明 `pages_build_output_dir = "dist"` 与兼容日期）
   - 环境变量：`NODE_VERSION=22`（与 CI 一致）。`SITE_URL` 可不设：构建默认以 `https://skyletter.orangely.xyz` 为站点地址，把 `og:image` / `twitter:image` 改写为绝对地址（微信、Facebook、X 等爬虫要求），并加上 `og:url` 和 `<link rel="canonical">`。若设置，必须是不带路径、查询和片段的 http(s) 源（如 `https://staging.example.dev`），否则构建直接失败。
3. **自定义域名**：正式地址是 `skyletter.orangely.xyz`。Pages 项目 → Custom domains → 添加 `skyletter.orangely.xyz`；`orangely.xyz` 的 DNS 在 Cloudflare 时会自动建 CNAME，否则在 DNS 服务商处添加 `skyletter` → `<项目名>.pages.dev` 的 CNAME。项目名建议用 `skyletter`（与 `wrangler.toml` 一致）；GitHub 仓库名仍是 `windowverse`，不影响部署。
4. **只让正式域名被收录**：canonical 只是给搜索引擎的偏好信号，不能保证别的主机不被收录，所以另外做两件事：
   - `public/_headers` 对项目自己的 `*.pages.dev` 主机（`https://:project.pages.dev/*`）下发 `X-Robots-Tag: noindex`；预览部署 Pages 本身已带 noindex。
   - 在账户的 **Bulk Redirects** 里把 `skyletter-7pq.pages.dev`（项目实际的 pages.dev 主机）301 到 `https://skyletter.orangely.xyz`，勾选 Preserve query string / Subpath matching / Preserve path suffix；不要勾 Include subdomains，否则预览部署也会被跳走。见 Cloudflare 文档《Redirecting \*.pages.dev to a custom domain》。跳转不影响分享链接：`#` 片段由浏览器在 301 后自动带上。
5. **不需要 `_redirects`**：路由全在 fragment 里（`#c=` 编辑链接 / `#l=` 拆信链接，v4 之前为 `#p=...&letter=1` / `#p=` 直接播放链接），服务器只发一个 `index.html`，没有 SPA 回退问题。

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
- [ ] 安全头：`curl -sI https://skyletter.orangely.xyz/` 应含 `content-security-policy`（脚本只允许同源和 `https://static.cloudflareinsights.com`，`object-src 'none'`、`frame-ancestors 'none'`）、`x-content-type-options: nosniff`、`x-frame-options: DENY`。控制台里唯一允许出现的 CSP 报错是 Bot Fight Mode 注入的 `/cdn-cgi/challenge-platform` 内联脚本被拦截（见下文「Cloudflare 区域设置」）。
- [ ] 响应头：`curl -sI https://skyletter.orangely.xyz/assets/<任一文件>` 应有 `cache-control: public, max-age=31536000, immutable`；`/` 应为 `no-cache`（来自 `public/_headers`，已随构建进入 dist）。
- [ ] 首次访问后等待 SW 安装及激活，关闭页面、禁用网络后重新打开（确认页面和 JS 均来自 Service Worker）。
- [ ] 手机安装（添加到主屏幕）：以独立窗口打开，无浏览器地址栏。

## Cloudflare 区域设置（orangely.xyz）

上线后实测发现两处区域级设置会影响本站，需在 orangely.xyz 区域里调整：

- **页面注入的脚本**：`_headers` 的 CSP 只允许同源脚本，外加 Cloudflare Web Analytics 的统计脚本（`static.cloudflareinsights.com`，上报到同源 `/cdn-cgi/rum`）。统计脚本在页面里运行，技术上能读到 `#` 片段，CSP 只能限制它的来源、管不了它上报什么；所以每次部署后对正式域名跑 `node scripts/check-analytics-privacy.mjs`：它保留线上真实 CSP，要求统计脚本能在该 CSP 下加载运行，用两封带独特标记的有效分享链接分别覆盖编辑器、在已打开页面里粘贴另一条分享链接、拆信等待页和直接播放页四个场景，每个场景都必须观察到上报，且全部上报（URL、正文、请求头）里不得出现标记、编码后的分享内容、`#c=`、`#p=`、`#l=`、`letter=1` 或 `play=1`。统计脚本只注入在正式域名上，`*.pages.dev` 预览上无法验收。`--bypass-csp` 只用于诊断（例如合并 CSP 改动前），去掉 CSP 运行，退出码固定非 0，不能算验收。目前实测上报的 `location` 只有不带 `#` 的地址。不要为此在 `script-src` 里加 `'unsafe-inline'`：那会关掉 CSP 对内联脚本注入的防护。
- **浏览器缓存 TTL 改为「遵循现有标头」**：Caching → Configuration → Browser Cache TTL 若是固定值（例如 4 小时），会把 `.js/.png/.svg/.jpg/.ico` 的 `Cache-Control` 改写成 `max-age=14400`，包括本应 `no-cache` 的 `/sw.js` 和 `/sw-build.js`。Service Worker 注册时用了 `updateViaCache: "none"`，更新检查不受影响，但图标、预览图改版要等最多 4 小时才会在已访问过的浏览器里刷新。也可以只对 `skyletter.orangely.xyz` 建一条 Cache Rule，把 Browser TTL 设为遵循源站。

## Service Worker 更新策略

- 缓存名含版本与构建指纹（`skyletter-shell-v4-<build>`）；Vite 生成 `sw-build.js`，安装时验证并预缓存实际构建资产图。激活时删除旧版本缓存。
- 导航请求 network-first：在线返回部署的响应；网络不可达时回退已安装且完整预缓存的壳，不用新部署的 HTML 覆盖旧离线资产图。只预缓存无重定向的规范路径 `/`，避免 Pages 将 `/index.html` 重定向后产生不能用于离线导航的响应。首次安装成功后即可离线打开。失败响应、错误 MIME 的 JS/CSS 不进入缓存。
- 新 worker **不** `skipWaiting`：等所有旧页面关闭后自然接管，不做强制刷新。改版后用户最多多留一个旧版本会话。
- 改名迁移：缓存名从 `windowverse-shell-*` 改为 `skyletter-shell-*`（`SW_VERSION` 4），激活时两种前缀的旧缓存都会删除；编辑器草稿从 `windowverse.draft.v1` 一次性迁移到 `skyletter.draft.v1`。
- 若需紧急失效：把 `SW_VERSION` +1 并同步 `public/sw.js` 的缓存名（单测有漂移钉），重新部署。

## 回滚

Pages → Deployments → 选上一个成功部署 → Rollback。纯静态 + 无状态，回滚即时生效；已装 PWA 的用户在下次导航时经 network-first 自动回到回滚版本。
