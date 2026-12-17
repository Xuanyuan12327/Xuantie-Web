# 玄铁 · 联机信令部署指南

联机对战采用 **WebRTC 点对点直连**：房间码信令服务仅在建房阶段交换 120 秒有效的连接令牌（SDP），对局战斗帧全程由双方浏览器直连传输，服务器几乎零流量消耗。

## 方式一：本地 / 局域网联机（开箱即用）

1. 在 `web/` 目录启动信令服务：
   ```bash
   npm run signal
   ```
2. 另一终端启动游戏开发服（自带 `/signal` 反向代理）：
   ```bash
   npm run dev
   ```
3. 局域网好友访问你的内网地址（例如 `http://192.168.x.x:5173`），点击「联机对战 → 生成房间码」即可秒连。

## 方式二：Cloudflare Workers 零成本公网信令

1. 进入 `deploy/` 目录并登录 Wrangler：
   ```bash
   npx wrangler login
   npx wrangler deploy
   ```
2. 部署完成后会得到类似 `https://xuantie-signal.<子域名>.workers.dev` 的 HTTPS 地址。
3. 打开游戏「联机对战 → 信令服务器设置」，填入 `<worker地址>/signal`，点击 **保存** 并 **测速**。
4. 点击 **生成房间码 → 复制房间链接** 发给好友；该链接会自动携带信令地址与房间码，好友打开即可直达加入页。

## 方式三：Render 一键托管

1. 将仓库接入 Render，选择 Blueprint 部署并指向 [`render.yaml`](file:///d:/trae-work/steel_arena/web/deploy/render.yaml)。
2. 取得公网地址后，在游戏内「信令服务器设置」填入 `<render地址>/signal` 即可（也可在构建前端时通过 `VITE_SIGNAL_URL` 固化默认地址）。
