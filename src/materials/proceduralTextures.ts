import * as THREE from 'three';
import { MATERIAL_BY_ID, MaterialPreset } from './library';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const cache = new Map<string, ProceduralTextureSet>();

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16) || 180,
    parseInt(h.slice(2, 4), 16) || 180,
    parseInt(h.slice(4, 6), 16) || 180,
  ];
}

function buildNormalFromHeight(height: Float32Array, size: number, strength = 2.0): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = invLen;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function getProceduralTextureSet(
  kind: MaterialPreset['kind'],
  baseHex: string,
  opts?: { groutHex?: string; repeatX?: number; repeatY?: number },
): ProceduralTextureSet {
  const key = `${kind}|${baseHex.toLowerCase()}|${opts?.groutHex ?? ''}`;
  const existing = cache.get(key);
  if (existing) return existing;

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const height = new Float32Array(size * size);
  const [br, bg, bb] = hexToRgb(baseHex);
  const [gr, gg, gb] = hexToRgb(opts?.groutHex ?? '#8e887f');

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const pIdx = y * size + x;
      const idx = pIdx * 4;

      let r = br;
      let g = bg;
      let b = bb;
      let hVal = 0.5;
      let rough = 0.55;

      if (kind === 'wood') {
        const planks = 4;
        const plankRow = Math.floor(v * planks);
        const localV = (v * planks) % 1;
        const offsetU = (u + plankRow * 0.37) % 1;
        const seam = localV < 0.025 || localV > 0.975 || offsetU < 0.008 || offsetU > 0.992;
        const warp = fbm(offsetU * 3.5 + plankRow * 2.1, v * 10, 3);
        const grain = Math.sin((localV * 18 + warp * 4.5) * Math.PI) * 0.5 + 0.5;
        const fine = valueNoise(offsetU * 14, v * 120);
        const plankTone = 0.9 + hash2(plankRow, 1.7) * 0.2;
        const mul = seam ? 0.58 : plankTone * (0.86 + grain * 0.14 + (fine - 0.5) * 0.08);
        r = Math.min(255, br * mul);
        g = Math.min(255, bg * mul);
        b = Math.min(255, bb * mul);
        hVal = seam ? 0.12 : 0.52 + grain * 0.18 + fine * 0.08;
        rough = seam ? 0.92 : 0.36 + (1 - grain) * 0.24;
      } else if (kind === 'tile') {
        const tiles = 2;
        const lu = (u * tiles) % 1;
        const lv = (v * tiles) % 1;
        const grout = lu < 0.018 || lu > 0.982 || lv < 0.018 || lv > 0.982;
        const n = fbm(u * 6, v * 6, 3);
        if (grout) {
          r = gr;
          g = gg;
          b = gb;
          hVal = 0.15;
          rough = 0.94;
        } else {
          const m = 0.95 + (n - 0.5) * 0.1;
          r = Math.min(255, br * m);
          g = Math.min(255, bg * m);
          b = Math.min(255, bb * m);
          hVal = 0.62 + n * 0.05;
          rough = 0.15 + n * 0.12;
        }
      } else if (kind === 'marble') {
        const lu = (u * 2) % 1;
        const lv = (v * 2) % 1;
        const grout = lu < 0.012 || lu > 0.988 || lv < 0.012 || lv > 0.988;
        const n = fbm(u * 4.5, v * 4.5, 4);
        const vein = Math.abs(Math.sin((u * 3 + v * 2 + n * 3.8) * Math.PI));
        const veinDark = Math.pow(1 - vein, 7);
        if (grout) {
          r = gr;
          g = gg;
          b = gb;
          hVal = 0.18;
          rough = 0.9;
        } else {
          const m = 1.0 - veinDark * 0.32 + (n - 0.5) * 0.06;
          r = Math.max(0, Math.min(255, br * m));
          g = Math.max(0, Math.min(255, bg * m));
          b = Math.max(0, Math.min(255, bb * m));
          hVal = 0.65 - veinDark * 0.08;
          rough = 0.11 + veinDark * 0.14;
        }
      } else if (kind === 'concrete') {
        const n1 = fbm(u * 7, v * 7, 4);
        const n2 = valueNoise(u * 48, v * 48);
        const m = 0.85 + n1 * 0.24 + (n2 - 0.5) * 0.1;
        r = Math.min(255, br * m);
        g = Math.min(255, bg * m);
        b = Math.min(255, bb * m);
        hVal = 0.45 + n1 * 0.25 + n2 * 0.1;
        rough = 0.48 + (1 - n1) * 0.35;
      } else if (kind === 'fabric') {
        const weave = (Math.sin(x * 1.1) * Math.sin(y * 1.1)) * 0.5 + 0.5;
        const n = fbm(u * 14, v * 14, 3);
        const m = 0.88 + weave * 0.14 + (n - 0.5) * 0.12;
        r = Math.min(255, br * m);
        g = Math.min(255, bg * m);
        b = Math.min(255, bb * m);
        hVal = 0.4 + weave * 0.35 + n * 0.12;
        rough = 0.84 + weave * 0.12;
      } else if (kind === 'metal') {
        const brush = valueNoise(u * 6, v * 120);
        const m = 0.92 + brush * 0.14;
        r = Math.min(255, br * m);
        g = Math.min(255, bg * m);
        b = Math.min(255, bb * m);
        hVal = 0.5 + brush * 0.08;
        rough = 0.22 + brush * 0.18;
      } else {
        const n = fbm(u * 18, v * 18, 3);
        const m = 0.96 + (n - 0.5) * 0.07;
        r = Math.min(255, br * m);
        g = Math.min(255, bg * m);
        b = Math.min(255, bb * m);
        hVal = 0.5 + n * 0.08;
        rough = 0.86 + (n - 0.5) * 0.1;
      }

      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      const rv = Math.round(Math.max(0, Math.min(1, rough)) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
      height[pIdx] = hVal;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const normalCanvas = buildNormalFromHeight(height, size, kind === 'plaster' ? 0.6 : 2.2);

  const setupTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };

  const set: ProceduralTextureSet = {
    map: setupTex(albedoCanvas, true),
    normalMap: setupTex(normalCanvas, false),
    roughnessMap: setupTex(roughCanvas, false),
  };
  cache.set(key, set);
  return set;
}

export function createArchitecturalMaterial(
  materialId: string,
  colorHex: string,
  overrides?: {
    roughness?: number | null;
    metalness?: number | null;
    repeatX?: number;
    repeatY?: number;
    groutHex?: string;
    reflectivity?: number;
  },
): THREE.MeshPhysicalMaterial {
  const preset = MATERIAL_BY_ID[materialId] ?? MATERIAL_BY_ID['mdf-matte'];

  if (preset.kind === 'glass') {
    return new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: overrides?.roughness ?? preset.roughness,
      metalness: 0,
      transmission: preset.transmission ?? 0.88,
      ior: preset.ior ?? 1.52,
      thickness: 0.02,
      transparent: true,
      opacity: 0.95,
    });
  }

  const texSet = getProceduralTextureSet(preset.kind, colorHex, {
    groutHex: overrides?.groutHex,
  });

  const repX = overrides?.repeatX ?? 1;
  const repY = overrides?.repeatY ?? 1;
  const cloneTex = (t: THREE.CanvasTexture, isColor: boolean) => {
    if (repX === 1 && repY === 1) return t;
    const c = t.clone();
    c.repeat.set(repX, repY);
    c.needsUpdate = true;
    if (isColor) c.colorSpace = THREE.SRGBColorSpace;
    return c;
  };

  const baseRough = overrides?.roughness ?? preset.roughness;
  const adjustedRough =
    overrides?.reflectivity != null
      ? Math.max(0.06, baseRough * (1 - overrides.reflectivity * 0.65))
      : baseRough;

  return new THREE.MeshPhysicalMaterial({
    map: cloneTex(texSet.map, true),
    normalMap: cloneTex(texSet.normalMap, false),
    normalScale: new THREE.Vector2(
      preset.kind === 'plaster' ? 0.15 : 0.45,
      preset.kind === 'plaster' ? 0.15 : 0.45,
    ),
    roughnessMap: cloneTex(texSet.roughnessMap, false),
    roughness: adjustedRough,
    metalness: overrides?.metalness ?? preset.metalness,
    clearcoat:
      overrides?.reflectivity != null
        ? Math.max(preset.clearcoat ?? 0, overrides.reflectivity)
        : preset.clearcoat ?? 0,
    clearcoatRoughness: preset.clearcoatRoughness ?? 0.2,
    sheen: preset.sheen ?? 0,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color(colorHex).offsetHSL(0, -0.05, 0.15),
  });
}
