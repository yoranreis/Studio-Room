import React, { useMemo, useRef, useState } from 'react';
import { useProjectStore } from '../core/store/useProjectStore';
import {
  auditScene,
  computeSmartSnap,
  doorSwingPolygon,
  getRoomBounds,
  getWallInfos,
  SnapGuide,
} from '../core/geometry2d';
import { formatLength, angleNorm } from '../core/units';
import { resolveCatalogDef } from '../catalog/registry';

const SCALE = 100; // 100 SVG units = 1 meter

export const Floorplan2D: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const selectedIds = useProjectStore((s) => s.selectedIds);
  const selectedFixtureId = useProjectStore((s) => s.selectedFixtureId);
  const snapStep = useProjectStore((s) => s.snapStep);
  const showErgonomics = useProjectStore((s) => s.showErgonomics);
  const inspectorTab = useProjectStore((s) => s.inspectorTab);

  const selectItem = useProjectStore((s) => s.selectItem);
  const selectFixture = useProjectStore((s) => s.selectFixture);
  const updateItem = useProjectStore((s) => s.updateItem);
  const mutate = useProjectStore((s) => s.mutate);
  const addFurniture = useProjectStore((s) => s.addFurniture);

  const svgRef = useRef<SVGSVGElement>(null);
  const bounds = useMemo(() => getRoomBounds(project.architecture.vertices), [project.architecture.vertices]);
  const walls = useMemo(() => getWallInfos(project.architecture), [project.architecture]);
  const wallById = useMemo(() => new Map(walls.map((w) => [w.wall.id, w])), [walls]);
  const issues = useMemo(() => auditScene(project), [project]);
  const invalidItemIds = useMemo(
    () => new Set(issues.filter((i) => i.severity === 'error' && i.itemId).map((i) => i.itemId!)),
    [issues],
  );

  // Interactive Pan & Zoom-to-cursor camera for 2D CAD!
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [guides, setGuides] = useState<SnapGuide[]>([]);
  const [dragClearances, setDragClearances] = useState<{
    x: number;
    z: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
  } | null>(null);

  const dragRef = useRef<
    | { mode: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
    | { mode: 'item'; id: string; ox: number; oz: number }
    | { mode: 'rotate'; id: string; cx: number; cz: number }
    | { mode: 'vertex'; id: string }
    | { mode: 'fixture'; id: string }
    | null
  >(null);

  const baseW = (bounds.width + 1.4) * SCALE;
  const baseH = (bounds.depth + 1.4) * SCALE;
  const vbW = baseW / zoom;
  const vbH = baseH / zoom;
  const vbX = bounds.centerX * SCALE - vbW / 2 + pan.x;
  const vbY = bounds.centerZ * SCALE - vbH / 2 + pan.y;

  const clientToWorld = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    return {
      x: (vbX + rx * vbW) / SCALE,
      z: (vbY + ry * vbH) / SCALE,
    };
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0012);
    const nextZoom = Math.max(0.45, Math.min(4.5, zoom * factor));
    const rect = svgRef.current!.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width - 0.5;
    const ry = (e.clientY - rect.top) / rect.height - 0.5;
    // Zoom anchored around cursor!
    const oldW = baseW / zoom;
    const newW = baseW / nextZoom;
    const oldH = baseH / zoom;
    const newH = baseH / nextZoom;
    setPan((p) => ({
      x: p.x + rx * (oldW - newW),
      y: p.y + ry * (oldH - newH),
    }));
    setZoom(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      dragRef.current = {
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.target === svgRef.current) {
      selectItem(null);
      selectFixture(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;

    if (d.mode === 'pan') {
      const rect = svgRef.current!.getBoundingClientRect();
      const dx = ((d.startClientX - e.clientX) / rect.width) * vbW;
      const dy = ((d.startClientY - e.clientY) / rect.height) * vbH;
      setPan({ x: d.startPanX + dx, y: d.startPanY + dy });
      return;
    }

    const pt = clientToWorld(e.clientX, e.clientY);

    if (d.mode === 'item') {
      const item = project.items.find((i) => i.id === d.id);
      if (!item || item.locked) return;
      const candidate = { ...item, x: pt.x - d.ox, z: pt.z - d.oz };
      const snapped = computeSmartSnap(candidate, project.items, project.architecture, snapStep);
      setGuides(snapped.guides);
      setDragClearances({ x: snapped.x, z: snapped.z, ...snapped.clearances });
      updateItem(d.id, { x: snapped.x, z: snapped.z }, 'Mover na planta 2D');
    } else if (d.mode === 'rotate') {
      const deg = (Math.atan2(pt.z - d.cz, pt.x - d.cx) * 180) / Math.PI + 90;
      const step = e.shiftKey ? 15 : 1;
      updateItem(d.id, { angle: angleNorm(Math.round(deg / step) * step) }, 'Girar na planta 2D');
    } else if (d.mode === 'vertex') {
      const nx = Math.round(pt.x / 0.1) * 0.1;
      const nz = Math.round(pt.z / 0.1) * 0.1;
      mutate('Editar vértice da planta', (draft) => {
        const v = draft.architecture.vertices.find((x) => x.id === d.id);
        if (v) {
          v.x = nx;
          v.z = nz;
        }
      });
    } else if (d.mode === 'fixture') {
      const nx = Math.round(pt.x / 0.05) * 0.05;
      const nz = Math.round(pt.z / 0.05) * 0.05;
      mutate('Reposicionar luminária', (draft) => {
        const f = draft.lighting.fixtures.find((x) => x.id === d.id);
        if (f && f.mount === 'ceiling') {
          f.x = nx;
          f.z = nz;
        }
      });
    }
  };

  const handlePointerUp = () => {
    dragRef.current = null;
    setGuides([]);
    setDragClearances(null);
  };

  const polyPoints = project.architecture.vertices.map((v) => `${v.x * SCALE},${v.z * SCALE}`).join(' ');
  const activeItem = project.items.find((i) => i.id === selectedIds[0]);

  // Sort items so rugs are at bottom and elevated items render cleanly on top
  const sortedItems = useMemo(
    () => [...project.items].sort((a, b) => (a.type.includes('rug') ? -1 : b.type.includes('rug') ? 1 : a.lift - b.lift)),
    [project.items],
  );

  return (
    <div
      className="relative w-full h-full bg-[#14161e] overflow-hidden select-none"
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        e.preventDefault();
        const type = e.dataTransfer.getData('text/plain');
        if (!type) return;
        const pt = clientToWorld(e.clientX, e.clientY);
        addFurniture(type, { x: pt.x, z: pt.z });
      }}
    >
      <svg
        ref={svgRef}
        className="w-full h-full touch-none cursor-default"
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        role="img"
        aria-label="Planta baixa 2D interativa com cotas e smart guides"
      >
        <defs>
          <pattern id="grid10" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.6" />
          </pattern>
          <pattern id="grid50" width="50" height="50" patternUnits="userSpaceOnUse">
            <rect width="50" height="50" fill="url(#grid10)" />
            <path d="M 50 0 L 0 0 0 50" fill="none" stroke="rgba(255,255,255,0.13)" strokeWidth="0.9" />
          </pattern>
        </defs>

        {/* Room polygonal floor */}
        <polygon points={polyPoints} fill={project.architecture.floor.color} opacity="0.28" />
        <polygon points={polyPoints} fill="url(#grid50)" />

        {/* Ergonomics & 60cm Circulation Overlay */}
        {showErgonomics &&
          project.items
            .filter((i) => !i.parentId && !i.type.includes('rug'))
            .map((item) => (
              <g
                key={`ergo_${item.id}`}
                transform={`translate(${item.x * SCALE} ${item.z * SCALE}) rotate(${item.angle})`}
                pointerEvents="none"
              >
                <rect
                  x={(-item.w / 2 - 0.6) * SCALE}
                  y={(-item.d / 2 - 0.6) * SCALE}
                  width={(item.w + 1.2) * SCALE}
                  height={(item.d + 1.2) * SCALE}
                  fill="none"
                  stroke="#52d1a0"
                  strokeWidth="1.2"
                  strokeDasharray="5 4"
                  opacity="0.55"
                />
              </g>
            ))}

        {/* Door swing arcs */}
        {project.architecture.openings
          .filter((o) => o.type === 'door')
          .map((op) => {
            const wi = wallById.get(op.wallId);
            if (!wi) return null;
            const pts = doorSwingPolygon(op, wi)
              .map((p) => `${p.x * SCALE},${p.z * SCALE}`)
              .join(' ');
            return (
              <polygon
                key={`swing_${op.id}`}
                points={pts}
                fill="#f5d58c"
                fillOpacity="0.25"
                stroke="#e3b659"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            );
          })}

        {/* Structural Columns */}
        {project.architecture.columns.map((col) => (
          <g key={col.id} transform={`translate(${col.x * SCALE} ${col.z * SCALE}) rotate(${col.angle})`}>
            <rect
              x={(-col.w / 2) * SCALE}
              y={(-col.d / 2) * SCALE}
              width={col.w * SCALE}
              height={col.d * SCALE}
              fill="#595e70"
              stroke="#d5d8e5"
              strokeWidth="1.5"
            />
          </g>
        ))}

        {/* Furniture Footprints (clean non-overlapping labels!) */}
        {sortedItems.map((item) => {
          const def = resolveCatalogDef(item.type);
          const isSelected = selectedIds.includes(item.id);
          const isBad = invalidItemIds.has(item.id);
          const w = item.w * SCALE;
          const d = item.d * SCALE;
          // Hide tiny stacked peripheral labels unless selected or zoomed in (fixes live audit overlapping text bug!)
          const showLabel = isSelected || (!item.parentId && Math.min(w, d) >= 34) || zoom >= 1.9;
          const isRound = item.type === 'roundrug' || def.model === 'roundtable' || def.model === 'roundpuff';

          return (
            <g
              key={item.id}
              transform={`translate(${item.x * SCALE} ${item.z * SCALE}) rotate(${item.angle})`}
              className={item.locked ? 'cursor-not-allowed' : 'cursor-grab'}
              onPointerDown={(e) => {
                if (e.button !== 0 || e.altKey) return;
                e.stopPropagation();
                selectItem(item.id, e.shiftKey);
                if (item.locked) return;
                const pt = clientToWorld(e.clientX, e.clientY);
                dragRef.current = { mode: 'item', id: item.id, ox: pt.x - item.x, oz: pt.z - item.z };
                svgRef.current?.setPointerCapture(e.pointerId);
              }}
            >
              {isRound ? (
                <ellipse
                  cx={0}
                  cy={0}
                  rx={w / 2}
                  ry={d / 2}
                  fill={item.color}
                  fillOpacity="0.88"
                  stroke={isBad ? '#ff6b6b' : isSelected ? '#a99af4' : '#2a2e38'}
                  strokeWidth={isSelected || isBad ? 2.6 : 1.1}
                />
              ) : (
                <rect
                  x={-w / 2}
                  y={-d / 2}
                  width={w}
                  height={d}
                  rx={3}
                  fill={item.color}
                  fillOpacity="0.88"
                  stroke={isBad ? '#ff6b6b' : isSelected ? '#a99af4' : '#2a2e38'}
                  strokeWidth={isSelected || isBad ? 2.6 : 1.1}
                />
              )}

              {/* Subtle orientation indicator on front (+Z) */}
              {!item.type.includes('rug') && w > 24 && d > 16 && (
                <line
                  x1={-w * 0.28}
                  y1={d * 0.42}
                  x2={w * 0.28}
                  y2={d * 0.42}
                  stroke="rgba(0,0,0,0.28)"
                  strokeWidth="1.5"
                />
              )}

              {showLabel && (
                <text
                  x={0}
                  y={3}
                  textAnchor="middle"
                  fontSize={Math.max(7.5, Math.min(11, w / 9))}
                  fontWeight={600}
                  fill="#14161e"
                  stroke="rgba(255,255,255,0.88)"
                  strokeWidth={2.6}
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {(item.name || def.name).slice(0, 18)}
                </text>
              )}
            </g>
          );
        })}

        {/* Walls, Openings & Outer Length Dimensions */}
        {walls.map((wi) => {
          const ops = project.architecture.openings.filter((o) => o.wallId === wi.wall.id);
          const mx = ((wi.start.x + wi.end.x) / 2 - wi.normalX * 0.24) * SCALE;
          const my = ((wi.start.z + wi.end.z) / 2 - wi.normalZ * 0.24) * SCALE;
          return (
            <g key={wi.wall.id}>
              <line
                x1={wi.start.x * SCALE}
                y1={wi.start.z * SCALE}
                x2={wi.end.x * SCALE}
                y2={wi.end.z * SCALE}
                stroke="#e8eaf2"
                strokeWidth={Math.max(5, wi.wall.thickness * SCALE * 0.6)}
                strokeLinecap="square"
              />
              {ops.map((op) => {
                const x1 = (wi.start.x + wi.dirX * op.offset) * SCALE;
                const z1 = (wi.start.z + wi.dirZ * op.offset) * SCALE;
                const x2 = (wi.start.x + wi.dirX * (op.offset + op.width)) * SCALE;
                const z2 = (wi.start.z + wi.dirZ * (op.offset + op.width)) * SCALE;
                return (
                  <line
                    key={op.id}
                    x1={x1}
                    y1={z1}
                    x2={x2}
                    y2={z2}
                    stroke={op.type === 'window' || op.type === 'slidingDoor' ? '#6ec8f0' : '#f0c66e'}
                    strokeWidth={6}
                  />
                );
              })}
              <text
                x={mx}
                y={my}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={600}
                fill="#c2c6d9"
                pointerEvents="none"
              >
                {formatLength(wi.length, project.unitDisplay)}
              </text>
            </g>
          );
        })}

        {/* Draggable Polygonal Wall Vertices (visible in Architecture tab!) */}
        {inspectorTab === 'architecture' &&
          project.architecture.vertices.map((v) => (
            <circle
              key={v.id}
              cx={v.x * SCALE}
              cy={v.z * SCALE}
              r={6.5}
              fill="#a99af4"
              stroke="#14161e"
              strokeWidth={2}
              className="cursor-move"
              onPointerDown={(e) => {
                e.stopPropagation();
                dragRef.current = { mode: 'vertex', id: v.id };
                svgRef.current?.setPointerCapture(e.pointerId);
              }}
            />
          ))}

        {/* Lighting Fixtures in 2D (always visible in Lighting tab, draggable!) */}
        {inspectorTab === 'lighting' &&
          project.lighting.fixtures.map((f) => {
            const isSel = f.id === selectedFixtureId;
            return (
              <g
                key={f.id}
                transform={`translate(${f.x * SCALE} ${f.z * SCALE})`}
                className="cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  selectFixture(f.id);
                  if (f.mount === 'ceiling') {
                    dragRef.current = { mode: 'fixture', id: f.id };
                    svgRef.current?.setPointerCapture(e.pointerId);
                  }
                }}
              >
                <circle
                  r={isSel ? 10 : 7.5}
                  fill={f.on ? f.color : '#686b78'}
                  stroke={isSel ? '#a99af4' : '#1b1d26'}
                  strokeWidth={2.2}
                />
                <line x1={-4} y1={0} x2={4} y2={0} stroke="#1b1d26" strokeWidth={1.2} />
                <line x1={0} y1={-4} x2={0} y2={4} stroke="#1b1d26" strokeWidth={1.2} />
              </g>
            );
          })}

        {/* LED Strips in 2D */}
        {project.lighting.ledStrips.map((strip) => (
          <polyline
            key={strip.id}
            points={strip.points.map((p) => `${p.x * SCALE},${p.z * SCALE}`).join(' ')}
            fill="none"
            stroke={strip.color}
            strokeWidth={3}
            strokeDasharray={strip.on ? undefined : '4 3'}
            pointerEvents="none"
          />
        ))}

        {/* Smart Snap Guides & Live Distance Callouts while dragging */}
        {guides.map((g, idx) =>
          g.axis === 'x' ? (
            <line
              key={`gx_${idx}`}
              x1={g.value * SCALE}
              y1={bounds.minZ * SCALE - 40}
              x2={g.value * SCALE}
              y2={bounds.maxZ * SCALE + 40}
              stroke="#a99af4"
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
          ) : (
            <line
              key={`gz_${idx}`}
              x1={bounds.minX * SCALE - 40}
              y1={g.value * SCALE}
              x2={bounds.maxX * SCALE + 40}
              y2={g.value * SCALE}
              stroke="#a99af4"
              strokeWidth={1.2}
              strokeDasharray="4 4"
            />
          ),
        )}

        {dragClearances && (
          <g pointerEvents="none" fontSize={9.5} fill="#e8e2ff" fontWeight={700}>
            <text x={((bounds.minX + dragClearances.x) / 2) * SCALE} y={dragClearances.z * SCALE - 6} textAnchor="middle">
              {Math.round(dragClearances.left * 100)} cm
            </text>
            <text x={dragClearances.x * SCALE + 8} y={((bounds.minZ + dragClearances.z) / 2) * SCALE}>
              {Math.round(dragClearances.top * 100)} cm
            </text>
          </g>
        )}

        {/* Selected item Rotation Handle */}
        {activeItem && !activeItem.locked && (() => {
          const rad = (activeItem.angle * Math.PI) / 180;
          const dist = (activeItem.d / 2) * SCALE + 20;
          const hx = activeItem.x * SCALE + Math.sin(rad) * dist;
          const hz = activeItem.z * SCALE - Math.cos(rad) * dist;
          return (
            <g>
              <line
                x1={activeItem.x * SCALE}
                y1={activeItem.z * SCALE}
                x2={hx}
                y2={hz}
                stroke="#a99af4"
                strokeWidth={1.5}
              />
              <circle
                cx={hx}
                cy={hz}
                r={9}
                fill="#a99af4"
                stroke="#14161e"
                strokeWidth={2}
                className="cursor-crosshair"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = { mode: 'rotate', id: activeItem.id, cx: activeItem.x, cz: activeItem.z };
                  svgRef.current?.setPointerCapture(e.pointerId);
                }}
              />
              <text x={hx} y={hz + 3.5} textAnchor="middle" fontSize={11} fill="#14161e" pointerEvents="none">
                ↻
              </text>
            </g>
          );
        })()}
      </svg>

      {/* Clean 2D-only floating legend + zoom reset (never leaks into 3D!) */}
      <div className="absolute bottom-3 left-3 flex items-center gap-3 rounded-xl bg-[#171923]/90 border border-white/10 px-3 py-1.5 text-[11px] text-[#c5c9da] backdrop-blur-md">
        <span className="flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-sm bg-[#6ec8f0]" /> Janela
        </span>
        <span className="flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-sm bg-[#f0c66e]" /> Porta
        </span>
        <span className="flex items-center gap-1.5">
          <i className="w-2.5 h-2.5 rounded-sm bg-[#ff6b6b]" /> Conflito
        </span>
        <span className="text-white/30">·</span>
        <span>Scroll: Zoom · Botão direito: Pan</span>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="ml-1 rounded px-1.5 py-0.5 bg-white/10 text-white hover:bg-[#a99af4]/30"
        >
          100%
        </button>
      </div>
    </div>
  );
};
