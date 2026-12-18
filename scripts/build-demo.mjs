/**
 * S46 Act 1 免费试玩 Demo 打包脚本（`npm run build:demo`）。
 * 注入 VITE_DEMO_BUILD=true 并输出独立产物至 dist-demo/。
 */
import { execSync } from 'node:child_process';

execSync('npx vite build --outDir dist-demo', {
  stdio: 'inherit',
  env: {
    ...process.env,
    VITE_DEMO_BUILD: 'true',
  },
});
