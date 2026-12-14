import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { ProjectV2, RoomItem } from '../core/schema/project.v2';
import { getRoomBounds, getWallInfos, pointInPolygon } from '../core/geometry2d';
import { clamp, kelvinToHex } from '../core/units';
import { buildRoomArchitecture3D, BuiltWallRef } from './RoomBuilder';
import { buildProceduralFurniture } from '../catalog/builders';
import { loadAssetGroupByHash } from '../catalog/importer';
import {
  GizmoMode,
  QualityProfile,
  TelemetryStats,
  ViewMode,
  WallVisibilityMode,
} from '../core/store/useProjectStore';

RectAreaLightUniformsLib.init();

export interface EngineCallbacks {
  onSelectItem: (id: string | null, additive: boolean) => void;
  onHoverItem: (id: string | null) => void;
  onTransformEnd: (id: string, patch: Partial<RoomItem>) => void;
  onInteractiveHit: (data: { type: string; openingId?: string; fixtureId?: string; itemId?: string }) => void;
  onCrosshairHover: (label: string | null) => void;
  onTelemetry: (stats: TelemetryStats) => void;
  onPointerLockChange: (locked: boolean) => void;
}

interface AnimatedStripRef {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  light?: THREE.RectAreaLight;
  baseColor: THREE.Color;
  effect: string;
  speed: number;
  power: number;
}

export class StudioEngine3D {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private activeCamera: THREE.Camera;
  private orbit: OrbitControls;
  private transform: TransformControls;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private smaaPass: SMAAPass;
  private outputPass: OutputPass;

  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  // Scene groups
  private archGroup = new THREE.Group();
  private furnitureGroup = new THREE.Group();
  private lightsGroup = new THREE.Group();
  private stripsGroup = new THREE.Group();
  private helpersGroup = new THREE.Group();
  private studioFloorGrid: THREE.GridHelper;

  private wallRefs: BuiltWallRef[] = [];
  private ceilingGroup: THREE.Group | null = null;
  private interactiveMeshes: THREE.Object3D[] = [];
  private itemObjects = new Map<string, THREE.Object3D>();
  private animatedStrips: AnimatedStripRef[] = [];
  private neonMaterials: THREE.MeshStandardMaterial[] = [];

  private raycaster = new THREE.Raycaster();
  private pointerNDC = new THREE.Vector2();
  private selectionBoxHelper: THREE.BoxHelper | null = null;

  // Cached state snapshots for granular dirty flags!
  private project: ProjectV2 | null = null;
  private lastArchKey = '';
  private lastItemsKey = '';
  private lastLightKey = '';

  private viewMode: ViewMode = '3d';
  private gizmoMode: GizmoMode = 'translate';
  private wallMode: WallVisibilityMode = 'auto';
  private quality: QualityProfile = 'high';
  private showRoofIn3D = false;
  private twoPoint = false;
  private isometric = false;
  private selectedId: string | null = null;
  private snapStep = 0.05;

  // First-person Visit / Noclip state
  private walkPos = new THREE.Vector3(1.5, 1.62, 2.8);
  private walkVel = new THREE.Vector3();
  private walkYaw = Math.PI;
  private walkPitch = 0;
  private walkEyeTarget = 1.62;
  private walkKeys = new Set<string>();
  private walkDrag: { x: number; y: number; yaw: number; pitch: number } | null = null;
  private pointerLocked = false;
  private crosshairTarget: { type: string; openingId?: string; fixtureId?: string; itemId?: string; label: string } | null = null;

  // Smooth camera animation
  private camAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    t: number;
  } | null = null;

  // Loop & telemetry
  private rafId = 0;
  private lastTime = performance.now();
  private fpsFrames = 0;
  private fpsTimer = performance.now();
  private resizeObserver: ResizeObserver;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#161820');

    // PMREM IBL Environment (so metals, mirrors, porcelain & glass have realistic reflections!)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.45;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.perspCamera = new THREE.PerspectiveCamera(48, w / h, 0.06, 60);
    this.perspCamera.position.set(-2.2, 3.8, 5.6);

    const frustum = 4.5;
    const aspect = w / h;
    this.orthoCamera = new THREE.OrthographicCamera(
      -frustum * aspect,
      frustum * aspect,
      frustum,
      -frustum,
      0.1,
      60,
    );
    this.orthoCamera.position.copy(this.perspCamera.position);
    this.activeCamera = this.perspCamera;

    // Subtle infinite studio ground grid outside the room
    this.studioFloorGrid = new THREE.GridHelper(28, 28, '#2d3140', '#20232e');
    this.studioFloorGrid.position.y = -0.141;
    this.scene.add(this.studioFloorGrid);

    this.scene.add(this.archGroup, this.furnitureGroup, this.lightsGroup, this.stripsGroup, this.helpersGroup);

    // OrbitControls
    this.orbit = new OrbitControls(this.perspCamera, this.renderer.domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.minDistance = 0.6;
    this.orbit.maxDistance = 22;
    this.orbit.target.set(1.75, 0.9, 1.75);

    // TransformControls (3D Move/Rotate/Scale Gizmo!)
    this.transform = new TransformControls(this.perspCamera, this.renderer.domElement);
    this.transform.setSpace('local');
    this.transform.setTranslationSnap(0.05);
    this.transform.setRotationSnap(THREE.MathUtils.degToRad(15));
    this.transform.addEventListener('dragging-changed', (event) => {
      this.orbit.enabled = !event.value && this.viewMode !== 'visit' && this.viewMode !== 'noclip';
      if (!event.value) this.commitTransformGizmo();
    });
    this.scene.add(this.transform.getHelper());

    // HDR EffectComposer (HalfFloatType -> RenderPass -> UnrealBloom -> AgX Output -> SMAA)
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.renderPass = new RenderPass(this.scene, this.activeCamera);
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.42, 1.05);
    this.outputPass = new OutputPass();
    this.smaaPass = new SMAAPass(w, h);

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);
    this.composer.addPass(this.smaaPass);

    this.bindEvents();
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.animate();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    dom.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
  }

  private onPointerLockChange = () => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange(this.pointerLocked);
  };

  public requestPointerLock(): void {
    this.renderer.domElement.requestPointerLock?.();
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) document.exitPointerLock?.();
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.viewMode === 'visit' || this.viewMode === 'noclip') {
      if (this.pointerLocked) {
        // Crosshair interaction click!
        if (e.button === 0 && this.crosshairTarget) {
          this.callbacks.onInteractiveHit(this.crosshairTarget);
        }
        return;
      }
      if (e.button === 0) {
        this.walkDrag = { x: e.clientX, y: e.clientY, yaw: this.walkYaw, pitch: this.walkPitch };
      }
      return;
    }

    if (e.button !== 0 || this.transform.dragging) return;
    if (this.gizmoMode === 'orbit') return;

    const hitId = this.pickItemAtPointer(e);
    if (hitId) {
      this.callbacks.onSelectItem(hitId, e.shiftKey);
    } else if (!e.altKey) {
      // Only deselect on quick click (not orbit drag)
      const startX = e.clientX;
      const startY = e.clientY;
      const onUp = (upEv: PointerEvent) => {
        window.removeEventListener('pointerup', onUp);
        if (Math.hypot(upEv.clientX - startX, upEv.clientY - startY) < 4) {
          this.callbacks.onSelectItem(null, false);
        }
      };
      window.addEventListener('pointerup', onUp);
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.viewMode === 'visit' || this.viewMode === 'noclip') {
      if (this.pointerLocked) {
        this.walkYaw -= e.movementX * 0.0024;
        this.walkPitch = clamp(
          this.walkPitch - e.movementY * 0.0024,
          this.viewMode === 'noclip' ? -1.54 : -1.3,
          this.viewMode === 'noclip' ? 1.54 : 1.3,
        );
        return;
      }
      if (this.walkDrag) {
        this.walkYaw = this.walkDrag.yaw - (e.clientX - this.walkDrag.x) * 0.0045;
        this.walkPitch = clamp(
          this.walkDrag.pitch - (e.clientY - this.walkDrag.y) * 0.0045,
          this.viewMode === 'noclip' ? -1.54 : -1.3,
          this.viewMode === 'noclip' ? 1.54 : 1.3,
        );
      }
      return;
    }

    if (this.transform.dragging) return;
    const hitId = this.pickItemAtPointer(e);
    this.callbacks.onHoverItem(hitId);
    this.renderer.domElement.style.cursor = hitId && this.gizmoMode !== 'orbit' ? 'pointer' : 'grab';
  };

  private onPointerUp = (e: PointerEvent) => {
    if (this.walkDrag) {
      const moved = Math.hypot(e.clientX - this.walkDrag.x, e.clientY - this.walkDrag.y);
      this.walkDrag = null;
      if (moved < 5 && this.crosshairTarget) {
        this.callbacks.onInteractiveHit(this.crosshairTarget);
      }
    }
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
      return;
    }
    if (this.viewMode === 'visit' || this.viewMode === 'noclip') {
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'shift', 'q', 'e', 'control', ' '].includes(k)) {
        this.walkKeys.add(k);
        if (k === 'control' && this.viewMode === 'visit') this.walkEyeTarget = 1.02;
        if (k === 'e' && this.viewMode === 'visit' && this.crosshairTarget) {
          this.callbacks.onInteractiveHit(this.crosshairTarget);
        }
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.walkKeys.delete(k);
    if (k === 'control' && this.viewMode === 'visit') this.walkEyeTarget = 1.62;
  };

  private pickItemAtPointer(e: PointerEvent): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.activeCamera);
    const hits = this.raycaster.intersectObjects(this.furnitureGroup.children, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur && cur !== this.furnitureGroup) {
        if (cur.userData.itemId) return cur.userData.itemId as string;
        cur = cur.parent;
      }
    }
    return null;
  }

  private commitTransformGizmo(): void {
    const obj = this.transform.object;
    if (!obj || !this.selectedId || !this.project) return;
    const orig = this.project.items.find((i) => i.id === this.selectedId);
    if (!orig) return;

    const patch: Partial<RoomItem> = {
      x: Math.round(obj.position.x * 100) / 100,
      lift: Math.max(0, Math.round(obj.position.y * 100) / 100),
      z: Math.round(obj.position.z * 100) / 100,
      angle: (((Math.round((-obj.rotation.y * 180) / Math.PI) % 360) + 360) % 360),
    };
    if (this.gizmoMode === 'scale') {
      patch.w = clamp(Math.round(orig.w * obj.scale.x * 100) / 100, 0.05, 8);
      patch.h = clamp(Math.round(orig.h * obj.scale.y * 100) / 100, 0.02, 4);
      patch.d = clamp(Math.round(orig.d * obj.scale.z * 100) / 100, 0.05, 8);
      obj.scale.set(1, 1, 1);
    }
    this.callbacks.onTransformEnd(this.selectedId, patch);
  }

  public syncState(
    project: ProjectV2,
    opts: {
      viewMode: ViewMode;
      gizmoMode: GizmoMode;
      wallMode: WallVisibilityMode;
      quality: QualityProfile;
      showRoofIn3D: boolean;
      focalLengthMm: number;
      twoPointCamera: boolean;
      isometric: boolean;
      selectedId: string | null;
      snapStep: number;
    },
  ): void {
    const prevView = this.viewMode;
    this.project = project;
    this.viewMode = opts.viewMode;
    this.gizmoMode = opts.gizmoMode;
    this.wallMode = opts.wallMode;
    this.quality = opts.quality;
    this.showRoofIn3D = opts.showRoofIn3D;
    this.twoPoint = opts.twoPointCamera;
    this.isometric = opts.isometric;
    this.selectedId = opts.selectedId;
    this.snapStep = opts.snapStep;

    this.transform.setTranslationSnap(this.snapStep);

    // 1) Granular Dirty Flag: Architecture
    const archKey = JSON.stringify({
      arch: project.architecture,
      fixH: project.lighting.fixtures.map((f) => [f.id, f.x, f.z, f.wallId, f.wallOffset, f.height, f.on, f.circuit, f.housingColor, f.color, f.kelvin, f.type]),
      circ: project.lighting.circuits,
      blackout: project.lighting.blackout,
    });
    if (archKey !== this.lastArchKey) {
      this.lastArchKey = archKey;
      this.rebuildArchitecture(project);
    }

    // 2) Granular Dirty Flag: Furniture
    const itemsKey = JSON.stringify({ items: project.items, blackout: project.lighting.blackout });
    if (itemsKey !== this.lastItemsKey) {
      this.lastItemsKey = itemsKey;
      this.rebuildFurniture(project);
    }

    // 3) Granular Dirty Flag: Lighting & LED Strips
    const lightKey = JSON.stringify({
      lighting: project.lighting,
      ceiling: project.architecture.ceiling,
      north: project.architecture.northAngleDeg,
      ceilH: project.architecture.ceilingHeight,
      openings: project.architecture.openings.map((o) => [o.id, o.blindRatio]),
    });
    if (lightKey !== this.lastLightKey) {
      this.lastLightKey = lightKey;
      this.rebuildLighting(project);
    }

    // Camera focal length & mode
    this.perspCamera.setFocalLength(opts.focalLengthMm);
    this.perspCamera.updateProjectionMatrix();

    if ((opts.viewMode === 'visit' || opts.viewMode === 'noclip') && prevView !== 'visit' && prevView !== 'noclip') {
      this.spawnWalkCamera(project);
    }
    if (opts.viewMode !== 'visit' && opts.viewMode !== 'noclip' && (prevView === 'visit' || prevView === 'noclip')) {
      this.exitPointerLock();
      this.orbit.enabled = true;
      this.resetOrbitCamera();
    }

    const useOrtho = opts.isometric && opts.viewMode !== 'visit' && opts.viewMode !== 'noclip';
    this.activeCamera = useOrtho ? this.orthoCamera : this.perspCamera;
    this.renderPass.camera = this.activeCamera;
    this.transform.camera = this.activeCamera;
    this.orbit.enabled = opts.viewMode !== 'visit' && opts.viewMode !== 'noclip';

    // Apply quality profile
    this.applyQualityProfile(opts.quality, project.lighting.bloomIntensity);

    // Attach / detach TransformControls gizmo
    this.syncSelectionGizmo();
  }

  private applyQualityProfile(quality: QualityProfile, bloomStrength: number): void {
    const maxDpr = quality === 'low' ? 1 : quality === 'medium' ? 1.25 : quality === 'high' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.bloomPass.enabled = quality !== 'low' && bloomStrength > 0.02;
    this.bloomPass.strength = bloomStrength;
    this.smaaPass.enabled = quality === 'high' || quality === 'ultra';
    this.renderer.shadowMap.enabled = quality !== 'low';
  }

  private syncSelectionGizmo(): void {
    if (this.selectionBoxHelper) {
      this.helpersGroup.remove(this.selectionBoxHelper);
      this.selectionBoxHelper.dispose();
      this.selectionBoxHelper = null;
    }

    if (
      this.viewMode === 'visit' ||
      this.viewMode === 'noclip' ||
      this.gizmoMode === 'orbit' ||
      !this.selectedId
    ) {
      this.transform.detach();
      return;
    }

    const obj = this.itemObjects.get(this.selectedId);
    const item = this.project?.items.find((i) => i.id === this.selectedId);
    if (!obj || !item) {
      this.transform.detach();
      return;
    }

    this.selectionBoxHelper = new THREE.BoxHelper(obj, item.locked ? '#ff8a80' : '#a99af4');
    this.helpersGroup.add(this.selectionBoxHelper);

    if (item.locked) {
      this.transform.detach();
    } else {
      this.transform.setMode(this.gizmoMode);
      this.transform.attach(obj);
    }
  }

  private disposeGroup(group: THREE.Group): void {
    group.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
    group.clear();
  }

  private rebuildArchitecture(project: ProjectV2): void {
    this.disposeGroup(this.archGroup);
    const built = buildRoomArchitecture3D(project);
    this.archGroup.add(built.root);
    this.wallRefs = built.wallRefs;
    this.ceilingGroup = built.ceilingGroup;
    this.interactiveMeshes = built.interactiveMeshes;
  }

  private rebuildFurniture(project: ProjectV2): void {
    this.transform.detach();
    this.disposeGroup(this.furnitureGroup);
    this.itemObjects.clear();
    this.neonMaterials = [];

    for (const item of project.items) {
      const holder = new THREE.Group();
      holder.position.set(item.x, item.lift, item.z);
      holder.rotation.y = (-item.angle * Math.PI) / 180;
      holder.userData.itemId = item.id;

      if (item.assetHash) {
        // Placeholder while async GLB/OBJ blob loads from IndexedDB
        loadAssetGroupByHash(item.assetHash).then((loaded) => {
          if (!loaded || this.disposed) return;
          holder.clear();
          const box = new THREE.Box3().setFromObject(loaded);
          const sz = new THREE.Vector3();
          box.getSize(sz);
          loaded.scale.set(
            item.w / Math.max(0.01, sz.x),
            item.h / Math.max(0.01, sz.y),
            item.d / Math.max(0.01, sz.z),
          );
          holder.add(loaded);
        });
      } else {
        const meshGroup = buildProceduralFurniture(item, project.lighting.blackout);
        meshGroup.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            const mat = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (mat?.userData?.neonAnimated && mat.userData.neonAnimated !== 'none') {
              this.neonMaterials.push(mat);
            }
          }
        });
        holder.add(meshGroup);
      }

      if (item.type === 'chair' || item.type === 'bed' || item.type === 'canopyBed') {
        holder.userData.interactive = {
          type: item.type === 'chair' ? 'sit' : 'bed',
          itemId: item.id,
          label: item.type === 'chair' ? 'Sentar na cadeira' : 'Deitar na cama',
        };
      }

      this.furnitureGroup.add(holder);
      this.itemObjects.set(item.id, holder);
    }

    this.syncSelectionGizmo();
  }

  private rebuildLighting(project: ProjectV2): void {
    this.lightsGroup.clear();
    this.disposeGroup(this.stripsGroup);
    this.animatedStrips = [];

    const bounds = getRoomBounds(project.architecture.vertices);
    const { lighting, architecture } = project;
    const isNight = lighting.hour < 6 || lighting.hour >= 19;

    // Background & IBL atmosphere matched to time of day
    const sunElev = Math.max(0, Math.sin(((lighting.hour - 6) * Math.PI) / 13));
    const avgBlind =
      architecture.openings
        .filter((o) => o.type === 'window')
        .reduce((s, o, _, arr) => s + o.blindRatio / Math.max(1, arr.length), 0) || 0;
    const dayTransmission = Math.max(0.08, 1 - avgBlind * 0.88) * (lighting.cloudy ? 0.6 : 1);

    this.scene.background = new THREE.Color(
      lighting.blackout ? '#090a0f' : isNight ? '#11131d' : lighting.cloudy ? '#2a303a' : '#1e2430',
    );
    this.scene.environmentIntensity = lighting.blackout
      ? 0.04
      : isNight
        ? 0.14
        : 0.25 + sunElev * 0.55 * dayTransmission;
    this.renderer.toneMappingExposure = Math.pow(2, lighting.exposureEV) * 1.05;

    // 1) Hemisphere soft architectural bounce light
    const skyCol = isNight ? '#242c4a' : lighting.hour > 16.5 || lighting.hour < 8.5 ? '#ffba82' : '#d8e9ff';
    const groundCol = isNight ? '#191722' : '#6e5c4e';
    const hemi = new THREE.HemisphereLight(
      skyCol,
      groundCol,
      lighting.blackout ? 0.05 : isNight ? 0.18 : 0.45 + sunElev * 0.45 * dayTransmission,
    );
    this.lightsGroup.add(hemi);

    // 2) Astronomical Sun DirectionalLight casting crisp 2048px soft shadows!
    if (!isNight && sunElev > 0.02 && !lighting.blackout) {
      const sunAngle = ((architecture.northAngleDeg + (lighting.hour - 12) * 15) * Math.PI) / 180;
      const sunColor =
        lighting.hour > 16.5 || lighting.hour < 8.5 ? '#ffaa6e' : lighting.cloudy ? '#dfe8f5' : '#fff7eb';
      const sun = new THREE.DirectionalLight(sunColor, sunElev * 2.8 * dayTransmission);
      const dist = 10;
      sun.position.set(
        bounds.centerX + Math.cos(sunAngle) * dist,
        2.5 + sunElev * dist,
        bounds.centerZ + Math.sin(sunAngle) * dist,
      );
      sun.target.position.set(bounds.centerX, 0.5, bounds.centerZ);
      sun.castShadow = true;
      const shadowRes = this.quality === 'ultra' ? 2048 : this.quality === 'high' ? 1536 : 1024;
      sun.shadow.mapSize.set(shadowRes, shadowRes);
      const pad = Math.max(bounds.width, bounds.depth) * 0.9;
      sun.shadow.camera.left = -pad;
      sun.shadow.camera.right = pad;
      sun.shadow.camera.top = pad;
      sun.shadow.camera.bottom = -pad;
      sun.shadow.camera.near = 1;
      sun.shadow.camera.far = 25;
      sun.shadow.bias = -0.0005;
      sun.shadow.normalBias = 0.02;
      this.lightsGroup.add(sun, sun.target);
    }

    // 3) Ceiling Cove RectAreaLights (true LTC area light wash!)
    const ceil = architecture.ceiling;
    if (!lighting.blackout && ceil.ledOn && ceil.ledPower > 0 && ceil.type !== 'none' && ceil.type !== 'flat') {
      const intensity = (ceil.ledPower / 100) * (isNight ? 3.8 : 1.4);
      const coveLight = new THREE.RectAreaLight(
        ceil.ledColor,
        intensity,
        Math.max(0.5, bounds.width - 0.7),
        Math.max(0.5, bounds.depth - 0.7),
      );
      coveLight.position.set(bounds.centerX, architecture.ceilingHeight - ceil.drop - 0.04, bounds.centerZ);
      coveLight.lookAt(bounds.centerX, 0, bounds.centerZ);
      this.lightsGroup.add(coveLight);
    }

    // 4) Auto ceiling spots light fill
    if (!lighting.blackout && ceil.spotsOn && ceil.spotsCount > 0 && ceil.spotPower > 0 && ceil.type !== 'none') {
      const fill = new THREE.PointLight(
        ceil.spotColor,
        (ceil.spotPower / 100) * Math.min(2.8, ceil.spotsCount * 0.35),
        8,
        1.6,
      );
      fill.position.set(bounds.centerX, architecture.ceilingHeight - ceil.drop - 0.12, bounds.centerZ);
      this.lightsGroup.add(fill);
    }

    // 5) Individual Photometric Fixtures (Lumens + Kelvin + Cone + Shadow on primary)
    const wallInfos = getWallInfos(architecture);
    const wallById = new Map(wallInfos.map((w) => [w.wall.id, w]));
    let shadowCastersUsed = 0;

    for (const f of lighting.fixtures) {
      const circuit = lighting.circuits.find((c) => c.id === f.circuit);
      if (lighting.blackout || !f.on || !circuit?.on || circuit.dimmer <= 0) continue;
      const colorHex = f.useCustomColor ? f.color : kelvinToHex(f.kelvin);
      const dimmerFactor = circuit.dimmer / 100;
      const intensity = (f.lumens / 320) * dimmerFactor;

      if (f.mount === 'wall' && f.wallId && wallById.has(f.wallId)) {
        const wi = wallById.get(f.wallId)!;
        const fx = wi.start.x + wi.dirX * f.wallOffset + wi.normalX * 0.12;
        const fz = wi.start.z + wi.dirZ * f.wallOffset + wi.normalZ * 0.12;

        if (f.type === 'wallGlow') {
          const pt = new THREE.PointLight(colorHex, intensity * 0.9, 4.5, 1.8);
          pt.position.set(fx, f.height, fz);
          this.lightsGroup.add(pt);
        } else {
          // Up and/or Down architectural wall wash cones!
          const dirs = f.type === 'arandela' ? [1, -1] : f.type === 'arandelaUp' ? [1] : [-1];
          for (const dSign of dirs) {
            const sp = new THREE.SpotLight(
              colorHex,
              intensity * 1.4,
              4.2,
              THREE.MathUtils.degToRad(clamp(f.beamDeg * 0.6, 15, 78)),
              0.72,
              1.6,
            );
            sp.position.set(fx, f.height + dSign * 0.08, fz);
            sp.target.position.set(fx, f.height + dSign * 1.8, fz);
            this.lightsGroup.add(sp, sp.target);
          }
        }
      } else {
        const yPos =
          f.type === 'pendente'
            ? architecture.ceilingHeight - 0.52
            : architecture.ceilingHeight - (ceil.type !== 'none' ? ceil.drop : 0) - 0.08;
        const isPrimary = f.type === 'plafon' || f.type === 'pendente';

        if (f.type === 'plafon') {
          const pt = new THREE.PointLight(colorHex, intensity * 1.15, 9, 1.5);
          pt.position.set(f.x, yPos, f.z);
          if (shadowCastersUsed < 1 && this.quality !== 'low') {
            pt.castShadow = true;
            pt.shadow.mapSize.set(1024, 1024);
            pt.shadow.bias = -0.001;
            shadowCastersUsed++;
          }
          this.lightsGroup.add(pt);
        } else {
          const sp = new THREE.SpotLight(
            colorHex,
            intensity * 1.6,
            7,
            THREE.MathUtils.degToRad(clamp(f.beamDeg * 0.65, 12, 80)),
            0.55,
            1.6,
          );
          sp.position.set(f.x, yPos, f.z);
          const tiltRad = THREE.MathUtils.degToRad(f.tiltDeg);
          const azRad = THREE.MathUtils.degToRad(f.azimuthDeg);
          sp.target.position.set(
            f.x + Math.sin(tiltRad) * Math.sin(azRad) * 2,
            0,
            f.z + Math.sin(tiltRad) * Math.cos(azRad) * 2,
          );
          if (isPrimary && shadowCastersUsed < 2 && this.quality !== 'low') {
            sp.castShadow = true;
            sp.shadow.mapSize.set(1024, 1024);
            shadowCastersUsed++;
          }
          this.lightsGroup.add(sp, sp.target);
        }
      }
    }

    // 6) Continuous LED Strips (HDR glowing tubes + RectAreaLight local bounce!)
    for (const strip of lighting.ledStrips) {
      const active = !lighting.blackout && lighting.stripsEnabled && strip.on && strip.power > 0;
      const baseCol = new THREE.Color(strip.color);
      const emIntensity = active ? 1.8 + (strip.power / 100) * 3.2 : 0;

      for (let i = 1; i < strip.points.length; i++) {
        const a = new THREE.Vector3(strip.points[i - 1].x, strip.points[i - 1].y, strip.points[i - 1].z);
        const b = new THREE.Vector3(strip.points[i].x, strip.points[i].y, strip.points[i].z);
        const len = a.distanceTo(b);
        if (len < 0.02) continue;

        const mat = new THREE.MeshStandardMaterial({
          color: active ? baseCol : '#4a4c56',
          emissive: active ? baseCol : '#000000',
          emissiveIntensity: emIntensity,
          roughness: 0.2,
          toneMapped: false,
        });
        const geo = new THREE.CylinderGeometry(0.008, 0.008, len, 8);
        geo.rotateX(Math.PI / 2);
        const mesh = new THREE.Mesh(geo, mat);
        const mid = a.clone().add(b).multiplyScalar(0.5);
        mesh.position.copy(mid);
        mesh.lookAt(b);
        this.stripsGroup.add(mesh);

        let areaLight: THREE.RectAreaLight | undefined;
        if (active) {
          areaLight = new THREE.RectAreaLight(baseCol, (strip.power / 100) * 4.5, len, 0.06);
          areaLight.position.copy(mid).add(new THREE.Vector3(0, 0.03, 0.05));
          areaLight.lookAt(bounds.centerX, Math.max(0.2, mid.y - 0.3), bounds.centerZ);
          this.lightsGroup.add(areaLight);
        }

        if (active && strip.effect !== 'static') {
          this.animatedStrips.push({
            mesh,
            mat,
            light: areaLight,
            baseColor: baseCol.clone(),
            effect: strip.effect,
            speed: strip.speed,
            power: strip.power / 100,
          });
        }
      }
    }
  }

  private updateAutoWalls(): void {
    const camPos = this.activeCamera.position;
    const inFirstPerson = this.viewMode === 'visit' || this.viewMode === 'noclip';

    if (this.ceilingGroup) {
      this.ceilingGroup.visible = inFirstPerson || this.showRoofIn3D;
    }

    for (const ref of this.wallRefs) {
      if (inFirstPerson || this.wallMode === 'full') {
        ref.fullGroup.visible = true;
        ref.cutGroup.visible = false;
      } else if (this.wallMode === 'cut') {
        ref.fullGroup.visible = false;
        ref.cutGroup.visible = true;
      } else {
        // Smart auto-hide: hide wall when camera is behind its inward normal (looking from outside in)
        const bounds = this.project ? getRoomBounds(this.project.architecture.vertices) : null;
        const center = bounds ? new THREE.Vector3(bounds.centerX, 1, bounds.centerZ) : new THREE.Vector3(1.75, 1, 1.75);
        const toCam = camPos.clone().sub(center);
        toCam.y = 0;
        const facingOut = toCam.dot(ref.normal) < -0.15;
        ref.fullGroup.visible = !facingOut;
        ref.cutGroup.visible = facingOut;
      }
    }
  }

  private spawnWalkCamera(project: ProjectV2): void {
    const bounds = getRoomBounds(project.architecture.vertices);
    // Spawn cleanly inside the room away from the inward-opening door leaf (fixes live audit bug #8!)
    this.walkPos.set(bounds.centerX, 1.62, bounds.maxZ - 0.65);
    this.walkEyeTarget = 1.62;
    this.walkYaw = Math.PI;
    this.walkPitch = -0.05;
    this.walkVel.set(0, 0, 0);
  }

  public seatAt(kind: 'chair' | 'bed'): boolean {
    if (!this.project) return false;
    const target = this.project.items.find((i) =>
      kind === 'chair' ? i.type === 'chair' : i.type === 'bed' || i.type === 'canopyBed',
    );
    if (!target) return false;
    const rad = (-target.angle * Math.PI) / 180;
    this.walkPos.set(target.x, kind === 'chair' ? 1.18 : 0.88, target.z);
    this.walkEyeTarget = this.walkPos.y;
    this.walkYaw = rad;
    this.walkPitch = kind === 'chair' ? -0.12 : 0.1;
    return true;
  }

  public resetOrbitCamera(preset?: 'home' | 'top' | 'front'): void {
    const bounds = this.project
      ? getRoomBounds(this.project.architecture.vertices)
      : { centerX: 1.75, centerZ: 1.75, width: 3.5, depth: 3.5 };
    const radius = Math.max(bounds.width, bounds.depth) * 1.45;
    const target = new THREE.Vector3(bounds.centerX, 0.9, bounds.centerZ);
    let endPos = new THREE.Vector3(bounds.centerX - radius * 0.78, radius * 0.72, bounds.centerZ + radius * 0.86);
    if (preset === 'top') {
      endPos = new THREE.Vector3(bounds.centerX, radius * 1.45, bounds.centerZ + 0.01);
    } else if (preset === 'front') {
      endPos = new THREE.Vector3(bounds.centerX, 1.6, bounds.centerZ + radius * 1.15);
    }
    this.flyToCamera([endPos.x, endPos.y, endPos.z], [target.x, target.y, target.z]);
  }

  public flyToCamera(pos: [number, number, number], target: [number, number, number]): void {
    this.camAnim = {
      startPos: this.perspCamera.position.clone(),
      endPos: new THREE.Vector3(...pos),
      startTarget: this.orbit.target.clone(),
      endTarget: new THREE.Vector3(...target),
      t: 0,
    };
  }

  public getCurrentCameraPose(): { position: [number, number, number]; target: [number, number, number] } {
    const p = this.perspCamera.position;
    const t = this.orbit.target;
    return {
      position: [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.z * 100) / 100],
      target: [Math.round(t.x * 100) / 100, Math.round(t.y * 100) / 100, Math.round(t.z * 100) / 100],
    };
  }

  public setWalkKey(key: string, pressed: boolean): void {
    if (pressed) this.walkKeys.add(key);
    else this.walkKeys.delete(key);
  }

  public getExportSceneRoot(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'StudioRoom2Export';
    root.add(this.archGroup.clone(true), this.furnitureGroup.clone(true));
    return root;
  }

  /** Renders a clean, gizmo-free high-res PNG (up to 4K 3840×2160) with custom aspect ratio! */
  public async captureHighResPhoto(width: number, height: number): Promise<Blob | null> {
    const prevGizmoVis = this.transform.getHelper().visible;
    const prevBoxVis = this.selectionBoxHelper?.visible ?? false;
    this.transform.getHelper().visible = false;
    if (this.selectionBoxHelper) this.selectionBoxHelper.visible = false;

    const prevW = this.container.clientWidth;
    const prevH = this.container.clientHeight;
    const prevPR = this.renderer.getPixelRatio();

    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    if (this.activeCamera instanceof THREE.PerspectiveCamera) {
      this.activeCamera.aspect = width / height;
      this.activeCamera.updateProjectionMatrix();
    }
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.composer.render();

    const blob = await new Promise<Blob | null>((resolve) =>
      this.renderer.domElement.toBlob((b) => resolve(b), 'image/png'),
    );

    // Restore viewport size & gizmos
    this.renderer.setPixelRatio(prevPR);
    this.renderer.setSize(prevW, prevH, false);
    this.composer.setSize(prevW, prevH);
    this.resize();
    this.transform.getHelper().visible = prevGizmoVis;
    if (this.selectionBoxHelper) this.selectionBoxHelper.visible = prevBoxVis;
    return blob;
  }

  private updateWalkMovement(dt: number): void {
    const fwdInput = (this.walkKeys.has('w') ? 1 : 0) - (this.walkKeys.has('s') ? 1 : 0);
    const rightInput = (this.walkKeys.has('d') ? 1 : 0) - (this.walkKeys.has('a') ? 1 : 0);
    const upInput =
      this.viewMode === 'noclip'
        ? (this.walkKeys.has('e') || this.walkKeys.has(' ') ? 1 : 0) -
          (this.walkKeys.has('q') || this.walkKeys.has('control') ? 1 : 0)
        : 0;

    const speed = this.walkKeys.has('shift') ? 2.6 : 1.35;
    const dirX = Math.sin(this.walkYaw) * fwdInput - Math.cos(this.walkYaw) * rightInput;
    const dirZ = Math.cos(this.walkYaw) * fwdInput + Math.sin(this.walkYaw) * rightInput;
    const len = Math.hypot(dirX, dirZ) || 1;
    const targetVx = fwdInput || rightInput ? (dirX / len) * speed : 0;
    const targetVz = fwdInput || rightInput ? (dirZ / len) * speed : 0;

    const damp = 1 - Math.exp(-dt * 14);
    this.walkVel.x += (targetVx - this.walkVel.x) * damp;
    this.walkVel.z += (targetVz - this.walkVel.z) * damp;

    const nextX = this.walkPos.x + this.walkVel.x * dt;
    const nextZ = this.walkPos.z + this.walkVel.z * dt;

    if (this.viewMode === 'noclip') {
      this.walkPos.x = nextX;
      this.walkPos.z = nextZ;
      this.walkPos.y = clamp(this.walkPos.y + upInput * speed * dt, 0.25, 4.5);
    } else if (this.project) {
      const verts = this.project.architecture.vertices;
      if (pointInPolygon(nextX, this.walkPos.z, verts)) this.walkPos.x = nextX;
      if (pointInPolygon(this.walkPos.x, nextZ, verts)) this.walkPos.z = nextZ;
      this.walkPos.y += (this.walkEyeTarget - this.walkPos.y) * damp;
    }

    this.perspCamera.position.copy(this.walkPos);
    const lookDir = new THREE.Vector3(
      Math.sin(this.walkYaw) * Math.cos(this.walkPitch),
      Math.sin(this.walkPitch),
      Math.cos(this.walkYaw) * Math.cos(this.walkPitch),
    );
    this.perspCamera.lookAt(this.walkPos.clone().add(lookDir));

    // Crosshair interactive raycast!
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.perspCamera);
    const targets = [...this.interactiveMeshes, ...this.furnitureGroup.children];
    const hits = this.raycaster.intersectObjects(targets, true);
    let found: typeof this.crosshairTarget = null;
    if (hits.length && hits[0].distance < 2.6) {
      let cur: THREE.Object3D | null = hits[0].object;
      while (cur) {
        if (cur.userData.interactive) {
          found = cur.userData.interactive;
          break;
        }
        cur = cur.parent;
      }
    }
    if (found?.label !== this.crosshairTarget?.label) {
      this.crosshairTarget = found;
      this.callbacks.onCrosshairHover(found?.label ?? null);
    }
  }

  private updateAnimatedEffects(elapsedSec: number): void {
    if (this.project?.lighting.pauseEffects) return;

    for (const s of this.animatedStrips) {
      const t = elapsedSec * s.speed;
      if (s.effect === 'rainbow') {
        const col = new THREE.Color().setHSL((t * 0.14) % 1, 0.85, 0.56);
        s.mat.color.copy(col);
        s.mat.emissive.copy(col);
        if (s.light) s.light.color.copy(col);
      } else if (s.effect === 'breathe') {
        const factor = 0.45 + 0.55 * Math.sin(t * 2.4);
        s.mat.emissiveIntensity = (1.5 + s.power * 3.0) * factor;
        if (s.light) s.light.intensity = s.power * 4.5 * factor;
      } else if (s.effect === 'chase' || s.effect === 'wave' || s.effect === 'bounce') {
        const factor = 0.65 + 0.35 * Math.cos(t * 4.5);
        s.mat.emissiveIntensity = (1.6 + s.power * 3.0) * factor;
      }
    }

    for (const nm of this.neonMaterials) {
      const fx = nm.userData.neonAnimated;
      const baseInt = nm.userData.baseIntensity as number;
      if (fx === 'pulse') {
        nm.emissiveIntensity = baseInt * (0.62 + 0.38 * Math.cos(elapsedSec * 3.1));
      } else if (fx === 'rainbow') {
        const col = new THREE.Color().setHSL((elapsedSec * 0.18) % 1, 0.9, 0.6);
        nm.emissive.copy(col);
        nm.color.copy(col).lerp(new THREE.Color('#ffffff'), 0.35);
      }
    }
  }

  private resize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;

    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();

    const frustum = 4.0;
    this.orthoCamera.left = -frustum * aspect;
    this.orthoCamera.right = frustum * aspect;
    this.orthoCamera.top = frustum;
    this.orthoCamera.bottom = -frustum;
    this.orthoCamera.updateProjectionMatrix();

    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(w, h);
  }

  private animate = () => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min(0.08, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.viewMode === 'visit' || this.viewMode === 'noclip') {
      this.updateWalkMovement(dt);
    } else {
      if (this.camAnim) {
        this.camAnim.t = Math.min(1, this.camAnim.t + dt * 2.4);
        const ease = 1 - Math.pow(1 - this.camAnim.t, 3);
        this.perspCamera.position.lerpVectors(this.camAnim.startPos, this.camAnim.endPos, ease);
        this.orbit.target.lerpVectors(this.camAnim.startTarget, this.camAnim.endTarget, ease);
        if (this.camAnim.t >= 1) this.camAnim = null;
      }
      this.orbit.update();
      if (this.isometric) {
        this.orthoCamera.position.copy(this.perspCamera.position);
        this.orthoCamera.lookAt(this.orbit.target);
      }
      // 2-Point architectural vertical correction (Tilt-Shift)
      if (this.twoPoint && !this.isometric) {
        const horizTarget = this.orbit.target.clone();
        horizTarget.y = this.perspCamera.position.y;
        this.perspCamera.lookAt(horizTarget);
      }
    }

    this.updateAutoWalls();
    this.updateAnimatedEffects(now * 0.001);
    if (this.selectionBoxHelper) this.selectionBoxHelper.update();

    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.composer.render();

    // Update FPS / Draw Calls telemetry every 650ms
    this.fpsFrames++;
    if (now - this.fpsTimer >= 650) {
      const fps = Math.round((this.fpsFrames * 1000) / (now - this.fpsTimer));
      this.fpsFrames = 0;
      this.fpsTimer = now;
      const info = this.renderer.info;
      this.callbacks.onTelemetry({
        fps,
        drawCalls: info.render.calls,
        triangles: info.render.triangles,
        rendererName: 'WebGL2 · AgX',
        resolution: `${this.renderer.domElement.width}×${this.renderer.domElement.height}`,
      });
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.orbit.dispose();
    this.transform.dispose();
    this.composer.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    dom.remove();
  }
}
