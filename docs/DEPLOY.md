# Deploy（部署到 Cloudflare Pages）

WindowVerse 是纯静态站点：无后端、无数据库、无运行时网络依赖。分享链接是 URL fragment（`#c=...`），服务器永远看不到演出内容。

## Pages 设置清单

1. **连接仓库**：Cloudflare Dashboard → Pages → Create → Connect to Git，选择 `mingzhangyang/windowverse`。
2. **构建设置**：
   - Framework preset：Vite（或 None 亦可）
   - Build command：`npm run build`
   - Build output directory：`dist`
   - Node 版本：20+（仓库 `wrangler.toml` 已声明 `pages_build_output_dir = "dist"` 与兼容日期）
3. **自定义域名**（可选）：Pages 项目 → Custom domains，按向导添加；DNS 在 Cloudflare 时自动完成。
4. **不需要 `_redirects`**：路由全在 fragment 里（`#c=` / `&play=1`），服务器只发一个 `index.html`，没有 SPA 回退问题。

## 二进制资产

以下 PNG 已提交在仓库中（`public/`），构建时原样复制进 `dist/`；CI 会检查它们存在于构建产物里：

| 文件 | 用途 | 重新生成 |
| --- | --- | --- |
| `public/og-image.png` | 社交分享预览图（1200×630） | `node scripts/render-m5.mjs` |
| `public/icon-192.png` | PWA 图标 192 / apple-touch-icon | `node scripts/render-m6.mjs` |
| `public/icon-512.png` | PWA 图标 512 | `node scripts/render-m6.mjs` |
| `public/icon-maskable-512.png` | PWA maskable 图标 | `node scripts/render-m6.mjs` |

## 持续集成

`.github/workflows/ci.yml` 在每个 PR 与 main 推送上运行：`npm run typecheck`、`npm test`、`npm run build`（与 Pages 相同的构建命令）、构建产物清单检查，以及 Playwright 端到端测试（`npx playwright test`，配置会自动启动 Vite 开发服务器）。

## 部署后核对

- [ ] 打开站点：默认演出自动播放（午夜鎏金，我想你了♡）。
- [ ] 分享一篇：复制播放链接 → 无痕窗口打开 → 进入播放页且字形一致。
- [ ] 海报与当前帧导出各下载一次，检查文件名与画面。
- [ ] DevTools → Application → Manifest：名称「天际来信 · WindowVerse」、图标可加载（icon.svg 至少应 200）。
- [ ] Application → Service Workers：`sw.js` 已 activated；刷新页面后 Network 中 `/assets/*` 出现 `(ServiceWorker)` / 磁盘缓存命中。
- [ ] 响应头：`curl -sI https://<域名>/assets/<任一文件>` 应有 `cache-control: public, max-age=31536000, immutable`；`/` 应为 `no-cache`（来自 `public/_headers`，已随构建进入 dist）。
- [ ] 首次访问后等待 SW 安装及激活，关闭页面、禁用网络后重新打开（确认页面和 JS 均来自 Service Worker）。
- [ ] 手机安装（添加到主屏幕）：以独立窗口打开，无浏览器地址栏。

## Service Worker 更新策略

- 缓存名含版本与构建指纹（`windowverse-shell-v3-<build>`）；Vite 生成 `sw-build.js`，安装时验证并预缓存实际构建资产图。激活时删除旧版本缓存。
- 导航请求 network-first：在线返回部署的响应；网络不可达时回退已安装且完整预缓存的壳，不用新部署的 HTML 覆盖旧离线资产图。只预缓存无重定向的规范路径 `/`，避免 Pages 将 `/index.html` 重定向后产生不能用于离线导航的响应。首次安装成功后即可离线打开。失败响应、错误 MIME 的 JS/CSS 不进入缓存。
- 新 worker **不** `skipWaiting`：等所有旧页面关闭后自然接管，不做强制刷新。改版后用户最多多留一个旧版本会话。
- 若需紧急失效：把 `SW_VERSION` +1 并同步 `public/sw.js` 的缓存名（单测有漂移钉），重新部署。

## 回滚

Pages → Deployments → 选上一个成功部署 → Rollback。纯静态 + 无状态，回滚即时生效；已装 PWA 的用户在下次导航时经 network-first 自动回到回滚版本。
