import { z } from 'zod';

const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'Cor hexadecimal inválida');

export const VertexSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  z: z.number().finite(),
});

export const WallSegmentSchema = z.object({
  id: z.string().min(1),
  startVertexId: z.string().min(1),
  endVertexId: z.string().min(1),
  thickness: z.number().min(0.05).max(0.5).default(0.12),
  colorInner: hexColor.default('#e2e0d8'),
  materialInnerId: z.string().default('plaster-matte'),
  baseboardEnabled: z.boolean().default(true),
  baseboardHeight: z.number().min(0.02).max(0.25).default(0.08),
  baseboardColor: hexColor.default('#f2f0e9'),
});

export const OpeningSchema = z.object({
  id: z.string().min(1),
  wallId: z.string().min(1),
  type: z.enum(['door', 'window', 'slidingDoor', 'arch']),
  offset: z.number().min(0.05),
  width: z.number().min(0.3).max(6),
  height: z.number().min(0.3).max(3.6),
  sillHeight: z.number().min(0).max(2.5).default(0),
  openRatio: z.number().min(0).max(1).default(0.85),
  blindRatio: z.number().min(0).max(1).default(0),
  frameColor: hexColor.default('#b99e82'),
});

export const ColumnSchema = z.object({
  id: z.string().min(1),
  x: z.number().finite(),
  z: z.number().finite(),
  w: z.number().min(0.1).max(2),
  d: z.number().min(0.1).max(2),
  angle: z.number().default(0),
  color: hexColor.default('#dfddd5'),
});

export const FloorConfigSchema = z.object({
  style: z.enum(['wood', 'vinyl', 'tile', 'ceramic', 'marble', 'concrete', 'plain']).default('wood'),
  materialId: z.string().default('wood-oak'),
  color: hexColor.default('#bc9871'),
  groutColor: hexColor.default('#a49d93'),
  tileSize: z.number().min(0.2).max(1.5).default(0.6),
  direction: z.enum(['x', 'z']).default('x'),
  reflectivity: z.number().min(0).max(1).default(0.25),
});

export const CeilingConfigSchema = z.object({
  type: z.enum(['none', 'flat', 'sanca', 'island', 'invertedCove']).default('sanca'),
  color: hexColor.default('#f5f3ee'),
  drop: z.number().min(0.05).max(0.5).default(0.15),
  coveWidth: z.number().min(0.15).max(0.9).default(0.34),
  ledOn: z.boolean().default(true),
  ledColor: hexColor.default('#a984ff'),
  ledPower: z.number().min(0).max(100).default(70),
  spotsOn: z.boolean().default(true),
  spotsCount: z.number().int().min(0).max(24).default(8),
  spotPower: z.number().min(0).max(100).default(70),
  spotColor: hexColor.default('#ffecd2'),
});

export const NeonConfigSchema = z.object({
  text: z.string().max(24).default('STUDIO'),
  font: z.enum(['arcade', 'slant', 'thin']).default('arcade'),
  effect: z.enum(['static', 'pulse', 'rainbow']).default('static'),
  on: z.boolean().default(true),
  backingBoard: z.boolean().default(true),
  power: z.number().min(0).max(100).default(90),
});

export const RoomItemSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  name: z.string().max(60).default(''),
  x: z.number().finite(),
  z: z.number().finite(),
  lift: z.number().min(0).max(4).default(0),
  w: z.number().min(0.02).max(8),
  d: z.number().min(0.02).max(8),
  h: z.number().min(0.01).max(4),
  angle: z.number().default(0),
  color: hexColor.default('#c4a482'),
  materialId: z.string().default('auto'),
  roughness: z.number().min(0.05).max(1).nullable().default(null),
  metalness: z.number().min(0).max(1).nullable().default(null),
  parentId: z.string().nullable().default(null),
  groupId: z.string().nullable().default(null),
  locked: z.boolean().default(false),
  assetHash: z.string().nullable().default(null),
  customImageUrl: z.string().nullable().default(null),
  neon: NeonConfigSchema.optional(),
});

export const LightCircuitSchema = z.object({
  id: z.number().int().min(0).max(5),
  name: z.string().min(1).max(30),
  on: z.boolean().default(true),
  dimmer: z.number().min(0).max(100).default(100),
});

export const LightFixtureSchema = z.object({
  id: z.string().min(1),
  type: z.enum([
    'dicroica',
    'spot',
    'plafon',
    'pendente',
    'arandela',
    'arandelaUp',
    'arandelaDown',
    'wallGlow',
  ]),
  name: z.string().max(60),
  on: z.boolean().default(true),
  circuit: z.number().int().min(0).max(5).default(0),
  mount: z.enum(['ceiling', 'wall']),
  x: z.number().finite(),
  z: z.number().finite(),
  wallId: z.string().nullable().default(null),
  wallOffset: z.number().min(0).default(1),
  height: z.number().min(0.2).max(4).default(1.85),
  lumens: z.number().min(50).max(5000).default(650),
  kelvin: z.number().min(1800).max(10000).default(3000),
  color: hexColor.default('#ffddb0'),
  useCustomColor: z.boolean().default(false),
  beamDeg: z.number().min(10).max(165).default(45),
  tiltDeg: z.number().min(0).max(75).default(0),
  azimuthDeg: z.number().min(0).max(359).default(0),
  housingColor: hexColor.default('#2c2e36'),
});

export const LedStripSchema = z.object({
  id: z.string().min(1),
  name: z.string().max(60).default('Fita LED'),
  on: z.boolean().default(true),
  points: z.array(z.object({ x: z.number(), y: z.number(), z: z.number() })).min(2),
  color: hexColor.default('#9d75ff'),
  power: z.number().min(0).max(100).default(85),
  effect: z.enum(['static', 'chase', 'breathe', 'rainbow', 'wave', 'bounce', 'gradient']).default('static'),
  speed: z.number().min(0.1).max(4).default(1),
  parentId: z.string().nullable().default(null),
  followCeiling: z.boolean().default(false),
});

export const CameraBookmarkSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(40),
  position: z.tuple([z.number(), z.number(), z.number()]),
  target: z.tuple([z.number(), z.number(), z.number()]),
  focalLengthMm: z.number().min(14).max(85).default(24),
  twoPoint: z.boolean().default(true),
});

export const LightingPresetNameSchema = z.enum([
  'day',
  'work',
  'sunset',
  'gamer',
  'rest',
  'off',
  'custom',
]);

export const ProjectV2Schema = z.object({
  schemaVersion: z.literal(2),
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  unitDisplay: z.enum(['m', 'cm', 'mm']).default('m'),
  architecture: z.object({
    ceilingHeight: z.number().min(2).max(4.5).default(2.7),
    northAngleDeg: z.number().min(0).max(359).default(35),
    vertices: z.array(VertexSchema).min(3),
    walls: z.array(WallSegmentSchema).min(3),
    openings: z.array(OpeningSchema).default([]),
    columns: z.array(ColumnSchema).default([]),
    floor: FloorConfigSchema,
    ceiling: CeilingConfigSchema,
  }),
  items: z.array(RoomItemSchema).max(500).default([]),
  lighting: z.object({
    activePreset: LightingPresetNameSchema.default('day'),
    hour: z.number().min(0).max(23.9).default(12),
    cloudy: z.boolean().default(false),
    exposureEV: z.number().min(-2).max(2).default(0),
    bloomIntensity: z.number().min(0).max(2).default(0.65),
    ambientTint: hexColor.default('#ffffff'),
    stripsEnabled: z.boolean().default(true),
    pauseEffects: z.boolean().default(false),
    blackout: z.boolean().default(false),
    circuits: z.array(LightCircuitSchema).min(1),
    fixtures: z.array(LightFixtureSchema).max(48).default([]),
    ledStrips: z.array(LedStripSchema).max(32).default([]),
  }),
  cameras: z.array(CameraBookmarkSchema).default([]),
});

export type Vertex = z.infer<typeof VertexSchema>;
export type WallSegment = z.infer<typeof WallSegmentSchema>;
export type Opening = z.infer<typeof OpeningSchema>;
export type Column = z.infer<typeof ColumnSchema>;
export type FloorConfig = z.infer<typeof FloorConfigSchema>;
export type CeilingConfig = z.infer<typeof CeilingConfigSchema>;
export type RoomItem = z.infer<typeof RoomItemSchema>;
export type LightCircuit = z.infer<typeof LightCircuitSchema>;
export type LightFixture = z.infer<typeof LightFixtureSchema>;
export type LedStrip = z.infer<typeof LedStripSchema>;
export type CameraBookmark = z.infer<typeof CameraBookmarkSchema>;
export type LightingPresetName = z.infer<typeof LightingPresetNameSchema>;
export type ProjectV2 = z.infer<typeof ProjectV2Schema>;

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

export function createRectRoomArchitecture(
  w = 3.5,
  d = 3.5,
  ceilingHeight = 2.7,
  opts?: {
    wallColor?: string;
    wallColors?: Partial<Record<'top' | 'right' | 'bottom' | 'left', string>>;
    floorStyle?: FloorConfig['style'];
    floorColor?: string;
    doorX?: number;
    doorW?: number;
    doorOpen?: boolean;
    winY?: number;
    winW?: number;
    shadeRatio?: number;
  },
): ProjectV2['architecture'] {
  const wc = opts?.wallColor ?? '#dfddd6';
  const vertices: Vertex[] = [
    { id: 'v_tl', x: 0, z: 0 },
    { id: 'v_tr', x: w, z: 0 },
    { id: 'v_br', x: w, z: d },
    { id: 'v_bl', x: 0, z: d },
  ];
  const walls: WallSegment[] = [
    {
      id: 'w_top',
      startVertexId: 'v_tl',
      endVertexId: 'v_tr',
      thickness: 0.12,
      colorInner: opts?.wallColors?.top ?? wc,
      materialInnerId: 'plaster-matte',
      baseboardEnabled: true,
      baseboardHeight: 0.08,
      baseboardColor: '#f2f0e9',
    },
    {
      id: 'w_right',
      startVertexId: 'v_tr',
      endVertexId: 'v_br',
      thickness: 0.12,
      colorInner: opts?.wallColors?.right ?? wc,
      materialInnerId: 'plaster-matte',
      baseboardEnabled: true,
      baseboardHeight: 0.08,
      baseboardColor: '#f2f0e9',
    },
    {
      id: 'w_bottom',
      startVertexId: 'v_br',
      endVertexId: 'v_bl',
      thickness: 0.12,
      colorInner: opts?.wallColors?.bottom ?? wc,
      materialInnerId: 'plaster-matte',
      baseboardEnabled: true,
      baseboardHeight: 0.08,
      baseboardColor: '#f2f0e9',
    },
    {
      id: 'w_left',
      startVertexId: 'v_bl',
      endVertexId: 'v_tl',
      thickness: 0.12,
      colorInner: opts?.wallColors?.left ?? wc,
      materialInnerId: 'plaster-matte',
      baseboardEnabled: true,
      baseboardHeight: 0.08,
      baseboardColor: '#f2f0e9',
    },
  ];
  const dw = opts?.doorW ?? 0.82;
  const dx = opts?.doorX ?? 0.58;
  // On bottom wall (v_br -> v_bl), offset from startVertexId (v_br at x=w) is w - (dx + dw)
  const doorOffset = Math.max(0.08, w - (dx + dw));
  const ww = opts?.winW ?? 1.1;
  const wy = opts?.winY ?? Math.max(0.4, (d - ww) / 2);

  return {
    ceilingHeight,
    northAngleDeg: 35,
    vertices,
    walls,
    openings: [
      {
        id: 'op_door',
        wallId: 'w_bottom',
        type: 'door',
        offset: doorOffset,
        width: dw,
        height: Math.min(2.1, ceilingHeight - 0.15),
        sillHeight: 0,
        openRatio: opts?.doorOpen === false ? 0 : 0.78,
        blindRatio: 0,
        frameColor: '#b39579',
      },
      {
        id: 'op_window',
        wallId: 'w_right',
        type: 'window',
        offset: wy,
        width: ww,
        height: Math.min(1.15, ceilingHeight - 1.05),
        sillHeight: 0.9,
        openRatio: 0,
        blindRatio: opts?.shadeRatio ?? 0,
        frameColor: '#e8e9e4',
      },
    ],
    columns: [],
    floor: {
      style: opts?.floorStyle ?? 'wood',
      materialId: opts?.floorStyle === 'marble' ? 'marble-calacatta' : 'wood-oak',
      color: opts?.floorColor ?? '#bc9871',
      groutColor: '#a49d93',
      tileSize: 0.6,
      direction: 'x',
      reflectivity: 0.25,
    },
    ceiling: {
      type: 'sanca',
      color: '#f5f3ee',
      drop: 0.15,
      coveWidth: 0.34,
      ledOn: true,
      ledColor: '#a984ff',
      ledPower: 70,
      spotsOn: true,
      spotsCount: 8,
      spotPower: 70,
      spotColor: '#ffecd2',
    },
  };
}

export function createEmptyProject(name = 'Meu Ambiente'): ProjectV2 {
  return {
    schemaVersion: 2,
    id: uid('proj'),
    name,
    unitDisplay: 'm',
    architecture: createRectRoomArchitecture(3.5, 3.5, 2.7),
    items: [],
    lighting: {
      activePreset: 'day',
      hour: 11,
      cloudy: false,
      exposureEV: 0,
      bloomIntensity: 0.65,
      ambientTint: '#ffffff',
      stripsEnabled: true,
      pauseEffects: false,
      blackout: false,
      circuits: [
        { id: 0, name: 'Geral', on: true, dimmer: 100 },
        { id: 1, name: 'Dicróicas', on: true, dimmer: 100 },
        { id: 2, name: 'Arandelas', on: true, dimmer: 100 },
        { id: 3, name: 'Auxiliar', on: true, dimmer: 100 },
      ],
      fixtures: [],
      ledStrips: [],
    },
    cameras: [],
  };
}
