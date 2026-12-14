import { ProjectV2 } from '../core/schema/project.v2';
import { getWallInfos, polygonArea, polygonPerimeter } from '../core/geometry2d';
import { resolveCatalogDef, FIXTURE_BY_TYPE } from '../catalog/registry';

export interface BomSummary {
  floorAreaM2: number;
  floorWithWasteM2: number; // +10% quebra
  perimeterM: number;
  baseboardMeters: number;
  wallPaintAreaM2: number;
  paintLiters2Coats: number; // ~10 m² / L / demão -> 2 demãos = area / 5
  paintByColor: Array<{ color: string; areaM2: number; liters: number }>;
  ceilingAreaM2: number;
  covePerimeterM: number;
  ledFreeMeters: number;
  ledCoveMeters: number;
  ledTotalMeters: number;
  estimatedLedWatts: number; // ~10W/m
  fixturesByType: Array<{ type: string; name: string; count: number; totalLumens: number }>;
  totalFixtures: number;
  furnitureList: Array<{ name: string; dimensions: string; count: number }>;
}

export function calculateProjectBOM(project: ProjectV2): BomSummary {
  const { architecture, items, lighting } = project;
  const floorAreaM2 = polygonArea(architecture.vertices);
  const perimeterM = polygonPerimeter(architecture.vertices);
  const wallInfos = getWallInfos(architecture);

  const openingsByWall = new Map<string, number>();
  const baseboardSubtractByWall = new Map<string, number>();
  for (const op of architecture.openings) {
    const area = op.width * op.height;
    openingsByWall.set(op.wallId, (openingsByWall.get(op.wallId) ?? 0) + area);
    if (op.sillHeight < 0.1) {
      baseboardSubtractByWall.set(op.wallId, (baseboardSubtractByWall.get(op.wallId) ?? 0) + op.width);
    }
  }

  const paintMap = new Map<string, number>();
  let wallPaintAreaM2 = 0;
  let baseboardMeters = 0;

  for (const wi of wallInfos) {
    const gross = wi.length * architecture.ceilingHeight;
    const net = Math.max(0, gross - (openingsByWall.get(wi.wall.id) ?? 0));
    wallPaintAreaM2 += net;
    const colKey = wi.wall.colorInner.toLowerCase();
    paintMap.set(colKey, (paintMap.get(colKey) ?? 0) + net);

    if (wi.wall.baseboardEnabled) {
      baseboardMeters += Math.max(0, wi.length - (baseboardSubtractByWall.get(wi.wall.id) ?? 0));
    }
  }

  // Add column lateral surface areas to paint
  for (const col of architecture.columns) {
    const colArea = 2 * (col.w + col.d) * architecture.ceilingHeight;
    wallPaintAreaM2 += colArea;
    const ck = col.color.toLowerCase();
    paintMap.set(ck, (paintMap.get(ck) ?? 0) + colArea);
  }

  const paintByColor = [...paintMap.entries()].map(([color, areaM2]) => ({
    color,
    areaM2,
    liters: Math.ceil((areaM2 / 5) * 10) / 10,
  }));

  const ceilingAreaM2 = architecture.ceiling.type === 'none' ? 0 : floorAreaM2;
  const covePerimeterM =
    architecture.ceiling.type === 'sanca' ||
    architecture.ceiling.type === 'island' ||
    architecture.ceiling.type === 'invertedCove'
      ? Math.max(0, perimeterM - 8 * architecture.ceiling.coveWidth)
      : 0;

  let ledFreeMeters = 0;
  for (const strip of lighting.ledStrips) {
    for (let i = 1; i < strip.points.length; i++) {
      const a = strip.points[i - 1];
      const b = strip.points[i];
      ledFreeMeters += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    }
  }
  const ledCoveMeters = architecture.ceiling.ledOn ? covePerimeterM : 0;
  const ledTotalMeters = ledFreeMeters + ledCoveMeters;

  const fixMap = new Map<string, { name: string; count: number; totalLumens: number }>();
  for (const f of lighting.fixtures) {
    const cur = fixMap.get(f.type) ?? { name: FIXTURE_BY_TYPE[f.type].name, count: 0, totalLumens: 0 };
    cur.count += 1;
    cur.totalLumens += f.lumens;
    fixMap.set(f.type, cur);
  }
  if (architecture.ceiling.type !== 'none' && architecture.ceiling.spotsCount > 0) {
    const cur = fixMap.get('spot_auto') ?? { name: 'Spot Embutido (Forro)', count: 0, totalLumens: 0 };
    cur.count += architecture.ceiling.spotsCount;
    cur.totalLumens += architecture.ceiling.spotsCount * 450;
    fixMap.set('spot_auto', cur);
  }

  const furnMap = new Map<string, { name: string; dimensions: string; count: number }>();
  for (const item of items) {
    const def = resolveCatalogDef(item.type);
    const dims = `${(item.w * 100).toFixed(0)} × ${(item.d * 100).toFixed(0)} × ${(item.h * 100).toFixed(0)} cm`;
    const key = `${item.name || def.name}|${dims}`;
    const cur = furnMap.get(key) ?? { name: item.name || def.name, dimensions: dims, count: 0 };
    cur.count += 1;
    furnMap.set(key, cur);
  }

  const fixturesByType = [...fixMap.entries()].map(([type, v]) => ({ type, ...v }));

  return {
    floorAreaM2,
    floorWithWasteM2: floorAreaM2 * 1.1,
    perimeterM,
    baseboardMeters,
    wallPaintAreaM2,
    paintLiters2Coats: Math.ceil((wallPaintAreaM2 / 5) * 10) / 10,
    paintByColor,
    ceilingAreaM2,
    covePerimeterM,
    ledFreeMeters,
    ledCoveMeters,
    ledTotalMeters,
    estimatedLedWatts: Math.ceil(ledTotalMeters * 10),
    fixturesByType,
    totalFixtures: fixturesByType.reduce((s, f) => s + f.count, 0),
    furnitureList: [...furnMap.values()],
  };
}
