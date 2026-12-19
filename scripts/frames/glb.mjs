/** Binary glTF 2.0 transport for the Xuantie art pipeline. No browser/canvas dependency. */
import * as T from 'three';
import meshopt from 'meshoptimizer';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { writeFileSync } from 'node:fs';

const { MeshoptEncoder: encoder, MeshoptSimplifier: simplifier } = meshopt;
await Promise.all([encoder.ready, simplifier.ready]);

export const names = {
  armorPrimary: 'armor_primary', armorSecondary: 'armor_secondary', armorDark: 'armor_dark',
  horn: 'horn_paint', joint: 'mechanical_joint', edgeWear: 'edge_wear', weapon: 'weapon_metal',
  hazard: 'hazard_stripe', energy: 'energy_core', energyCore: 'energy_core_hot', rubber: 'rubber_hose', silk: 'silk',
};
const type = {1:'SCALAR',2:'VEC2',3:'VEC3',4:'VEC4',16:'MAT4'};
const ext = 'EXT_meshopt_compression';
const round = (x, scale) => Math.round(x * scale) / scale;
const asBytes = arr => Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
const add = (array, obj) => array.push(obj) - 1;

export function writeFrame(file, spec, images, clips, palette) {
  const { id, items, joints, markers } = spec;
  const bin = [], nodeIds = new Map();
  const data = {
    asset: { version: '2.0', generator: 'Xuantie / Frame compiler 4', extras: { id, density: '2K', poseSpace: 'Y-up +Z' } },
    scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], skins: [], animations: [],
    textures: [], images: [], materials: [], accessors: [], bufferViews: [], buffers: [],
    extensionsRequired: [ext], extensionsUsed: [ext, 'MSFT_lod'],
  };
  const scene = data.scenes[0].nodes;
  let length = 0, decoded = 0;
  function append(buffer) {
    const offset = length;
    bin.push(buffer);
    const pad = (-buffer.length) & 3;
    if (pad) bin.push(Buffer.alloc(pad));
    length += buffer.length + pad;
    return { buffer: 0, byteOffset: offset, byteLength: buffer.length };
  }
  function acc(arr, components, mode, bounds, normalized) {
    const attr = { componentType: arr instanceof Uint8Array ? 5121 : arr instanceof Uint16Array ? 5123 :
      arr instanceof Uint32Array ? 5125 : 5126, count: arr.length / components, type: type[components] };
    if (bounds) Object.assign(attr, bounds);
    if (normalized) attr.normalized = true;
    const bytes = asBytes(arr);
    let view;
    if (mode && bytes.length > 64) {
      const stride = arr.BYTES_PER_ELEMENT * components;
      const zipped = encoder.encodeGltfBuffer(bytes, attr.count, stride, mode);
      const compressed = { ...append(asBytes(zipped)), byteStride: stride, count: attr.count, mode };
      view = { buffer: 1, byteOffset: decoded, byteLength: bytes.length, extensions: { [ext]: compressed } };
      decoded += (bytes.length + 3) & ~3;
    } else view = append(bytes);
    attr.bufferView = add(data.bufferViews, view);
    return add(data.accessors, attr);
  }
  for (const [i, jpeg] of images.entries()) {
    const name = id + '_' + ['enamel', 'hammered_normal', 'occlusion_roughness_metallic'][i];
    const source = add(data.images, { name, mimeType: 'image/jpeg', bufferView: add(data.bufferViews, append(jpeg)) });
    data.textures.push({ name, source });
  }
  const slots = [...new Set(items.map(p => p.slot))];
  for (const slot of slots) {
    const light = slot.startsWith('energy');
    const rgb = new T.Color(slot === 'energyCore' ? palette.glowHot : palette.glow).toArray();
    const mat = { name: names[slot], extras: { slot } };
    if (!mat.name) throw Error('Unknown surface ' + slot);
    if (light) {
      mat.pbrMetallicRoughness = { baseColorFactor: [...rgb, 1], roughnessFactor: 0.25, metallicFactor: 0.12 };
      mat.emissiveFactor = rgb;
    } else {
      mat.pbrMetallicRoughness = { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 } };
      mat.normalTexture = { index: 1, scale: 0.9 };
      mat.occlusionTexture = { index: 2, strength: 0.73 };
    }
    if (slot === 'silk') mat.doubleSided = true;
    data.materials.push(mat);
  }

  const inverse = [];
  for (const [name, part] of joints) {
    const local = part.matrix.clone();
    if (part.parent) local.premultiply(joints.get(part.parent).matrix.clone().invert());
    const point = new T.Vector3(), rotation = new T.Quaternion(), scale = new T.Vector3();
    local.decompose(point, rotation, scale);
    const node = { name, translation: point.toArray() };
    if (Math.abs(rotation.w) < 0.999999) node.rotation = rotation.toArray();
    nodeIds.set(name, add(data.nodes, node));
    inverse.push(...part.matrix.clone().invert().toArray());
  }
  for (const [name, part] of joints) {
    if (!part.parent) scene.push(nodeIds.get(name));
    else (data.nodes[nodeIds.get(part.parent)].children ??= []).push(nodeIds.get(name));
  }
  for (const { name, parent, translation, rotation, extras } of markers) {
    const idx = add(data.nodes, { name, translation, rotation, extras });
    (data.nodes[nodeIds.get(parent)].children ??= []).push(idx);
  }
  data.skins.push({ name: id + '_skeleton', inverseBindMatrices: acc(Float32Array.from(inverse), 16),
    joints: [...nodeIds.values()], skeleton: nodeIds.get('J_Hip') });

  const partitions = new Map();
  for (const it of items) {
    // Local first-person view can render either arm independently of the body.
    const limb = it.partition;
    if (!partitions.has(limb)) partitions.set(limb, new Map());
    const bucket = partitions.get(limb);
    if (!bucket.has(it.slot)) bucket.set(it.slot, []);
    const g = it.geo, n = g.attributes.position.count;
    const indices = new Uint8Array(n * 4), weights = new Uint8Array(n * 4);
    for (let i = 0; i < n; i++) {
      const binding = it.weights?.(i) ?? [it.joint, it.joint, 0];
      if (!joints.has(binding[0]) || !joints.has(binding[1])) throw Error('No bone: ' + binding);
      indices[i*4] = nodeIds.get(binding[0]);
      indices[i*4+1] = nodeIds.get(binding[1]);
      weights[i*4+1] = Math.round(255 * binding[2]);
      weights[i*4] = 255 - weights[i*4+1];
    }
    g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
    g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
    bucket.get(it.slot).push(it);
  }
  const triCounts = [0, 0, 0];
  for (const [limb, mats] of partitions) {
    const levels = [[], [], []];
    for (const [slot, parts] of mats) {
      parts.sort((a, b) => a.tier - b.tier);
      const geo = mergeVertices(mergeGeometries(parts.map(p => p.geo)), 1e-5);
      const pos = geo.attributes.position.array;
      // Degenerate bevel wedges must not enter the simplifier or tangent solver.
      const input = geo.index.array;
      const valid = [], tiers = [];
      let cursor = 0;
      for (const part of parts) {
        const end = cursor + part.geo.attributes.position.count;
        for (; cursor < end; cursor += 3) {
          const a = input[cursor], b = input[cursor + 1], c = input[cursor + 2];
          if (a === b || a === c || b === c) continue;
          const ax = pos[3*b] - pos[3*a], ay = pos[3*b+1] - pos[3*a+1], az = pos[3*b+2] - pos[3*a+2];
          const bx = pos[3*c] - pos[3*a], by = pos[3*c+1] - pos[3*a+1], bz = pos[3*c+2] - pos[3*a+2];
          if (Math.abs(ay*bz-az*by)+Math.abs(az*bx-ax*bz)+Math.abs(ax*by-ay*bx) < 2e-10) continue;
          valid.push(a,b,c); tiers.push(part.tier);
        }
      }
      if (!valid.length) continue;
      geo.setIndex(valid);
      geo.computeTangents();
      const attrs = {};
      const pack = 'ATTRIBUTES';
      const norm = geo.attributes.normal, tang = geo.attributes.tangent;
      for (let i = 0; i < norm.count; i++) {
        const n = new T.Vector3().fromBufferAttribute(norm, i);
        const t = new T.Vector3().fromBufferAttribute(tang, i);
        if (!(n.lengthSq() > 1e-8)) n.set(0,1,0);
        n.normalize();
        if (!(t.lengthSq() > 1e-8)) t.crossVectors(n, Math.abs(n.y) < 0.9 ? new T.Vector3(0,1,0) : new T.Vector3(1,0,0));
        t.normalize();
        norm.setXYZ(i, n.x, n.y, n.z); tang.setXYZ(i, t.x, t.y, t.z);
      }
      const coords = Float32Array.from(pos, x => round(x, 100000));
      const box = new T.Box3().setFromBufferAttribute(new T.BufferAttribute(coords, 3));
      attrs.POSITION = acc(coords, 3, pack, {min:box.min.toArray(),max:box.max.toArray()});
      attrs.NORMAL = acc(Float32Array.from(norm.array, n => round(n, 10000)), 3, pack);
      attrs.TANGENT = acc(Float32Array.from(tang.array, n => round(n, 10000)), 4, pack);
      const unorm = n => Math.round(Math.max(0, Math.min(n, 1)) * 65535);
      attrs.TEXCOORD_0 = acc(Uint16Array.from(geo.attributes.uv.array, unorm), 2, pack, null, true);
      attrs.TEXCOORD_1 = acc(Uint16Array.from(geo.attributes.uv1.array, unorm), 2, pack, null, true);
      const ao = new Uint8Array(norm.count * 4);
      for (let i = 0; i < norm.count; i++) {
        const v = Math.round(Math.min(1, Math.max(0.46, geo.attributes.color.getX(i))) * 255);
        ao.set([v,v,v,255], i*4);
      }
      attrs.COLOR_0 = acc(ao, 4, pack, null, true);
      attrs.JOINTS_0 = acc(geo.attributes.skinIndex.array, 4, pack);
      attrs.WEIGHTS_0 = acc(geo.attributes.skinWeight.array, 4, pack, null, true);
      for (let lod = 0; lod < 3; lod++) {
        let idx = Uint32Array.from(valid.filter((_, i) => tiers[Math.floor(i / 3)] <= 2 - lod));
        if (lod && idx.length > 90) {
          const target = Math.floor(idx.length * (lod === 1 ? 0.65 : 0.36) / 3) * 3;
          [idx] = simplifier.simplify(idx, coords, 3, target, lod === 1 ? 0.004 : 0.011);
        }
        if (!idx.length) continue;
        const stream = coords.length / 3 > 65535 ? idx : Uint16Array.from(idx);
        const accessor = acc(stream, 1, 'TRIANGLES');
        levels[lod].push({ attributes: attrs, indices: accessor, material: slots.indexOf(slot) });
        triCounts[lod] += stream.length / 3;
      }
    }
    const ids = levels.map((primitives, lod) => {
      const name = id + '_' + limb + '_L' + lod;
      const mesh = add(data.meshes, { name, primitives });
      return add(data.nodes, { name, mesh, skin: 0, extras: { limb, lod } });
    });
    data.nodes[ids[0]].extensions = { MSFT_lod: { ids: ids.slice(1) } };
    scene.push(ids[0]);
  }

  for (const clip of clips) {
    const samplers = [], channels = [];
    const input = acc(clip.times, 1, null, { min:[0], max:[clip.times.at(-1)] });
    for (const [name, path, values] of clip.tracks) {
      if (!nodeIds.has(name)) continue;
      const node = nodeIds.get(name);
      const output = acc(Float32Array.from(values, v => round(v, 100000)), path === 'rotation' ? 4 : 3, 'ATTRIBUTES');
      const sampler = add(samplers, { input, output, interpolation: 'LINEAR' });
      channels.push({ sampler, target: { node, path } });
    }
    data.animations.push({ name: clip.name, samplers, channels, extras: clip.extras });
  }
  data.buffers.push({ byteLength: length }, { byteLength: decoded, extensions: { [ext]: { fallback: true } } });
  const json = Buffer.from(JSON.stringify(data));
  const pad = Buffer.alloc((-json.length) & 3, 0x20);
  const head = Buffer.alloc(20), body = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + json.length + pad.length + length, 8);
  head.writeUInt32LE(json.length + pad.length, 12); head.write('JSON', 16);
  body.writeUInt32LE(length, 0); body.write('BIN\0', 4);
  writeFileSync(file, Buffer.concat([head, json, pad, body, ...bin]));
  console.log(' ', file, 'bones', joints.size, 'actions', clips.length, 'tris', triCounts.join(' / '), 'bytes', head.readUInt32LE(8));
}
