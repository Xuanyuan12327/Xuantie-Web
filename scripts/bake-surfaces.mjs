/**
 * Offline texture bake for the combat arenas. Requires ffmpeg with libwebp.
 * Height is an estimate from local contrast, not a measured material scan.
 * All finite differences wrap across tile boundaries. The renderer reads
 * tangent-space OpenGL normals and red AO / green roughness in linear space.
 */
import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../public/art/textures/', import.meta.url));
const surfaces = {
  dojo:    { relief: 1.9, rough: 0.46 },
  lava:    { relief: 2.5, rough: 0.56 },
  cyber:   { relief: 2.3, rough: 0.32 },
  deepsea: { relief: 2.0, rough: 0.41 },
  basalt:  { relief: 3.5, rough: 0.81 },
};
const size = 512;
const N = size ** 2;
const wrap = (x, y) => (x & (size - 1)) + (y & (size - 1)) * size;
const clamp = (v, min = 0, max = 1) => Math.max(min, Math.min(max, v));
const byte = v => Math.round(clamp(v) * 255);
const ff = (args, input) => execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', ...args],
  { cwd: dir, input, maxBuffer: 8 * 1024 * 1024 });
function bake(id, { relief, rough }) {
  const pixels = ff(['-i', `env_floor_${id}.webp`, '-vf', `scale=${size}:${size}:flags=area`,
    '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-']);
  const luma = new Float32Array(N);
  const height = new Float32Array(N);
  const orm = Buffer.alloc(N * 3);
  const normal = Buffer.alloc(N * 3);
  for (let i = 0; i < N; i++) {
    const k = i * 3;
    luma[i] = (pixels[k] * 0.21 + pixels[k + 1] * 0.72 + pixels[k + 2] * 0.07) / 255;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = wrap(x, y);
    let mean = 0;
    for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
      mean += luma[wrap(x + dx, y + dy)];
    }
    mean /= 49;
    const contrast = (luma[i] - mean) / (mean + 0.16);
    const crevice = clamp(-contrast * 2.4);
    const scratch = clamp(contrast * 2);
    height[i] = 0.32 * luma[i] + 0.21 * contrast - 0.33 * crevice + 0.07 * scratch;
    // Reduce gloss in recesses. Seals and worn edges catch the key light.
    orm[3 * i] = byte(1 - crevice * 0.73);
    orm[3 * i + 1] = byte(rough + 0.27 * crevice - 0.15 * scratch + (0.32 - mean) * 0.43);
    orm[3 * i + 2] = 0;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (let d = -1; d <= 1; d++) {
      const w = (d === 0 ? 0.5 : 0.25) * relief;
      dx += w * (height[wrap(x - 1, y + d)] - height[wrap(x + 1, y + d)]);
      dy += w * (height[wrap(x + d, y + 1)] - height[wrap(x + d, y - 1)]);
    }
    const k = wrap(x, y) * 3;
    const inv = 0.5 / Math.hypot(dx, dy, 1);
    normal[k] = byte(0.5 + dx * inv);
    normal[k + 1] = byte(0.5 + dy * inv);
    normal[k + 2] = byte(0.5 + inv);
  }
  for (const [suffix, buffer] of [['n', normal], ['ao', orm]]) {
    const name = `env_floor_${id}_${suffix}.webp`;
    ff(['-pix_fmt', 'rgb24', '-f', 'rawvideo', '-s', `${size}x${size}`, '-i', '-',
      '-frames:v', '1', '-c:v', 'libwebp', '-quality', suffix === 'n' ? '92' : '85',
      '-compression_level', '6', name], buffer);
    console.log(name, statSync(dir + name).size);
  }
}
for (const id of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(surfaces)) bake(id, surfaces[id]);
