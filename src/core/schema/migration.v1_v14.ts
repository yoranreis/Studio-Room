import {
  ProjectV2,
  ProjectV2Schema,
  createEmptyProject,
  createRectRoomArchitecture,
  LedStrip,
  LightFixture,
  RoomItem,
  uid,
} from './project.v2';
import { angleNorm, clamp } from '../units';

const LEGACY_KEYS = [
  'studio-room-v11',
  'studio-room-v10.1',
  'studio-room-v10',
  'studio-room-v9',
  'studio-room-v8',
  'studio-room-v7',
  'studio-room-v6',
  'studio-room-v5',
  'quarto-plan-v4',
  'quarto-plan-v3',
  'quarto-plan-v1',
];

const FX_MAP: LedStrip['effect'][] = [
  'static',
  'chase',
  'breathe',
  'rainbow',
  'wave',
  'bounce',
  'gradient',
];

const NEON_FX_MAP: ('static' | 'pulse' | 'rainbow')[] = ['static', 'pulse', 'rainbow'];

const WALL_ID_MAP: Record<string, string> = {
  top: 'w_top',
  right: 'w_right',
  bottom: 'w_bottom',
  left: 'w_left',
};

function safeHex(val: unknown, fallback: string): string {
  return typeof val === 'string' && /^#[0-9a-f]{6}$/i.test(val) ? val : fallback;
}

function safeNum(val: unknown, fallback: number): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export interface MigrationResult {
  project: ProjectV2;
  migratedFromLegacy: boolean;
  extractedMeshes: Array<{ hash: string; mesh: number[] }>;
}

/**
 * Accepts either a ProjectV2 JSON or any legacy Studio Room v1–v14 JSON
 * and returns a strictly validated ProjectV2 without losing user data.
 */
export function parseAndMigrateProject(raw: unknown): MigrationResult {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Arquivo de projeto inválido.');
  }
  const obj = raw as Record<string, unknown>;

  if (obj.schemaVersion === 2) {
    const parsed = ProjectV2Schema.parse(obj);
    return { project: parsed, migratedFromLegacy: false, extractedMeshes: [] };
  }

  // Legacy Studio Room v1–v14 format
  if (!Array.isArray(obj.items)) {
    throw new Error('Formato de projeto não reconhecido.');
  }

  const w = clamp(safeNum(obj.w, 3.5), 1, 15);
  const d = clamp(safeNum(obj.h, 3.5), 1, 15);
  const ceilingHeight = clamp(safeNum(obj.ceiling, 2.7), 2, 4.5);
  const legacyFinish = (obj.finish && typeof obj.finish === 'object' ? obj.finish : {}) as Record<string, unknown>;
  const legacyWalls = (legacyFinish.walls && typeof legacyFinish.walls === 'object'
    ? legacyFinish.walls
    : {}) as Record<string, string>;

  const validStyles = ['wood', 'vinyl', 'tile', 'ceramic', 'marble', 'concrete', 'plain'] as const;
  const rawStyle = obj.floorStyle as (typeof validStyles)[number];
  const floorStyle = validStyles.includes(rawStyle) ? rawStyle : 'wood';

  const arch = createRectRoomArchitecture(w, d, ceilingHeight, {
    wallColor: safeHex(obj.wallColor, '#dfddd6'),
    wallColors: {
      top: safeHex(legacyWalls.top, safeHex(obj.wallColor, '#dfddd6')),
      right: safeHex(legacyWalls.right, safeHex(obj.wallColor, '#dfddd6')),
      bottom: safeHex(legacyWalls.bottom, safeHex(obj.wallColor, '#dfddd6')),
      left: safeHex(legacyWalls.left, safeHex(obj.wallColor, '#dfddd6')),
    },
    floorStyle,
    floorColor: safeHex(obj.floorColor, '#bc9871'),
    doorX: clamp(safeNum(obj.dx, 0.58), 0.05, Math.max(0.1, w - 0.5)),
    doorW: clamp(safeNum(obj.dw, 0.8), 0.4, w - 0.1),
    doorOpen: obj.door8 !== false,
    winY: clamp(safeNum(obj.wy, 1.2), 0.05, Math.max(0.1, d - 0.5)),
    winW: clamp(safeNum(obj.ww, 0.95), 0.3, d - 0.1),
    shadeRatio: clamp(safeNum(obj.shade, 0) / 100, 0, 1),
  });

  arch.floor.groutColor = safeHex(legacyFinish.grout, '#a49d93');
  arch.floor.tileSize = clamp(safeNum(legacyFinish.floorSize, 0.6), 0.2, 1.5);
  arch.floor.direction = legacyFinish.floorDirection === 'z' ? 'z' : 'x';
  arch.floor.reflectivity = clamp(safeNum(obj.reflectPower, 22) / 100, 0, 1);

  const validCeiling = ['none', 'flat', 'sanca', 'island'] as const;
  const rawCeiling = legacyFinish.ceilingType as (typeof validCeiling)[number];
  arch.ceiling.type = validCeiling.includes(rawCeiling) ? rawCeiling : 'sanca';
  arch.ceiling.color = safeHex(legacyFinish.ceilingColor, '#f5f3ee');
  arch.ceiling.drop = clamp(safeNum(legacyFinish.drop, 0.15), 0.05, 0.45);
  arch.ceiling.coveWidth = clamp(safeNum(legacyFinish.cove, 0.34), 0.15, 0.85);
  arch.ceiling.ledOn = legacyFinish.ledOn !== false;
  arch.ceiling.ledColor = safeHex(legacyFinish.ledColor, '#bca1ff');
  arch.ceiling.ledPower = clamp(safeNum(legacyFinish.ledPower, 65), 0, 100);
  arch.ceiling.spotsOn = legacyFinish.spotsOn14 !== false;
  arch.ceiling.spotsCount = Math.round(clamp(safeNum(legacyFinish.spots, 8), 0, 24));
  arch.ceiling.spotPower = clamp(safeNum(legacyFinish.spotPower, 70), 0, 100);
  arch.ceiling.spotColor = safeHex(legacyFinish.spotColor, '#fff1d5');

  const baseboardEnabled = legacyFinish.baseboard !== false;
  const baseboardHeight = clamp(safeNum(legacyFinish.baseHeight, 0.075), 0.02, 0.2);
  const baseboardColor = safeHex(legacyFinish.baseColor, '#f2f0e9');
  for (const wall of arch.walls) {
    wall.baseboardEnabled = baseboardEnabled;
    wall.baseboardHeight = baseboardHeight;
    wall.baseboardColor = baseboardColor;
  }

  // Remap legacy numeric IDs -> string IDs
  const idMap = new Map<unknown, string>();
  for (const rawItem of obj.items as Record<string, unknown>[]) {
    if (rawItem && rawItem.id != null) {
      idMap.set(rawItem.id, uid('it'));
    }
  }

  const items: RoomItem[] = [];
  const ledStrips: LedStrip[] = [];
  const extractedMeshes: Array<{ hash: string; mesh: number[] }> = [];

  for (const rawItem of obj.items as Record<string, unknown>[]) {
    if (!rawItem || typeof rawItem.type !== 'string') continue;
    const iw = clamp(safeNum(rawItem.w, 0.8), 0.02, 8);
    const idDepth = clamp(safeNum(rawItem.h, 0.5), 0.02, 8);
    const ih = clamp(safeNum(rawItem.z, 0.75), 0.01, 4);
    const angle = angleNorm(safeNum(rawItem.a, 0));
    const rad = (angle * Math.PI) / 180;
    const bw = iw * Math.abs(Math.cos(rad)) + idDepth * Math.abs(Math.sin(rad));
    const bd = iw * Math.abs(Math.sin(rad)) + idDepth * Math.abs(Math.cos(rad));
    const cx = safeNum(rawItem.x, 0) + bw / 2;
    const cz = safeNum(rawItem.y, 0) + bd / 2;
    const lift = clamp(safeNum(rawItem.lift, 0), 0, 4);

    if (rawItem.type === 'led') {
      const dx = (Math.cos(rad) * iw) / 2;
      const dz = (Math.sin(rad) * iw) / 2;
      const y = lift + ih / 2;
      ledStrips.push({
        id: idMap.get(rawItem.id) ?? uid('led'),
        name: typeof rawItem.name === 'string' && rawItem.name ? rawItem.name.slice(0, 60) : 'Fita LED',
        on: true,
        points: [
          { x: cx - dx, y, z: cz - dz },
          { x: cx + dx, y, z: cz + dz },
        ],
        color: safeHex(rawItem.c, '#9b70ff'),
        power: clamp(safeNum(rawItem.power, 85), 0, 100),
        effect: FX_MAP[clamp(Math.floor(safeNum(rawItem.fx9, 0)), 0, 6)] ?? 'static',
        speed: clamp(safeNum(rawItem.speed9, 1), 0.1, 4),
        parentId: rawItem.parent != null ? idMap.get(rawItem.parent) ?? null : null,
        followCeiling: Boolean(rawItem.roof12),
      });
      continue;
    }

    let assetHash: string | null = null;
    if (Array.isArray(rawItem.mesh) && rawItem.mesh.length >= 9) {
      assetHash = `legacy_${rawItem.mesh.length}_${Math.round(safeNum(rawItem.mesh[0], 0) * 10000)}`;
      extractedMeshes.push({ hash: assetHash, mesh: rawItem.mesh as number[] });
    }

    const item: RoomItem = {
      id: idMap.get(rawItem.id) ?? uid('it'),
      type: rawItem.type,
      name: typeof rawItem.name === 'string' ? rawItem.name.slice(0, 60) : '',
      x: cx,
      z: cz,
      lift,
      w: iw,
      d: idDepth,
      h: ih,
      angle,
      color: safeHex(rawItem.c, '#c4a482'),
      materialId: typeof rawItem.mat === 'string' ? rawItem.mat : 'auto',
      roughness: rawItem.rough == null ? null : clamp(safeNum(rawItem.rough, 0.6), 0.05, 1),
      metalness: rawItem.metal == null ? null : clamp(safeNum(rawItem.metal, 0), 0, 1),
      parentId: rawItem.parent != null ? idMap.get(rawItem.parent) ?? null : null,
      groupId: null,
      locked: Boolean(rawItem.locked),
      assetHash,
      customImageUrl: null,
      ...(rawItem.type === 'neon'
        ? {
            neon: {
              text: typeof rawItem.nick === 'string' ? rawItem.nick.slice(0, 24) : 'STUDIO',
              font:
                rawItem.font13 === 'slant' || rawItem.font13 === 'thin'
                  ? rawItem.font13
                  : 'arcade',
              effect: NEON_FX_MAP[clamp(Math.round(safeNum(rawItem.effect13, 0)), 0, 2)] ?? 'static',
              on: rawItem.on13 !== false,
              backingBoard: Boolean(rawItem.board13),
              power: clamp(safeNum(rawItem.power, 90), 0, 100),
            },
          }
        : {}),
    };
    items.push(item);
  }

  // Migrate lighting fixtures & circuits
  const legacyLighting = (obj.lighting && typeof obj.lighting === 'object'
    ? obj.lighting
    : {}) as Record<string, unknown>;
  const legacyCircuits = Array.isArray(legacyLighting.circuits)
    ? legacyLighting.circuits
    : [true, true, true, true];
  const circuitNames = ['Geral', 'Dicróicas', 'Arandelas', 'Auxiliar'];
  const circuits = circuitNames.map((name, idx) => ({
    id: idx,
    name,
    on: legacyCircuits[idx] !== false,
    dimmer: 100,
  }));

  const fixtures: LightFixture[] = [];
  if (Array.isArray(legacyLighting.fixtures)) {
    const validTypes = [
      'dicroica',
      'spot',
      'plafon',
      'pendente',
      'arandela',
      'arandelaUp',
      'arandelaDown',
      'wallGlow',
    ] as const;
    for (const f of legacyLighting.fixtures as Record<string, unknown>[]) {
      if (!f || !validTypes.includes(f.type as (typeof validTypes)[number])) continue;
      const type = f.type as (typeof validTypes)[number];
      const isWall = ['arandela', 'arandelaUp', 'arandelaDown', 'wallGlow'].includes(type);
      const wallKey = typeof f.wall === 'string' ? f.wall : 'top';
      const power = clamp(safeNum(f.power, 65), 0, 100);
      fixtures.push({
        id: uid('fix'),
        type,
        name: typeof f.name === 'string' ? f.name.slice(0, 60) : type,
        on: f.on !== false,
        circuit: clamp(Math.round(safeNum(f.circuit, 0)), 0, 3),
        mount: isWall ? 'wall' : 'ceiling',
        x: clamp(safeNum(f.x, w / 2), 0.08, w - 0.08),
        z: clamp(safeNum(f.z, d / 2), 0.08, d - 0.08),
        wallId: isWall ? WALL_ID_MAP[wallKey] ?? 'w_top' : null,
        wallOffset: safeNum(f.offset, 1),
        height: clamp(safeNum(f.height, 1.85), 0.2, ceilingHeight - 0.1),
        lumens: Math.round(power * (type === 'plafon' ? 24 : type === 'pendente' ? 16 : 9)),
        kelvin: 3000,
        color: safeHex(f.color, '#ffddb0'),
        useCustomColor: true,
        beamDeg: clamp(safeNum(f.beam, 45), 10, 165),
        tiltDeg: clamp(safeNum(f.tilt, 0), 0, 75),
        azimuthDeg: angleNorm(safeNum(f.azimuth, 0)),
        housingColor: safeHex(f.housing, '#2c2e36'),
      });
    }
  }

  const base = createEmptyProject(
    typeof obj.name === 'string' && obj.name.trim() ? obj.name.slice(0, 80) : 'Projeto Migrado v1',
  );
  const hour = clamp(safeNum(obj.hour, legacyFinish.night ? 22 : 12), 0, 23);
  const project: ProjectV2 = {
    ...base,
    architecture: arch,
    items,
    lighting: {
      activePreset: hour >= 19 || hour < 6 ? 'gamer' : 'day',
      hour,
      cloudy: Boolean(obj.cloud),
      exposureEV: clamp((safeNum(obj.exposure, 100) - 100) / 50, -2, 2),
      bloomIntensity: 0.65,
      ambientTint: safeHex(obj.lightRGB, '#ffffff'),
      stripsEnabled: obj.strips !== false,
      pauseEffects: false,
      blackout: Boolean(obj.blackout14),
      circuits,
      fixtures,
      ledStrips,
    },
  };

  return {
    project: ProjectV2Schema.parse(project),
    migratedFromLegacy: true,
    extractedMeshes,
  };
}

export function detectLegacyLocalStorage(): MigrationResult | null {
  if (typeof localStorage === 'undefined') return null;
  for (const key of LEGACY_KEYS) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      return parseAndMigrateProject(JSON.parse(raw));
    } catch {
      continue;
    }
  }
  return null;
}
