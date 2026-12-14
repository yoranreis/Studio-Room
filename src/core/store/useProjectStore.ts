import { create } from 'zustand';
import { enablePatches, produceWithPatches, applyPatches, Patch } from 'immer';
import {
  CameraBookmark,
  LedStrip,
  LightFixture,
  LightingPresetName,
  Opening,
  ProjectV2,
  RoomItem,
  createEmptyProject,
  createRectRoomArchitecture,
  uid,
} from '../schema/project.v2';
import { resolveCatalogDef, FIXTURE_BY_TYPE } from '../../catalog/registry';
import { buildGamerRoomTemplate } from '../presets/templates';
import { getRoomBounds, getWallInfos } from '../geometry2d';
import { angleNorm, clamp, kelvinToHex } from '../units';
import {
  loadCurrentProject,
  saveCurrentProject,
  saveSlot,
  loadSlot,
  listSlots,
  loadBackupProject,
} from '../../io/storage';
import { detectLegacyLocalStorage, parseAndMigrateProject } from '../schema/migration.v1_v14';

enablePatches();

export type ViewMode = '2d' | '3d' | 'split' | 'visit' | 'noclip';
export type InspectorTab = 'object' | 'architecture' | 'lighting' | 'scene';
export type GizmoMode = 'orbit' | 'translate' | 'rotate' | 'scale';
export type WallVisibilityMode = 'auto' | 'full' | 'cut';
export type QualityProfile = 'low' | 'medium' | 'high' | 'ultra';

interface HistoryEntry {
  label: string;
  patches: Patch[];
  inversePatches: Patch[];
}

export interface ToastMessage {
  id: string;
  text: string;
  kind?: 'info' | 'success' | 'warning' | 'error';
  canUndo?: boolean;
}

export interface TelemetryStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  rendererName: string;
  resolution: string;
}

interface StudioStore {
  project: ProjectV2;
  history: HistoryEntry[];
  future: HistoryEntry[];
  selectedIds: string[];
  selectedFixtureId: string | null;
  selectedStripId: string | null;
  hoveredId: string | null;

  // UI state
  viewMode: ViewMode;
  inspectorTab: InspectorTab;
  gizmoMode: GizmoMode;
  wallMode: WallVisibilityMode;
  quality: QualityProfile;
  focalLengthMm: number;
  twoPointCamera: boolean;
  isometric: boolean;
  showRoofIn3D: boolean;
  showErgonomics: boolean;
  snapStep: number;
  theme: 'dark' | 'light';
  wideMode: boolean;
  compareMode: boolean;
  compareNightRight: boolean;
  saveStatus: string;
  toasts: ToastMessage[];
  slots: Record<'A' | 'B' | 'C' | 'D', { name: string; updatedAt: number } | null>;
  clipboardItem: RoomItem | null;
  eyedropperMaterial: { color: string; materialId: string } | null;
  telemetry: TelemetryStats;

  // Lifecycle & persistence
  hydrate: () => Promise<void>;
  mutate: (label: string, recipe: (draft: ProjectV2) => void) => void;
  undo: () => void;
  redo: () => void;

  // Selection
  selectItem: (id: string | null, additive?: boolean) => void;
  selectFixture: (id: string | null) => void;
  selectStrip: (id: string | null) => void;
  setHovered: (id: string | null) => void;

  // High-level actions
  addFurniture: (type: string, pos?: { x: number; z: number; lift?: number }) => RoomItem;
  updateItem: (id: string, patch: Partial<RoomItem>, label?: string) => void;
  removeSelected: () => void;
  duplicateSelected: () => void;
  alignSelectedToNearestWall: () => void;
  assembleDeskSetup: (deskId: string) => void;
  copySelected: () => void;
  pasteClipboard: () => void;

  // Lighting & presets
  applyLightingPreset: (preset: LightingPresetName) => void;
  addFixture: (type: LightFixture['type']) => void;
  addLedStrip: (parentId?: string | null) => void;
  toggleDoorOpen: (openingId?: string) => void;
  toggleBlinds: (openingId?: string) => void;

  // Architecture
  setRectangularDimensions: (w: number, d: number, ceilingHeight?: number) => void;
  addColumn: () => void;
  addOpening: (wallId: string, type: Opening['type']) => void;
  loadTemplateProject: (project: ProjectV2, label?: string) => void;
  importProjectJson: (raw: unknown) => void;
  restoreBackup: () => Promise<void>;
  saveToSlot: (slot: 'A' | 'B' | 'C' | 'D') => Promise<void>;
  loadFromSlot: (slot: 'A' | 'B' | 'C' | 'D') => Promise<void>;

  // Camera bookmarks & UI setters
  addCameraBookmark: (bm: Omit<CameraBookmark, 'id'>) => void;
  setViewMode: (m: ViewMode) => void;
  setInspectorTab: (t: InspectorTab) => void;
  setGizmoMode: (g: GizmoMode) => void;
  cycleWallMode: () => void;
  cycleQuality: () => void;
  cycleSnapStep: () => void;
  setFocalLengthMm: (mm: number) => void;
  toggleTwoPointCamera: () => void;
  toggleIsometric: () => void;
  toggleShowRoofIn3D: () => void;
  toggleErgonomics: () => void;
  toggleTheme: () => void;
  toggleWideMode: () => void;
  toggleCompareMode: () => void;
  setTelemetry: (t: TelemetryStats) => void;
  pushToast: (text: string, kind?: ToastMessage['kind'], canUndo?: boolean) => void;
  dismissToast: (id: string) => void;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function schedulePersist(project: ProjectV2, setStatus: (s: string) => void) {
  setStatus('Salvando...');
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await saveCurrentProject(project);
      setStatus('Salvo (IndexedDB)');
    } catch {
      setStatus('Erro ao salvar · Exporte JSON');
    }
  }, 350);
}

export const useProjectStore = create<StudioStore>((set, get) => ({
  project: buildGamerRoomTemplate(),
  history: [],
  future: [],
  selectedIds: [],
  selectedFixtureId: null,
  selectedStripId: null,
  hoveredId: null,

  viewMode: '3d',
  inspectorTab: 'lighting',
  gizmoMode: 'translate',
  wallMode: 'auto',
  quality: 'high',
  focalLengthMm: 26,
  twoPointCamera: false,
  isometric: false,
  showRoofIn3D: false,
  showErgonomics: false,
  snapStep: 0.05,
  theme: 'dark',
  wideMode: false,
  compareMode: false,
  compareNightRight: true,
  saveStatus: 'Pronto',
  toasts: [],
  slots: { A: null, B: null, C: null, D: null },
  clipboardItem: null,
  eyedropperMaterial: null,
  telemetry: { fps: 60, drawCalls: 0, triangles: 0, rendererName: 'WebGL2', resolution: '' },

  hydrate: async () => {
    try {
      const slots = await listSlots();
      set({ slots });
      const stored = await loadCurrentProject();
      if (stored) {
        set({ project: stored, saveStatus: 'Projeto carregado' });
        return;
      }
      const legacy = detectLegacyLocalStorage();
      if (legacy) {
        set({ project: legacy.project, saveStatus: 'Migrado da v1 automaticamente' });
        get().pushToast('Seu projeto anterior da v1 foi migrado para o Studio Room 2.0!', 'success');
        await saveCurrentProject(legacy.project);
        return;
      }
      // Fresh user gets the polished Gamer Room Pro demo immediately!
      await saveCurrentProject(get().project);
      set({ saveStatus: 'Salvo (IndexedDB)' });
    } catch {
      set({ saveStatus: 'Modo memória' });
    }
  },

  mutate: (label, recipe) => {
    const current = get().project;
    const [next, patches, inversePatches] = produceWithPatches(current, recipe);
    if (patches.length === 0) return;

    const entry: HistoryEntry = { label, patches, inversePatches };
    const nextHistory = [...get().history, entry];
    if (nextHistory.length > 100) nextHistory.shift();

    set({ project: next, history: nextHistory, future: [] });
    schedulePersist(next, (s) => set({ saveStatus: s }));
  },

  undo: () => {
    const { history, future, project } = get();
    if (!history.length) return;
    const last = history[history.length - 1];
    const prev = applyPatches(project, last.inversePatches);
    set({
      project: prev,
      history: history.slice(0, -1),
      future: [last, ...future].slice(0, 100),
    });
    schedulePersist(prev, (s) => set({ saveStatus: s }));
    get().pushToast(`Desfeito: ${last.label}`, 'info');
  },

  redo: () => {
    const { history, future, project } = get();
    if (!future.length) return;
    const nextEntry = future[0];
    const nextProj = applyPatches(project, nextEntry.patches);
    set({
      project: nextProj,
      history: [...history, nextEntry],
      future: future.slice(1),
    });
    schedulePersist(nextProj, (s) => set({ saveStatus: s }));
    get().pushToast(`Refeito: ${nextEntry.label}`, 'info');
  },

  selectItem: (id, additive = false) => {
    if (!id) {
      set({ selectedIds: [] });
      return;
    }
    if (additive) {
      const cur = get().selectedIds;
      const exists = cur.includes(id);
      set({
        selectedIds: exists ? cur.filter((x) => x !== id) : [...cur, id],
        selectedFixtureId: null,
        selectedStripId: null,
        inspectorTab: 'object',
      });
    } else {
      set({
        selectedIds: [id],
        selectedFixtureId: null,
        selectedStripId: null,
        inspectorTab: 'object',
      });
    }
  },

  selectFixture: (id) =>
    set({
      selectedFixtureId: id,
      selectedStripId: null,
      selectedIds: [],
      ...(id ? { inspectorTab: 'lighting' as const } : {}),
    }),

  selectStrip: (id) =>
    set({
      selectedStripId: id,
      selectedFixtureId: null,
      selectedIds: [],
      ...(id ? { inspectorTab: 'lighting' as const } : {}),
    }),

  setHovered: (id) => set({ hoveredId: id }),

  addFurniture: (type, pos) => {
    const def = resolveCatalogDef(type);
    const bounds = getRoomBounds(get().project.architecture.vertices);
    const selectedParent = get().project.items.find(
      (i) => i.id === get().selectedIds[0] && resolveCatalogDef(i.type).canSupport,
    );

    let x = pos?.x ?? bounds.centerX;
    let z = pos?.z ?? bounds.centerZ;
    let lift = pos?.lift ?? def.defaultLift ?? 0;
    let parentId: string | null = null;

    if (def.deskItem && selectedParent && !pos) {
      x = selectedParent.x;
      z = selectedParent.z;
      lift = selectedParent.lift + selectedParent.h;
      parentId = selectedParent.id;
    }

    const item: RoomItem = {
      id: uid('it'),
      type: def.type,
      name: def.name,
      x,
      z,
      lift,
      w: def.w,
      d: def.d,
      h: def.h,
      angle: 0,
      color: def.defaultColor,
      materialId: def.defaultMaterial ?? 'auto',
      roughness: null,
      metalness: null,
      parentId,
      groupId: null,
      locked: false,
      assetHash: null,
      customImageUrl: null,
      ...(def.type === 'neon'
        ? {
            neon: {
              text: 'STUDIO',
              font: 'arcade',
              effect: 'static',
              on: true,
              backingBoard: true,
              power: 90,
            },
          }
        : {}),
    };

    get().mutate(`Adicionar ${def.name}`, (draft) => {
      draft.items.push(item);
    });
    set({ selectedIds: [item.id], inspectorTab: 'object' });
    get().pushToast(`${def.name} adicionado`, 'success', true);
    return item;
  },

  updateItem: (id, patch, label = 'Editar objeto') => {
    get().mutate(label, (draft) => {
      const target = draft.items.find((i) => i.id === id);
      if (!target || target.locked) return;
      const prevX = target.x;
      const prevZ = target.z;
      const prevLift = target.lift;
      const prevAngle = target.angle;

      Object.assign(target, patch);

      // Propagate parent movement/rotation to children cleanly
      const dx = target.x - prevX;
      const dz = target.z - prevZ;
      const dLift = target.lift - prevLift;
      const dAngle = target.angle - prevAngle;
      if (Math.abs(dx) + Math.abs(dz) + Math.abs(dLift) + Math.abs(dAngle) > 1e-6) {
        const rad = (dAngle * Math.PI) / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const moveChildren = (parentId: string) => {
          for (const child of draft.items) {
            if (child.parentId !== parentId) continue;
            const relX = child.x - prevX;
            const relZ = child.z - prevZ;
            child.x = target.x + relX * cos - relZ * sin;
            child.z = target.z + relX * sin + relZ * cos;
            child.lift = Math.max(0, child.lift + dLift);
            child.angle = angleNorm(child.angle + dAngle);
            moveChildren(child.id);
          }
        };
        moveChildren(id);
      }
    });
  },

  removeSelected: () => {
    const ids = new Set(get().selectedIds);
    if (!ids.size) return;
    get().mutate('Excluir seleção', (draft) => {
      for (const item of draft.items) {
        if (item.parentId && ids.has(item.parentId)) {
          item.parentId = null;
          item.lift = 0;
        }
      }
      draft.items = draft.items.filter((i) => !ids.has(i.id) || i.locked);
    });
    set({ selectedIds: [] });
    get().pushToast('Objeto removido', 'info', true);
  },

  duplicateSelected: () => {
    const ids = get().selectedIds;
    if (!ids.length) return;
    const newIds: string[] = [];
    get().mutate('Duplicar seleção', (draft) => {
      for (const id of ids) {
        const orig = draft.items.find((i) => i.id === id);
        if (!orig) continue;
        const clone: RoomItem = {
          ...structuredClone(orig),
          id: uid('it'),
          x: orig.x + 0.2,
          z: orig.z + 0.2,
          parentId: null,
          locked: false,
        };
        draft.items.push(clone);
        newIds.push(clone.id);
      }
    });
    set({ selectedIds: newIds });
    get().pushToast('Duplicado com sucesso', 'success', true);
  },

  alignSelectedToNearestWall: () => {
    const id = get().selectedIds[0];
    if (!id) return;
    const { project } = get();
    const item = project.items.find((i) => i.id === id);
    if (!item || item.locked) return;
    const walls = getWallInfos(project.architecture);
    let bestWall = walls[0];
    let bestDist = Infinity;
    let bestProj = { x: item.x, z: item.z };
    for (const w of walls) {
      const t = clamp(
        ((item.x - w.start.x) * w.dirX + (item.z - w.start.z) * w.dirZ) / w.length,
        0.05,
        0.95,
      );
      const px = w.start.x + w.dirX * w.length * t;
      const pz = w.start.z + w.dirZ * w.length * t;
      const d = Math.hypot(item.x - px, item.z - pz);
      if (d < bestDist) {
        bestDist = d;
        bestWall = w;
        bestProj = { x: px, z: pz };
      }
    }
    if (!bestWall) return;
    // Align back of item flush against wall inward normal
    const wallAngle = angleNorm((Math.atan2(bestWall.dirZ, bestWall.dirX) * 180) / Math.PI);
    const nx = bestProj.x + bestWall.normalX * (item.d / 2 + 0.005);
    const nz = bestProj.z + bestWall.normalZ * (item.d / 2 + 0.005);
    get().updateItem(id, { x: nx, z: nz, angle: wallAngle }, 'Encostar na parede');
  },

  assembleDeskSetup: (deskId) => {
    const desk = get().project.items.find((i) => i.id === deskId);
    if (!desk) return;
    const rad = (desk.angle * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const toWorld = (lx: number, lz: number) => ({
      x: desk.x + lx * cos - lz * sin,
      z: desk.z + lx * sin + lz * cos,
    });
    const topY = desk.lift + desk.h;
    const padId = uid('it');

    get().mutate('Montar Setup Gamer', (draft) => {
      const parts: RoomItem[] = [
        {
          id: padId,
          type: 'mousepad',
          name: 'Deskmat XL',
          ...toWorld(-0.1, 0.08),
          lift: topY,
          w: Math.min(0.88, desk.w * 0.58),
          d: Math.min(0.36, desk.d * 0.55),
          h: 0.008,
          angle: desk.angle,
          color: '#252832',
          materialId: 'fabric-linen',
          roughness: null,
          metalness: null,
          parentId: deskId,
          groupId: null,
          locked: false,
          assetHash: null,
          customImageUrl: null,
        },
        {
          id: uid('it'),
          type: 'ultrawide',
          name: 'Monitor Ultrawide',
          ...toWorld(-0.1, -desk.d * 0.26),
          lift: topY,
          w: Math.min(0.82, desk.w * 0.55),
          d: 0.22,
          h: 0.45,
          angle: desk.angle,
          color: '#20232b',
          materialId: 'metal-black',
          roughness: null,
          metalness: null,
          parentId: deskId,
          groupId: null,
          locked: false,
          assetHash: null,
          customImageUrl: null,
        },
        {
          id: uid('it'),
          type: 'keyboard',
          name: 'Teclado RGB',
          ...toWorld(-0.16, 0.08),
          lift: topY + 0.008,
          w: 0.42,
          d: 0.14,
          h: 0.032,
          angle: desk.angle,
          color: '#262a34',
          materialId: 'metal-black',
          roughness: null,
          metalness: null,
          parentId: padId,
          groupId: null,
          locked: false,
          assetHash: null,
          customImageUrl: null,
        },
        {
          id: uid('it'),
          type: 'mouse',
          name: 'Mouse RGB',
          ...toWorld(0.16, 0.08),
          lift: topY + 0.008,
          w: 0.07,
          d: 0.12,
          h: 0.04,
          angle: desk.angle,
          color: '#2b2f3d',
          materialId: 'mdf-matte',
          roughness: null,
          metalness: null,
          parentId: padId,
          groupId: null,
          locked: false,
          assetHash: null,
          customImageUrl: null,
        },
        {
          id: uid('it'),
          type: 'pc',
          name: 'PC Gamer Vidro RGB',
          ...toWorld(desk.w * 0.38, 0),
          lift: topY,
          w: 0.23,
          d: Math.min(0.46, desk.d * 0.72),
          h: 0.48,
          angle: desk.angle,
          color: '#1d2028',
          materialId: 'metal-black',
          roughness: null,
          metalness: null,
          parentId: deskId,
          groupId: null,
          locked: false,
          assetHash: null,
          customImageUrl: null,
        },
      ];
      draft.items.push(...parts);
    });
    get().pushToast('Setup montado sobre a mesa!', 'success', true);
  },

  copySelected: () => {
    const id = get().selectedIds[0];
    const item = get().project.items.find((i) => i.id === id);
    if (!item) return;
    set({ clipboardItem: structuredClone(item) });
    get().pushToast(`${item.name || item.type} copiado`, 'info');
  },

  pasteClipboard: () => {
    const clip = get().clipboardItem;
    if (!clip) return;
    const clone: RoomItem = {
      ...structuredClone(clip),
      id: uid('it'),
      x: clip.x + 0.22,
      z: clip.z + 0.22,
      parentId: null,
      locked: false,
    };
    get().mutate('Colar objeto', (draft) => {
      draft.items.push(clone);
    });
    set({ selectedIds: [clone.id] });
  },

  applyLightingPreset: (preset) => {
    const configs: Record<
      Exclude<LightingPresetName, 'custom'>,
      {
        hour: number;
        blind: number;
        circuits: [boolean, boolean, boolean, boolean];
        ledOn: boolean;
        ledColor: string;
        ledPower: number;
        strips: boolean;
        spotsOn: boolean;
        blackout: boolean;
        bloom: number;
      }
    > = {
      day: { hour: 11.5, blind: 0, circuits: [false, false, false, false], ledOn: false, ledColor: '#ffecd0', ledPower: 25, strips: false, spotsOn: false, blackout: false, bloom: 0.4 },
      work: { hour: 10, blind: 0.2, circuits: [true, true, false, true], ledOn: false, ledColor: '#fff2e0', ledPower: 40, strips: false, spotsOn: true, blackout: false, bloom: 0.45 },
      sunset: { hour: 17.3, blind: 0.15, circuits: [false, true, true, true], ledOn: true, ledColor: '#ffb570', ledPower: 75, strips: true, spotsOn: true, blackout: false, bloom: 0.72 },
      gamer: { hour: 22.5, blind: 0.92, circuits: [false, false, true, false], ledOn: true, ledColor: '#986eff', ledPower: 90, strips: true, spotsOn: false, blackout: false, bloom: 0.95 },
      rest: { hour: 23, blind: 1, circuits: [false, false, true, true], ledOn: true, ledColor: '#ff9a52', ledPower: 45, strips: true, spotsOn: false, blackout: false, bloom: 0.65 },
      off: { hour: 0, blind: 1, circuits: [false, false, false, false], ledOn: false, ledColor: '#ffffff', ledPower: 0, strips: false, spotsOn: false, blackout: true, bloom: 0.2 },
    };
    if (preset === 'custom') return;
    const cfg = configs[preset];
    get().mutate(`Cena de luz: ${preset}`, (draft) => {
      draft.lighting.activePreset = preset;
      draft.lighting.hour = cfg.hour;
      draft.lighting.stripsEnabled = cfg.strips;
      draft.lighting.blackout = cfg.blackout;
      draft.lighting.bloomIntensity = cfg.bloom;
      draft.architecture.ceiling.ledOn = cfg.ledOn;
      draft.architecture.ceiling.ledColor = cfg.ledColor;
      draft.architecture.ceiling.ledPower = cfg.ledPower;
      draft.architecture.ceiling.spotsOn = cfg.spotsOn;
      for (const op of draft.architecture.openings) {
        if (op.type === 'window') op.blindRatio = cfg.blind;
      }
      draft.lighting.circuits.forEach((c, idx) => {
        c.on = cfg.circuits[idx] ?? false;
      });
    });
  },

  addFixture: (type) => {
    const def = FIXTURE_BY_TYPE[type];
    const bounds = getRoomBounds(get().project.architecture.vertices);
    const firstWall = get().project.architecture.walls[0];
    const fix: LightFixture = {
      id: uid('fix'),
      type,
      name: `${def.name} ${get().project.lighting.fixtures.length + 1}`,
      on: true,
      circuit: def.defaultCircuit,
      mount: def.mount,
      x: bounds.centerX,
      z: bounds.centerZ,
      wallId: def.mount === 'wall' ? firstWall?.id ?? null : null,
      wallOffset: 1.0,
      height: def.mount === 'wall' ? 1.8 : get().project.architecture.ceilingHeight,
      lumens: def.defaultLumens,
      kelvin: def.defaultKelvin,
      color: kelvinToHex(def.defaultKelvin),
      useCustomColor: false,
      beamDeg: def.defaultBeam,
      tiltDeg: 0,
      azimuthDeg: 0,
      housingColor: '#282a32',
    };
    get().mutate(`Adicionar ${def.name}`, (draft) => {
      draft.lighting.fixtures.push(fix);
    });
    set({ selectedFixtureId: fix.id, selectedIds: [], inspectorTab: 'lighting' });
  },

  addLedStrip: (parentId = null) => {
    const bounds = getRoomBounds(get().project.architecture.vertices);
    const parent = parentId ? get().project.items.find((i) => i.id === parentId) : null;
    const points = parent
      ? [
          { x: parent.x - parent.w * 0.46, y: parent.lift + parent.h - 0.02, z: parent.z - parent.d * 0.48 },
          { x: parent.x + parent.w * 0.46, y: parent.lift + parent.h - 0.02, z: parent.z - parent.d * 0.48 },
        ]
      : [
          { x: bounds.minX + 0.4, y: 2.0, z: bounds.minZ + 0.05 },
          { x: bounds.maxX - 0.4, y: 2.0, z: bounds.minZ + 0.05 },
        ];
    const strip: LedStrip = {
      id: uid('led'),
      name: parent ? `LED · ${parent.name}` : `Fita LED ${get().project.lighting.ledStrips.length + 1}`,
      on: true,
      points,
      color: '#9b70ff',
      power: 88,
      effect: 'rainbow',
      speed: 0.9,
      parentId: parent?.id ?? null,
      followCeiling: false,
    };
    get().mutate('Adicionar Fita LED', (draft) => {
      draft.lighting.stripsEnabled = true;
      draft.lighting.ledStrips.push(strip);
    });
    set({ selectedStripId: strip.id, selectedIds: [], inspectorTab: 'lighting' });
    get().pushToast('Fita LED adicionada', 'success', true);
  },

  toggleDoorOpen: (openingId) => {
    get().mutate('Abrir/Fechar porta', (draft) => {
      const door = draft.architecture.openings.find((o) =>
        openingId ? o.id === openingId : o.type === 'door',
      );
      if (door) door.openRatio = door.openRatio > 0.2 ? 0 : 0.82;
    });
  },

  toggleBlinds: (openingId) => {
    get().mutate('Alternar persiana', (draft) => {
      const win = draft.architecture.openings.find((o) =>
        openingId ? o.id === openingId : o.type === 'window',
      );
      if (win) win.blindRatio = win.blindRatio > 0.5 ? 0 : 0.95;
    });
  },

  setRectangularDimensions: (w, d, ceilingHeight) => {
    get().mutate('Alterar medidas do ambiente', (draft) => {
      const arch = createRectRoomArchitecture(
        clamp(w, 1.5, 15),
        clamp(d, 1.5, 15),
        clamp(ceilingHeight ?? draft.architecture.ceilingHeight, 2.0, 4.5),
        {
          wallColor: draft.architecture.walls[0]?.colorInner ?? '#dfddd6',
          floorStyle: draft.architecture.floor.style,
          floorColor: draft.architecture.floor.color,
        },
      );
      arch.ceiling = draft.architecture.ceiling;
      arch.floor = draft.architecture.floor;
      arch.northAngleDeg = draft.architecture.northAngleDeg;
      draft.architecture = arch;
    });
  },

  addColumn: () => {
    const bounds = getRoomBounds(get().project.architecture.vertices);
    get().mutate('Adicionar pilar estrutural', (draft) => {
      draft.architecture.columns.push({
        id: uid('col'),
        x: bounds.minX + 0.25,
        z: bounds.minZ + 0.25,
        w: 0.25,
        d: 0.25,
        angle: 0,
        color: draft.architecture.walls[0]?.colorInner ?? '#dfddd6',
      });
    });
    get().pushToast('Pilar estrutural adicionado', 'success', true);
  },

  addOpening: (wallId, type) => {
    get().mutate(`Adicionar ${type === 'door' ? 'porta' : 'janela'}`, (draft) => {
      const wi = getWallInfos(draft.architecture).find((w) => w.wall.id === wallId);
      const len = wi?.length ?? 3;
      const width = type === 'door' ? 0.82 : type === 'slidingDoor' ? 1.8 : 1.1;
      draft.architecture.openings.push({
        id: uid('op'),
        wallId,
        type,
        offset: Math.max(0.1, (len - width) / 2),
        width: Math.min(width, Math.max(0.4, len - 0.2)),
        height: type === 'window' ? 1.15 : Math.min(2.1, draft.architecture.ceilingHeight - 0.15),
        sillHeight: type === 'window' ? 0.9 : 0,
        openRatio: type === 'door' ? 0.75 : 0,
        blindRatio: 0,
        frameColor: type === 'window' ? '#e8e9e4' : '#b39579',
      });
    });
    get().pushToast('Abertura adicionada à parede', 'success', true);
  },

  loadTemplateProject: (project, label = 'Carregar modelo') => {
    set({
      project: structuredClone(project),
      history: [],
      future: [],
      selectedIds: [],
      selectedFixtureId: null,
      selectedStripId: null,
    });
    schedulePersist(project, (s) => set({ saveStatus: s }));
    get().pushToast(`${label}: ${project.name}`, 'success');
  },

  importProjectJson: (raw) => {
    const res = parseAndMigrateProject(raw);
    get().loadTemplateProject(
      res.project,
      res.migratedFromLegacy ? 'Projeto v1 migrado com sucesso' : 'Projeto importado',
    );
  },

  restoreBackup: async () => {
    const backup = await loadBackupProject();
    if (!backup) {
      get().pushToast('Nenhum backup anterior disponível.', 'warning');
      return;
    }
    get().loadTemplateProject(backup, 'Backup restaurado');
  },

  saveToSlot: async (slot) => {
    await saveSlot(slot, get().project);
    const slots = await listSlots();
    set({ slots });
    get().pushToast(`Versão salva no Slot ${slot}`, 'success');
  },

  loadFromSlot: async (slot) => {
    const loaded = await loadSlot(slot);
    if (!loaded) return;
    get().loadTemplateProject(loaded, `Slot ${slot} aberto`);
  },

  addCameraBookmark: (bm) => {
    get().mutate(`Salvar câmera: ${bm.name}`, (draft) => {
      draft.cameras.push({ ...bm, id: uid('cam') });
    });
    get().pushToast(`Câmera "${bm.name}" salva`, 'success');
  },

  setViewMode: (m) => set({ viewMode: m }),
  setInspectorTab: (t) => set({ inspectorTab: t }),
  setGizmoMode: (g) => set({ gizmoMode: g }),
  cycleWallMode: () =>
    set((s) => ({
      wallMode: s.wallMode === 'auto' ? 'full' : s.wallMode === 'full' ? 'cut' : 'auto',
    })),
  cycleQuality: () =>
    set((s) => ({
      quality:
        s.quality === 'low'
          ? 'medium'
          : s.quality === 'medium'
            ? 'high'
            : s.quality === 'high'
              ? 'ultra'
              : 'low',
    })),
  cycleSnapStep: () =>
    set((s) => ({
      snapStep: s.snapStep === 0.05 ? 0.01 : s.snapStep === 0.01 ? 0.1 : 0.05,
    })),
  setFocalLengthMm: (mm) => set({ focalLengthMm: clamp(mm, 14, 85) }),
  toggleTwoPointCamera: () => set((s) => ({ twoPointCamera: !s.twoPointCamera })),
  toggleIsometric: () => set((s) => ({ isometric: !s.isometric })),
  toggleShowRoofIn3D: () => set((s) => ({ showRoofIn3D: !s.showRoofIn3D })),
  toggleErgonomics: () => set((s) => ({ showErgonomics: !s.showErgonomics })),
  toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
  toggleWideMode: () => set((s) => ({ wideMode: !s.wideMode })),
  toggleCompareMode: () => set((s) => ({ compareMode: !s.compareMode })),
  setTelemetry: (t) => set({ telemetry: t }),

  pushToast: (text, kind = 'info', canUndo = false) => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind, canUndo }] }));
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 3800);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
