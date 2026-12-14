import { Column, Opening, ProjectV2, RoomItem, Vertex, WallSegment } from './schema/project.v2';

export interface Vec2 {
  x: number;
  z: number;
}

export interface WallGeometryInfo {
  wall: WallSegment;
  start: Vertex;
  end: Vertex;
  length: number;
  dirX: number;
  dirZ: number;
  /** Inward unit normal pointing inside the room (assuming clockwise top-down vertices) */
  normalX: number;
  normalZ: number;
  angleRad: number;
}

export function getRoomBounds(vertices: Vertex[]): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  depth: number;
  centerX: number;
  centerZ: number;
} {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z < minZ) minZ = v.z;
    if (v.z > maxZ) maxZ = v.z;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, maxX: 3.5, minZ: 0, maxZ: 3.5, width: 3.5, depth: 3.5, centerX: 1.75, centerZ: 1.75 };
  }
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    depth: maxZ - minZ,
    centerX: (minX + maxX) / 2,
    centerZ: (minZ + maxZ) / 2,
  };
}

/** Shoelace signed area; positive when vertices are clockwise in screen/top-down (x right, z down) */
export function polygonSignedArea(vertices: Vertex[]): number {
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    sum += a.x * b.z - b.x * a.z;
  }
  return sum * 0.5;
}

export function polygonArea(vertices: Vertex[]): number {
  return Math.abs(polygonSignedArea(vertices));
}

export function polygonPerimeter(vertices: Vertex[]): number {
  let total = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

export function pointInPolygon(x: number, z: number, vertices: Vertex[]): boolean {
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const xi = vertices[i].x,
      zi = vertices[i].z;
    const xj = vertices[j].x,
      zj = vertices[j].z;
    const intersect =
      zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function getWallInfos(arch: ProjectV2['architecture']): WallGeometryInfo[] {
  const vMap = new Map(arch.vertices.map((v) => [v.id, v]));
  const windingSign = polygonSignedArea(arch.vertices) >= 0 ? 1 : -1;
  const out: WallGeometryInfo[] = [];

  for (const wall of arch.walls) {
    const start = vMap.get(wall.startVertexId);
    const end = vMap.get(wall.endVertexId);
    if (!start || !end) continue;
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const length = Math.hypot(dx, dz);
    if (length < 1e-5) continue;
    const dirX = dx / length;
    const dirZ = dz / length;
    // In X-right, Z-down coordinates, clockwise polygon has inward normal (-dirZ, dirX)
    const normalX = -dirZ * windingSign;
    const normalZ = dirX * windingSign;
    out.push({
      wall,
      start,
      end,
      length,
      dirX,
      dirZ,
      normalX,
      normalZ,
      angleRad: Math.atan2(dz, dx),
    });
  }
  return out;
}

export function itemFootprint(item: Pick<RoomItem, 'x' | 'z' | 'w' | 'd' | 'angle'>): Vec2[] {
  const rad = (item.angle * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const hw = item.w / 2;
  const hd = item.d / 2;
  return [
    { x: item.x - hw * c + hd * s, z: item.z - hw * s - hd * c },
    { x: item.x + hw * c + hd * s, z: item.z + hw * s - hd * c },
    { x: item.x + hw * c - hd * s, z: item.z + hw * s + hd * c },
    { x: item.x - hw * c - hd * s, z: item.z - hw * s + hd * c },
  ];
}

export function itemAABB(item: Pick<RoomItem, 'x' | 'z' | 'w' | 'd' | 'angle'>): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bw: number;
  bd: number;
} {
  const rad = (item.angle * Math.PI) / 180;
  const bw = item.w * Math.abs(Math.cos(rad)) + item.d * Math.abs(Math.sin(rad));
  const bd = item.w * Math.abs(Math.sin(rad)) + item.d * Math.abs(Math.cos(rad));
  return {
    minX: item.x - bw / 2,
    maxX: item.x + bw / 2,
    minZ: item.z - bd / 2,
    maxZ: item.z + bd / 2,
    bw,
    bd,
  };
}

export function polygonsIntersect(a: Vec2[], b: Vec2[], eps = 0.003): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const nx = -(p2.z - p1.z);
      const nz = p2.x - p1.x;
      const len = Math.hypot(nx, nz);
      if (len < 1e-8) continue;
      let minA = Infinity,
        maxA = -Infinity;
      for (const p of a) {
        const proj = (p.x * nx + p.z * nz) / len;
        if (proj < minA) minA = proj;
        if (proj > maxA) maxA = proj;
      }
      let minB = Infinity,
        maxB = -Infinity;
      for (const p of b) {
        const proj = (p.x * nx + p.z * nz) / len;
        if (proj < minB) minB = proj;
        if (proj > maxB) maxB = proj;
      }
      if (maxA <= minB + eps || maxB <= minA + eps) return false;
    }
  }
  return true;
}

export function doorSwingPolygon(opening: Opening, wallInfo: WallGeometryInfo): Vec2[] {
  const hingeX = wallInfo.start.x + wallInfo.dirX * opening.offset;
  const hingeZ = wallInfo.start.z + wallInfo.dirZ * opening.offset;
  const r = opening.width;
  const pts: Vec2[] = [{ x: hingeX, z: hingeZ }];
  const steps = 12;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    const cos = Math.cos(t);
    const sin = Math.sin(t);
    pts.push({
      x: hingeX + (wallInfo.dirX * cos + wallInfo.normalX * sin) * r,
      z: hingeZ + (wallInfo.dirZ * cos + wallInfo.normalZ * sin) * r,
    });
  }
  return pts;
}

export interface SceneAuditIssue {
  id: string;
  severity: 'error' | 'warning';
  itemId?: string;
  fixtureId?: string;
  title: string;
  detail: string;
}

const RUG_TYPES = new Set(['rug', 'roundrug', 'mousepad']);

export function auditScene(project: ProjectV2): SceneAuditIssue[] {
  const issues: SceneAuditIssue[] = [];
  const wallInfos = getWallInfos(project.architecture);
  const wallById = new Map(wallInfos.map((w) => [w.wall.id, w]));

  const footprints = new Map<string, Vec2[]>();
  for (const item of project.items) {
    footprints.set(item.id, itemFootprint(item));
  }

  for (const item of project.items) {
    const label = item.name || item.type;
    const poly = footprints.get(item.id)!;

    // 1. Inside polygonal room check
    const outside = poly.some(
      (pt) =>
        !pointInPolygon(pt.x, pt.z, project.architecture.vertices) &&
        distToRoomWalls(pt.x, pt.z, wallInfos) > 0.025,
    );
    if (outside) {
      issues.push({
        id: `out_${item.id}`,
        severity: 'error',
        itemId: item.id,
        title: `${label} fora das paredes`,
        detail: 'Parte do móvel ultrapassa os limites da planta.',
      });
    }

    // 2. Ceiling height check
    if (item.lift + item.h > project.architecture.ceilingHeight + 0.005) {
      issues.push({
        id: `ceil_${item.id}`,
        severity: 'error',
        itemId: item.id,
        title: `${label} acima do pé-direito`,
        detail: `Topo em ${(item.lift + item.h).toFixed(2)} m excede o teto de ${project.architecture.ceilingHeight.toFixed(2)} m.`,
      });
    }

    if (RUG_TYPES.has(item.type)) continue;

    // 3. Door swing clearance check
    for (const op of project.architecture.openings) {
      if (op.type !== 'door') continue;
      const wi = wallById.get(op.wallId);
      if (!wi) continue;
      if (item.lift < op.height - 0.05) {
        const swing = doorSwingPolygon(op, wi);
        if (polygonsIntersect(poly, swing, 0.01)) {
          issues.push({
            id: `door_${item.id}_${op.id}`,
            severity: 'error',
            itemId: item.id,
            title: `${label} bloqueia abertura da porta`,
            detail: 'O móvel invade o raio de giro da porta.',
          });
        }
      }
    }

    // 4. Structural column collision
    for (const col of project.architecture.columns) {
      const colPoly = itemFootprint({ x: col.x, z: col.z, w: col.w, d: col.d, angle: col.angle });
      if (polygonsIntersect(poly, colPoly, 0.005)) {
        issues.push({
          id: `col_${item.id}_${col.id}`,
          severity: 'error',
          itemId: item.id,
          title: `${label} colide com pilar`,
          detail: 'Reposicione o móvel ao redor do pilar estrutural.',
        });
      }
    }
  }

  // 5. Furniture-to-furniture 3D overlap (ignoring parent-child pairs)
  for (let i = 0; i < project.items.length; i++) {
    const a = project.items[i];
    if (RUG_TYPES.has(a.type)) continue;
    for (let j = i + 1; j < project.items.length; j++) {
      const b = project.items[j];
      if (RUG_TYPES.has(b.type)) continue;
      if (a.parentId === b.id || b.parentId === a.id) continue;
      const verticalOverlap = a.lift < b.lift + b.h - 0.01 && b.lift < a.lift + a.h - 0.01;
      if (!verticalOverlap) continue;
      if (polygonsIntersect(footprints.get(a.id)!, footprints.get(b.id)!, 0.008)) {
        issues.push({
          id: `ov_${a.id}_${b.id}`,
          severity: 'error',
          itemId: a.id,
          title: `${a.name || a.type} sobrepõe ${b.name || b.type}`,
          detail: 'Os dois móveis ocupam o mesmo espaço 3D.',
        });
      }
    }
  }

  // 6. Wall sconce vs wall decor (prevents the live demo arandela/quadro clipping bug!)
  for (const fix of project.lighting.fixtures) {
    if (fix.mount !== 'wall' || !fix.wallId) continue;
    const wi = wallById.get(fix.wallId);
    if (!wi) continue;
    const fx = wi.start.x + wi.dirX * fix.wallOffset + wi.normalX * 0.05;
    const fz = wi.start.z + wi.dirZ * fix.wallOffset + wi.normalZ * 0.05;
    const fixPoly = itemFootprint({ x: fx, z: fz, w: 0.2, d: 0.2, angle: 0 });
    for (const item of project.items) {
      if (fix.height + 0.12 > item.lift && fix.height - 0.12 < item.lift + item.h) {
        if (polygonsIntersect(fixPoly, footprints.get(item.id)!, 0.005)) {
          issues.push({
            id: `fix_${fix.id}_${item.id}`,
            severity: 'warning',
            itemId: item.id,
            fixtureId: fix.id,
            title: `${fix.name} encosta em ${item.name || item.type}`,
            detail: 'Afaste a arandela ou ajuste a altura do quadro/móvel.',
          });
        }
      }
    }
  }

  return issues;
}

export function distToRoomWalls(x: number, z: number, wallInfos: WallGeometryInfo[]): number {
  let minD = Infinity;
  for (const w of wallInfos) {
    const t = Math.max(
      0,
      Math.min(1, ((x - w.start.x) * w.dirX + (z - w.start.z) * w.dirZ) / w.length),
    );
    const px = w.start.x + w.dirX * w.length * t;
    const pz = w.start.z + w.dirZ * w.length * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < minD) minD = d;
  }
  return minD;
}

export interface SnapGuide {
  axis: 'x' | 'z';
  value: number;
  label?: string;
}

/** Computes magnetic alignment guides + live distances to nearest walls when dragging an item */
export function computeSmartSnap(
  item: RoomItem,
  allItems: RoomItem[],
  arch: ProjectV2['architecture'],
  gridStep: number,
  threshold = 0.08,
): { x: number; z: number; guides: SnapGuide[]; clearances: { left: number; right: number; top: number; bottom: number } } {
  const aabb = itemAABB(item);
  const bounds = getRoomBounds(arch.vertices);

  let x = Math.round(item.x / gridStep) * gridStep;
  let z = Math.round(item.z / gridStep) * gridStep;
  const guides: SnapGuide[] = [];

  const candidateX: number[] = [
    bounds.minX + aabb.bw / 2,
    bounds.maxX - aabb.bw / 2,
    bounds.centerX,
  ];
  const candidateZ: number[] = [
    bounds.minZ + aabb.bd / 2,
    bounds.maxZ - aabb.bd / 2,
    bounds.centerZ,
  ];

  for (const other of allItems) {
    if (other.id === item.id) continue;
    const oa = itemAABB(other);
    candidateX.push(other.x, oa.minX - aabb.bw / 2, oa.maxX + aabb.bw / 2, oa.minX + aabb.bw / 2, oa.maxX - aabb.bw / 2);
    candidateZ.push(other.z, oa.minZ - aabb.bd / 2, oa.maxZ + aabb.bd / 2, oa.minZ + aabb.bd / 2, oa.maxZ - aabb.bd / 2);
  }

  for (const cx of candidateX) {
    if (Math.abs(item.x - cx) < threshold) {
      x = cx;
      guides.push({ axis: 'x', value: cx });
      break;
    }
  }
  for (const cz of candidateZ) {
    if (Math.abs(item.z - cz) < threshold) {
      z = cz;
      guides.push({ axis: 'z', value: cz });
      break;
    }
  }

  // Keep within bounding box
  x = Math.max(bounds.minX + aabb.bw / 2, Math.min(bounds.maxX - aabb.bw / 2, x));
  z = Math.max(bounds.minZ + aabb.bd / 2, Math.min(bounds.maxZ - aabb.bd / 2, z));

  return {
    x,
    z,
    guides,
    clearances: {
      left: Math.max(0, x - aabb.bw / 2 - bounds.minX),
      right: Math.max(0, bounds.maxX - (x + aabb.bw / 2)),
      top: Math.max(0, z - aabb.bd / 2 - bounds.minZ),
      bottom: Math.max(0, bounds.maxZ - (z + aabb.bd / 2)),
    },
  };
}
