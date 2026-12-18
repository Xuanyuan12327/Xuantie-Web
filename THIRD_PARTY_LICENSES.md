# Third-Party Licenses & Attribution Notice

This project bundles or depends on the following third-party software and open-licensed creative assets:

## 1. Runtime & Build Dependencies
- **Three.js** (`^0.170.0`) — MIT License ([threejs.org](https://threejs.org/))
- **Vite / Vitest / TypeScript / ESLint** — MIT / Apache-2.0 Licenses (development & build tooling only)

## 2. Bundled Fonts (`public/art/fonts/`)
- **Fusion Pixel Font 12px Monospaced** (`fusion-pixel-12px-monospaced-zh_hans.woff2`, 230 KB subset via `scripts/subset-font.py`) — SIL Open Font License 1.1 (OFL-1.1)
- **Noto Sans SC** (`NotoSansSC-Medium.woff2`, 1074 KB weight-500 subset via `scripts/subset-font.py`) — SIL Open Font License 1.1 (OFL-1.1)
- **Noto Serif SC** (`NotoSerifSC-Bold.woff2`, 1441 KB weight-700 subset via `scripts/subset-font.py`) — SIL Open Font License 1.1 (OFL-1.1)

### SIL Open Font License 1.1 Summary
- Commercial distribution, bundling, modification, and subsetting are permitted free of charge under SIL OFL 1.1, provided the fonts themselves are not sold as standalone products and copyright/license notices remain preserved.

## 3. Audio & Visual Media Assets (`public/art/audio/`, `public/art/ui/`)
- All 41 SFX WAV cues (`public/art/audio/sfx/`), 14 adaptive BGM dual-layer stems (`public/art/audio/bgm/`), 4 biome ambience beds (`public/art/audio/ambience/`), and 6 tactical stinger cues (`public/art/audio/voice/`) are 100% project-generated original PCM waveforms produced deterministically by `scripts/generate-audio-assets.py`.
- All 7 2D illustrations under `public/art/ui/` (`bosses/ui_boss_*_01.webp` and `endings/ui_ending_*_01.webp`) and 2 shared PBR trim sheets under `public/art/textures/` are original project assets packaged for local distribution with zero external runtime dependencies.

## 4. Commercial Distribution & Desktop Packaging Boundary
- **Commercial Game Code & Creative Assets (`UNLICENSED`, All Rights Reserved)**: All bespoke game source code under `src/`, game design data, procedural/authored audio beds, and 2D/3D visual assets belong exclusively to the 《玄铁 / XUANTIE》 commercial release (`"private": true`, `"license": "UNLICENSED"`).
- **Desktop Runtime Dependencies**: Desktop builds under `electron/` integrate `electron` (MIT) and `steamworks.js` (MIT) alongside Valve Steamworks SDK redistributables (`steam_api64.dll` / `libsteam_api.so`) under their respective partner/SDK distribution terms.
