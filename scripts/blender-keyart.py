"""
VANTA key-art portrait renderer (Blender 5.x, Cycles).

Lights the REAL in-game procedural mechs (exported by scripts/art-export-mechs.mjs
to artifacts/art/mech_<id>.glb) as high-contrast cinematic mecha key-art portraits:
  - 85mm telephoto low 3/4 hero angle framed on each mech's actual silhouette & weapon
  - Crisp chiaroscuro studio key + narrow twin coloured rim lights (no foreground milkiness)
  - Rich radial atmospheric backdrop behind the mech + out-of-focus energy sparks (real DOF)
  - High-emissive visors/cores/blades + filmic multi-radius bloom, split-tone grade & vignette

Usage:
  blender --background --python scripts/blender-keyart.py [-- blade cannon tank dash]
"""
import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SRC = os.path.join(ROOT, 'artifacts', 'art')
OUT = os.path.join(ROOT, 'public', 'art', 'ui', 'mechs')
PREVIEW = os.path.join(ROOT, 'artifacts', 'art', 'preview')
os.makedirs(OUT, exist_ok=True)
os.makedirs(PREVIEW, exist_ok=True)

RENDER = 768      # 2x supersampled render
FINAL = 384       # shipped size (well under 256 KB asset budget)


def srgb(h):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c((h >> 16) & 255), c((h >> 8) & 255), c(h & 255))


# Per-mech art direction tuned from real-mech turnarounds:
#   yaw > 0 turns the mech toward camera-left (puts right-hand sword/blades on right third, face clear)
#   yaw < 0 turns toward camera-right (brings Cannon's left-side rotary gatling into lower-left foreground)
DIRECTION = {
    'blade': dict(
        rimA=0xff3d8a, rimB=0x78d8ff, halo=0x6e188c, halo_core=0xb82e82,
        mote=0xff8ad8, key=0xedf2ff, bg_dark=0x07040e,
        crop=1.86, yaw=26, z_off=-0.10, x_off=0.06, shadow=0x0b0616,
    ),
    'cannon': dict(
        rimA=0xff881c, rimB=0x5cb4ff, halo=0x6e2e08, halo_core=0xc45814,
        mote=0xffb84d, key=0xfff4e6, bg_dark=0x09080c,
        crop=1.96, yaw=-24, z_off=-0.16, x_off=-0.04, shadow=0x0c090e,
    ),
    'tank': dict(
        rimA=0x3ee0ff, rimB=0xffc240, halo=0x0c3d6e, halo_core=0x1e78b8,
        mote=0x7cf0ff, key=0xeaf4ff, bg_dark=0x050a14,
        crop=2.34, yaw=22, z_off=-0.16, x_off=-0.06, shadow=0x060b16,
    ),
    'dash': dict(
        rimA=0x45f2ff, rimB=0xff3cb2, halo=0x580e5e, halo_core=0x9e1c78,
        mote=0x78f6ff, key=0xfff0fc, bg_dark=0x080412,
        crop=1.88, yaw=28, z_off=-0.12, x_off=-0.04, shadow=0x0a0614,
    ),
    'falcon': dict(
        rimA=0xffa630, rimB=0x5fd8c0, halo=0x25381e, halo_core=0x7c5210,
        mote=0xffc46b, key=0xf4f8ee, bg_dark=0x050a08,
        crop=1.95, yaw=24, z_off=-0.12, x_off=0.02, shadow=0x060c0a,
    ),
    'anvil': dict(
        rimA=0xff5a1e, rimB=0xffd84a, halo=0x5a1808, halo_core=0xb23a10,
        mote=0xffb04a, key=0xfff2e4, bg_dark=0x0b0503,
        crop=2.28, yaw=22, z_off=-0.15, x_off=-0.05, shadow=0x100604,
    ),
    'wolf': dict(
        rimA=0xb8ff3a, rimB=0xffb055, halo=0x2c3a10, halo_core=0x5e7a1c,
        mote=0xd8ff7a, key=0xfff8ec, bg_dark=0x070805,
        crop=1.92, yaw=27, z_off=-0.11, x_off=-0.03, shadow=0x0a0b06,
    ),
}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 64
    s.cycles.use_adaptive_sampling = True
    s.cycles.adaptive_threshold = 0.02
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.cycles.diffuse_bounces = 2
    s.cycles.glossy_bounces = 4
    s.render.resolution_x = RENDER
    s.render.resolution_y = RENDER
    s.render.film_transparent = False
    s.render.image_settings.file_format = 'PNG'
    s.render.image_settings.color_mode = 'RGB'
    s.render.image_settings.color_depth = '16'
    s.view_settings.view_transform = 'AgX'
    for look in ('AgX - Punchy', 'AgX - High Contrast', 'AgX - Medium High Contrast', 'None'):
        try:
            s.view_settings.look = look
            break
        except Exception:
            pass
    s.view_settings.exposure = 0.12
    return s


def setup_world(bg_hex):
    s = bpy.context.scene
    w = bpy.data.worlds.new('W')
    s.world = w
    nt = w.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (*srgb(bg_hex), 1)
    bg.inputs['Strength'].default_value = 0.35
    nt.links.new(bg.outputs[0], out.inputs['Surface'])


def add_studio_backdrop(focus, d):
    """Deep radial gradient studio backdrop behind the mech — dramatic aura with zero foreground fog."""
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(focus.x, 3.4, focus.z + 0.08), rotation=(math.radians(90), 0, 0))
    plane = bpy.context.active_object
    plane.name = 'StudioBackdrop'
    plane.scale = (9.0, 9.0, 1.0)
    plane.visible_shadow = False

    mat = bpy.data.materials.new('BackdropMat')
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')

    tc = nt.nodes.new('ShaderNodeTexCoord')
    # True centered radial falloff in UV space: dist = length((u - 0.5, v - 0.52))
    sub = nt.nodes.new('ShaderNodeVectorMath')
    sub.operation = 'SUBTRACT'
    sub.inputs[1].default_value = (0.5, 0.52, 0.0)
    dist = nt.nodes.new('ShaderNodeVectorMath')
    dist.operation = 'LENGTH'

    mr1 = nt.nodes.new('ShaderNodeMapRange')
    mr1.interpolation_type = 'SMOOTHSTEP'
    mr1.inputs['From Min'].default_value = 0.0
    mr1.inputs['From Max'].default_value = 0.34
    mr1.inputs['To Min'].default_value = 1.0
    mr1.inputs['To Max'].default_value = 0.0

    mr2 = nt.nodes.new('ShaderNodeMapRange')
    mr2.interpolation_type = 'SMOOTHSTEP'
    mr2.inputs['From Min'].default_value = 0.0
    mr2.inputs['From Max'].default_value = 0.16
    mr2.inputs['To Min'].default_value = 1.0
    mr2.inputs['To Max'].default_value = 0.0

    mix1 = nt.nodes.new('ShaderNodeMix')
    mix1.data_type = 'RGBA'
    mix1.inputs[6].default_value = (*srgb(d['bg_dark']), 1.0)
    mix1.inputs[7].default_value = (*srgb(d['halo']), 1.0)

    mix2 = nt.nodes.new('ShaderNodeMix')
    mix2.data_type = 'RGBA'
    mix2.inputs[7].default_value = (*srgb(d['halo_core']), 1.0)

    nt.links.new(tc.outputs['UV'], sub.inputs[0])
    nt.links.new(sub.outputs['Vector'], dist.inputs[0])
    nt.links.new(dist.outputs['Value'], mr1.inputs['Value'])
    nt.links.new(dist.outputs['Value'], mr2.inputs['Value'])

    nt.links.new(mr1.outputs['Result'], mix1.inputs[0])
    nt.links.new(mr2.outputs['Result'], mix2.inputs[0])
    nt.links.new(mix1.outputs[2], mix2.inputs[6])

    nt.links.new(mix2.outputs[2], em.inputs['Color'])
    em.inputs['Strength'].default_value = 0.85
    nt.links.new(em.outputs[0], out.inputs['Surface'])
    plane.data.materials.append(mat)
    return plane


def area(name, loc, target, power, color, size, size_y=None):
    ld = bpy.data.lights.new(name, 'AREA')
    ld.energy = power
    ld.color = srgb(color)
    ld.shape = 'RECTANGLE'
    ld.size = size
    ld.size_y = size_y if size_y else size
    ob = bpy.data.objects.new(name, ld)
    bpy.context.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


def emissive_mat(name, color, strength):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*srgb(color), 1)
    e.inputs['Strength'].default_value = strength
    nt.links.new(e.outputs[0], o.inputs['Surface'])
    return m


def tune_materials(objs):
    """Enhance metallic lacquer sheen & boost visor/core/blade emissives for Cycles AgX."""
    seen = set()
    for ob in objs:
        if ob.type != 'MESH':
            continue
        for slot in ob.material_slots:
            m = slot.material
            if not m or m.name in seen:
                continue
            seen.add(m.name)
            bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            if not bsdf:
                continue
            name = m.name.lower()
            if 'energy' in name:
                bsdf.inputs['Emission Strength'].default_value = 11.5 if 'hot' in name else 7.5
            elif 'armor' in name or 'horn' in name:
                bsdf.inputs['Coat Weight'].default_value = 0.45
                bsdf.inputs['Coat Roughness'].default_value = 0.16
            elif 'edge' in name or 'weapon' in name or 'joint' in name:
                bsdf.inputs['Specular IOR Level'].default_value = 0.7


def render_mech(mid, d):
    s = reset()
    setup_world(d['bg_dark'])
    bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f'mech_{mid}.glb'))
    objs = list(bpy.context.scene.objects)
    roots = [o for o in objs if o.parent is None]
    pivot = bpy.data.objects.new('Pivot', None)
    bpy.context.collection.objects.link(pivot)
    for r in roots:
        r.parent = pivot
    pivot.rotation_euler = (0, 0, math.radians(d['yaw']))
    bpy.context.view_layer.update()
    tune_materials(objs)

    head = bpy.data.objects.get('Head')
    hz = head.matrix_world.translation.z if head else 1.98
    focus = Vector((d['x_off'], 0.0, hz + d['z_off']))
    crop = d['crop']

    add_studio_backdrop(focus, d)

    # 85mm telephoto hero portrait camera, slight heroic low angle
    cd = bpy.data.cameras.new('Cam')
    cd.lens = 85
    cd.sensor_width = 36
    dist = crop / (2 * math.tan(math.atan(cd.sensor_width / (2 * cd.lens))))
    cam = bpy.data.objects.new('Cam', cd)
    bpy.context.collection.objects.link(cam)
    cam.location = focus + Vector((0.0, -dist, -0.22))
    cam.rotation_euler = (focus + Vector((0, 0, 0.03)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
    s.camera = cam
    cd.dof.use_dof = True
    cd.dof.focus_distance = (focus + Vector((0, -0.22, 0.08)) - cam.location).length
    cd.dof.aperture_fstop = 2.8

    f = focus
    # Sculpting cool-white key light (front-left high, strong directional modeling)
    area('Key', f + Vector((-2.4, -3.0, 2.4)), f, 440, d['key'], 1.8, 1.4)
    # Subtle low shadow fill so dark steel keeps texture without going flat
    area('Fill', f + Vector((2.6, -2.5, -0.8)), f, 48, 0x8ea8d4, 2.8)
    # High-contrast narrow rim strips (signature colour + complementary accent)
    area('RimA', f + Vector((-2.1, 2.2, 1.1)), f + Vector((0, 0, -0.15)), 1100, d['rimA'], 0.45, 2.6)
    area('RimB', f + Vector((2.3, 1.9, 0.7)), f + Vector((0, 0, -0.1)), 820, d['rimB'], 0.45, 2.2)
    # Top hair/crest edge light
    area('Top', f + Vector((0.2, 0.7, 2.5)), f + Vector((0, 0, 0.15)), 190, 0xe8f0ff, 1.1)

    # Out-of-focus bokeh energy sparks behind the mech (never blocking the lens)
    rnd = random.Random(hash(mid) & 0xffff)
    mote_mat = emissive_mat('Mote', d['mote'], 16.0)
    for _ in range(32):
        y = rnd.uniform(1.1, 3.0)
        spread = 0.75 + (y + dist) * 0.28
        x = f.x + rnd.uniform(-spread, spread)
        z = f.z + rnd.uniform(-spread * 0.85, spread * 0.85)
        bpy.ops.mesh.primitive_ico_sphere_add(
            subdivisions=1,
            radius=rnd.uniform(0.007, 0.020),
            location=(x, y, z),
        )
        m = bpy.context.active_object
        m.data.materials.append(mote_mat)
        m.visible_shadow = False

    path = os.path.join(PREVIEW, f'raw_{mid}.png')
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    post(path, os.path.join(OUT, f'ui_portrait_{mid}.png'), d)


def blur(a, r):
    """Fast approximate Gaussian via 3 separable box passes."""
    out = a
    for _ in range(3):
        for ax in (0, 1):
            pad = [(0, 0)] * out.ndim
            pad[ax] = (r + 1, r)
            p = np.pad(out, pad, mode='edge')
            c = np.cumsum(p, axis=ax)
            hi = np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax)
            lo = np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)
            out = (hi - lo) / (2 * r + 1)
    return out


def post(src, dst, d):
    img = bpy.data.images.load(src)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3]
    bpy.data.images.remove(img)

    # Multi-radius optical bloom on emissive visors/cores/blades
    lum = px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    bright = px * np.clip((lum - 0.58) / 0.42, 0, 1)[..., None]
    bloom = blur(bright, 5) * 0.55 + blur(bright, 18) * 0.45
    px = px + bloom * 0.52

    # Crisp micro-contrast S-curve + subtle deep-navy shadow tint
    px = np.clip(px, 0, 1)
    sh = np.array(srgb(d['shadow']), dtype=np.float32) ** (1 / 2.2)
    lum = np.clip(px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32), 0, 1)[..., None]
    px = px * 0.94 + sh * 0.10 * (1 - lum) + px * 0.06 * lum
    px = np.clip(px, 0, 1)

    # Subtle framing vignette (bright center on face/chest, deeper corners)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = (xx / w - 0.5) * 2
    ny = (yy / h - 0.46) * 2
    v = np.clip(1 - (nx * nx + ny * ny) * 0.28, 0.42, 1) ** 1.35
    px = px * v[..., None]

    # Box downsample 768 -> 384
    k = w // FINAL
    px = px[:FINAL * k, :FINAL * k].reshape(FINAL, k, FINAL, k, 3).mean(axis=(1, 3))
    px = np.clip(px, 0, 1)

    out = bpy.data.images.new('post', FINAL, FINAL, alpha=False)
    rgba = np.concatenate([px, np.ones((FINAL, FINAL, 1), dtype=np.float32)], axis=2)
    out.pixels = rgba.ravel()
    out.filepath_raw = dst
    out.file_format = 'PNG'
    out.save()
    bpy.data.images.remove(out)
    print(f'[keyart] wrote {dst}')


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ids = argv or list(DIRECTION.keys())
    for mid in ids:
        render_mech(mid, DIRECTION[mid])
