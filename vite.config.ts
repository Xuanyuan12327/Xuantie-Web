import { defineConfig } from 'vite';
import { auditAssets } from './scripts/asset-audit.mjs';

/**
 * Audits art assets on dev-server start and production builds.
 * - build: missing / duplicated / oversized assets abort the build; the machine-readable
 *   manifest is emitted to dist/asset-manifest.json.
 * - serve: all issues are reported as warnings so iteration stays fast.
 */
function assetAuditPlugin() {
  let isBuild = false;
  return {
    name: 'vanta-asset-audit',
    configResolved(config: { command: string }) {
      isBuild = config.command === 'build';
    },
    buildStart(this: { info: (m: string) => void; warn: (m: string) => void; error: (m: string) => never }) {
      const res = auditAssets();
      const warns = res.warnings;
      const errs = res.errors;
      if (errs.length === 0 && warns.length === 0) {
        this.info(`[asset-audit] ✓ ${res.files} 个资源通过校验（缺失贴图 / 重复材质 / 超大图片 / 未使用字体）`);
        return;
      }
      if (errs.length > 0) {
        const text = errs.map((i: { msg: string }) => `[asset-audit] ✗ ${i.msg}`).join('\n');
        if (isBuild) this.error(`${text}\n[asset-audit] ✗ ${errs.length} 项阻断性资源错误，构建已中止`);
        else this.warn(text);
      }
      for (const w of warns) this.warn(`[asset-audit] ⚠ ${w.msg}`);
      if (warns.length > 0) this.warn(`[asset-audit] ⚠ 共 ${warns.length} 项资源提醒（扫描 ${res.files} 个资源）`);
    },
    generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
      const res = auditAssets();
      this.emitFile({
        type: 'asset',
        fileName: 'asset-manifest.json',
        source: JSON.stringify(res.manifest, null, 2) + '\n',
      });
    },
  };
}

export default defineConfig({
  base: './',
  server: {
    host: true,
    port: 5173,
    // 本地开发：同源 `/signal` 代理到 `npm run signal`（127.0.0.1:8787），见 ONLINE_PLAY_DEPLOY_PLAN.md §4.4
    proxy: {
      '/signal': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        // v2.3.0: keep three.js & v3.0 i18n dictionaries in separate long-cache chunks so main stays lean.
        // three/examples helpers (postprocessing loaders geometry utils) are split out so the three core chunk
        // keeps its own ≤200 kB gzip budget.
        manualChunks(id: string) {
          if (/node_modules[\\/]three[\\/]examples[\\/]/.test(id)) return 'gfx';
          if (/node_modules[\\/]three[\\/]/.test(id)) return 'three';
          if (/[\\/]src[\\/]i18n[\\/]/.test(id)) return 'locales';
          return undefined;
        },
      },
    },
  },
  plugins: [assetAuditPlugin()],
});
