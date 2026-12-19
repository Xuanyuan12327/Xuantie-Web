#!/usr/bin/env python3
"""
Blender mech export — turn the redesigned .blend mechs into game-ready GLB.

Usage:
  blender --background --python scripts/blender-mech-export.py -- \
      [--src <blend dir>] [--out <glb out dir>] [blade cannon tank dash]

Reads  <src>/mech_<id>.blend  (default: ../../mech-redesign/blend relative to the repo)
Writes <out>/mech_<id>.glb    (default: public/art/mechs)

What it does per mech:
  1. bakes the per-mech scale into every mesh (Blender units -> game units) and
     drops the STAGE collection / lights / cameras;
  2. classifies every part into a joint group (Hip / Torso / Head / ArmL / ArmR /
     ElbowL / ElbowR / LegL / LegR / ShinL / ShinR), splitting mirrored (x-baked)
     limb parts into their left (+X) / right (-X) halves;
  3. groups animated sub-assemblies into D_* empties: skirt swings, dash folding
     wings, tank shield (+ rings + core), cannon gun + spinning barrel cluster;
  4. writes mount markers (M_*) and thruster flame anchors (F_*) as empties;
  5. exports one flat GLB: every J_/D_/M_/F_ empty is a root node at its pivot,
     children meshes carry group-local coordinates.

Runtime (src/art/mechs/GlbMech.ts) merges parts per (group, material slot, tier),
re-maps material names onto MechMatSet and re-parents the groups into MechKit.

Conventions:
  Blender: +X = mech left, -Y = front, +Z = up.  glTF/three.js: +X left, +Y up, +Z front.
  A group empty with identity rotation exports with identity rotation in three.js and
  its children's local coordinates are automatically in the Y-up game frame.
"""
import math
import os
import re
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
DEFAULT_SRC = os.path.abspath(os.path.join(ROOT, '..', '..', 'mech-redesign', 'blend'))
DEFAULT_OUT = os.path.join(ROOT, 'art-source', 'frames')  # input to npm run art:frames

# ----------------------------------------------------------------------------
# per-mech specs (Blender coordinates, pre-scale)
# ----------------------------------------------------------------------------

CANNON_GUN_P0 = (-1.06, -0.24, 2.00)
CANNON_GUN_DIR = (0.0, -0.94, -0.34)
CANNON_BARREL_AT = 1.04  # distance along the barrel axis from P0 to the cluster centre

SPECS = {
    'blade': {
        'scale': 0.65,
        'joints': {
            'Torso': (0.0, 0.0, 2.38),
            'Head': (0.0, 0.0, 3.06),
            'ArmL': (0.74, 0.0, 2.80), 'ElbowL': (0.90, 0.03, 2.27),
            'ArmR': (-0.74, 0.0, 2.80), 'ElbowR': (-0.90, -0.04, 2.27),
            'LegL': (0.235, 0.0, 2.02), 'ShinL': (0.335, -0.03, 1.28),
            'LegR': (-0.235, 0.0, 2.02), 'ShinR': (-0.335, -0.03, 1.28),
        },
        'rules': [
            (r'tasset_front.*', 'D:swing_front'),
            (r'tasset_side_.*', 'D:swing_side'),
            (r'tasset_back.*', 'D:swing_back'),
            (r'(helmet|brow.*|cheek.*|face_mask|visor.*|crest_.*|crescent_horn|head_fin|mouth_\d+|neck)', 'Head'),
            (r'l_(shoulder|pauldron|sode|upper).*', 'ArmL'),
            (r'l_elbow.*|l_forearm.*|l_wrist|l_palm|l_finger.*|l_thumb', 'ElbowL'),
            (r'r_(shoulder|pauldron|upper).*', 'ArmR'),
            (r'r_elbow.*|r_forearm.*|r_wrist|sword_.*', 'ElbowR'),
            (r'hip_joint|hip_drum', 'Leg'),
            (r'thigh_.*', 'Leg'),
            (r'(knee|shin|calf|ankle|foot|heel|toe)_.*', 'Shin'),
            (r'pelvis_core|belt|buckle.*|codpiece.*|sheath.*', 'Hip'),
            (r'(chest_.*|core_.*|pectoral.*|sternum|rib_.*|torso_core|collar_back.*|back_plate|backpack.*|'
             r'spine_.*|waist_col|ab_.*|wing_blade.*|wing_hinge|thruster.*)', 'Torso'),
        ],
        'dyn': {
            'swing_front': {'kind': 'swing', 'split': False, 'params': {'ax': 0.30, 'az': 0.0, 'amp': 0.9, 'phase': 0.1, 'flare': 0.30}},
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.45, 'az': 0.45, 'amp': 0.8, 'phase': 1.3, 'flare': 0.28}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.60, 'az': 0.12, 'amp': 1.0, 'phase': 0.3, 'flare': 0.32}},
        },
        'flames': [
            ('Torso', 'thruster_glow*', (0.0, -0.86, -0.50), 0.72),
        ],
        'mounts': [
            ('muzzle_r', 'ElbowR', 'sword_tip'),
            ('weapon_tip_r', 'ElbowR', 'sword_tip'),
            ('muzzle_l', 'ElbowL', ('l_palm', (0.0, -0.10, 0.0))),
            ('weapon_tip_l', 'ElbowL', ('l_palm', (0.0, -0.24, 0.0))),
            ('shield_center', 'Torso', ('abs', (0.0, -0.26, 2.72))),
            ('thruster_l', 'Torso', ('abs', (-0.14, 0.53, 2.40))),
            ('thruster_r', 'Torso', ('abs', (0.14, 0.53, 2.40))),
            ('back_thruster_l', 'Torso', ('abs', (-0.14, 0.58, 2.40))),
            ('back_thruster_r', 'Torso', ('abs', (0.14, 0.58, 2.40))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.56, 2.62))),
            ('foot_l', 'ShinL', ('abs', (0.405, 0.02, 0.02))),
            ('foot_r', 'ShinR', ('abs', (-0.405, 0.02, 0.02))),
        ],
    },
    'cannon': {
        'scale': 0.675,
        'joints': {
            'Torso': (0.0, 0.0, 2.02),
            'Head': (0.0, -0.06, 2.90),
            'ArmL': (0.86, 0.0, 2.62), 'ElbowL': (1.06, -0.10, 2.06),
            'ArmR': (-0.86, 0.0, 2.62), 'ElbowR': (-1.06, -0.14, 2.08),
            'LegL': (0.38, 0.0, 1.68), 'ShinL': (0.56, -0.03, 1.14),
            'LegR': (-0.38, 0.0, 1.68), 'ShinR': (-0.56, -0.03, 1.14),
        },
        'rules': [
            (r'skirt_side.*', 'D:swing_side'),
            (r'skirt_back.*', 'D:swing_back'),
            (r'cannon_.*|clamp_.*', 'D:gun'),
            (r'barrel_.*', 'D:barrel'),
            (r'(helm|face|brow|chin|ear_[lr]|antenna.*|mono_eye.*|neck_ring)', 'Head'),
            (r'l_(shoulder|pauldron|upper).*|pod_.*', 'ArmL'),
            (r'l_elbow.*|l_forearm.*|l_wrist|fist_.*|l_shield_.*', 'ElbowL'),
            (r'r_(shoulder|pauldron|upper).*', 'ArmR'),
            (r'r_elbow.*', 'ElbowR'),
            (r'thigh_.*', 'Leg'),
            (r'(knee|shin|calf|ankle|foot|heel|toe|sole).*', 'Shin'),
            (r'pelvis_core|belt|buckle.*|codpiece.*', 'Hip'),
            (r'(torso_.*|chest_.*|collar.*|belly.*|reactor_.*|side_rib_.*|back_vent_.*|backpack.*|'
             r'waist_.*|ammo_.*|exhaust.*)', 'Torso'),
        ],
        'dyn': {
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.35, 'az': 0.40, 'amp': 0.7, 'phase': 1.1, 'flare': 0.22}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.55, 'az': 0.10, 'amp': 0.8, 'phase': 0.5, 'flare': 0.26}},
            'gun': {'kind': 'gun', 'pivot': CANNON_GUN_P0, 'dir': CANNON_GUN_DIR},
            'barrel': {'kind': 'barrel', 'parent': 'gun', 'at': CANNON_BARREL_AT},
        },
        'flames': [
            ('Torso', 'exhaust_glow*', (0.0, 0.95, -0.30), 0.60),
            ('ShinL', 'calf_thruster_glow', (0.0, -0.86, -0.50), 0.50),
        ],
        'mounts': [
            ('muzzle_r', 'ElbowR', 'barrel_muzzle'),
            ('weapon_tip_r', 'ElbowR', 'barrel_muzzle'),
            ('muzzle_l', 'ElbowL', ('fist_core', (0.0, -0.24, 0.0))),
            ('weapon_tip_l', 'ElbowL', ('fist_core', (0.0, -0.36, 0.0))),
            ('shield_center', 'Torso', ('abs', (0.0, -0.20, 2.52))),
            ('thruster_l', 'Torso', ('abs', (-0.27, 0.86, 3.10))),
            ('thruster_r', 'Torso', ('abs', (0.27, 0.86, 3.10))),
            ('back_thruster_l', 'Torso', ('abs', (-0.27, 0.92, 3.10))),
            ('back_thruster_r', 'Torso', ('abs', (0.27, 0.92, 3.10))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.80, 2.64))),
            ('foot_l', 'ShinL', ('abs', (0.62, 0.02, 0.03))),
            ('foot_r', 'ShinR', ('abs', (-0.62, 0.02, 0.03))),
        ],
    },
    'tank': {
        'scale': 0.70,
        'joints': {
            'Torso': (0.0, 0.0, 1.88),
            'Head': (0.0, -0.02, 2.67),
            'ArmL': (0.88, 0.0, 2.34), 'ElbowL': (1.08, -0.06, 1.84),
            'ArmR': (-0.88, 0.0, 2.34), 'ElbowR': (-1.12, -0.12, 1.86),
            'LegL': (0.42, 0.0, 1.52), 'ShinL': (0.62, -0.03, 1.04),
            'LegR': (-0.42, 0.0, 1.52), 'ShinR': (-0.62, -0.03, 1.04),
        },
        'rules': [
            (r'skirt_side.*', 'D:swing_side'),
            (r'skirt_back.*', 'D:swing_back'),
            (r'shield_ring2', 'D:shield_ring2'),
            (r'shield_ring$', 'D:shield_ring1'),
            (r'shield_core.*', 'D:shield_core'),
            (r'shield_.*', 'D:shield'),
            (r'(helm|brow.*|bull_horn|cheek|faceplate|visor_.*|horn_ring|neck)', 'Head'),
            (r'l_(shoulder|pauldron|upper).*', 'ArmL'),
            (r'l_elbow.*|l_forearm.*|l_wrist|l_shield_arm.*', 'ElbowL'),
            (r'r_(shoulder|pauldron|upper).*', 'ArmR'),
            (r'r_elbow.*|r_forearm.*|r_fist|r_knuckle|maul_.*', 'ElbowR'),
            (r'thigh_.*', 'Leg'),
            (r'(knee|shin|calf|ankle|foot|heel|toe|sole).*', 'Shin'),
            (r'pelvis_core|belt|buckle.*|codpiece.*', 'Hip'),
            (r'(torso_core|chest_.*|clavicle|pectoral.*|sternum.*|core_.*|back_plate.*|backpack|gorget.*|'
             r'waist_.*|thruster_.*)', 'Torso'),
        ],
        'dyn': {
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.35, 'az': 0.35, 'amp': 0.55, 'phase': 1.1, 'flare': 0.20}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.60, 'az': 0.08, 'amp': 0.55, 'phase': 0.5, 'flare': 0.24}},
            'shield': {'kind': 'shield', 'pivot': (0.98, -0.56, 1.62)},
            'shield_ring1': {'kind': 'shieldRing', 'pivot': (0.98, -0.76, 1.72)},
            'shield_ring2': {'kind': 'shieldRing', 'pivot': (0.98, -0.76, 1.72)},
            'shield_core': {'kind': 'shieldCore', 'pivot': (0.98, -0.76, 1.72)},
        },
        'flames': [
            ('Torso', 'thruster_glow*', (0.0, -0.88, -0.47), 0.70),
        ],
        'mounts': [
            ('hammer_head', 'ElbowR', 'maul_head'),
            ('muzzle_r', 'ElbowR', ('abs', (-0.98, -0.90, 0.42))),
            ('weapon_tip_r', 'ElbowR', ('abs', (-0.98, -1.02, 0.42))),
            ('muzzle_l', 'Shield', ('abs', (0.98, -0.74, 1.72))),
            ('weapon_tip_l', 'Shield', ('abs', (0.98, -0.86, 1.72))),
            ('shield_center', 'Shield', ('abs', (0.98, -0.66, 1.62))),
            ('thruster_l', 'Torso', ('abs', (-0.25, 0.82, 1.92))),
            ('thruster_r', 'Torso', ('abs', (0.25, 0.82, 1.92))),
            ('back_thruster_l', 'Torso', ('abs', (-0.25, 0.86, 1.92))),
            ('back_thruster_r', 'Torso', ('abs', (0.25, 0.86, 1.92))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.80, 2.30))),
            ('foot_l', 'ShinL', ('abs', (0.66, 0.02, 0.02))),
            ('foot_r', 'ShinR', ('abs', (-0.66, 0.02, 0.02))),
        ],
    },
    'dash': {
        'scale': 0.72,
        'joints': {
            'Torso': (0.0, 0.0, 2.26),
            'Head': (0.0, 0.0, 2.805),
            'ArmL': (0.45, 0.0, 2.66), 'ElbowL': (0.60, -0.02, 2.12),
            'ArmR': (-0.45, 0.0, 2.66), 'ElbowR': (-0.60, -0.02, 2.12),
            'LegL': (0.30, 0.0, 2.00), 'ShinL': (0.36, -0.04, 1.48),
            'LegR': (-0.30, 0.0, 2.00), 'ShinR': (-0.36, -0.04, 1.48),
        },
        'rules': [
            (r'wing_up.*', 'D:wing_up'),
            (r'wing_mid.*', 'D:wing_mid'),
            (r'wing_low.*', 'D:wing_low'),
            (r'skirt_side.*|skirt_glow', 'D:swing_side'),
            (r'skirt_back.*', 'D:swing_back'),
            (r'(helm|face|brow_v|cheek_fin|chin|eye_.*|vfin.*|ear_fin_back|neck)', 'Head'),
            (r'pauldron.*|shoulder_l|shoulder_ring|upper_.*', 'Arm'),
            (r'elbow.*|forearm.*|wrist_cuff|hand|claw_.*', 'Elbow'),
            (r'thigh_.*', 'Leg'),
            (r'(knee.*|shin_.*|calf_fin.*|ankle.*|foot_.*|heel_.*|toe_blade.*)', 'Shin'),
            (r'pelvis_core|belt.*|codpiece.*', 'Hip'),
            (r'(chest_.*|core_.*|spine_.*|back_.*|waist_piston_.*)', 'Torso'),
        ],
        'dyn': {
            'wing_up': {'kind': 'wing', 'split': True, 'pivot': (0.22, 0.20, 2.66), 'params': {'phase': 0.2, 'fx': 0.0, 'fy': 0.95, 'fz': -0.30}},
            'wing_mid': {'kind': 'wing', 'split': True, 'pivot': (0.22, 0.24, 2.52), 'params': {'phase': 1.1, 'fx': 0.05, 'fy': 0.80, 'fz': -0.22}},
            'wing_low': {'kind': 'wing', 'split': True, 'pivot': (0.20, 0.28, 2.42), 'params': {'phase': 2.0, 'fx': 0.0, 'fy': 0.65, 'fz': -0.14}},
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.5, 'az': 0.4, 'amp': 0.9, 'phase': 1.4, 'flare': 0.26}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.75, 'az': 0.12, 'amp': 0.9, 'phase': 0.4, 'flare': 0.30}},
        },
        'flames': [
            ('Torso', 'back_nozzle_glow', (0.0, -0.80, -0.60), 0.60),
        ],
        'mounts': [
            ('muzzle_r', 'ElbowR', 'claw_tip'),
            ('weapon_tip_r', 'ElbowR', 'claw_tip'),
            ('muzzle_l', 'ElbowL', 'claw_tip'),
            ('weapon_tip_l', 'ElbowL', 'claw_tip'),
            ('shield_center', 'Torso', ('abs', (0.0, -0.24, 2.45))),
            ('thruster_l', 'Torso', ('abs', (-0.16, 0.46, 2.42))),
            ('thruster_r', 'Torso', ('abs', (0.16, 0.46, 2.42))),
            ('back_thruster_l', 'Torso', ('abs', (-0.16, 0.50, 2.42))),
            ('back_thruster_r', 'Torso', ('abs', (0.16, 0.50, 2.42))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.46, 2.56))),
            ('foot_l', 'ShinL', ('abs', (0.34, 0.0, 0.02))),
            ('foot_r', 'ShinR', ('abs', (-0.34, 0.0, 0.02))),
        ],
    },
    # --------------------------------------------------------------------
    # 扩充机体 05：猎隼 / FALCON — 远距狙击、侦察
    # --------------------------------------------------------------------
    'falcon': {
        'scale': 0.61,
        'joints': {
            'Torso': (0.0, 0.02, 2.43),
            'Head': (0.0, -0.01, 3.25),
            'ArmL': (0.55, 0.02, 3.02), 'ElbowL': (0.76, -0.10, 2.56),
            'ArmR': (-0.55, 0.02, 3.02), 'ElbowR': (-0.72, -0.13, 2.55),
            'LegL': (0.285, 0.02, 2.16), 'ShinL': (0.345, -0.15, 1.25),
            'LegR': (-0.285, 0.02, 2.16), 'ShinR': (-0.345, -0.01, 1.25),
        },
        'rules': [
            (r'tasset_front.*', 'D:swing_front'),
            (r'tasset_side.*', 'D:swing_side'),
            (r'tasset_back.*', 'D:swing_back'),
            (r'(helm.*|brow|beak_.*|eye_.*|crest_.*|antenna|neck)', 'Head'),
            (r'(shoulder_l|l_upper_.*|mantle_.*)', 'ArmL'),
            (r'(l_elbow.*|l_forearm.*|l_hand|l_wrist)', 'ElbowL'),
            (r'(shoulder_r|r_upper_.*|r_pauldron.*)', 'ArmR'),
            (r'(r_elbow.*|r_forearm.*|r_hand|r_wrist|rifle_.*|scope_.*|rail_.*|muzzle.*)', 'ElbowR'),
            (r'thigh_.*', 'Leg'),
            (r'(knee_.*|shin_.*|calf_.*|ankle_.*|boot_.*|heel_.*|toe_.*)', 'Shin'),
            (r'(pelvis_core|belt|belt_edge|buckle.*)', 'Hip'),
        ],
        'dyn': {
            'swing_front': {'kind': 'swing', 'split': False, 'params': {'ax': 0.28, 'az': 0.0, 'amp': 0.8, 'phase': 0.1, 'flare': 0.26}},
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.40, 'az': 0.35, 'amp': 0.75, 'phase': 1.2, 'flare': 0.24}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.5, 'az': 0.1, 'amp': 0.9, 'phase': 0.4, 'flare': 0.28}},
        },
        'flames': [
            ('Torso', 'thruster_glow*', (0.0, -0.86, -0.50), 0.55),
        ],
        'mounts': [
            ('muzzle_r', 'ElbowR', ('muzzle_core', (0.0, -0.05, 0.0))),
            ('weapon_tip_r', 'ElbowR', ('muzzle_core', (0.0, -0.13, 0.0))),
            ('muzzle_l', 'ElbowL', ('l_hand', (0.0, -0.08, 0.0))),
            ('weapon_tip_l', 'ElbowL', ('l_hand', (0.0, -0.18, 0.0))),
            ('shield_center', 'Torso', ('abs', (0.0, -0.22, 2.9))),
            ('thruster_l', 'Torso', ('abs', (-0.16, 0.44, 2.64))),
            ('thruster_r', 'Torso', ('abs', (0.16, 0.44, 2.64))),
            ('back_thruster_l', 'Torso', ('abs', (-0.16, 0.48, 2.64))),
            ('back_thruster_r', 'Torso', ('abs', (0.16, 0.48, 2.64))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.45, 2.82))),
            ('foot_l', 'ShinL', ('abs', (0.36, -0.17, 0.02))),
            ('foot_r', 'ShinR', ('abs', (-0.36, 0.04, 0.02))),
        ],
    },
    # --------------------------------------------------------------------
    # 扩充机体 06：炽砧 / ANVIL — 近战重装、击退（源 mech_brawler.blend）
    # --------------------------------------------------------------------
    'anvil': {
        'source': 'mech_brawler',
        'scale': 0.61,
        'joints': {
            'Torso': (0.0, 0.01, 2.22),
            'Head': (0.0, -0.01, 3.02),
            'ArmL': (0.66, 0.02, 2.80), 'ElbowL': (0.80, -0.24, 2.25),
            'ArmR': (-0.66, 0.02, 2.80), 'ElbowR': (-0.82, -0.04, 2.18),
            'LegL': (0.29, 0.02, 1.92), 'ShinL': (0.35, -0.193, 1.08),
            'LegR': (-0.29, 0.02, 1.92), 'ShinR': (-0.35, 0.124, 1.08),
        },
        'rules': [
            (r'tasset_front.*', 'D:swing_front'),
            (r'tasset_side.*', 'D:swing_side'),
            (r'tasset_back.*', 'D:swing_back'),
            (r'(helm.*|brow.*|jaw_.*|visor.*|crest|ear_.*|neck)', 'Head'),
            (r'(ua_(core|frame|plate)_L|shoulder_tail|furnace_.*)', 'ArmL'),
            (r'(elbow_L|elbow_axis_L|fa_(core|frame|plate)_L|piston_L|piston_sleeve_L|cuff_L|cuff_brass_L|gauntlet_.*_L|strike_.*_L|stud_L_\d+)', 'ElbowL'),
            (r'(ua_(core|frame|plate)_R|r_shoulder_blade.*)', 'ArmR'),
            (r'(elbow_R|elbow_axis_R|fa_(core|frame|plate)_R|piston_R|piston_sleeve_R|cuff_R|cuff_brass_R|gauntlet_.*_R|strike_.*_R|stud_R_\d+)', 'ElbowR'),
            (r'(pauldron.*|shoulder_ball)', 'Arm'),
            (r'thigh_.*', 'Leg'),
            (r'(knee.*|shin_.*|calf_.*|ankle.*|foot.*|heel.*|toe.*|boot.*|sole.*)', 'Shin'),
            (r'(pelvis_core|belt.*)', 'Hip'),
        ],
        'dyn': {
            'swing_front': {'kind': 'swing', 'split': False, 'params': {'ax': 0.3, 'az': 0.0, 'amp': 0.55, 'phase': 0.1, 'flare': 0.22}},
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.35, 'az': 0.35, 'amp': 0.5, 'phase': 1.1, 'flare': 0.2}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.55, 'az': 0.08, 'amp': 0.55, 'phase': 0.5, 'flare': 0.24}},
        },
        'flames': [
            ('Torso', 'radiator_glow*', (0.0, 0.85, -0.52), 0.55),
            ('ArmL', 'furnace_stack_core', (0.0, 1.0, 0.15), 0.42),
        ],
        'mounts': [
            ('muzzle_r', 'ElbowR', ('strike_core_R', (0.0, -0.10, 0.0))),
            ('weapon_tip_r', 'ElbowR', ('strike_core_R', (0.0, -0.24, 0.0))),
            ('muzzle_l', 'ElbowL', ('strike_core_L', (0.0, -0.16, 0.0))),
            ('weapon_tip_l', 'ElbowL', ('strike_core_L', (0.0, -0.32, 0.0))),
            ('shield_center', 'Torso', ('abs', (0.0, -0.26, 2.67))),
            ('thruster_l', 'Torso', ('abs', (-0.38, 0.62, 3.16))),
            ('thruster_r', 'Torso', ('abs', (0.38, 0.62, 3.16))),
            ('back_thruster_l', 'Torso', ('abs', (-0.38, 0.66, 3.16))),
            ('back_thruster_r', 'Torso', ('abs', (0.38, 0.66, 3.16))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.45, 2.86))),
            ('foot_l', 'ShinL', ('abs', (0.36, -0.24, 0.02))),
            ('foot_r', 'ShinR', ('abs', (-0.36, 0.20, 0.02))),
        ],
    },
    # --------------------------------------------------------------------
    # 扩充机体 07：荒狼 / DIREWOLF — 游斗刺客、追击
    # --------------------------------------------------------------------
    'wolf': {
        'scale': 0.645,
        'joints': {
            'Torso': (0.0, 0.02, 2.36),
            'Head': (0.0, -0.08, 3.12),
            'ArmL': (0.53, -0.02, 2.94), 'ElbowL': (0.74, -0.22, 2.50),
            'ArmR': (-0.53, -0.02, 2.94), 'ElbowR': (-0.72, -0.20, 2.47),
            'LegL': (0.255, 0.06, 2.12), 'ShinL': (0.345, -0.22, 1.22),
            'LegR': (-0.255, 0.06, 2.12), 'ShinR': (-0.345, 0.10, 1.22),
        },
        'rules': [
            (r'tail_.*', 'D:swing_tail'),
            (r'tasset_front.*', 'D:swing_front'),
            (r'tasset_side.*', 'D:swing_side'),
            (r'tasset_back.*', 'D:swing_back'),
            (r'(helm.*|brow|muzzle_(side|top)|nose|ear_.*|ear_in_.*|eye_.*|fang_.*|forehead_ring|neck)', 'Head'),
            (r'(shoulder_l|l_upper_.*|l_pauldron.*|mane_.*)', 'ArmL'),
            (r'(l_elbow|l_forearm.*|l_palm|l_wrist|claw_.*)', 'ElbowL'),
            (r'(shoulder_r|r_upper_.*|r_pauldron.*)', 'ArmR'),
            (r'(r_elbow|r_forearm.*|r_hand|r_wrist|cleaver_.*)', 'ElbowR'),
            (r'thigh_.*', 'Leg'),
            (r'(knee.*|shin_.*|calf_.*|ankle_.*|boot_.*|heel_.*|toe_.*)', 'Shin'),
            (r'(pelvis_core|belt.*)', 'Hip'),
        ],
        'dyn': {
            'swing_front': {'kind': 'swing', 'split': False, 'params': {'ax': 0.28, 'az': 0.0, 'amp': 0.85, 'phase': 0.1, 'flare': 0.28}},
            'swing_side': {'kind': 'swing', 'split': True, 'params': {'ax': 0.42, 'az': 0.4, 'amp': 0.85, 'phase': 1.3, 'flare': 0.26}},
            'swing_back': {'kind': 'swing', 'split': False, 'params': {'ax': 0.6, 'az': 0.12, 'amp': 0.9, 'phase': 0.4, 'flare': 0.3}},
            'swing_tail': {'kind': 'swing', 'split': False, 'pivot': (0.25, 0.36, 2.02), 'params': {'ax': 0.22, 'az': 0.5, 'amp': 0.8, 'phase': 0.7, 'flare': 0.3}},
        },
        'flames': [
            ('Torso', 'back_thruster_glow*', (0.0, -0.86, -0.50), 0.5),
        ],
        'mounts': [
            ('muzzle_r', 'ElbowR', ('cleaver_blade', (-0.03, -0.03, -0.42))),
            ('weapon_tip_r', 'ElbowR', ('cleaver_blade', (-0.03, -0.03, -0.5))),
            ('muzzle_l', 'ElbowL', ('claw_tip_1', (0.0, -0.08, 0.0))),
            ('weapon_tip_l', 'ElbowL', ('claw_tip_1', (0.0, -0.16, 0.0))),
            ('shield_center', 'Torso', ('abs', (0.0, -0.20, 2.78))),
            ('thruster_l', 'Torso', ('abs', (-0.13, 0.40, 2.56))),
            ('thruster_r', 'Torso', ('abs', (0.13, 0.40, 2.56))),
            ('back_thruster_l', 'Torso', ('abs', (-0.13, 0.43, 2.56))),
            ('back_thruster_r', 'Torso', ('abs', (0.13, 0.43, 2.56))),
            ('thruster_back', 'Torso', ('abs', (0.0, 0.34, 2.76))),
            ('foot_l', 'ShinL', ('abs', (0.37, -0.42, 0.02))),
            ('foot_r', 'ShinR', ('abs', (-0.37, 0.23, 0.02))),
        ],
    },
}

SIDE_SPLIT = {
    'Leg': ('LegL', 'LegR'),
    'Shin': ('ShinL', 'ShinR'),
    'Arm': ('ArmL', 'ArmR'),
    'Elbow': ('ElbowL', 'ElbowR'),
}


def base_name(name):
    return re.sub(r'\.\d+$', '', name)


def game(p, s):
    """Blender (x, y back, z up) -> game (x, y up, z front), scaled by s."""
    return Vector((p[0] * s, p[2] * s, -p[1] * s))


def bscaled(p, s):
    """Blender coordinates scaled into game units (still Blender axes)."""
    return Vector((p[0] * s, p[1] * s, p[2] * s))


# ----------------------------------------------------------------------------
# scene helpers
# ----------------------------------------------------------------------------

def load_mech_meshes(blend_path, scale):
    bpy.ops.wm.open_mainfile(filepath=blend_path)
    mech_coll = next((c for c in bpy.data.collections if c.name.startswith('MECH_')), None)
    keep = set(mech_coll.all_objects) if mech_coll else {o for o in bpy.data.objects if o.type == 'MESH'}
    for o in list(bpy.data.objects):
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    coll = bpy.context.scene.collection
    parts = {}
    for o in list(bpy.data.objects):
        if o.type != 'MESH' or not o.data:
            continue
        # detach from any parent, copy mesh data, bake world transform + scale into vertices
        mw = o.matrix_world.copy()
        o.parent = None
        o.data = o.data.copy()
        o.data.transform(Matrix.Scale(scale, 4) @ mw)
        o.matrix_world = Matrix.Identity(4)
        parts[o.name] = o
    return parts, coll


def new_empty(name, loc=(0.0, 0.0, 0.0), quat=None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.05
    e.location = Vector(loc)
    if quat is not None:
        e.rotation_mode = 'QUATERNION'
        e.rotation_quaternion = quat
    bpy.context.scene.collection.objects.link(e)
    return e


def mesh_bounds(obj):
    vs = [v.co for v in obj.data.vertices]
    mn = Vector((min(v.x for v in vs), min(v.y for v in vs), min(v.z for v in vs)))
    mx = Vector((max(v.x for v in vs), max(v.y for v in vs), max(v.z for v in vs)))
    return mn, mx


def mesh_center(obj):
    mn, mx = mesh_bounds(obj)
    return (mn + mx) * 0.5


def side_centers(obj):
    """Mean vertex position of the x>0 half and the x<0 half of a mirrored mesh."""
    pos = [v.co for v in obj.data.vertices if v.co.x > 0.0]
    neg = [v.co for v in obj.data.vertices if v.co.x < 0.0]
    if not pos or not neg:
        return None
    return sum(pos, Vector()) / len(pos), sum(neg, Vector()) / len(neg)


def tier_of(obj):
    mn, mx = mesh_bounds(obj)
    d = mx - mn
    m = max(d.x, d.y, d.z)
    slots = {m.name for m in obj.data.materials if m}
    if m < TIER2_MAX:
        return 1 if slots & ENERGY_SLOTS else 2
    if m < TIER1_MAX:
        return 1
    return 0


def split_side(obj, keep):
    """Delete faces on the wrong side of x=0. keep=+1 keeps x>=0 (L), -1 keeps x<0 (R)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    kill = []
    for f in bm.faces:
        cx = sum(v.co.x for v in f.verts) / len(f.verts)
        if (keep > 0 and cx < 0.0) or (keep < 0 and cx >= 0.0):
            kill.append(f)
    if len(kill) >= len(bm.faces):
        bm.free()
        return False
    if kill:
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    me.update()
    return True


def dup_object(obj, name):
    other = obj.copy()
    other.data = obj.data.copy()
    other.name = name
    bpy.context.scene.collection.objects.link(other)
    return other


def bake_into_group(obj, group):
    """Bake group-local coordinates into the mesh and parent it to the empty."""
    obj.data.transform(group.matrix_world.inverted())
    obj.parent = group
    obj.matrix_parent_inverse = Matrix.Identity(4)
    obj.location = (0.0, 0.0, 0.0)
    obj.rotation_euler = (0.0, 0.0, 0.0)
    obj.scale = (1.0, 1.0, 1.0)


ENERGY_SLOTS = {'energy_core', 'energy_core_hot'}


def bake_uv_and_vertex_ao(buckets, scale):
    """Project clean box UVs (TEXCOORD_0) and bake inter-part BVHTree AO into vertex color (COLOR_0)."""
    bpy.context.view_layer.update()

    # Build combined world-space BVH from all solid armor/joint meshes (skip emissive energy cores)
    all_verts = []
    all_polys = []
    objs = []
    for gid, glist in buckets.items():
        for o in glist:
            if o.type != 'MESH' or not o.data:
                continue
            objs.append(o)
            slots = {m.name for m in o.data.materials if m}
            if slots and slots.issubset(ENERGY_SLOTS):
                continue
            me = o.data
            mw = o.matrix_world
            base = len(all_verts)
            for v in me.vertices:
                all_verts.append(mw @ v.co)
            for p in me.polygons:
                vs = p.vertices
                if len(vs) == 3:
                    all_polys.append((base + vs[0], base + vs[1], base + vs[2]))
                elif len(vs) > 3:
                    for k in range(1, len(vs) - 1):
                        all_polys.append((base + vs[0], base + vs[k], base + vs[k + 1]))

    bvh = BVHTree.FromPolygons(all_verts, all_polys) if all_polys else None

    # 16 stratified Fibonacci hemisphere directions in local tangent space (+Z = normal)
    rays = []
    golden = math.pi * (3.0 - math.sqrt(5.0))
    n_rays = 16
    for i in range(n_rays):
        z = (i + 0.5) / n_rays  # cosine weighted elevation (0.03..0.97)
        r = math.sqrt(max(0.0, 1.0 - z * z))
        phi = i * golden
        rays.append((r * math.cos(phi), r * math.sin(phi), z))

    max_dist = max(0.32, 0.55 * scale)
    bias = 0.008 * max(0.5, scale)
    uv_scale = 0.7

    for o in objs:
        me = o.data
        if not me.vertices or not me.polygons:
            continue
        mw = o.matrix_world
        rot = mw.to_3x3().normalized()
        slots = {m.name for m in me.materials if m}
        is_energy = bool(slots) and slots.issubset(ENERGY_SLOTS)

        # Ensure box-projected UVMap exists
        while me.uv_layers:
            me.uv_layers.remove(me.uv_layers[0])
        uv_layer = me.uv_layers.new(name='UVMap')
        verts = me.vertices
        for poly in me.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                co = verts[me.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    u, v = co.x, co.y
                elif ax >= ay:
                    u, v = co.y, co.z
                else:
                    u, v = co.x, co.z
                uv_layer.data[li].uv = (u * uv_scale, v * uv_scale)

        # Clear old color attributes and create active COLOR_0 byte color attribute
        while me.color_attributes:
            me.color_attributes.remove(me.color_attributes[0])
        col_attr = me.color_attributes.new(name='Col', type='BYTE_COLOR', domain='CORNER')
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0

        if is_energy or bvh is None:
            v_ao = [1.0] * len(verts)
        else:
            v_ao = [1.0] * len(verts)
            for vi, v in enumerate(verts):
                wpos = mw @ v.co
                wnrm = (rot @ v.normal).normalized()
                if wnrm.length_squared < 1e-6:
                    wnrm = Vector((0.0, 0.0, 1.0))
                up = Vector((1.0, 0.0, 0.0)) if abs(wnrm.z) > 0.9 else Vector((0.0, 0.0, 1.0))
                tx = up.cross(wnrm).normalized()
                ty = wnrm.cross(tx)
                orig = wpos + wnrm * bias
                occ_sum = 0.0
                for rx, ry, rz in rays:
                    rdir = tx * rx + ty * ry + wnrm * rz
                    loc, _, _, dist = bvh.ray_cast(orig, rdir, max_dist)
                    if loc is not None and dist is not None:
                        falloff = 1.0 - (dist / max_dist)
                        occ_sum += falloff * rz
                # Normalize and clamp to crisp but non-murky [0.54 .. 1.0]
                ao = 1.0 - min(0.46, (occ_sum / (n_rays * 0.42)) * 0.46)
                v_ao[vi] = max(0.54, min(1.0, ao))

        col_data = col_attr.data
        loops = me.loops
        for li in range(len(loops)):
            ao = v_ao[loops[li].vertex_index]
            col_data[li].color = (ao, ao, ao, 1.0)
        me.update()


# ----------------------------------------------------------------------------
# mount / flame computation (Blender coords, pre-scale -> game offsets)
# ----------------------------------------------------------------------------

def compute_mounts(mech, spec, parts):
    s = spec['scale']
    joints = {k: game(v, s) for k, v in spec['joints'].items()}
    joints['Torso'] = game(spec['joints']['Torso'], s)
    joints['Hip'] = Vector((0.0, 0.0, 0.0))
    dyn = spec['dyn']
    if 'shield' in dyn:
        joints['Shield'] = game(dyn['shield']['pivot'], s)
    out = []

    def abs_game(p):
        return game(p, s)

    for name, joint, src in spec['mounts']:
        if isinstance(src, str):
            if src == 'sword_tip':
                handle = mesh_center(parts['sword_handle'])
                tip = max((v.co for v in parts['sword_blade'].data.vertices), key=lambda v: (v - handle).length)
                world = game(tip, 1.0)  # vertices are already scaled
            elif src == 'barrel_muzzle':
                dirv = Vector(dyn['gun']['dir']).normalized()
                p0 = Vector(dyn['gun']['pivot'])
                world = game(p0 + dirv * 1.66, s)
            elif src == 'maul_head':
                world = game((-0.98, -0.54, 0.42), s)
            elif src == 'claw_tip':
                # far forward point of the claw blades on this side (x sign from joint)
                side = 1.0 if joint.endswith('L') else -1.0
                obj = parts['claw_out']
                cand = [v.co for v in obj.data.vertices if v.co.x * side > 0.0]
                tip = min(cand, key=lambda v: v.y)
                world = game((tip.x, tip.y - 0.04 * s, tip.z), 1.0)
            else:
                raise ValueError(f'unknown mount source {src}')
            local = world - joints[joint]
        else:
            kind, val = src
            if kind == 'abs':
                local = abs_game(val) - joints[joint]
            elif kind == 'obj':
                local = game(mesh_center(parts[val]), s) - joints[joint]
            else:
                # (part name, blender offset): part centre + offset (centre is already scaled)
                local = game(mesh_center(parts[kind]) + Vector(val) * s, 1.0) - joints[joint]
        out.append((name, joint, local))
    return out


def compute_flames(spec, parts):
    s = spec['scale']
    joints = {k: game(v, s) for k, v in spec['joints'].items()}
    joints['Torso'] = game(spec['joints']['Torso'], s)
    out = []
    for joint, pattern, dir_game, w in spec['flames']:
        rx = re.compile('^' + pattern.replace('*', '.*') + '$')
        matched = [o for n, o in parts.items() if rx.match(n)]
        if not matched:
            print(f'  [warn] no flame part matched {pattern}')
            continue
        anchors = []
        for o in matched:
            sc = side_centers(o)
            if sc is not None and len(matched) == 1:
                anchors.extend([(joint, sc[0]), (joint.replace('L', 'R') if joint.endswith('L') else joint, sc[1])])
            else:
                anchors.append((joint, mesh_center(o)))
        for j, c in anchors:
            out.append((j, game(c, 1.0) - joints[j], Vector(dir_game).normalized(), w))
    return out


# ----------------------------------------------------------------------------
# main export per mech
# ----------------------------------------------------------------------------

def export_mech(mech, src_dir, out_dir):
    spec = SPECS[mech]
    s = spec['scale']
    blend = os.path.join(src_dir, spec.get('source', f'mech_{mech}') + '.blend')
    out = os.path.join(out_dir, f'mech_{mech}.glb')
    print(f'\n[export] {mech}: {blend}')
    parts, _ = load_mech_meshes(blend, s)
    print(f'  parts: {len(parts)}')

    # mounts & flames need the intact parts, compute before splitting
    mounts = compute_mounts(mech, spec, parts)
    flames = compute_flames(spec, parts)

    # --- classify parts into groups (may split into L/R halves) ---
    # group id -> list of (obj, name)
    assignments = []  # (group_id, obj)
    dyn = spec['dyn']
    unmatched = []
    for name, obj in list(parts.items()):
        b = base_name(name)
        target = None
        for pat, tgt in spec['rules']:
            if re.fullmatch(pat, b):
                target = tgt
                break
        if target is None:
            unmatched.append(name)
            target = 'Torso'
        if target.startswith('D:'):
            gname = target[2:]
            d = dyn[gname]
            if d.get('split'):
                r = dup_object(obj, f'{gname}_R')
                if split_side(obj, +1) and split_side(r, -1):
                    assignments.append((f'D:{gname}_L', obj))
                    assignments.append((f'D:{gname}_R', r))
                else:
                    # single-sided geometry, keep as the side it sits on
                    keep = obj if mesh_center(obj).x >= 0 else r
                    drop = r if keep is obj else obj
                    bpy.data.objects.remove(drop, do_unlink=True)
                    assignments.append((f'D:{gname}_{"L" if keep is obj else "R"}', keep))
            else:
                assignments.append((f'D:{gname}', obj))
        elif target in SIDE_SPLIT:
            gl, gr = SIDE_SPLIT[target]
            r = dup_object(obj, f'{name}_R')
            if split_side(obj, +1) and split_side(r, -1):
                assignments.append((f'J:{gl}', obj))
                assignments.append((f'J:{gr}', r))
            else:
                keep_l = mesh_center(obj).x >= 0
                keep, drop = (obj, r) if keep_l else (r, obj)
                bpy.data.objects.remove(drop, do_unlink=True)
                assignments.append((f'J:{gl if keep_l else gr}', keep))
        else:
            assignments.append((f'J:{target}', obj))
    if unmatched:
        print(f'  [warn] {len(unmatched)} unmatched parts fell back to Torso: {", ".join(sorted(unmatched)[:12])}')

    # --- gather group buckets ---
    buckets = {}
    for gid, obj in assignments:
        buckets.setdefault(gid, []).append(obj)

    # --- create group empties & parent parts ---
    empties = {}
    # joints
    for jname in ('Hip', 'Torso', 'Head', 'ArmL', 'ElbowL', 'ArmR', 'ElbowR', 'LegL', 'ShinL', 'LegR', 'ShinR'):
        pivot = Vector((0.0, 0.0, 0.0)) if jname == 'Hip' else bscaled(spec['joints'][jname], s)
        empties[f'J:{jname}'] = new_empty(f'J_{jname}', pivot)

    # dyn empties: pivots (create the gun empty first so the barrel child always finds its parent)
    gun_empty = None
    for gname, d in dyn.items():
        if d['kind'] == 'gun' and f'D:{gname}' in buckets:
            dirv = Vector(d['dir']).normalized()
            q = Vector((0.0, -1.0, 0.0)).rotation_difference(dirv)  # blender local -Y -> barrel dir
            gun_empty = new_empty('D_gun', bscaled(d['pivot'], s), q)
            empties[f'D:{gname}'] = gun_empty
    for gid, objs in list(buckets.items()):
        if not gid.startswith('D:'):
            continue
        gname = gid[2:]
        base = re.sub(r'_[LR]$', '', gname) if gname.startswith(('wing_', 'swing_side')) else gname
        d = dyn.get(base)
        if d is None:
            raise ValueError(f'missing dyn spec for {gname}')
        kind = d['kind']
        if kind == 'wing':
            px, py, pz = d['pivot']
            side = -1.0 if gname.endswith('_R') else 1.0
            pivot = bscaled((px * side, py, pz), s)
            empties[gid] = new_empty(f'D_{gname}', pivot)
        elif kind == 'swing':
            if 'pivot' in d:
                pivot = bscaled(d['pivot'], s)
            else:
                # pivot = top-centre of the combined bbox of the group
                mns, mxs = [], []
                for o in objs:
                    mn, mx = mesh_bounds(o)
                    mns.append(mn); mxs.append(mx)
                mn = Vector((min(m.x for m in mns), min(m.y for m in mns), min(m.z for m in mns)))
                mx = Vector((max(m.x for m in mxs), max(m.y for m in mxs), max(m.z for m in mxs)))
                c = (mn + mx) * 0.5
                pivot = Vector((c.x, c.y, mx.z))
            empties[gid] = new_empty(f'D_{gname}', pivot)
        elif kind in ('shield', 'shieldRing', 'shieldCore'):
            empties[gid] = new_empty(f'D_{gname}', bscaled(d['pivot'], s))
        elif kind == 'gun':
            continue  # pre-created above
        elif kind == 'barrel':
            if gun_empty is None:
                raise RuntimeError('barrel spec without gun spec')
            barrel = new_empty('D_barrel', (0.0, 0.0, 0.0))
            barrel.parent = gun_empty
            barrel.matrix_parent_inverse = Matrix.Identity(4)
            barrel.location = Vector((0.0, -d['at'] * s, 0.0))  # game-local (0, 0, at*s)
            empties[gid] = barrel
        else:
            raise ValueError(f'unknown dyn kind {kind}')

    bpy.context.view_layer.update()

    for gid, objs in buckets.items():
        g = empties[gid]
        for o in objs:
            bake_into_group(o, g)

    # --- War-machine hero proportions (smaller head, broader torso/pauldrons, heavier limbs & wings) ---
    # Applied in group-local space around each joint pivot so rigging, ground contact (Z=1 on legs/shins)
    # and mount sockets remain intact while eliminating the "toy soldier" head-to-body ratio.
    HERO_GROUP_SCALE = {
        'J:Head':   (0.85, 0.85, 0.86),
        'J:Torso':  (1.14, 1.12, 1.04),
        'J:ArmL':   (1.18, 1.14, 1.12),
        'J:ArmR':   (1.18, 1.14, 1.12),
        'J:ElbowL': (1.08, 1.12, 1.08),
        'J:ElbowR': (1.08, 1.12, 1.08),
        'J:LegL':   (1.10, 1.10, 1.00),
        'J:LegR':   (1.10, 1.10, 1.00),
        'J:ShinL':  (1.15, 1.15, 1.00),
        'J:ShinR':  (1.15, 1.15, 1.00),
    }
    if mech in ('cannon', 'tank'):
        # 重装机甲保留清晰威严的头盔体量，不拉高 Torso Z，同时抬高并略微前移头部避免被厚胸甲遮挡
        HERO_GROUP_SCALE['J:Head'] = (0.96, 0.96, 0.98)
        HERO_GROUP_SCALE['J:Torso'] = (1.12, 1.08, 1.00)
        head_empty = empties['J:Head']
        head_empty.location.z += (0.18 if mech == 'cannon' else 0.20) * s
        head_empty.location.y -= (0.08 if mech == 'cannon' else 0.10) * s
    shoulder_out = 0.055 * s
    for jname, sign in (('ArmL', 1.0), ('ElbowL', 1.0), ('ArmR', -1.0), ('ElbowR', -1.0)):
        empties[f'J:{jname}'].location.x += sign * shoulder_out
    for gid, objs in buckets.items():
        sc = HERO_GROUP_SCALE.get(gid)
        if sc is None and gid.startswith('D:wing'):
            sc = (1.16, 1.12, 1.14)
        if sc is None:
            continue
        sx, sy, sz = sc
        for o in objs:
            me = o.data
            for v in me.vertices:
                v.co.x *= sx
                v.co.y *= sy
                v.co.z *= sz
            me.update()

    # --- bake UVs (TEXCOORD_0) + inter-part BVHTree vertex color AO (COLOR_0) ---
    bake_uv_and_vertex_ao(buckets, s)

    # --- mount empties (children of their joint / shield group) ---
    for name, joint, local in mounts:
        parent = empties.get(f'D:shield') if joint == 'Shield' else empties[f'J:{joint}']
        # local is game-frame offset from the joint pivot -> Blender-local = C^-1 * local
        bl = Vector((local.x, -local.z, local.y))
        e = new_empty(f'M_{name}', (0.0, 0.0, 0.0))
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.location = bl
    # --- flame anchor empties ---
    fi = 0
    for joint, local, dir_g, w in flames:
        parent = empties[f'J:{joint}']
        dir_b = Vector((dir_g.x, -dir_g.z, dir_g.y)).normalized()
        q = Vector((0.0, -1.0, 0.0)).rotation_difference(dir_b)
        e = new_empty(f'F_{fi}', (0.0, 0.0, 0.0), q)
        e.parent = parent
        e.matrix_parent_inverse = Matrix.Identity(4)
        e.location = Vector((local.x, -local.z, local.y))
        e['flame_w'] = w
        fi += 1

    # --- export ---
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_animations=False,
        export_cameras=False,
        export_lights=False,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_vertex_color='ACTIVE',
        export_all_vertex_colors=True,
        export_active_vertex_color_when_no_material=True,
        export_materials='EXPORT',
        export_extras=True,
        export_skins=False,
        export_morph=False,
    )
    print(f'  [done] {out} ({os.path.getsize(out) / 1024:.0f} KB)')


def parse_args():
    argv = sys.argv
    argv = argv[argv.index('--') + 1:] if '--' in argv else []
    src, out, ids = DEFAULT_SRC, DEFAULT_OUT, []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == '--src':
            src = argv[i + 1]; i += 2
        elif a == '--out':
            out = argv[i + 1]; i += 2
        else:
            ids.append(a); i += 1
    return src, out, ids or list(SPECS.keys())


def main():
    src, out, ids = parse_args()
    for mech in ids:
        export_mech(mech, src, out)


if __name__ == '__main__':
    main()
