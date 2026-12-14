import { describe, expect, it } from 'vitest';
import { parseAndMigrateProject } from '../../src/core/schema/migration.v1_v14';
import { auditScene, polygonArea, pointInPolygon } from '../../src/core/geometry2d';
import { calculateProjectBOM } from '../../src/io/bomCalculator';
import { buildGamerRoomTemplate, buildLSuiteTemplate } from '../../src/core/presets/templates';
import { displayToMeters, kelvinToHex, metersToDisplay } from '../../src/core/units';

describe('Studio Room 2.0 Core Suite', () => {
  it('calculates exact polygonal area for both rectangular and L-shaped rooms', () => {
    const gamer = buildGamerRoomTemplate();
    expect(polygonArea(gamer.architecture.vertices)).toBeCloseTo(12.25, 2);

    const lSuite = buildLSuiteTemplate();
    // 4.8 * 2.6 + 3.0 * 1.6 = 12.48 + 4.80 = 17.28 m²
    expect(polygonArea(lSuite.architecture.vertices)).toBeCloseTo(17.28, 2);
    expect(pointInPolygon(4.0, 1.0, lSuite.architecture.vertices)).toBe(true);
    expect(pointInPolygon(4.0, 3.5, lSuite.architecture.vertices)).toBe(false);
  });

  it('has ZERO collision/overlap defects in the default Gamer Pro and L-Suite templates', () => {
    const gamerIssues = auditScene(buildGamerRoomTemplate());
    expect(gamerIssues).toHaveLength(0);

    const suiteIssues = auditScene(buildLSuiteTemplate());
    expect(suiteIssues).toHaveLength(0);
  });

  it('migrates legacy v1–v14 Studio Room JSON projects with full fidelity', () => {
    const legacyV11 = {
      version: 11,
      name: 'Quarto Antigo V11',
      w: 4.0,
      h: 3.2,
      ceiling: 2.7,
      dx: 0.5,
      dw: 0.8,
      wy: 1.0,
      ww: 1.1,
      wallColor: '#deddd5',
      floorColor: '#b79c7d',
      floorStyle: 'marble',
      hour: 22,
      shade: 90,
      finish: {
        walls: { top: '#444951' },
        ceilingType: 'sanca',
        ledOn: true,
        ledColor: '#9b70ff',
        spots: 6,
      },
      lighting: {
        circuits: [true, false, true, true],
        fixtures: [
          { id: 1, type: 'plafon', name: 'Central', on: true, circuit: 0, x: 2, z: 1.6, power: 80, color: '#fff0da' },
          { id: 2, type: 'arandela', name: 'Arandela 1', on: true, circuit: 2, wall: 'top', offset: 1.0, height: 1.8, power: 60 },
        ],
      },
      items: [
        { id: 10, type: 'desk', name: 'Mesa', x: 2.0, y: 0.1, w: 1.4, h: 0.65, z: 0.76, lift: 0, a: 0, c: '#c9b59b' },
        { id: 11, type: 'monitor', name: 'Monitor', x: 2.4, y: 0.15, w: 0.6, h: 0.22, z: 0.43, lift: 0.76, a: 0, parent: 10, c: '#32363d' },
        { id: 12, type: 'led', name: 'Fita Mesa', x: 2.0, y: 0.05, w: 1.3, h: 0.014, z: 0.014, lift: 1.2, a: 0, c: '#9676ff', fx9: 3, speed9: 1, power: 80 },
        { id: 13, type: 'neon', name: 'LED', x: 1.0, y: 0.01, w: 1.0, h: 0.038, z: 0.22, lift: 1.7, a: 0, nick: 'GAMER', on13: true, board13: true },
      ],
    };

    const { project, migratedFromLegacy } = parseAndMigrateProject(legacyV11);
    expect(migratedFromLegacy).toBe(true);
    expect(project.schemaVersion).toBe(2);
    expect(project.name).toBe('Quarto Antigo V11');
    expect(polygonArea(project.architecture.vertices)).toBeCloseTo(12.8, 2);
    expect(project.architecture.walls[0].colorInner).toBe('#444951');
    expect(project.items).toHaveLength(3); // desk, monitor, neon (led extracted to ledStrips!)
    expect(project.lighting.ledStrips).toHaveLength(1);
    expect(project.lighting.ledStrips[0].effect).toBe('rainbow');
    expect(project.lighting.fixtures).toHaveLength(2);
    const monitor = project.items.find((i) => i.type === 'monitor');
    const desk = project.items.find((i) => i.type === 'desk');
    expect(monitor?.parentId).toBe(desk?.id);
  });

  it('computes accurate Bill of Materials (paint liters, floor waste, LED watts)', () => {
    const proj = buildGamerRoomTemplate();
    const bom = calculateProjectBOM(proj);
    expect(bom.floorAreaM2).toBeCloseTo(12.25, 2);
    expect(bom.floorWithWasteM2).toBeCloseTo(13.475, 2);
    expect(bom.wallPaintAreaM2).toBeGreaterThan(30);
    expect(bom.paintLiters2Coats).toBeGreaterThan(6);
    expect(bom.ledTotalMeters).toBeGreaterThan(10);
    expect(bom.totalFixtures).toBe(11);
  });

  it('converts display units and Kelvin temperatures reliably', () => {
    expect(metersToDisplay(1.45, 'cm')).toBe(145);
    expect(displayToMeters(145, 'cm')).toBeCloseTo(1.45, 4);
    expect(metersToDisplay(2.7, 'mm')).toBe(2700);
    expect(kelvinToHex(2700)).toMatch(/^#[0-9a-f]{6}$/);
    expect(kelvinToHex(6500)).toMatch(/^#[0-9a-f]{6}$/);
  });
});
