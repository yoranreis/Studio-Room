import * as THREE from 'three';
import {
  CeilingConfig,
  Opening,
  ProjectV2,
} from '../core/schema/project.v2';
import { getRoomBounds, getWallInfos, WallGeometryInfo } from '../core/geometry2d';
import { createArchitecturalMaterial } from '../materials/proceduralTextures';
import { kelvinToHex } from '../core/units';

export interface BuiltWallRef {
  wallId: string;
  normal: THREE.Vector3;
  fullGroup: THREE.Group;
  cutGroup: THREE.Group;
}

export interface BuiltRoomResult {
  root: THREE.Group;
  wallRefs: BuiltWallRef[];
  ceilingGroup: THREE.Group;
  interactiveMeshes: THREE.Object3D[];
}

function addWallBox(
  parent: THREE.Group,
  len: number,
  h: number,
  thick: number,
  localX: number,
  yBottom: number,
  localZ: number,
  mat: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(Math.max(0.005, len), Math.max(0.005, h), Math.max(0.005, thick)),
    mat,
  );
  mesh.position.set(localX + len / 2, yBottom + h / 2, localZ);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function buildOpeningHardware(
  parent: THREE.Group,
  op: Opening,
  wallThick: number,
  interactiveMeshes: THREE.Object3D[],
): void {
  const frameMat = createArchitecturalMaterial('wood-oak', op.frameColor);
  const darkMetal = createArchitecturalMaterial('metal-black', '#2a2d36');
  const frameDepth = wallThick + 0.03;
  const fThick = 0.04;

  // Side & top jambs (alizar)
  addWallBox(parent, fThick, op.height, frameDepth, op.offset, op.sillHeight, 0, frameMat);
  addWallBox(parent, fThick, op.height, frameDepth, op.offset + op.width - fThick, op.sillHeight, 0, frameMat);
  addWallBox(parent, op.width, fThick, frameDepth, op.offset, op.sillHeight + op.height - fThick, 0, frameMat);

  if (op.type === 'door') {
    // Articulated door leaf pivoting from hinge at localX = op.offset + fThick
    const leafW = Math.max(0.2, op.width - fThick * 2);
    const leafH = Math.max(0.5, op.height - fThick);
    const pivot = new THREE.Group();
    // Inward side is +Z in wall local space (since wall dir = +X, inward normal = +Z)
    pivot.position.set(op.offset + fThick, op.sillHeight, wallThick * 0.45);
    pivot.rotation.y = -op.openRatio * (Math.PI * 0.48);

    const doorMat = createArchitecturalMaterial('wood-oak', op.frameColor);
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(leafW, leafH, 0.038), doorMat);
    leaf.position.set(leafW / 2, leafH / 2, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    leaf.userData.interactive = { type: 'door', openingId: op.id, label: 'Abrir / Fechar porta' };
    interactiveMeshes.push(leaf);
    pivot.add(leaf);

    // Door handle on both sides
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.022, 0.1), darkMetal);
    handle.position.set(leafW - 0.1, 1.0, 0);
    pivot.add(handle);
    parent.add(pivot);
  } else if (op.type === 'window' || op.type === 'slidingDoor') {
    // Bottom sill
    addWallBox(parent, op.width + 0.06, 0.04, frameDepth + 0.04, op.offset - 0.03, op.sillHeight - 0.02, 0, frameMat);
    // Center mullion
    addWallBox(parent, 0.035, op.height - fThick, 0.045, op.offset + op.width / 2 - 0.017, op.sillHeight, 0, frameMat);

    // Physical reflective glass pane!
    const glassMat = createArchitecturalMaterial('glass-clear', '#d4ebf5', { roughness: 0.05 });
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.1, op.width - fThick * 2), Math.max(0.1, op.height - fThick * 2), 0.01),
      glassMat,
    );
    glass.position.set(op.offset + op.width / 2, op.sillHeight + op.height / 2, 0);
    glass.userData.interactive = { type: 'blinds', openingId: op.id, label: 'Abrir / Fechar persiana' };
    interactiveMeshes.push(glass);
    parent.add(glass);

    // Articulated horizontal Venetian blinds (casts real shadow stripes!)
    if (op.blindRatio > 0.02) {
      const blindH = (op.height - fThick) * op.blindRatio;
      const topY = op.sillHeight + op.height - fThick;
      const slatMat = createArchitecturalMaterial('mdf-matte', '#c9c5bc');
      const slatCount = Math.min(28, Math.max(3, Math.floor(blindH / 0.042)));
      for (let i = 0; i < slatCount; i++) {
        const sy = topY - (i + 0.5) * (blindH / slatCount);
        const slat = new THREE.Mesh(
          new THREE.BoxGeometry(op.width - fThick * 2, 0.006, 0.026),
          slatMat,
        );
        slat.position.set(op.offset + op.width / 2, sy, wallThick * 0.36);
        slat.rotation.x = 0.28;
        slat.castShadow = true;
        slat.receiveShadow = true;
        slat.userData.interactive = { type: 'blinds', openingId: op.id, label: 'Abrir / Fechar persiana' };
        interactiveMeshes.push(slat);
        parent.add(slat);
      }
    }
  }
}

function buildWallMeshGroup(
  wi: WallGeometryInfo,
  ceilingH: number,
  openings: Opening[],
  cutMode: boolean,
  interactiveMeshes: THREE.Object3D[],
): THREE.Group {
  const group = new THREE.Group();
  const h = cutMode ? 0.2 : ceilingH;
  const thick = wi.wall.thickness;

  // Position group at wall start, oriented so +X is along wall, +Z is inward normal!
  group.position.set(wi.start.x, 0, wi.start.z);
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(wi.dirX, 0, wi.dirZ),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(wi.normalX, 0, wi.normalZ),
  );
  group.quaternion.setFromRotationMatrix(basis);

  const wallMat = createArchitecturalMaterial(wi.wall.materialInnerId, wi.wall.colorInner, {
    repeatX: Math.max(1, wi.length / 2),
    repeatY: Math.max(1, h / 2),
  });

  const sortedOps = [...openings]
    .filter((o) => o.wallId === wi.wall.id)
    .sort((a, b) => a.offset - b.offset);

  // Wall thickness extends outward (-Z in local space), keeping exact inner face at localZ = 0!
  const wallCenterZ = -thick / 2;
  let cursor = 0;

  for (const op of sortedOps) {
    const start = Math.max(cursor, Math.min(wi.length, op.offset));
    const end = Math.max(start, Math.min(wi.length, op.offset + op.width));

    // Solid segment before opening
    if (start - cursor > 0.01) {
      addWallBox(group, start - cursor, h, thick, cursor, 0, wallCenterZ, wallMat);
    }

    // Sill below opening
    const sillH = Math.min(op.sillHeight, h);
    if (sillH > 0.01) {
      addWallBox(group, end - start, sillH, thick, start, 0, wallCenterZ, wallMat);
    }

    // Header above opening (only in full mode)
    const topStart = op.sillHeight + op.height;
    if (!cutMode && h - topStart > 0.01) {
      addWallBox(group, end - start, h - topStart, thick, start, topStart, wallCenterZ, wallMat);
    }

    // Opening frame, glass, door leaf & blinds (only in full mode)
    if (!cutMode) {
      buildOpeningHardware(group, op, thick, interactiveMeshes);
    }

    cursor = end;
  }

  // Remaining wall segment after last opening
  if (wi.length - cursor > 0.01) {
    addWallBox(group, wi.length - cursor, h, thick, cursor, 0, wallCenterZ, wallMat);
  }

  // Baseboards (rodapés) skipping floor-level doors
  if (wi.wall.baseboardEnabled) {
    const bbMat = createArchitecturalMaterial('mdf-matte', wi.wall.baseboardColor);
    const bbH = Math.min(wi.wall.baseboardHeight, h);
    const floorOps = sortedOps.filter((o) => o.sillHeight < 0.08);
    let bCur = 0;
    for (const op of floorOps) {
      if (op.offset - bCur > 0.02) {
        addWallBox(group, op.offset - bCur, bbH, 0.016, bCur, 0, 0.008, bbMat);
      }
      bCur = Math.max(bCur, op.offset + op.width);
    }
    if (wi.length - bCur > 0.02) {
      addWallBox(group, wi.length - bCur, bbH, 0.016, bCur, 0, 0.008, bbMat);
    }
  }

  return group;
}

function buildCeilingAndCove(
  project: ProjectV2,
  floorShape: THREE.Shape,
  ceilingCfg: CeilingConfig,
): THREE.Group {
  const group = new THREE.Group();
  const H = project.architecture.ceilingHeight;
  const bounds = getRoomBounds(project.architecture.vertices);
  const plasterMat = createArchitecturalMaterial('plaster-matte', ceilingCfg.color, {
    repeatX: 2,
    repeatY: 2,
  });

  // Main upper structural slab (faces downward into the room)
  const slabGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.08, bevelEnabled: false });
  slabGeo.rotateX(Math.PI / 2);
  const slab = new THREE.Mesh(slabGeo, plasterMat);
  slab.position.y = H + 0.08;
  slab.receiveShadow = true;
  slab.castShadow = true;
  group.add(slab);

  if (ceilingCfg.type === 'none') return group;

  const yDrop = H - ceilingCfg.drop;
  const cw = Math.min(ceilingCfg.coveWidth, Math.min(bounds.width, bounds.depth) * 0.34);

  if (ceilingCfg.type === 'flat') {
    const flatGeo = new THREE.ExtrudeGeometry(floorShape, { depth: ceilingCfg.drop, bevelEnabled: false });
    flatGeo.rotateX(Math.PI / 2);
    const flat = new THREE.Mesh(flatGeo, plasterMat);
    flat.position.y = H;
    flat.receiveShadow = true;
    group.add(flat);
  } else if (ceilingCfg.type === 'sanca' || ceilingCfg.type === 'invertedCove') {
    // Perimeter soffit bands along room bounding box / walls
    const strips: [number, number, number, number][] = [
      [bounds.minX, bounds.minZ, bounds.width, cw],
      [bounds.minX, bounds.maxZ - cw, bounds.width, cw],
      [bounds.minX, bounds.minZ + cw, cw, Math.max(0.1, bounds.depth - 2 * cw)],
      [bounds.maxX - cw, bounds.minZ + cw, cw, Math.max(0.1, bounds.depth - 2 * cw)],
    ];
    for (const [x, z, w, d] of strips) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), plasterMat);
      m.position.set(x + w / 2, yDrop + 0.03, z + d / 2);
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }

    // HDR Emissive cove LED strip!
    if (ceilingCfg.ledOn && ceilingCfg.ledPower > 0 && !project.lighting.blackout) {
      const ledMat = new THREE.MeshStandardMaterial({
        color: ceilingCfg.ledColor,
        emissive: ceilingCfg.ledColor,
        emissiveIntensity: 1.4 + (ceilingCfg.ledPower / 100) * 2.8,
        toneMapped: false,
      });
      const innerW = Math.max(0.2, bounds.width - 2 * cw);
      const innerD = Math.max(0.2, bounds.depth - 2 * cw);
      const yLed = yDrop + 0.072;
      const ledBars: [number, number, number, number][] = [
        [bounds.centerX, bounds.minZ + cw + 0.015, innerW, 0.02],
        [bounds.centerX, bounds.maxZ - cw - 0.015, innerW, 0.02],
        [bounds.minX + cw + 0.015, bounds.centerZ, 0.02, innerD],
        [bounds.maxX - cw - 0.015, bounds.centerZ, 0.02, innerD],
      ];
      for (const [cx, cz, lw, ld] of ledBars) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(lw, 0.014, ld), ledMat);
        bar.position.set(cx, yLed, cz);
        group.add(bar);
      }
    }
  } else if (ceilingCfg.type === 'island') {
    const iw = Math.max(0.4, bounds.width - 2 * cw);
    const id = Math.max(0.4, bounds.depth - 2 * cw);
    const island = new THREE.Mesh(new THREE.BoxGeometry(iw, 0.07, id), plasterMat);
    island.position.set(bounds.centerX, yDrop + 0.035, bounds.centerZ);
    island.castShadow = true;
    island.receiveShadow = true;
    group.add(island);
  }

  // Auto recessed ceiling spots geometry
  if (ceilingCfg.spotsCount > 0) {
    const n = ceilingCfg.spotsCount;
    const housingMat = new THREE.MeshStandardMaterial({ color: '#d8d6d0', roughness: 0.4, metalness: 0.3 });
    const bulbOn = ceilingCfg.spotsOn && ceilingCfg.spotPower > 0 && !project.lighting.blackout;
    const bulbMat = new THREE.MeshStandardMaterial({
      color: bulbOn ? ceilingCfg.spotColor : '#50525a',
      emissive: bulbOn ? ceilingCfg.spotColor : '#000000',
      emissiveIntensity: bulbOn ? 2.4 : 0,
      toneMapped: false,
    });
    const perim = 2 * (bounds.width + bounds.depth - 2 * cw);
    for (let i = 0; i < n; i++) {
      let sx = bounds.centerX;
      let sz = bounds.centerZ;
      if (ceilingCfg.type === 'sanca') {
        let t = ((i + 0.5) * perim) / n;
        const wSpan = bounds.width - cw;
        const dSpan = bounds.depth - cw;
        if (t < wSpan) {
          sx = bounds.minX + cw / 2 + t;
          sz = bounds.minZ + cw / 2;
        } else if ((t -= wSpan) < dSpan) {
          sx = bounds.maxX - cw / 2;
          sz = bounds.minZ + cw / 2 + t;
        } else if ((t -= dSpan) < wSpan) {
          sx = bounds.maxX - cw / 2 - t;
          sz = bounds.maxZ - cw / 2;
        } else {
          t -= wSpan;
          sx = bounds.minX + cw / 2;
          sz = bounds.maxZ - cw / 2 - t;
        }
      } else {
        const cols = Math.ceil(Math.sqrt(n));
        const rows = Math.ceil(n / cols);
        sx = bounds.minX + 0.45 + ((bounds.width - 0.9) * ((i % cols) + 0.5)) / cols;
        sz = bounds.minZ + 0.45 + ((bounds.depth - 0.9) * (Math.floor(i / cols) + 0.5)) / rows;
      }
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.014, 16), housingMat);
      trim.position.set(sx, yDrop - 0.004, sz);
      group.add(trim);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.008, 14), bulbMat);
      lens.position.set(sx, yDrop - 0.009, sz);
      group.add(lens);
    }
  }

  return group;
}

export function buildRoomArchitecture3D(project: ProjectV2): BuiltRoomResult {
  const root = new THREE.Group();
  const wallRefs: BuiltWallRef[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const arch = project.architecture;
  const bounds = getRoomBounds(arch.vertices);

  // 1) Polygonal floor shape (Three.js Shape uses X, Y -> rotated +90° around X maps shape.y to +Z!)
  const floorShape = new THREE.Shape();
  arch.vertices.forEach((v, idx) => {
    if (idx === 0) floorShape.moveTo(v.x, v.z);
    else floorShape.lineTo(v.x, v.z);
  });
  floorShape.closePath();

  const floorStyleMatMap: Record<string, string> = {
    wood: 'wood-oak',
    vinyl: 'wood-freijo',
    tile: 'porcelain-gloss',
    ceramic: 'porcelain-gloss',
    marble: 'marble-calacatta',
    concrete: 'concrete-burnished',
    plain: 'plaster-matte',
  };
  const floorMatId = floorStyleMatMap[arch.floor.style] ?? arch.floor.materialId;
  const tileRepeat = 1 / Math.max(0.25, arch.floor.tileSize * 2);
  const floorMat = createArchitecturalMaterial(floorMatId, arch.floor.color, {
    groutHex: arch.floor.groutColor,
    reflectivity: arch.floor.reflectivity,
    repeatX: tileRepeat,
    repeatY: tileRepeat,
  });

  // Floor geometry with real-world meter UVs (1 UV unit = 1 meter!)
  const floorGeo = new THREE.ShapeGeometry(floorShape);
  floorGeo.rotateX(Math.PI / 2);
  // Ensure UVs are in meters & support direction flip
  const uv = floorGeo.attributes.uv;
  const pos = floorGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const pz = pos.getZ(i);
    if (arch.floor.direction === 'z') uv.setXY(i, pz * tileRepeat, px * tileRepeat);
    else uv.setXY(i, px * tileRepeat, pz * tileRepeat);
  }
  uv.needsUpdate = true;

  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = 0.001;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  // Structural architectural plinth/slab underneath the room
  const plinthGeo = new THREE.ExtrudeGeometry(floorShape, { depth: 0.14, bevelEnabled: false });
  plinthGeo.rotateX(Math.PI / 2);
  const plinthMat = createArchitecturalMaterial('concrete-burnished', '#454852');
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = 0;
  plinth.receiveShadow = true;
  root.add(plinth);

  // 2) Polygonal walls (each has fullGroup & cutGroup for instant zero-rebuild auto-cut!)
  const wallInfos = getWallInfos(arch);
  for (const wi of wallInfos) {
    const fullGroup = buildWallMeshGroup(wi, arch.ceilingHeight, arch.openings, false, interactiveMeshes);
    const cutGroup = buildWallMeshGroup(wi, arch.ceilingHeight, arch.openings, true, []);
    cutGroup.visible = false;
    root.add(fullGroup, cutGroup);
    wallRefs.push({
      wallId: wi.wall.id,
      normal: new THREE.Vector3(wi.normalX, 0, wi.normalZ),
      fullGroup,
      cutGroup,
    });
  }

  // 3) Structural Columns / Pillars
  for (const col of arch.columns) {
    const colMat = createArchitecturalMaterial('plaster-matte', col.color);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(col.w, arch.ceilingHeight, col.d),
      colMat,
    );
    mesh.position.set(col.x, arch.ceilingHeight / 2, col.z);
    mesh.rotation.y = (-col.angle * Math.PI) / 180;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // 4) Ceiling & Cove
  const ceilingGroup = buildCeilingAndCove(project, floorShape, arch.ceiling);
  root.add(ceilingGroup);

  // 5) Individual Fixture Housings (visual geometry for ceiling/wall fixtures)
  const wallById = new Map(wallInfos.map((w) => [w.wall.id, w]));
  for (const f of project.lighting.fixtures) {
    const circuit = project.lighting.circuits.find((c) => c.id === f.circuit);
    const isOn = !project.lighting.blackout && f.on && (circuit?.on ?? true) && (circuit?.dimmer ?? 100) > 0;
    const lightHex = f.useCustomColor ? f.color : kelvinToHex(f.kelvin);
    const housingMat = new THREE.MeshStandardMaterial({
      color: f.housingColor,
      roughness: 0.35,
      metalness: 0.65,
    });
    const emitMat = new THREE.MeshStandardMaterial({
      color: isOn ? lightHex : '#484b54',
      emissive: isOn ? lightHex : '#000000',
      emissiveIntensity: isOn ? 2.6 : 0,
      toneMapped: false,
    });

    const fg = new THREE.Group();
    if (f.mount === 'wall' && f.wallId && wallById.has(f.wallId)) {
      const wi = wallById.get(f.wallId)!;
      const fx = wi.start.x + wi.dirX * f.wallOffset + wi.normalX * 0.045;
      const fz = wi.start.z + wi.dirZ * f.wallOffset + wi.normalZ * 0.045;
      fg.position.set(fx, f.height, fz);
      fg.rotation.y = Math.atan2(wi.normalX, wi.normalZ);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.17, 0.085), housingMat);
      body.castShadow = true;
      body.userData.interactive = { type: 'fixture', fixtureId: f.id, label: `Alternar ${f.name}` };
      interactiveMeshes.push(body);
      fg.add(body);
      if (f.type !== 'arandelaDown') {
        const up = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.008, 0.065), emitMat);
        up.position.y = 0.086;
        fg.add(up);
      }
      if (f.type !== 'arandelaUp') {
        const dn = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.008, 0.065), emitMat);
        dn.position.y = -0.086;
        fg.add(dn);
      }
      if (f.type === 'wallGlow') {
        const front = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.14, 0.01), emitMat);
        front.position.z = 0.045;
        fg.add(front);
      }
      root.add(fg);
    } else {
      const yCeil =
        arch.ceiling.type === 'flat' ||
        (arch.ceiling.type === 'sanca' &&
          (f.x < bounds.minX + arch.ceiling.coveWidth ||
            f.x > bounds.maxX - arch.ceiling.coveWidth ||
            f.z < bounds.minZ + arch.ceiling.coveWidth ||
            f.z > bounds.maxZ - arch.ceiling.coveWidth))
          ? arch.ceilingHeight - arch.ceiling.drop
          : arch.ceilingHeight;

      const r = f.type === 'plafon' ? 0.21 : f.type === 'pendente' ? 0.17 : 0.055;
      const bodyH = f.type === 'plafon' ? 0.05 : f.type === 'spot' ? 0.085 : 0.022;
      let yPos = yCeil - bodyH / 2;
      if (f.type === 'pendente') {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.42, 8), housingMat);
        cord.position.set(f.x, yCeil - 0.21, f.z);
        ceilingGroup.add(cord);
        yPos = yCeil - 0.44;
      }
      const can = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.92, bodyH, 22), housingMat);
      can.position.set(f.x, yPos, f.z);
      ceilingGroup.add(can);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.008, 20), emitMat);
      lens.position.set(f.x, yPos - bodyH / 2 - 0.003, f.z);
      ceilingGroup.add(lens);
    }
  }

  return { root, wallRefs, ceilingGroup, interactiveMeshes };
}
