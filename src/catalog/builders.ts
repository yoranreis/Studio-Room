import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomItem } from '../core/schema/project.v2';
import { resolveCatalogDef } from './registry';
import { createArchitecturalMaterial } from '../materials/proceduralTextures';
import { buildNeonSign3D } from './neonBuilder';

function createScreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 512, 256);
  grad.addColorStop(0, '#0f1b3d');
  grad.addColorStop(0.5, '#3d1c78');
  grad.addColorStop(1, '#123d5e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle aurora ribbons
  ctx.globalCompositeOperation = 'screen';
  const g2 = ctx.createRadialGradient(180, 120, 10, 180, 120, 210);
  g2.addColorStop(0, 'rgba(130, 210, 255, 0.7)');
  g2.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, 512, 256);

  const g3 = ctx.createRadialGradient(360, 150, 10, 360, 150, 190);
  g3.addColorStop(0, 'rgba(255, 110, 180, 0.65)');
  g3.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g3;
  ctx.fillRect(0, 0, 512, 256);

  // Minimalist taskbar
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(12,14,22,0.72)';
  ctx.fillRect(0, 236, 512, 20);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let cachedScreenTex: THREE.CanvasTexture | null = null;
function getScreenTex(): THREE.CanvasTexture {
  if (!cachedScreenTex) cachedScreenTex = createScreenTexture();
  return cachedScreenTex;
}

function createArtworkTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ece5d8';
  ctx.fillRect(0, 0, 256, 320);

  // Mid-century geometric art
  ctx.fillStyle = '#2d4644';
  ctx.beginPath();
  ctx.arc(145, 115, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#b66e54';
  ctx.beginPath();
  ctx.roundRect(42, 130, 88, 135, 44);
  ctx.fill();

  ctx.strokeStyle = '#1f2326';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(50, 255);
  ctx.bezierCurveTo(100, 175, 175, 225, 212, 145);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let cachedArtTex: THREE.CanvasTexture | null = null;
function getArtTex(): THREE.CanvasTexture {
  if (!cachedArtTex) cachedArtTex = createArtworkTexture();
  return cachedArtTex;
}

function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  radius = 0,
): THREE.Mesh {
  const geo =
    radius > 0.001
      ? new RoundedBoxGeometry(
          Math.max(0.005, w),
          Math.max(0.005, h),
          Math.max(0.005, d),
          3,
          Math.min(radius, w * 0.24, h * 0.24, d * 0.24),
        )
      : new THREE.BoxGeometry(Math.max(0.005, w), Math.max(0.005, h), Math.max(0.005, d));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(
  parent: THREE.Object3D,
  rTop: number,
  rBot: number,
  h: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  segs = 24,
): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(rTop, rBot, h, segs);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Builds a realistic, smooth-shaded, PBR procedural 3D model for any catalog item.
 * Origin is at bottom-center (x=0, y=0, z=0), facing +Z.
 */
export function buildProceduralFurniture(item: RoomItem, blackout = false): THREE.Group {
  const def = resolveCatalogDef(item.type);
  const m = def.model;
  const W = item.w;
  const D = item.d;
  const H = item.h;

  if (m === 'neon') {
    const n = item.neon ?? {
      text: 'STUDIO',
      font: 'arcade',
      effect: 'static',
      on: true,
      backingBoard: true,
      power: 90,
    };
    return buildNeonSign3D({
      text: n.text,
      font: n.font,
      color: item.color,
      w: W,
      h: H,
      d: D,
      on: n.on && !blackout,
      backingBoard: n.backingBoard,
      power: n.power,
      effect: n.effect,
    });
  }

  const group = new THREE.Group();
  const matId = item.materialId !== 'auto' ? item.materialId : def.defaultMaterial ?? 'wood-oak';
  const mainMat = createArchitecturalMaterial(matId, item.color, {
    roughness: item.roughness,
    metalness: item.metalness,
    repeatX: Math.max(1, W),
    repeatY: Math.max(1, D),
  });
  const darkMetal = createArchitecturalMaterial('metal-black', '#252830');
  const chromeMat = createArchitecturalMaterial('metal-brushed', '#c4cad2');
  const whiteLinen = createArchitecturalMaterial('fabric-linen', '#f3f0e8');
  const creamSheet = createArchitecturalMaterial('fabric-linen', '#e6e0d4');
  const accentDark = createArchitecturalMaterial('mdf-matte', '#2a2e36');

  if (m === 'bed' || m === 'floatingBed') {
    const legH = H * 0.1;
    const baseH = H * 0.22;
    const matH = H * 0.22;
    // Frame / plinth
    if (m === 'floatingBed') {
      addBox(group, W * 0.72, legH + 0.08, D * 0.74, 0, 0, 0.04, darkMetal, 0.01);
      addBox(group, W, baseH * 0.65, D * 0.96, 0, legH + 0.06, 0.02, mainMat, 0.02);
    } else {
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(group, 0.026, 0.02, legH, sx * (W * 0.44), 0, sz * (D * 0.44), darkMetal, 14);
        }
      }
      addBox(group, W, baseH, D * 0.95, 0, legH, 0.02, mainMat, 0.025);
    }
    // Headboard (upholstered panels)
    const hbH = H * 0.96;
    const hbMat = createArchitecturalMaterial('fabric-velvet', item.color);
    addBox(group, W, hbH, 0.085, 0, legH * 0.5, -D / 2 + 0.045, hbMat, 0.03);
    // Mattress
    const matY = legH + baseH * 0.85;
    addBox(group, W * 0.94, matH, D * 0.9, 0, matY, 0.03, whiteLinen, 0.045);
    // Duvet / blanket draped over lower 65%
    const duvetY = matY + matH * 0.88;
    const duvetMat = createArchitecturalMaterial('fabric-linen', item.color);
    addBox(group, W * 0.97, 0.075, D * 0.64, 0, duvetY, D * 0.16, duvetMat, 0.035);
    // Folded top sheet
    addBox(group, W * 0.98, 0.085, D * 0.11, 0, duvetY + 0.005, -D * 0.12, creamSheet, 0.03);
    // Pillows (2 for double, 1 for single)
    const numPillows = W > 1.15 ? 2 : 1;
    const pw = numPillows === 2 ? W * 0.41 : W * 0.72;
    for (let k = 0; k < numPillows; k++) {
      const px = numPillows === 2 ? (k === 0 ? -W * 0.23 : W * 0.23) : 0;
      addBox(group, pw, 0.12, D * 0.19, px, matY + matH - 0.01, -D * 0.31, whiteLinen, 0.055);
    }
    return group;
  }

  if (m === 'sofa' || m === 'armchair' || m === 'sectional') {
    const legH = 0.09;
    const seatH = H * 0.25;
    const armW = Math.min(0.16, W * 0.12);
    const seatD = m === 'sectional' ? D * 0.58 : D;
    const baseZ = m === 'sectional' ? -(D - seatD) / 2 : 0;

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCyl(group, 0.022, 0.016, legH, sx * (W * 0.44), 0, baseZ + sz * (seatD * 0.4), darkMetal, 12);
      }
    }
    // Base frame
    addBox(group, W * 0.98, H * 0.2, seatD * 0.92, 0, legH, baseZ, mainMat, 0.025);
    // Backrest
    addBox(group, W, H * 0.62, 0.17, 0, legH + H * 0.16, baseZ - seatD / 2 + 0.09, mainMat, 0.045);
    // Armrests
    for (const sx of [-1, 1]) {
      addBox(group, armW, H * 0.46, seatD * 0.92, sx * (W / 2 - armW / 2), legH + H * 0.15, baseZ + 0.02, mainMat, 0.04);
    }
    // Plush seat & back cushions
    const nCushions = m === 'armchair' ? 1 : W > 2.0 ? 3 : 2;
    const innerW = W - armW * 2 - 0.02;
    const cw = innerW / nCushions - 0.012;
    for (let k = 0; k < nCushions; k++) {
      const cx = -innerW / 2 + (k + 0.5) * (innerW / nCushions);
      addBox(group, cw, seatH, seatD * 0.78, cx, legH + H * 0.18, baseZ + 0.07, mainMat, 0.05);
      addBox(group, cw, H * 0.44, 0.17, cx, legH + H * 0.41, baseZ - seatD / 2 + 0.24, mainMat, 0.055);
    }
    if (m === 'sectional') {
      const chaiseW = W * 0.36;
      const chaiseD = D * 0.45;
      addBox(group, chaiseW, H * 0.2, chaiseD, -W / 2 + chaiseW / 2 + 0.02, legH, D / 2 - chaiseD / 2, mainMat, 0.03);
      addBox(group, chaiseW - 0.04, seatH, chaiseD - 0.02, -W / 2 + chaiseW / 2 + 0.02, legH + H * 0.18, D / 2 - chaiseD / 2, mainMat, 0.05);
    }
    return group;
  }

  if (m === 'desk' || m === 'standing' || m === 'table') {
    const topThick = Math.min(0.04, H * 0.07);
    // Top slab (stays consistent thickness even when scaled!)
    addBox(group, W, topThick, D, 0, H - topThick, 0, mainMat, 0.008);
    const legH = H - topThick;
    if (m === 'standing') {
      for (const sx of [-1, 1]) {
        const lx = sx * (W / 2 - 0.12);
        addBox(group, 0.07, 0.03, D * 0.86, lx, 0, 0, darkMetal, 0.006);
        addBox(group, 0.065, legH, 0.08, lx, 0.025, 0, darkMetal, 0.005);
      }
      addBox(group, W - 0.28, 0.045, 0.045, 0, legH - 0.05, 0, darkMetal);
    } else {
      const legW = 0.042;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(group, legW, legH, legW, sx * (W / 2 - 0.06), 0, sz * (D / 2 - 0.06), darkMetal, 0.004);
        }
        // Industrial side crossbar for desk
        if (m === 'desk') {
          addBox(group, 0.03, 0.035, D - 0.14, sx * (W / 2 - 0.06), 0.18, 0, darkMetal);
        }
      }
      if (m === 'desk') {
        addBox(group, W - 0.14, 0.045, 0.03, 0, legH - 0.06, -D / 2 + 0.08, darkMetal);
      }
    }
    return group;
  }

  if (m === 'deskL') {
    const topThick = 0.038;
    const legH = H - topThick;
    addBox(group, W, topThick, D * 0.52, 0, legH, -D * 0.24, mainMat, 0.008);
    addBox(group, W * 0.42, topThick, D * 0.48, -W * 0.29, legH, D * 0.26, mainMat, 0.008);
    const legPts: [number, number][] = [
      [-W / 2 + 0.05, -D / 2 + 0.05],
      [W / 2 - 0.05, -D / 2 + 0.05],
      [W / 2 - 0.05, -D * 0.02],
      [-W / 2 + 0.05, D / 2 - 0.05],
      [-W * 0.1, D / 2 - 0.05],
    ];
    for (const [lx, lz] of legPts) {
      addBox(group, 0.042, legH, 0.042, lx, 0, lz, darkMetal, 0.004);
    }
    return group;
  }

  if (m === 'chair') {
    // 5-star caster base + gas lift + ergonomic seat + headrest + armrests
    const starY = 0.065;
    addCyl(group, 0.026, 0.026, H * 0.31, 0, starY, 0, chromeMat, 16);
    for (let k = 0; k < 5; k++) {
      const a = (k * Math.PI * 2) / 5;
      const armLen = W * 0.42;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.03, 0.035), darkMetal);
      spoke.position.set(Math.cos(a) * armLen * 0.5, starY + 0.015, Math.sin(a) * armLen * 0.5);
      spoke.rotation.y = -a;
      spoke.castShadow = true;
      group.add(spoke);
      addCyl(group, 0.025, 0.025, 0.055, Math.cos(a) * armLen * 0.92, 0, Math.sin(a) * armLen * 0.92, darkMetal, 12);
    }
    const seatY = H * 0.36;
    addBox(group, W * 0.74, 0.085, D * 0.72, 0, seatY, 0.02, mainMat, 0.035);
    // Backrest + lumbar + headrest
    addBox(group, W * 0.64, H * 0.48, 0.09, 0, seatY + 0.06, -D * 0.3, mainMat, 0.04);
    addBox(group, W * 0.42, H * 0.12, 0.08, 0, seatY + H * 0.48, -D * 0.25, mainMat, 0.035);
    // Armrests
    for (const sx of [-1, 1]) {
      addBox(group, 0.04, 0.2, 0.05, sx * W * 0.41, seatY + 0.03, 0.02, darkMetal);
      addBox(group, 0.065, 0.035, D * 0.44, sx * W * 0.41, seatY + 0.23, 0.04, darkMetal, 0.012);
    }
    return group;
  }

  if (m === 'monitor' || m === 'ultrawide' || m === 'dual' || m === 'tvwall') {
    const count = m === 'dual' ? 2 : 1;
    const screenTex = getScreenTex();
    const screenMat = new THREE.MeshStandardMaterial({
      map: screenTex,
      emissiveMap: screenTex,
      emissive: blackout ? new THREE.Color('#000000') : new THREE.Color('#ffffff'),
      emissiveIntensity: blackout ? 0 : 1.15,
      roughness: 0.12,
      metalness: 0.05,
    });

    for (let k = 0; k < count; k++) {
      const panelW = count === 2 ? W * 0.485 : W;
      const cx = count === 2 ? (k === 0 ? -W * 0.252 : W * 0.252) : 0;
      const bodyY = m === 'tvwall' ? 0 : H * 0.26;
      const bodyH = m === 'tvwall' ? H : H * 0.74;

      if (m !== 'tvwall') {
        addBox(group, panelW * 0.42, 0.016, D * 0.82, cx, 0, 0, darkMetal, 0.005);
        addBox(group, 0.045, H * 0.45, 0.03, cx, 0.015, -D * 0.15, chromeMat, 0.005);
      }
      addBox(group, panelW, bodyH, 0.032, cx, bodyY, m === 'tvwall' ? 0 : -D * 0.05, darkMetal, 0.008);
      // Emissive display pane
      const disp = new THREE.Mesh(new THREE.PlaneGeometry(panelW - 0.024, bodyH - 0.024), screenMat);
      disp.position.set(cx, bodyY + bodyH / 2, (m === 'tvwall' ? 0 : -D * 0.05) + 0.017);
      group.add(disp);
    }
    return group;
  }

  if (m === 'pc') {
    // Metal chassis + tempered glass left side panel + 3 glowing RGB intake fans!
    addBox(group, W, H, D, 0, 0, 0, mainMat, 0.01);
    const glassMat = createArchitecturalMaterial('glass-clear', '#9ec5dd', { roughness: 0.08 });
    const glassPane = new THREE.Mesh(new THREE.BoxGeometry(0.008, H * 0.84, D * 0.84), glassMat);
    glassPane.position.set(-W / 2 - 0.002, H * 0.5, 0);
    group.add(glassPane);

    // Glowing RGB fans on front (+Z)
    const fanRingMat = new THREE.MeshStandardMaterial({
      color: blackout ? '#30343e' : '#7ef2ff',
      emissive: blackout ? '#000000' : '#4de0ff',
      emissiveIntensity: blackout ? 0 : 2.6,
      toneMapped: false,
    });
    for (const fy of [0.24, 0.5, 0.76]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(W * 0.34, 0.008, 10, 24), fanRingMat);
      ring.position.set(0, H * fy, D / 2 + 0.004);
      group.add(ring);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(W * 0.12, W * 0.12, 0.008, 14), darkMetal);
      hub.rotation.x = Math.PI / 2;
      hub.position.set(0, H * fy, D / 2 + 0.003);
      group.add(hub);
    }
    return group;
  }

  if (m === 'keyboard') {
    addBox(group, W, H * 0.55, D, 0, 0, 0, darkMetal, 0.005);
    const keyMat = new THREE.MeshStandardMaterial({ color: '#1f232c', roughness: 0.45 });
    const rgbStrip = new THREE.MeshStandardMaterial({
      color: '#a985ff',
      emissive: blackout ? '#000000' : '#8d65ff',
      emissiveIntensity: blackout ? 0 : 2.2,
      toneMapped: false,
    });
    addBox(group, W * 0.94, H * 0.38, D * 0.82, 0, H * 0.55, 0, keyMat, 0.003);
    addBox(group, W * 0.96, 0.005, D * 0.88, 0, H * 0.5, 0, rgbStrip);
    return group;
  }

  if (m === 'mouse') {
    addBox(group, W, H * 0.88, D, 0, 0, 0, mainMat, 0.018);
    const glowMat = new THREE.MeshStandardMaterial({
      color: '#6df5ff',
      emissive: blackout ? '#000000' : '#50e0ff',
      emissiveIntensity: blackout ? 0 : 2.4,
      toneMapped: false,
    });
    addBox(group, W * 0.16, 0.008, D * 0.2, 0, H * 0.82, -D * 0.22, glowMat, 0.003);
    return group;
  }

  if (m === 'wardrobe' || m === 'sliding' || m === 'cabinet') {
    addBox(group, W, H, D * 0.94, 0, 0, -D * 0.03, mainMat, 0.008);
    const doors = m === 'cabinet' ? 1 : Math.max(2, Math.round(W / 0.58));
    if (m === 'cabinet') {
      const drawers = H > 0.7 ? 4 : 2;
      for (let k = 0; k < drawers; k++) {
        const dy = 0.03 + (k * (H - 0.06)) / drawers;
        const dh = (H - 0.06) / drawers - 0.012;
        addBox(group, W * 0.94, dh, 0.024, 0, dy, D * 0.47, mainMat, 0.004);
        addBox(group, W * 0.22, 0.014, 0.02, 0, dy + dh * 0.55, D * 0.49, darkMetal, 0.003);
      }
    } else {
      for (let k = 0; k < doors; k++) {
        const dw = W / doors - 0.008;
        const dx = -W / 2 + (k + 0.5) * (W / doors);
        const zOff = m === 'sliding' ? D * 0.46 + (k % 2) * 0.024 : D * 0.47;
        addBox(group, dw, H - 0.04, 0.025, dx, 0.02, zOff, mainMat, 0.004);
        addBox(group, 0.016, 0.22, 0.02, dx + dw * 0.36, H * 0.42, zOff + 0.02, darkMetal, 0.003);
      }
    }
    return group;
  }

  if (m === 'tv') {
    // Slatted rack + wall/stand TV
    const legH = 0.14;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCyl(group, 0.018, 0.014, legH, sx * (W * 0.44), 0, sz * (D * 0.38), darkMetal, 12);
      }
    }
    addBox(group, W, H - legH, D * 0.92, 0, legH, 0, mainMat, 0.008);
    // Vertical wood slats on front
    const slats = Math.min(28, Math.max(8, Math.round(W / 0.055)));
    for (let k = 0; k < slats; k++) {
      const sx = -W / 2 + ((k + 0.5) * W) / slats;
      addBox(group, (W / slats) * 0.6, H - legH - 0.04, 0.022, sx, legH + 0.02, D * 0.46, mainMat, 0.003);
    }
    // TV on top
    const tvW = Math.min(W * 0.78, 1.3);
    const tvH = tvW * 0.58;
    addBox(group, tvW * 0.28, 0.025, 0.18, 0, H, 0, darkMetal, 0.004);
    addBox(group, tvW, tvH, 0.035, 0, H + 0.06, -0.02, darkMetal, 0.008);
    const scr = new THREE.Mesh(
      new THREE.PlaneGeometry(tvW - 0.03, tvH - 0.03),
      new THREE.MeshStandardMaterial({
        map: getScreenTex(),
        emissiveMap: getScreenTex(),
        emissive: blackout ? '#000000' : '#ffffff',
        emissiveIntensity: blackout ? 0 : 0.95,
        roughness: 0.1,
      }),
    );
    scr.position.set(0, H + 0.06 + tvH / 2, 0.0);
    group.add(scr);
    return group;
  }

  if (m === 'plant' || m === 'succulent') {
    const r = Math.min(W, D) * 0.34;
    const potH = m === 'succulent' ? H * 0.48 : H * 0.3;
    const potMat = createArchitecturalMaterial('concrete-burnished', m === 'succulent' ? item.color : '#c49d7e');
    const soilMat = createArchitecturalMaterial('concrete-burnished', '#3e2e22');
    const leafMat = new THREE.MeshStandardMaterial({
      color: m === 'succulent' ? '#58825a' : item.color,
      roughness: 0.48,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    addCyl(group, r * 1.12, r * 0.82, potH, 0, 0, 0, potMat, 24);
    addCyl(group, r * 1.04, r * 1.04, 0.015, 0, potH - 0.01, 0, soilMat, 20);
    if (m === 'plant') {
      const stemMat = createArchitecturalMaterial('wood-walnut', '#5a4634');
      addCyl(group, 0.012, 0.018, H * 0.56, 0, potH, 0, stemMat, 10);
      const leafGeo = new THREE.SphereGeometry(r * 0.72, 10, 8);
      leafGeo.scale(1.0, 0.16, 1.6);
      for (let k = 0; k < 18; k++) {
        const a = k * 2.39996; // golden angle phyllotaxis!
        const frac = k / 18;
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        const radDist = r * (0.5 + (1 - frac) * 0.75);
        leaf.position.set(Math.cos(a) * radDist, potH + H * (0.18 + frac * 0.48), Math.sin(a) * radDist);
        leaf.rotation.y = -a + Math.PI / 2;
        leaf.rotation.x = 0.25 + (1 - frac) * 0.35;
        leaf.castShadow = true;
        group.add(leaf);
      }
    } else {
      for (let k = 0; k < 10; k++) {
        const a = k * 2.4;
        const cone = new THREE.Mesh(new THREE.ConeGeometry(r * 0.36, H * 0.45, 7), leafMat);
        cone.position.set(Math.cos(a) * r * 0.45, potH + H * 0.22, Math.sin(a) * r * 0.45);
        cone.rotation.z = -Math.cos(a) * 0.4;
        cone.rotation.x = Math.sin(a) * 0.4;
        group.add(cone);
      }
    }
    return group;
  }

  if (m === 'picture' || m === 'mirror') {
    addBox(group, W, H, D * 0.65, 0, 0, -D * 0.15, mainMat, 0.005);
    const innerW = Math.max(0.05, W - 0.06);
    const innerH = Math.max(0.05, H - 0.06);
    if (m === 'mirror') {
      const mirrorMat = new THREE.MeshPhysicalMaterial({
        color: '#e8f1f5',
        metalness: 0.96,
        roughness: 0.03,
        clearcoat: 1.0,
        envMapIntensity: 1.6,
      });
      const glass = new THREE.Mesh(new THREE.BoxGeometry(innerW, innerH, 0.008), mirrorMat);
      glass.position.set(0, H / 2, D * 0.22);
      group.add(glass);
    } else {
      let artTex: THREE.Texture = getArtTex();
      if (item.customImageUrl) {
        artTex = new THREE.TextureLoader().load(item.customImageUrl);
        artTex.colorSpace = THREE.SRGBColorSpace;
      }
      const artMat = new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.45 });
      const canvasMesh = new THREE.Mesh(new THREE.PlaneGeometry(innerW, innerH), artMat);
      canvasMesh.position.set(0, H / 2, D * 0.22);
      group.add(canvasMesh);
    }
    return group;
  }

  if (m === 'panel') {
    addBox(group, W, H, D * 0.35, 0, 0, -D * 0.32, accentDark);
    const slats = Math.min(40, Math.max(4, Math.round(W / 0.055)));
    for (let k = 0; k < slats; k++) {
      const sx = -W / 2 + ((k + 0.5) * W) / slats;
      addBox(group, (W / slats) * 0.66, H, D * 0.68, sx, 0, D * 0.15, mainMat, 0.003);
    }
    return group;
  }

  if (m === 'rug' || m === 'roundrug' || m === 'mousepad') {
    if (m === 'roundrug') {
      addCyl(group, W / 2, W / 2, H, 0, 0, 0, mainMat, 40);
    } else {
      addBox(group, W, H, D, 0, 0, 0, mainMat, 0.004);
    }
    return group;
  }

  if (m === 'shelf') {
    const thick = 0.025;
    addBox(group, thick, H, D, -W / 2 + thick / 2, 0, 0, mainMat);
    addBox(group, thick, H, D, W / 2 - thick / 2, 0, 0, mainMat);
    const levels = Math.max(3, Math.round(H / 0.38));
    for (let k = 0; k <= levels; k++) {
      addBox(group, W, thick, D, 0, (k * (H - thick)) / levels, 0, mainMat);
    }
    // Decorative books
    const bookColors = ['#4d6970', '#a86958', '#68735b', '#d4c8b4', '#404554'];
    for (let k = 0; k < levels; k++) {
      const y = (k * (H - thick)) / levels + thick;
      for (let b = 0; b < 4; b++) {
        if ((b + k) % 3 === 1) continue;
        const bx = -W * 0.36 + b * 0.095;
        addBox(
          group,
          0.032,
          (H / levels) * 0.65,
          D * 0.65,
          bx,
          y,
          0,
          new THREE.MeshStandardMaterial({ color: bookColors[(b + k) % bookColors.length], roughness: 0.7 }),
        );
      }
    }
    return group;
  }

  if (m === 'lamp' || m === 'deskLamp') {
    const r = Math.min(W, D) * 0.46;
    addCyl(group, r * 0.65, r * 0.75, 0.03, 0, 0, 0, darkMetal, 20);
    addCyl(group, 0.014, 0.016, H * 0.76, 0, 0.03, 0, chromeMat, 12);
    const shadeMat = new THREE.MeshStandardMaterial({
      color: item.color,
      emissive: blackout ? '#000000' : '#ffcf92',
      emissiveIntensity: blackout ? 0 : 0.75,
      roughness: 0.85,
      side: THREE.DoubleSide,
    });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.65, r, H * 0.28, 24, 1, true), shadeMat);
    shade.position.set(0, H * 0.82, 0);
    group.add(shade);
    return group;
  }

  if (m === 'hex') {
    const hexMat = new THREE.MeshStandardMaterial({
      color: item.color,
      emissive: blackout ? '#000000' : item.color,
      emissiveIntensity: blackout ? 0 : 2.1,
      toneMapped: false,
    });
    const rad = Math.min(W, H) * 0.24;
    const pts: [number, number][] = [
      [-rad * 1.1, rad * 0.9],
      [0, rad * 2.1],
      [rad * 1.1, rad * 0.9],
    ];
    for (const [hx, hy] of pts) {
      const hex = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, D, 6), hexMat);
      hex.rotation.x = Math.PI / 2;
      hex.position.set(hx, hy, 0);
      group.add(hex);
    }
    return group;
  }

  if (m === 'roundtable' || m === 'roundpuff') {
    if (m === 'roundpuff') {
      addCyl(group, W * 0.45, W * 0.43, 0.06, 0, 0, 0, darkMetal, 28);
      addCyl(group, W * 0.5, W * 0.48, H - 0.06, 0, 0.06, 0, mainMat, 32);
    } else {
      addCyl(group, W * 0.3, W * 0.34, 0.04, 0, 0, 0, darkMetal, 24);
      addCyl(group, 0.04, 0.05, H - 0.08, 0, 0.04, 0, darkMetal, 18);
      addCyl(group, W * 0.5, W * 0.5, 0.04, 0, H - 0.04, 0, mainMat, 36);
    }
    return group;
  }

  if (m === 'books') {
    const cols = [item.color, '#475a6b', '#a89268'];
    for (let k = 0; k < 3; k++) {
      const bh = H / 3;
      addBox(
        group,
        W * (1 - k * 0.05),
        bh * 0.85,
        D * (1 - k * 0.04),
        0,
        k * bh,
        0,
        new THREE.MeshStandardMaterial({ color: cols[k], roughness: 0.72 }),
        0.004,
      );
    }
    return group;
  }

  if (m === 'curtain') {
    addCyl(group, 0.014, 0.014, W, 0, H - 0.03, 0, darkMetal, 12).rotation.z = Math.PI / 2;
    const pleats = 16;
    const pleatMat = new THREE.MeshPhysicalMaterial({
      color: item.color,
      roughness: 0.9,
      sheen: 0.6,
      transparent: true,
      opacity: 0.88,
    });
    for (let k = 0; k < pleats; k++) {
      const px = -W / 2 + ((k + 0.5) * W) / pleats;
      addBox(group, (W / pleats) * 0.78, H - 0.06, D * 0.42, px, 0, (k % 2 ? 1 : -1) * D * 0.16, pleatMat, 0.01);
    }
    return group;
  }

  if (m === 'ac') {
    addBox(group, W, H, D, 0, 0, 0, mainMat, 0.025);
    addBox(group, W * 0.9, H * 0.16, 0.015, 0, H * 0.12, D / 2, darkMetal, 0.003);
    return group;
  }

  // Fallback beveled block
  addBox(group, W, H, D, 0, 0, 0, mainMat, 0.012);
  return group;
}
