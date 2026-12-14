import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { jsPDF } from 'jspdf';
import { zipSync, strToU8 } from 'fflate';
import { ProjectV2 } from '../core/schema/project.v2';
import { getRoomBounds, getWallInfos } from '../core/geometry2d';
import { calculateProjectBOM } from './bomCalculator';
import { formatArea, formatLength } from '../core/units';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function safeFileSlug(name: string): string {
  return (name || 'studio-room')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .toLowerCase();
}

export function exportProjectJSON(project: ProjectV2): void {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${safeFileSlug(project.name)}.json`);
}

export function exportStudioRoomZip(project: ProjectV2): void {
  const bom = calculateProjectBOM(project);
  const files: Record<string, Uint8Array> = {
    'project.v2.json': strToU8(JSON.stringify(project, null, 2)),
    'quantitativo-bom.json': strToU8(JSON.stringify(bom, null, 2)),
  };
  const zipped = zipSync(files, { level: 6 });
  downloadBlob(
    new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' }),
    `${safeFileSlug(project.name)}.studioroom.zip`,
  );
}

export async function exportSceneGLB(sceneRoot: THREE.Object3D, projectName: string): Promise<void> {
  const exporter = new GLTFExporter();
  const buffer = await exporter.parseAsync(sceneRoot, { binary: true });
  const blob = new Blob([buffer as ArrayBuffer], { type: 'model/gltf-binary' });
  downloadBlob(blob, `${safeFileSlug(projectName)}.glb`);
}

/**
 * Generates an A4 Landscape architectural technical blueprint PDF with:
 * - Scaled vector 2D floorplan + dimensions + openings + lighting symbols
 * - Full Bill of Materials (paint m²/liters, floor +10%, baseboard, LED meters/W, fixtures)
 */
export function exportTechnicalBlueprintPDF(project: ProjectV2): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const bom = calculateProjectBOM(project);
  const bounds = getRoomBounds(project.architecture.vertices);
  const walls = getWallInfos(project.architecture);

  // Header bar
  doc.setFillColor(20, 21, 27);
  doc.rect(0, 0, 297, 20, 'F');
  doc.setTextColor(242, 242, 247);
  doc.setFontSize(13);
  doc.text(`STUDIO ROOM 2.0  |  PRANCHA TÉCNICA — ${project.name.toUpperCase()}`, 12, 12.5);
  doc.setFontSize(8.5);
  doc.setTextColor(180, 175, 215);
  doc.text(
    `Área: ${formatArea(bom.floorAreaM2)} · Pé-direito: ${formatLength(project.architecture.ceilingHeight)} · ${new Date().toLocaleDateString('pt-BR')}`,
    285,
    12.5,
    { align: 'right' },
  );

  // Left box: Scaled vector 2D Floorplan
  const planX = 12;
  const planY = 26;
  const planW = 166;
  const planH = 166;
  doc.setDrawColor(200, 204, 212);
  doc.setFillColor(250, 250, 252);
  doc.rect(planX, planY, planW, planH, 'FD');

  const pad = 18;
  const scale = Math.min((planW - pad * 2) / Math.max(1, bounds.width), (planH - pad * 2) / Math.max(1, bounds.depth));
  const ox = planX + planW / 2 - bounds.centerX * scale;
  const oy = planY + planH / 2 - bounds.centerZ * scale;
  const tx = (x: number) => ox + x * scale;
  const ty = (z: number) => oy + z * scale;

  // Draw furniture footprints
  for (const item of project.items) {
    doc.setFillColor(225, 228, 236);
    doc.setDrawColor(110, 118, 134);
    doc.setLineWidth(0.3);
    const rx = tx(item.x - item.w / 2);
    const ry = ty(item.z - item.d / 2);
    doc.rect(rx, ry, item.w * scale, item.d * scale, 'FD');
    doc.setFontSize(5.5);
    doc.setTextColor(45, 50, 62);
    doc.text((item.name || item.type).slice(0, 16), tx(item.x), ty(item.z) + 1.5, { align: 'center' });
  }

  // Draw walls + length dimensions
  doc.setDrawColor(32, 36, 46);
  doc.setLineWidth(1.2);
  for (const w of walls) {
    doc.line(tx(w.start.x), ty(w.start.z), tx(w.end.x), ty(w.end.z));
    const mx = tx((w.start.x + w.end.x) / 2) - w.normalX * 6;
    const my = ty((w.start.z + w.end.z) / 2) - w.normalZ * 6;
    doc.setFontSize(7.5);
    doc.setTextColor(65, 70, 82);
    doc.text(`${w.length.toFixed(2)} m`, mx, my, { align: 'center' });
  }

  // Draw lighting points (red/amber markers)
  for (const fix of project.lighting.fixtures) {
    doc.setFillColor(169, 132, 255);
    doc.setDrawColor(80, 50, 150);
    doc.setLineWidth(0.35);
    doc.circle(tx(fix.x), ty(fix.z), 2.1, 'FD');
  }

  // Right column: BOM & Electrical summary
  const colX = 186;
  let y = 30;
  doc.setTextColor(28, 30, 38);
  doc.setFontSize(10.5);
  doc.text('QUANTITATIVO AUTOMÁTICO (BOM)', colX, y);
  y += 6;
  doc.setDrawColor(169, 132, 255);
  doc.setLineWidth(0.6);
  doc.line(colX, y - 2, 285, y - 2);

  const row = (k: string, v: string) => {
    doc.setFontSize(8.5);
    doc.setTextColor(90, 95, 110);
    doc.text(k, colX, y);
    doc.setTextColor(20, 22, 30);
    doc.text(v, 285, y, { align: 'right' });
    y += 5.8;
  };

  row('Área de Piso (líquida)', formatArea(bom.floorAreaM2));
  row('Piso + 10% margem de perda', formatArea(bom.floorWithWasteM2));
  row('Rodapé linear estimado', formatLength(bom.baseboardMeters));
  row('Pintura paredes (descontando vãos)', formatArea(bom.wallPaintAreaM2));
  row('Tinta estimada (2 demãos)', `${bom.paintLiters2Coats.toFixed(1)} L`);
  row('Forro de gesso', formatArea(bom.ceilingAreaM2));
  row('Fitas LED totais (sanca + livres)', `${bom.ledTotalMeters.toFixed(2)} m (~${bom.estimatedLedWatts} W)`);
  row('Total de pontos de iluminação', `${bom.totalFixtures} un.`);

  y += 5;
  doc.setFontSize(10);
  doc.setTextColor(28, 30, 38);
  doc.text('LUMINÁRIAS & CIRCUITOS', colX, y);
  y += 5.5;
  for (const f of bom.fixturesByType) {
    row(`${f.name} (${f.count}x)`, `${f.totalLumens} lm`);
  }

  y += 4;
  doc.setFontSize(10);
  doc.setTextColor(28, 30, 38);
  doc.text(`MOBILIÁRIO (${project.items.length} peças)`, colX, y);
  y += 5.5;
  for (const item of bom.furnitureList.slice(0, 12)) {
    row(`${item.count}x ${item.name.slice(0, 26)}`, item.dimensions);
  }

  doc.setFontSize(7.5);
  doc.setTextColor(125, 130, 145);
  doc.text(
    'Gerado pelo Studio Room 2.0 — Simulação arquitetônica e quantitativo preliminar. Conferir medidas em obra.',
    12,
    201,
  );

  doc.save(`${safeFileSlug(project.name)}-prancha-tecnica.pdf`);
}
