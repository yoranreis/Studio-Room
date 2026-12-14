export type UnitDisplay = 'm' | 'cm' | 'mm';

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function angleNorm(deg: number): number {
  return (((Math.round(deg * 100) % 36000) + 36000) % 36000) / 100;
}

export function formatLength(meters: number, unit: UnitDisplay = 'm'): string {
  if (unit === 'cm') {
    return `${Number((meters * 100).toFixed(1)).toLocaleString('pt-BR')} cm`;
  }
  if (unit === 'mm') {
    return `${Math.round(meters * 1000).toLocaleString('pt-BR')} mm`;
  }
  return `${Number(meters.toFixed(2)).toLocaleString('pt-BR')} m`;
}

export function formatArea(sqMeters: number): string {
  return `${Number(sqMeters.toFixed(2)).toLocaleString('pt-BR')} m²`;
}

export function metersToDisplay(meters: number, unit: UnitDisplay): number {
  if (unit === 'cm') return Math.round(meters * 1000) / 10;
  if (unit === 'mm') return Math.round(meters * 1000);
  return round2(meters);
}

export function displayToMeters(value: number, unit: UnitDisplay): number {
  if (!Number.isFinite(value)) return 0;
  if (unit === 'cm') return value / 100;
  if (unit === 'mm') return value / 1000;
  return value;
}

export function stepForUnit(unit: UnitDisplay): number {
  if (unit === 'cm') return 1;
  if (unit === 'mm') return 10;
  return 0.05;
}

export function kelvinToHex(kelvin: number): string {
  const temp = clamp(kelvin, 1800, 10000) / 100;
  let r: number, g: number, b: number;
  if (temp <= 66) {
    r = 255;
    g = clamp(99.4708025861 * Math.log(temp) - 161.1195681661, 0, 255);
    b = temp <= 19 ? 0 : clamp(138.5177312231 * Math.log(temp - 10) - 305.0447927307, 0, 255);
  } else {
    r = clamp(329.698727446 * Math.pow(temp - 60, -0.1332047592), 0, 255);
    g = clamp(288.1221695283 * Math.pow(temp - 60, -0.0755148492), 0, 255);
    b = 255;
  }
  const toHex = (v: number) => Math.round(v).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
