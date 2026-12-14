import * as THREE from 'three';

const ALPHABET: Record<string, string> = {
  A: '090320406369 0565',
  B: '09005061635404 5465685909',
  C: '6050100108195968',
  D: '09004062674909',
  E: '60000969 0454',
  F: '090060 0454',
  G: '60501001081959686535',
  H: '0009 6069 0464',
  I: '0060 3039 0969',
  J: '00606859190807',
  K: '0009 6006 2469',
  L: '000969',
  M: '0900346069',
  N: '09006960',
  O: '105061685919080110',
  P: '09005061645505',
  Q: '105061675919080110 3669',
  R: '09005061635404 3469',
  S: '615010010314546568591908',
  T: '0060 3039',
  U: '000819596860',
  V: '003960',
  W: '0009356960',
  X: '0069 6009',
  Y: '003460 3439',
  Z: '00600969',
  '0': '105061685919080110 1762',
  '1': '123039 1959',
  '2': '0110506163080969',
  '3': '005061635434 5465685909',
  '4': '400666 5059',
  '5': '600004546568591908',
  '6': '5010010819596865541405',
  '7': '006019',
  '8': '105061635414030110 1405081959686554',
  '9': '5909 59686150100104155564',
  '-': '1464',
  _: '0969',
  '.': '3839',
  ':': '3233 3637',
  '!': '3036 3839',
  '?': '0110506163543536 3839',
  '+': '0565 3238',
  '/': '0960',
  '#': '0262 0767 3019 6049',
  '@': '685919080110506165452523435565',
  '&': '6934011050515307081965',
  ' ': '',
};

const DIACRITICS: Record<string, [number, number][]> = {
  '\u0301': [[2, -2], [4, -4]],
  '\u0300': [[2, -4], [4, -2]],
  '\u0302': [[1, -2], [3, -4], [5, -2]],
  '\u0303': [[0, -2], [2, -3], [4, -2], [6, -3]],
  '\u0327': [[3, 9], [4, 10], [2, 11]],
};

export interface NeonBuildOptions {
  text: string;
  font: 'arcade' | 'slant' | 'thin';
  color: string;
  w: number;
  h: number;
  d: number;
  on: boolean;
  backingBoard: boolean;
  power: number;
  effect: 'static' | 'pulse' | 'rainbow';
}

export function buildNeonSign3D(opts: NeonBuildOptions): THREE.Group {
  const group = new THREE.Group();
  const clean = (opts.text || 'STUDIO').trim().toUpperCase().slice(0, 24) || 'STUDIO';

  const strokes: [number, number][][] = [];
  let cursorX = 0;
  let extraTop = 0;

  for (const ch of clean) {
    const [base, accent] = ch.normalize('NFD');
    const data = ALPHABET[base];
    if (data == null) continue;
    if (accent && DIACRITICS[accent]) {
      strokes.push(DIACRITICS[accent].map(([u, v]) => [cursorX + u, v]));
      extraTop = 4;
    }
    for (const seg of data.split(' ')) {
      if (!seg) continue;
      const pts: [number, number][] = [];
      for (let i = 0; i < seg.length; i += 2) {
        pts.push([cursorX + Number(seg[i]), Number(seg[i + 1])]);
      }
      if (pts.length >= 2) strokes.push(pts);
    }
    cursorX += base === ' ' ? 5 : 8.7;
  }

  const slope = opts.font === 'slant' ? 0.22 : 0;
  const totalW = Math.max(8, cursorX - 0.5 + 9 * slope);
  const totalH = 11.4 + extraTop;
  const sx = (opts.w * 0.92) / totalW;
  const sy = (opts.h * 0.84) / totalH;
  const scale = Math.min(sx, sy);
  const tubeRadius = Math.max(0.0045, (opts.font === 'thin' ? 0.34 : 0.55) * scale);

  // Transparent acrylic backing plate + brushed metal standoffs!
  if (opts.backingBoard) {
    const boardGeo = new THREE.BoxGeometry(opts.w, opts.h, Math.max(0.006, opts.d * 0.22));
    const boardMat = new THREE.MeshPhysicalMaterial({
      color: '#1b1d26',
      roughness: 0.12,
      metalness: 0.05,
      transmission: 0.55,
      thickness: 0.01,
      transparent: true,
      opacity: 0.82,
    });
    const board = new THREE.Mesh(boardGeo, boardMat);
    board.position.set(0, opts.h / 2, -opts.d * 0.25);
    group.add(board);

    const standoffGeo = new THREE.CylinderGeometry(0.008, 0.008, opts.d * 0.45, 12);
    standoffGeo.rotateX(Math.PI / 2);
    const standoffMat = new THREE.MeshStandardMaterial({
      color: '#c2c8d0',
      roughness: 0.25,
      metalness: 0.9,
    });
    for (const sxSign of [-1, 1]) {
      for (const sySign of [-1, 1]) {
        const pin = new THREE.Mesh(standoffGeo, standoffMat);
        pin.position.set(
          sxSign * (opts.w * 0.44),
          opts.h / 2 + sySign * (opts.h * 0.36),
          -opts.d * 0.3,
        );
        group.add(pin);
      }
    }
  }

  // HDR emissive neon tube material (triggers real UnrealBloom glow!)
  const baseCol = new THREE.Color(opts.color);
  const coreCol = baseCol.clone().lerp(new THREE.Color('#ffffff'), 0.42);
  const emissiveStrength = opts.on ? 1.8 + (opts.power / 100) * 3.4 : 0;

  const tubeMat = new THREE.MeshStandardMaterial({
    color: opts.on ? coreCol : '#555864',
    emissive: opts.on ? baseCol : new THREE.Color('#000000'),
    emissiveIntensity: emissiveStrength,
    roughness: 0.18,
    metalness: 0.0,
    toneMapped: false,
  });
  tubeMat.userData.neonAnimated = opts.on ? opts.effect : 'none';
  tubeMat.userData.baseColor = baseCol.clone();
  tubeMat.userData.baseIntensity = emissiveStrength;

  const actualW = totalW * scale;
  const actualH = totalH * scale;
  const offsetX = -actualW / 2;
  const offsetY = (opts.h - actualH) / 2;
  const zFront = opts.d * 0.15;

  const capGeo = new THREE.SphereGeometry(tubeRadius, 8, 8);

  for (const stroke of strokes) {
    const vecs = stroke.map(([u, v]) => {
      const x = offsetX + (u + (9 - v) * slope) * scale;
      const y = offsetY + (totalH - (v + extraTop + 0.8)) * scale;
      return new THREE.Vector3(x, y, zFront);
    });
    if (vecs.length < 2) continue;

    // Build smooth tubular segments + rounded joint caps
    for (let i = 1; i < vecs.length; i++) {
      const a = vecs[i - 1];
      const b = vecs[i];
      if (a.distanceTo(b) < 0.001) continue;
      const lineCurve = new THREE.LineCurve3(a, b);
      const tubeGeo = new THREE.TubeGeometry(lineCurve, 2, tubeRadius, 8, false);
      const mesh = new THREE.Mesh(tubeGeo, tubeMat);
      group.add(mesh);
    }
    for (const v of vecs) {
      const cap = new THREE.Mesh(capGeo, tubeMat);
      cap.position.copy(v);
      group.add(cap);
    }
  }

  return group;
}
