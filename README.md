# 短剧实时听译审片台 · 纯浏览器网页版 (`drama-review-web`)

打开谷歌浏览器即可使用的**在线/离线一体化短剧实时听译审片台**：
- **视频 100% 本地解析不上传**：通过浏览器 `Web Audio API` 提取 16kHz 音轨，再由 Web Worker 运行 `@huggingface/transformers`（Whisper WebGPU 加速 + WASM 自动回退）直接实时听译；
- **多通道实时翻译**：优先同源 `/api/translate`（部署于 Cloudflare Pages / Vercel / 本地 `server.mjs` 时可用），无后端时直连谷歌翻译 + MyMemory CORS 自动备援；
- **全能目录兼容**：支持整套工程文件夹（`05素材/` + `03分镜/` `.md/.docx` + `01剧本/` `.docx` + `_v2` + `.srt/.vtt`）也支持直接拖入单个/多个 MP4。

---

## 一、本机直接预览

```bash
node server.mjs --port 8788
```
用 Chrome 打开 `http://127.0.0.1:8788/`，也可点击 Chrome 地址栏右侧「安装」变成独立桌面窗口（PWA）。

---

## 二、一键部署成公网网址

### 1. GitHub Pages（免费纯静态托管）
1. 将本目录推送到任意 GitHub 仓库的 `main` 分支；
2. 在仓库 `Settings → Pages → Build and deployment → Source` 选择 **`GitHub Actions`**；
3. 内置的 `.github/workflows/deploy-pages.yml` 会自动发布公网 HTTPS 网址。

### 2. Cloudflare Pages（免费静态 + 内置 `/api/translate` 代理）
- 直接关联仓库或运行：
  ```bash
  npx wrangler pages deploy . --project-name drama-review-web
  ```
- 会自动激活 `functions/api/translate.js`。

### 3. Vercel（免费静态 + 内置 `/api/translate` 代理）
- 运行 `npx vercel --prod` 或在 Vercel 控制台导入仓库即可，会自动激活 `api/translate.js`。
