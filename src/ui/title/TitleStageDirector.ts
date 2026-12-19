import * as THREE from 'three';
import { type VariantFrame } from '../../art/mechs/GlbMech';
import { MECHS, type MechId } from '../../config';
import { publicUrl } from '../../assetUrl';
import { MechRig, type RigAnim } from '../../models';
import { createBiomeEnvTarget } from '../../art/lighting/BiomeEnv';
import { panoramaUrl } from '../../art/env/SkyDome';
import { createSurface, tileGeometry } from '../../art/materials/Surface';
import { applyMechSkinPreset, HANGAR_THEME_DEFS } from '../../art/mechs/SkinPresets';
import type { HangarThemeId } from '../../meta/ArmoryMeta';
import type { Quality } from '../../ui';
import { TitleAmbientDirector } from './TitleAmbientDirector';
import { TITLE_MECHS, titleMechAt } from './titleContent';

const H = 2.6;
const FOV = 36;
const IDLE: RigAnim = { showcase: true, clip: 'idle', stateT: 0, moveAmt: 0, speed: 0 };

export interface TitleStageOptions {
  aspect: number;
  width?: number;
  height?: number;
  renderer?: THREE.WebGLRenderer | null;
}

/** Shared interactive hangar. The static title can finish booting before any of these
 * assets are requested. All props use the same meter scale as the articulated rig. */
export class TitleStageDirector {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.06, 120);
  private exhibit: MechRig | null = null;
  private readonly rigs: (MechRig | undefined)[] = [];
  private readonly ambient = new TitleAmbientDirector();
  private readonly key = new THREE.DirectionalLight(0xffead0, 3.12);
  private readonly rim = new THREE.DirectionalLight(0xabddff, 3.45);
  private readonly accent = new THREE.PointLight(0xfdb978, 4.6, 6, 2);
  private readonly marker = new THREE.MeshBasicMaterial({ color: 0xffad45 });
  private readonly activeColor = new THREE.Color();
  private readonly props = new THREE.Group();
  private readonly motion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)');
  private probe: THREE.WebGLRenderTarget | null = null;
  private backdrop: THREE.Texture | null = null;
  private theme: HangarThemeId = 'dojo_forge';
  private skin = '';
  private quality: Quality = 'high';
  private built = false;
  private focusIdx = -1;
  private rosterIdx = 0;
  private displayed = -1;
  private yaw = 0;
  private speed = 0;
  private dragging = false;
  private resetting = false;
  private time = 0;
  private pulse = 0;
  private w = 1;
  private h = 1;
  private distance = 6;

  constructor(private opts: TitleStageOptions) {
    this.scene.environmentIntensity = 0.83;
    this.scene.background = new THREE.Color(0x121b24);
    this.scene.add(this.props, this.ambient.group);
    this.resize(opts.aspect, opts.width, opts.height);
  }

  setSelected(i: number): void {
    this.focusIdx = i >= 0 && i < TITLE_MECHS.length ? i : -1;
    this.layout();
  }

  setRosterSelection(i: number): void {
    if (i >= 0 && i < TITLE_MECHS.length) this.rosterIdx = i;
  }

  get shownIndex(): number { return this.focusIdx >= 0 ? this.focusIdx : this.rosterIdx; }
  get shownMechId(): string { return titleMechAt(this.shownIndex).id; }

  setSkin(id: string): void {
    if (id === this.skin) return;
    this.skin = id;
    for (const c of TITLE_MECHS) this.refreshMechRig(c.id);
  }

  setTheme(theme: HangarThemeId): void {
    this.theme = HANGAR_THEME_DEFS[theme] ? theme : 'dojo_forge';
    if (this.built) this.loadBackdrop();
  }

  private loadBackdrop(): void {
    const theme = this.theme;
    const spec = HANGAR_THEME_DEFS[theme];
    const url = theme === 'dojo_forge' ? publicUrl('/art/keyart/env_hangar.webp')
      : panoramaUrl(theme === 'armillary_citadel' ? 'armillary_finale' : theme === 'deepsea_dock' ? 'deepsea' : 'cyber');
    this.key.color.set(spec.keyLightHex);
    this.rim.color.set(theme === 'dojo_forge' ? 0x92dafa : spec.rimLightHex);
    new THREE.TextureLoader().load(url, texture => {
      if (!this.built || this.theme !== theme) { texture.dispose(); return; }
      texture.colorSpace = THREE.SRGBColorSpace;
      this.backdrop?.dispose();
      this.backdrop = texture;
      this.scene.background = texture;
      if (this.opts.renderer) {
        const bi = theme === 'deepsea_dock' ? 'deepsea' : theme === 'cyber_spire' ? 'cyber' : theme === 'armillary_citadel' ? 'dojo' : 'lava';
        const probe = createBiomeEnvTarget(this.opts.renderer, bi, texture);
        this.scene.environment = probe.texture;
        this.probe?.dispose();
        this.probe = probe;
      }
      this.layout();
    });
  }

  dragStart(): void { this.dragging = true; this.resetting = false; this.speed = 0; }
  dragMove(dx: number): void {
    if (!this.dragging) return;
    const delta = dx * (Math.PI * 2 / Math.max(340, this.w * 0.57));
    this.yaw += delta;
    this.speed = this.motion && this.motion.matches ? 0 : THREE.MathUtils.clamp(delta * 38, -6, 6);
  }
  dragEnd(): void { this.dragging = false; }
  resetOrbit(): void {
    this.dragging = false;
    this.speed = 0;
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.resetting = true;
  }

  setQuality(q: Quality): void {
    this.quality = q;
    const size = q === 'high' ? 2048 : 1024;
    if (this.key.shadow.mapSize.x !== size || q === 'low') {
      this.key.shadow.dispose();
      this.key.shadow.map = null;
      this.key.shadow.mapSize.set(size, size);
    }
    this.key.castShadow = q !== 'low';
    this.ambient.setQuality(q);
    // One stationary rig can retain its fingers and visor on all presets.
    for (const rig of this.rigs) rig?.setDetail('high');
  }

  resize(aspect: number, width?: number, height?: number): void {
    this.h = Math.max(1, height ?? 720);
    this.w = Math.max(1, width ?? Math.round(aspect * this.h));
    this.layout();
  }

  private layout(): void {
    const aspect = this.w / this.h;
    const picking = this.focusIdx >= 0;
    const tall = aspect < 0.88;
    const narrow = this.w <= 900 && aspect < 1.36;
    const x = picking ? (tall ? 0.6 : narrow ? 0.641 : 0.421) : tall ? 0.56 : 0.603;
    const y = picking ? (tall ? 0.287 : narrow ? 0.321 : 0.494) : tall ? 0.427 : 0.46;
    const height = picking ? (tall ? 0.34 : narrow ? 0.405 : Math.min(0.682, aspect * 0.42))
      : tall ? Math.min(0.54, aspect * 0.91) : Math.min(0.69, aspect * 0.62);
    this.distance = H / (2 * height * Math.tan(THREE.MathUtils.degToRad(FOV * 0.5)));
    this.camera.setViewOffset(this.w, this.h, (0.5 - x) * this.w, (0.5 - y) * this.h, this.w, this.h);
    this.camera.updateProjectionMatrix();
    if (this.backdrop) {
      const tex = this.backdrop;
      const ratio = tex.image.width / tex.image.height;
      tex.repeat.set(Math.min(1, aspect / ratio), Math.min(1, ratio / aspect));
      tex.offset.set((1 - tex.repeat.x) / 2, (1 - tex.repeat.y) / 2);
    }
  }

  private buildHangar(): void {
    this.built = true;
    this.loadBackdrop();
    this.key.position.set(-3.8, 5.7, 3.1);
    this.rim.position.set(3.2, 3.2, -4.6);
    this.accent.position.set(1.4, 0.9, -1.4);
    this.key.target.position.set(0, H * 0.46, 0);
    this.rim.target.position.copy(this.key.target.position);
    const sc = this.key.shadow.camera;
    sc.left = sc.bottom = -3.5;
    sc.right = sc.top = 3.5;
    sc.near = 2;
    sc.far = 17;
    sc.updateProjectionMatrix();
    this.key.shadow.normalBias = 0.008;
    this.key.shadow.bias = -0.00017;
    const fill = new THREE.DirectionalLight(0xb6d2f1, 0.72);
    fill.position.set(3, 1, 5);
    this.scene.add(new THREE.HemisphereLight(0xd1e7fa, 0x60472a, 0.72), this.key, this.rim,
      this.key.target, this.rim.target, this.accent, fill);
    this.setQuality(this.quality);

    // A machined turntable, inset tracks and radial guide lights under the feet.
    const steel = createSurface('lava');
    steel.roughness = 0.77;
    steel.metalness = 0.68;
    steel.color.set(0xbabdc5);
    const edge = new THREE.MeshStandardMaterial({ color: 0x786752, roughness: 0.38, metalness: 0.75 });
    const deck = new THREE.Mesh(tileGeometry(new THREE.CylinderGeometry(2.61, 2.69, 0.31, 96), 2.5, 2.5), steel);
    deck.position.y = -0.155;
    deck.receiveShadow = true;
    this.props.add(deck);
    for (const r of [1.71, 1.86, 2.35, 2.56]) {
      const track = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.023, 96), edge);
      track.position.y = 0.008;
      track.rotation.x = -Math.PI * 0.5;
      track.receiveShadow = true;
      this.props.add(track);
    }
    const studs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.014, 0.025), this.marker, 24);
    const anchor = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = Math.PI * 2 * i / 24;
      anchor.position.set(1.78 * Math.sin(a), 0.009, 1.78 * Math.cos(a));
      anchor.rotation.y = a;
      anchor.updateMatrix();
      studs.setMatrixAt(i, anchor.matrix);
    }
    this.props.add(studs);
  }

  /** Exhibit an unlocked frame or a livery without applying it to the save. */
  exhibitFrame(id?: MechId, variant?: VariantFrame, skin?: string): void {
    this.exhibit?.dispose(); this.exhibit = null;
    const active = this.rigs[this.displayed];
    if (active) active.group.visible = !id;
    if (!id) return;
    this.exhibit = new MechRig(MECHS[id],false,variant);
    this.exhibit.setShowcase(true);
    this.exhibit.setRimScale(0.12);
    this.exhibit.setEnergyGlowScale(0.76);
    if (skin) applyMechSkinPreset(this.exhibit.group,skin);
    this.fitRig(this.exhibit);
    this.yaw = this.speed = 0;
  }

  private buildRig(i: number): MechRig {
    const c = titleMechAt(i);
    const rig = new MechRig(MECHS[c.id], true);
    rig.setDetail('high');
    rig.setShowcase(true);
    rig.setRimScale(0.18);
    rig.setEnergyBoost(c.pose.energy * 0.72);
    rig.setHotGlowBlend(c.id === 'dash' || c.id === 'tank' ? 0.83 : 0.54);
    rig.setEnergyGlowScale(0.7);
    if (this.skin) applyMechSkinPreset(rig.group, this.skin);
    this.fitRig(rig);
    return rig;
  }

  private fitRig(rig: MechRig): void {
    rig.group.updateMatrixWorld(true);
    const hull = rig.group.getObjectByName('mech') ?? rig.group;
    const box = new THREE.Box3().setFromObject(hull);
    const airborne=rig.group.userData.frame==='drone';
    // Hovering actors have a positive bind-height, center their silhouette.
    const scale = H / Math.max(0.5, box.max.y - box.min.y, airborne ? (box.max.x-box.min.x)*0.89 : 0);
    rig.group.scale.setScalar(scale);
    const y=airborne? H*0.5-(box.min.y+box.max.y)*0.5*scale:0.014-Math.min(0.11,box.min.y)*scale;
    rig.group.position.set(0,y,0);
    this.scene.add(rig.group);
  }

  update(dt: number): void {
    if (!this.built) this.buildHangar();
    const reduced = !!(this.motion && this.motion.matches);
    const step = Math.min(0.08, dt);
    const i = this.shownIndex;
    const c = titleMechAt(i);
    if (this.displayed !== i) {
      const prev = this.rigs[this.displayed];
      if (prev) prev.group.visible = false;
      this.displayed = i;
      this.yaw = this.speed = 0;
      this.pulse = reduced ? 0 : 1;
      this.activeColor.set(c.accentHex);
      this.ambient.setTheme(c.ambiance);
    }
    const rig = this.exhibit ?? (this.rigs[i] ??= this.buildRig(i));
    rig.group.visible = true;
    if (this.resetting) {
      this.yaw = reduced ? 0 : this.yaw * Math.exp(-step * 10);
      this.resetting = Math.abs(this.yaw) > 0.001;
    } else if (!this.dragging) {
      this.yaw += this.speed * step;
      this.speed *= Math.exp(-step * 7);
    }
    const t = this.time += reduced ? 0 : step;
    this.pulse *= Math.exp(-step * 6.5);
    const yaw = THREE.MathUtils.degToRad(this.exhibit ? 13 : c.pose.yawDeg);
    rig.group.rotation.y = this.yaw - yaw - this.pulse * 0.27 + (this.dragging ? 0 : Math.sin(t * 0.33) * 0.049);
    rig.update(reduced ? 0 : step, IDLE);
    const k = 1 - Math.exp(-step * 5);
    this.accent.color.lerp(this.activeColor, k);
    this.marker.color.lerp(this.activeColor, k);
    this.accent.intensity = 2.05 + 2.4 * this.pulse;
    this.camera.position.set(Math.sin(t * 0.67) * 0.041, H * 0.33, this.distance * (1 - this.pulse * 0.02));
    this.camera.lookAt(0, H * 0.5, 0);
    this.ambient.group.visible = !reduced;
    if (!reduced) this.ambient.update(step, t, this.opts.renderer?.domElement.height ?? this.h, FOV);
  }

  /** Replace a temporary rig when its GLB arrives or a paint preset changes. */
  refreshMechRig(id: string): void {
    const i = TITLE_MECHS.findIndex(c => c.id === id);
    const old = this.rigs[i];
    if (!old) return;
    old.group.removeFromParent();
    old.dispose();
    this.rigs[i] = undefined;
  }

  dispose(): void {
    this.built = false;
    this.exhibit?.dispose(); this.exhibit = null;
    this.ambient.dispose();
    this.probe?.dispose();
    this.probe = null;
    this.key.shadow.dispose();
    this.backdrop?.dispose();
    for (const rig of this.rigs) rig?.dispose();
    this.rigs.length = 0;
    const materials = new Set<THREE.Material>();
    this.props.traverse(o => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        materials.add(o.material);
      }
    });
    for (const m of materials) {
      for (const v of new Set(Object.values(m))) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
    this.scene.clear();
  }
}
