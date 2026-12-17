/**
 * Resolve a file under `public/` to a URL that survives subpath deployment.
 *
 * `vite.config.ts` sets `base: './'` so the build works under GitHub Pages'
 * `/Xuantie-Web/` subpath. Root-absolute literals like a leading-slash art path
 * break there (they resolve to the domain root), so every runtime asset
 * reference must go through this helper:
 * `import.meta.env.BASE_URL` is `/` in dev and `./` in build.
 */
export function publicUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const prefix = base.endsWith('/') ? base : `${base}/`;
  return `${prefix}${path.replace(/^\/+/, '')}`;
}
