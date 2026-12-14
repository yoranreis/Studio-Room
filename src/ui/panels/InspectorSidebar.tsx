import React, { useMemo } from 'react';
import {
  Box,
  Home,
  Sun,
  Layers,
  Lock,
  Unlock,
  Copy,
  Trash2,
  RotateCcw,
  RotateCw,
  AlignHorizontalJustifyStart,
  Monitor,
  Sparkles,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Camera,
  Columns3,
  DoorOpen,
  Image as ImageIcon,
} from 'lucide-react';
import { InspectorTab, useProjectStore } from '../../core/store/useProjectStore';
import { FIXTURE_DEFS, resolveCatalogDef } from '../../catalog/registry';
import { FLOOR_SWATCHES, MATERIAL_LIBRARY, WALL_PAINT_SWATCHES } from '../../materials/library';
import { auditScene, getRoomBounds, polygonArea } from '../../core/geometry2d';
import {
  displayToMeters,
  formatArea,
  formatLength,
  kelvinToHex,
  metersToDisplay,
  stepForUnit,
} from '../../core/units';
import { buildLSuiteTemplate } from '../../core/presets/templates';
import { LightingPresetName } from '../../core/schema/project.v2';

const TABS: Array<{ id: InspectorTab; label: string; icon: React.ReactNode }> = [
  { id: 'object', label: 'Objeto', icon: <Box size={13} /> },
  { id: 'architecture', label: 'Ambiente', icon: <Home size={13} /> },
  { id: 'lighting', label: 'Luz', icon: <Sun size={13} /> },
  { id: 'scene', label: 'Cena', icon: <Layers size={13} /> },
];

const LIGHTING_SCENES: Array<{ id: Exclude<LightingPresetName, 'custom'>; label: string }> = [
  { id: 'day', label: 'Dia' },
  { id: 'work', label: 'Trabalho' },
  { id: 'sunset', label: 'Entardecer' },
  { id: 'gamer', label: 'Gamer' },
  { id: 'rest', label: 'Descanso' },
  { id: 'off', label: 'Apagar' },
];

export const InspectorSidebar: React.FC<{
  onFlyToCamera: (pos: [number, number, number], target: [number, number, number]) => void;
  onCaptureBookmark: () => void;
}> = ({ onFlyToCamera, onCaptureBookmark }) => {
  const project = useProjectStore((s) => s.project);
  const inspectorTab = useProjectStore((s) => s.inspectorTab);
  const selectedIds = useProjectStore((s) => s.selectedIds);
  const selectedFixtureId = useProjectStore((s) => s.selectedFixtureId);
  const selectedStripId = useProjectStore((s) => s.selectedStripId);
  const slots = useProjectStore((s) => s.slots);
  const showErgonomics = useProjectStore((s) => s.showErgonomics);

  const setInspectorTab = useProjectStore((s) => s.setInspectorTab);
  const selectItem = useProjectStore((s) => s.selectItem);
  const selectFixture = useProjectStore((s) => s.selectFixture);
  const selectStrip = useProjectStore((s) => s.selectStrip);
  const updateItem = useProjectStore((s) => s.updateItem);
  const removeSelected = useProjectStore((s) => s.removeSelected);
  const duplicateSelected = useProjectStore((s) => s.duplicateSelected);
  const alignSelectedToNearestWall = useProjectStore((s) => s.alignSelectedToNearestWall);
  const assembleDeskSetup = useProjectStore((s) => s.assembleDeskSetup);
  const mutate = useProjectStore((s) => s.mutate);
  const applyLightingPreset = useProjectStore((s) => s.applyLightingPreset);
  const addFixture = useProjectStore((s) => s.addFixture);
  const addLedStrip = useProjectStore((s) => s.addLedStrip);
  const setRectangularDimensions = useProjectStore((s) => s.setRectangularDimensions);
  const addColumn = useProjectStore((s) => s.addColumn);
  const addOpening = useProjectStore((s) => s.addOpening);
  const saveToSlot = useProjectStore((s) => s.saveToSlot);
  const loadFromSlot = useProjectStore((s) => s.loadFromSlot);
  const toggleErgonomics = useProjectStore((s) => s.toggleErgonomics);
  const loadTemplateProject = useProjectStore((s) => s.loadTemplateProject);

  const unit = project.unitDisplay;
  const step = stepForUnit(unit);
  const bounds = useMemo(() => getRoomBounds(project.architecture.vertices), [project.architecture.vertices]);
  const roomArea = useMemo(() => polygonArea(project.architecture.vertices), [project.architecture.vertices]);
  const issues = useMemo(() => auditScene(project), [project]);

  const activeItem = project.items.find((i) => i.id === selectedIds[0]) ?? null;
  const activeDef = activeItem ? resolveCatalogDef(activeItem.type) : null;
  const activeFixture = project.lighting.fixtures.find((f) => f.id === selectedFixtureId) ?? null;
  const activeStrip = project.lighting.ledStrips.find((s) => s.id === selectedStripId) ?? null;

  const handleArtUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeItem) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateItem(activeItem.id, { customImageUrl: reader.result }, 'Aplicar foto no quadro');
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <aside
      className="w-[292px] shrink-0 h-full border-l border-[var(--border)] bg-[var(--surface)] flex flex-col overflow-hidden"
      aria-label="Inspetor de propriedades"
    >
      {/* Single-Row Accessible Tab Bar (never wraps into 2 lines!) */}
      <div
        role="tablist"
        aria-label="Abas do inspetor"
        className="grid grid-cols-4 gap-1 p-2 border-b border-[var(--border)] bg-[var(--surface)]"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={inspectorTab === t.id}
            onClick={() => setInspectorTab(t.id)}
            className={`studio-btn !px-1.5 !py-1.5 !text-[11px] ${inspectorTab === t.id ? 'active' : ''}`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {/* ======================== TAB 1: OBJECT ======================== */}
        {inspectorTab === 'object' && (
          <>
            {!activeItem ? (
              <div className="studio-card text-xs text-[var(--muted)] leading-relaxed flex flex-col gap-2">
                <strong className="text-[var(--ink)] text-[13px]">Nenhum objeto selecionado</strong>
                <p>
                  Clique em qualquer móvel no <strong>3D</strong> ou na <strong>Planta 2D</strong> para editar dimensões, materiais PBR, posição e iluminação.
                </p>
                <p>
                  Atalhos rápidos: <code>G</code> Mover · <code>R</code> Girar · <code>S</code> Escalar · <code>Ctrl+D</code> Duplicar · <code>Delete</code> Excluir.
                </p>
              </div>
            ) : (
              <>
                {/* Name + Quick Actions */}
                <div className="studio-card flex flex-col gap-2">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={activeItem.name}
                      disabled={activeItem.locked}
                      onChange={(e) => updateItem(activeItem.id, { name: e.target.value }, 'Renomear objeto')}
                      className="studio-input font-semibold"
                      aria-label="Nome do objeto"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        mutate('Bloquear/Desbloquear', (d) => {
                          const it = d.items.find((x) => x.id === activeItem.id);
                          if (it) it.locked = !it.locked;
                        })
                      }
                      className={`studio-btn !px-2 ${activeItem.locked ? 'active' : ''}`}
                      title={activeItem.locked ? 'Desbloquear' : 'Bloquear'}
                      aria-label={activeItem.locked ? 'Desbloquear objeto' : 'Bloquear objeto'}
                    >
                      {activeItem.locked ? <Lock size={13} /> : <Unlock size={13} />}
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-1">
                    <button
                      type="button"
                      disabled={activeItem.locked}
                      onClick={() => updateItem(activeItem.id, { angle: (activeItem.angle + 270) % 360 }, 'Girar -90°')}
                      className="studio-btn !px-1"
                      aria-label="Girar 90 graus à esquerda"
                    >
                      <RotateCcw size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={activeItem.locked}
                      onClick={() => updateItem(activeItem.id, { angle: (activeItem.angle + 90) % 360 }, 'Girar +90°')}
                      className="studio-btn !px-1"
                      aria-label="Girar 90 graus à direita"
                    >
                      <RotateCw size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={duplicateSelected}
                      className="studio-btn !px-1"
                      aria-label="Duplicar objeto"
                      title="Duplicar (Ctrl+D)"
                    >
                      <Copy size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={activeItem.locked}
                      onClick={removeSelected}
                      className="studio-btn !px-1 !text-rose-300 hover:!border-rose-400"
                      aria-label="Excluir objeto"
                      title="Excluir (Delete)"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={activeItem.locked}
                      onClick={alignSelectedToNearestWall}
                      className="studio-btn"
                    >
                      <AlignHorizontalJustifyStart size={13} /> Encostar parede
                    </button>
                    <button
                      type="button"
                      onClick={() => addLedStrip(activeItem.id)}
                      className="studio-btn"
                    >
                      <Sparkles size={13} /> + LED atrás
                    </button>
                  </div>

                  {['desk', 'deskL', 'standing'].includes(activeDef?.model ?? '') && (
                    <button
                      type="button"
                      onClick={() => assembleDeskSetup(activeItem.id)}
                      className="studio-btn primary w-full"
                    >
                      <Monitor size={14} /> Montar Setup Gamer na Mesa
                    </button>
                  )}

                  {activeDef?.model === 'picture' && (
                    <label className="studio-btn w-full cursor-pointer">
                      <ImageIcon size={13} /> Subir Foto Personalizada
                      <input type="file" accept="image/*" hidden onChange={handleArtUpload} />
                    </label>
                  )}
                </div>

                {/* Parametric Width Presets */}
                {activeDef?.sizePresetsCm && (
                  <div className="studio-card flex flex-col gap-1.5">
                    <span className="text-[11px] font-semibold text-[var(--muted)]">
                      Tamanhos Paramétricos (Largura)
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {activeDef.sizePresetsCm.map((cm) => (
                        <button
                          key={cm}
                          type="button"
                          disabled={activeItem.locked}
                          onClick={() => updateItem(activeItem.id, { w: cm / 100 }, `Largura ${cm} cm`)}
                          className={`studio-btn !px-2 !py-1 !text-[11px] ${
                            Math.abs(activeItem.w * 100 - cm) < 2 ? 'active' : ''
                          }`}
                        >
                          {cm} cm
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Neon 3D Dedicated Editor */}
                {activeItem.type === 'neon' && activeItem.neon && (
                  <div className="studio-card flex flex-col gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                      Letreiro Neon 3D
                    </span>
                    <label className="studio-label">
                      Texto (até 24 caracteres)
                      <input
                        type="text"
                        maxLength={24}
                        value={activeItem.neon.text}
                        onChange={(e) =>
                          updateItem(
                            activeItem.id,
                            { neon: { ...activeItem.neon!, text: e.target.value.toUpperCase() } },
                            'Editar texto Neon',
                          )
                        }
                        className="studio-input uppercase tracking-widest font-bold"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="studio-label">
                        Estilo
                        <select
                          value={activeItem.neon.font}
                          onChange={(e) =>
                            updateItem(
                              activeItem.id,
                              { neon: { ...activeItem.neon!, font: e.target.value as 'arcade' | 'slant' | 'thin' } },
                              'Fonte Neon',
                            )
                          }
                          className="studio-input"
                        >
                          <option value="arcade">Gamer</option>
                          <option value="slant">Inclinada</option>
                          <option value="thin">Traço fino</option>
                        </select>
                      </label>
                      <label className="studio-label">
                        Efeito
                        <select
                          value={activeItem.neon.effect}
                          onChange={(e) =>
                            updateItem(
                              activeItem.id,
                              { neon: { ...activeItem.neon!, effect: e.target.value as 'static' | 'pulse' | 'rainbow' } },
                              'Efeito Neon',
                            )
                          }
                          className="studio-input"
                        >
                          <option value="static">Fixo</option>
                          <option value="pulse">Pulsar</option>
                          <option value="rainbow">Ciclo RGB</option>
                        </select>
                      </label>
                    </div>
                    <label className="studio-label">
                      Potência do Brilho ({activeItem.neon.power}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={activeItem.neon.power}
                        onChange={(e) =>
                          updateItem(
                            activeItem.id,
                            { neon: { ...activeItem.neon!, power: Number(e.target.value) } },
                            'Brilho Neon',
                          )
                        }
                      />
                    </label>
                    <div className="flex gap-3 text-xs">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={activeItem.neon.on}
                          onChange={(e) =>
                            updateItem(activeItem.id, { neon: { ...activeItem.neon!, on: e.target.checked } })
                          }
                        />
                        Aceso
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={activeItem.neon.backingBoard}
                          onChange={(e) =>
                            updateItem(activeItem.id, {
                              neon: { ...activeItem.neon!, backingBoard: e.target.checked },
                            })
                          }
                        />
                        Placa acrílica
                      </label>
                    </div>
                  </div>
                )}

                {/* Dimensions & Position (Unified Unit System!) */}
                <div className="studio-card flex flex-col gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Dimensões & Posição ({unit})
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <label className="studio-label">
                      Largura
                      <input
                        type="number"
                        step={step}
                        disabled={activeItem.locked}
                        value={metersToDisplay(activeItem.w, unit)}
                        onChange={(e) =>
                          updateItem(activeItem.id, { w: Math.max(0.03, displayToMeters(Number(e.target.value), unit)) })
                        }
                        className="studio-input"
                      />
                    </label>
                    <label className="studio-label">
                      Profund.
                      <input
                        type="number"
                        step={step}
                        disabled={activeItem.locked}
                        value={metersToDisplay(activeItem.d, unit)}
                        onChange={(e) =>
                          updateItem(activeItem.id, { d: Math.max(0.02, displayToMeters(Number(e.target.value), unit)) })
                        }
                        className="studio-input"
                      />
                    </label>
                    <label className="studio-label">
                      Altura
                      <input
                        type="number"
                        step={step}
                        disabled={activeItem.locked}
                        value={metersToDisplay(activeItem.h, unit)}
                        onChange={(e) =>
                          updateItem(activeItem.id, { h: Math.max(0.01, displayToMeters(Number(e.target.value), unit)) })
                        }
                        className="studio-input"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <label className="studio-label">
                      X
                      <input
                        type="number"
                        step={step}
                        disabled={activeItem.locked}
                        value={metersToDisplay(activeItem.x, unit)}
                        onChange={(e) =>
                          updateItem(activeItem.id, { x: displayToMeters(Number(e.target.value), unit) })
                        }
                        className="studio-input"
                      />
                    </label>
                    <label className="studio-label">
                      Z
                      <input
                        type="number"
                        step={step}
                        disabled={activeItem.locked}
                        value={metersToDisplay(activeItem.z, unit)}
                        onChange={(e) =>
                          updateItem(activeItem.id, { z: displayToMeters(Number(e.target.value), unit) })
                        }
                        className="studio-input"
                      />
                    </label>
                    <label className="studio-label">
                      Elevação
                      <input
                        type="number"
                        step={step}
                        disabled={activeItem.locked}
                        value={metersToDisplay(activeItem.lift, unit)}
                        onChange={(e) =>
                          updateItem(activeItem.id, {
                            lift: Math.max(0, displayToMeters(Number(e.target.value), unit)),
                            parentId: null,
                          })
                        }
                        className="studio-input"
                      />
                    </label>
                  </div>

                  <label className="studio-label">
                    Ângulo ({Math.round(activeItem.angle)}°)
                    <input
                      type="range"
                      min={0}
                      max={359}
                      disabled={activeItem.locked}
                      value={Math.round(activeItem.angle)}
                      onChange={(e) => updateItem(activeItem.id, { angle: Number(e.target.value) })}
                    />
                  </label>
                </div>

                {/* PBR Material Controls */}
                <div className="studio-card flex flex-col gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    Material PBR & Cor
                  </span>
                  <div className="grid grid-cols-[1fr_44px] gap-2 items-end">
                    <label className="studio-label">
                      Acabamento
                      <select
                        disabled={activeItem.locked}
                        value={activeItem.materialId}
                        onChange={(e) => updateItem(activeItem.id, { materialId: e.target.value }, 'Alterar material')}
                        className="studio-input"
                      >
                        <option value="auto">Automático do móvel</option>
                        {MATERIAL_LIBRARY.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name} ({m.category})
                          </option>
                        ))}
                      </select>
                    </label>
                    <input
                      type="color"
                      disabled={activeItem.locked}
                      value={activeItem.color}
                      onChange={(e) => updateItem(activeItem.id, { color: e.target.value }, 'Alterar cor')}
                      className="h-[31px] w-full rounded cursor-pointer border border-[var(--border)] bg-transparent"
                      aria-label="Cor do objeto"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="studio-label">
                      Rugosidade ({Math.round((activeItem.roughness ?? 0.5) * 100)}%)
                      <input
                        type="range"
                        min={5}
                        max={100}
                        disabled={activeItem.locked}
                        value={Math.round((activeItem.roughness ?? 0.5) * 100)}
                        onChange={(e) => updateItem(activeItem.id, { roughness: Number(e.target.value) / 100 })}
                      />
                    </label>
                    <label className="studio-label">
                      Metalização ({Math.round((activeItem.metalness ?? 0) * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={100}
                        disabled={activeItem.locked}
                        value={Math.round((activeItem.metalness ?? 0) * 100)}
                        onChange={(e) => updateItem(activeItem.id, { metalness: Number(e.target.value) / 100 })}
                      />
                    </label>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* ======================== TAB 2: ARCHITECTURE ======================== */}
        {inspectorTab === 'architecture' && (
          <>
            <div className="studio-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Planta & Geometria
                </span>
                <span className="text-[11px] font-semibold text-[var(--accent)]">{formatArea(roomArea)}</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <label className="studio-label">
                  Larg. ({unit})
                  <input
                    type="number"
                    step={step}
                    value={metersToDisplay(bounds.width, unit)}
                    onChange={(e) =>
                      setRectangularDimensions(displayToMeters(Number(e.target.value), unit), bounds.depth)
                    }
                    className="studio-input"
                  />
                </label>
                <label className="studio-label">
                  Comp. ({unit})
                  <input
                    type="number"
                    step={step}
                    value={metersToDisplay(bounds.depth, unit)}
                    onChange={(e) =>
                      setRectangularDimensions(bounds.width, displayToMeters(Number(e.target.value), unit))
                    }
                    className="studio-input"
                  />
                </label>
                <label className="studio-label">
                  Pé-dir. ({unit})
                  <input
                    type="number"
                    step={step}
                    value={metersToDisplay(project.architecture.ceilingHeight, unit)}
                    onChange={(e) =>
                      mutate('Alterar pé-direito', (d) => {
                        d.architecture.ceilingHeight = Math.max(2, Math.min(4.5, displayToMeters(Number(e.target.value), unit)));
                      })
                    }
                    className="studio-input"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button type="button" onClick={addColumn} className="studio-btn">
                  <Columns3 size={13} /> + Pilar
                </button>
                <button
                  type="button"
                  onClick={() => loadTemplateProject(buildLSuiteTemplate(), 'Planta em L')}
                  className="studio-btn"
                >
                  Planta em L (6 vért.)
                </button>
              </div>
              <p className="text-[11px] text-[var(--muted)]">
                Na <strong>Planta 2D</strong> com esta aba aberta, arraste os vértices roxos para deformar qualquer parede livremente.
              </p>
            </div>

            {/* Openings (Multiple Doors & Windows on any wall!) */}
            <div className="studio-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Portas & Janelas ({project.architecture.openings.length})
                </span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => addOpening(project.architecture.walls[0].id, 'window')}
                    className="studio-btn !py-1 !px-2 !text-[11px]"
                  >
                    + Janela
                  </button>
                  <button
                    type="button"
                    onClick={() => addOpening(project.architecture.walls[0].id, 'door')}
                    className="studio-btn !py-1 !px-2 !text-[11px]"
                  >
                    + Porta
                  </button>
                </div>
              </div>
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                {project.architecture.openings.map((op, idx) => (
                  <div
                    key={op.id}
                    className="flex flex-col gap-1 rounded-lg bg-[var(--bg)] p-2 border border-[var(--border)]"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium flex items-center gap-1">
                        <DoorOpen size={12} /> {op.type === 'door' ? 'Porta' : 'Janela'} #{idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          mutate('Remover abertura', (d) => {
                            d.architecture.openings = d.architecture.openings.filter((x) => x.id !== op.id);
                          })
                        }
                        className="text-rose-300 hover:text-rose-200 text-[11px]"
                      >
                        Remover
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      <select
                        value={op.wallId}
                        onChange={(e) =>
                          mutate('Mudar parede da abertura', (d) => {
                            const o = d.architecture.openings.find((x) => x.id === op.id);
                            if (o) o.wallId = e.target.value;
                          })
                        }
                        className="studio-input !py-1 !text-[11px]"
                      >
                        {project.architecture.walls.map((w, wi) => (
                          <option key={w.id} value={w.id}>
                            Parede {wi + 1}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        step={0.1}
                        value={Number(op.width.toFixed(2))}
                        onChange={(e) =>
                          mutate('Largura abertura', (d) => {
                            const o = d.architecture.openings.find((x) => x.id === op.id);
                            if (o) o.width = Math.max(0.4, Number(e.target.value));
                          })
                        }
                        className="studio-input !py-1 !text-[11px]"
                        title="Largura (m)"
                      />
                      <input
                        type="number"
                        step={0.1}
                        value={Number(op.offset.toFixed(2))}
                        onChange={(e) =>
                          mutate('Posição abertura', (d) => {
                            const o = d.architecture.openings.find((x) => x.id === op.id);
                            if (o) o.offset = Math.max(0.05, Number(e.target.value));
                          })
                        }
                        className="studio-input !py-1 !text-[11px]"
                        title="Distância do canto (m)"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Wall Paint */}
            <div className="studio-card flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Pintura das Paredes
              </span>
              <div className="grid grid-cols-8 gap-1">
                {WALL_PAINT_SWATCHES.map((sw) => (
                  <button
                    key={sw.hex}
                    type="button"
                    title={sw.name}
                    aria-label={`Pintar paredes de ${sw.name}`}
                    onClick={() =>
                      mutate(`Pintura geral: ${sw.name}`, (d) => {
                        d.architecture.walls.forEach((w) => (w.colorInner = sw.hex));
                      })
                    }
                    className="h-6 rounded border border-white/20 cursor-pointer hover:scale-110 transition-transform"
                    style={{ background: sw.hex }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {project.architecture.walls.map((w, idx) => (
                  <label key={w.id} className="studio-label">
                    Parede {idx + 1}
                    <input
                      type="color"
                      value={w.colorInner}
                      onChange={(e) =>
                        mutate(`Cor Parede ${idx + 1}`, (d) => {
                          const target = d.architecture.walls.find((x) => x.id === w.id);
                          if (target) target.colorInner = e.target.value;
                        })
                      }
                      className="h-7 w-full rounded border border-[var(--border)] bg-transparent cursor-pointer"
                    />
                  </label>
                ))}
              </div>
            </div>

            {/* Floor PBR */}
            <div className="studio-card flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Piso PBR & Reflexo
              </span>
              <div className="grid grid-cols-3 gap-1">
                {FLOOR_SWATCHES.map((fl) => (
                  <button
                    key={fl.name}
                    type="button"
                    onClick={() =>
                      mutate(`Piso: ${fl.name}`, (d) => {
                        d.architecture.floor.style = fl.style;
                        d.architecture.floor.materialId = fl.materialId;
                        d.architecture.floor.color = fl.hex;
                      })
                    }
                    className="studio-btn !justify-start !px-1.5 !py-1 !text-[10.5px]"
                  >
                    <i className="w-3 h-3 rounded-sm shrink-0 border border-white/20" style={{ background: fl.hex }} />
                    <span className="truncate">{fl.name}</span>
                  </button>
                ))}
              </div>
              <label className="studio-label">
                Brilho / Reflexo do Piso ({Math.round(project.architecture.floor.reflectivity * 100)}%)
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(project.architecture.floor.reflectivity * 100)}
                  onChange={(e) =>
                    mutate('Reflexo piso', (d) => {
                      d.architecture.floor.reflectivity = Number(e.target.value) / 100;
                    })
                  }
                />
              </label>
            </div>

            {/* Ceiling & Sanca */}
            <div className="studio-card flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Forro de Gesso & Sanca
              </span>
              <select
                value={project.architecture.ceiling.type}
                onChange={(e) =>
                  mutate('Modelo de forro', (d) => {
                    d.architecture.ceiling.type = e.target.value as typeof d.architecture.ceiling.type;
                  })
                }
                className="studio-input"
              >
                <option value="none">Sem forro</option>
                <option value="flat">Forro liso</option>
                <option value="sanca">Sanca perimetral aberta</option>
                <option value="invertedCove">Sanca invertida / cortineiro</option>
                <option value="island">Ilha central rebaixada</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <label className="studio-label">
                  Rebaixo (cm)
                  <input
                    type="number"
                    min={5}
                    max={45}
                    value={Math.round(project.architecture.ceiling.drop * 100)}
                    onChange={(e) =>
                      mutate('Rebaixo do forro', (d) => {
                        d.architecture.ceiling.drop = Math.max(0.05, Number(e.target.value) / 100);
                      })
                    }
                    className="studio-input"
                  />
                </label>
                <label className="studio-label">
                  Spots auto (0–24)
                  <input
                    type="number"
                    min={0}
                    max={24}
                    value={project.architecture.ceiling.spotsCount}
                    onChange={(e) =>
                      mutate('Spots do forro', (d) => {
                        d.architecture.ceiling.spotsCount = Math.max(0, Math.min(24, Number(e.target.value)));
                        d.architecture.ceiling.spotsOn = true;
                      })
                    }
                    className="studio-input"
                  />
                </label>
              </div>
            </div>
          </>
        )}

        {/* ======================== TAB 3: UNIFIED LIGHTING HUB ======================== */}
        {inspectorTab === 'lighting' && (
          <>
            {/* Quick Scenes with clear ACTIVE highlight (fixes live audit bug #5!) */}
            <div className="studio-card flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Cenas de Iluminação
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {LIGHTING_SCENES.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => applyLightingPreset(sc.id)}
                    aria-pressed={project.lighting.activePreset === sc.id}
                    className={`studio-btn !py-1.5 !text-[11px] ${
                      project.lighting.activePreset === sc.id ? 'primary' : ''
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              <label className="studio-label">
                Horário Solar ({Math.floor(project.lighting.hour)}h{Math.round((project.lighting.hour % 1) * 60).toString().padStart(2, '0')})
                <input
                  type="range"
                  min={0}
                  max={23.5}
                  step={0.5}
                  value={project.lighting.hour}
                  onChange={(e) =>
                    mutate('Alterar horário', (d) => {
                      d.lighting.hour = Number(e.target.value);
                      d.lighting.activePreset = 'custom';
                    })
                  }
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="studio-label">
                  Bússola Sol ({project.architecture.northAngleDeg}°)
                  <input
                    type="range"
                    min={0}
                    max={355}
                    step={5}
                    value={project.architecture.northAngleDeg}
                    onChange={(e) =>
                      mutate('Orientação solar', (d) => {
                        d.architecture.northAngleDeg = Number(e.target.value);
                      })
                    }
                  />
                </label>
                <label className="studio-label">
                  Exposição ({project.lighting.exposureEV > 0 ? '+' : ''}
                  {project.lighting.exposureEV.toFixed(1)} EV)
                  <input
                    type="range"
                    min={-1.5}
                    max={1.5}
                    step={0.1}
                    value={project.lighting.exposureEV}
                    onChange={(e) =>
                      mutate('Exposição EV', (d) => {
                        d.lighting.exposureEV = Number(e.target.value);
                      })
                    }
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="studio-label">
                  Bloom HDR ({Math.round(project.lighting.bloomIntensity * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={160}
                    value={Math.round(project.lighting.bloomIntensity * 100)}
                    onChange={(e) =>
                      mutate('Intensidade Bloom', (d) => {
                        d.lighting.bloomIntensity = Number(e.target.value) / 100;
                      })
                    }
                  />
                </label>
                <label className="studio-label">
                  Persianas ({Math.round((project.architecture.openings.find((o) => o.type === 'window')?.blindRatio ?? 0) * 100)}%)
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round((project.architecture.openings.find((o) => o.type === 'window')?.blindRatio ?? 0) * 100)}
                    onChange={(e) =>
                      mutate('Persianas', (d) => {
                        const v = Number(e.target.value) / 100;
                        d.architecture.openings.forEach((o) => {
                          if (o.type === 'window') o.blindRatio = v;
                        });
                      })
                    }
                  />
                </label>
              </div>
            </div>

            {/* Sanca LED + Circuits with Dimmers */}
            <div className="studio-card flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Sanca & Circuitos (Dimmer)
              </span>
              <div className="flex items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={project.architecture.ceiling.ledOn}
                    onChange={(e) =>
                      mutate('LED Sanca', (d) => {
                        d.architecture.ceiling.ledOn = e.target.checked;
                      })
                    }
                  />
                  LED da Sanca
                </label>
                <input
                  type="color"
                  value={project.architecture.ceiling.ledColor}
                  onChange={(e) =>
                    mutate('Cor LED Sanca', (d) => {
                      d.architecture.ceiling.ledColor = e.target.value;
                    })
                  }
                  className="w-8 h-6 rounded border border-[var(--border)] bg-transparent cursor-pointer"
                  aria-label="Cor do LED da sanca"
                />
              </div>

              {project.lighting.circuits.map((c) => (
                <div key={c.id} className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      mutate(`Circuito ${c.name}`, (d) => {
                        const target = d.lighting.circuits.find((x) => x.id === c.id);
                        if (target) target.on = !target.on;
                      })
                    }
                    className={`studio-btn !py-1 !px-2 w-28 shrink-0 !justify-between ${c.on ? 'active' : ''}`}
                  >
                    <span>{c.name}</span>
                    <span className="text-[10px]">{c.on ? 'ON' : 'OFF'}</span>
                  </button>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    disabled={!c.on}
                    value={c.dimmer}
                    onChange={(e) =>
                      mutate(`Dimmer ${c.name}`, (d) => {
                        const target = d.lighting.circuits.find((x) => x.id === c.id);
                        if (target) target.dimmer = Number(e.target.value);
                      })
                    }
                    className="flex-1"
                    aria-label={`Dimmer ${c.name}`}
                  />
                </div>
              ))}
            </div>

            {/* Photometric Fixtures */}
            <div className="studio-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Luminárias ({project.lighting.fixtures.length})
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {FIXTURE_DEFS.slice(0, 6).map((fd) => (
                  <button
                    key={fd.type}
                    type="button"
                    onClick={() => addFixture(fd.type)}
                    className="studio-btn !py-1 !px-1.5 !text-[10.5px] !justify-start"
                  >
                    <Plus size={11} /> {fd.name.replace(' Embutida', '').replace(' Decorativo', '')}
                  </button>
                ))}
              </div>

              {activeFixture && (
                <div className="rounded-lg bg-[var(--bg)] border border-[var(--accent)]/50 p-2 flex flex-col gap-2 mt-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{activeFixture.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        mutate('Remover luminária', (d) => {
                          d.lighting.fixtures = d.lighting.fixtures.filter((x) => x.id !== activeFixture.id);
                        });
                        selectFixture(null);
                      }}
                      className="text-rose-300 text-[11px]"
                    >
                      Excluir
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="studio-label">
                      Lumens ({activeFixture.lumens} lm)
                      <input
                        type="range"
                        min={100}
                        max={3000}
                        step={50}
                        value={activeFixture.lumens}
                        onChange={(e) =>
                          mutate('Lumens', (d) => {
                            const f = d.lighting.fixtures.find((x) => x.id === activeFixture.id);
                            if (f) f.lumens = Number(e.target.value);
                          })
                        }
                      />
                    </label>
                    <label className="studio-label">
                      Kelvin ({activeFixture.kelvin}K)
                      <input
                        type="range"
                        min={2000}
                        max={6500}
                        step={100}
                        value={activeFixture.kelvin}
                        onChange={(e) =>
                          mutate('Temperatura K', (d) => {
                            const f = d.lighting.fixtures.find((x) => x.id === activeFixture.id);
                            if (f) {
                              f.kelvin = Number(e.target.value);
                              f.color = kelvinToHex(f.kelvin);
                              f.useCustomColor = false;
                            }
                          })
                        }
                      />
                    </label>
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                {project.lighting.fixtures.map((f) => (
                  <div key={f.id} className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => selectFixture(f.id)}
                      className={`studio-btn flex-1 !justify-start !py-1 !text-[11px] truncate ${
                        f.id === selectedFixtureId ? 'active' : ''
                      }`}
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: f.color }} />
                      <span className="truncate">{f.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        mutate(`Alternar ${f.name}`, (d) => {
                          const x = d.lighting.fixtures.find((i) => i.id === f.id);
                          if (x) x.on = !x.on;
                        })
                      }
                      className={`studio-btn !py-1 !px-2 !text-[10px] ${f.on ? 'active' : ''}`}
                    >
                      {f.on ? 'ON' : 'OFF'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Continuous LED Strips */}
            <div className="studio-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Fitas LED ({project.lighting.ledStrips.length})
                </span>
                <button type="button" onClick={() => addLedStrip(null)} className="studio-btn !py-1 !px-2 !text-[11px]">
                  + Fita LED
                </button>
              </div>
              {project.lighting.ledStrips.map((st) => (
                <div
                  key={st.id}
                  onClick={() => selectStrip(st.id)}
                  className={`rounded-lg p-2 border cursor-pointer flex flex-col gap-1.5 ${
                    st.id === selectedStripId ? 'border-[var(--accent)] bg-[var(--accent-soft)]' : 'border-[var(--border)] bg-[var(--bg)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium truncate">{st.name}</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={st.color}
                        onChange={(e) =>
                          mutate('Cor Fita LED', (d) => {
                            const x = d.lighting.ledStrips.find((i) => i.id === st.id);
                            if (x) x.color = e.target.value;
                          })
                        }
                        className="w-6 h-5 rounded bg-transparent border border-[var(--border)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          mutate('Remover Fita LED', (d) => {
                            d.lighting.ledStrips = d.lighting.ledStrips.filter((i) => i.id !== st.id);
                          });
                        }}
                        className="text-rose-300 text-[11px]"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={st.effect}
                      onChange={(e) =>
                        mutate('Efeito Fita LED', (d) => {
                          const x = d.lighting.ledStrips.find((i) => i.id === st.id);
                          if (x) x.effect = e.target.value as typeof x.effect;
                        })
                      }
                      className="studio-input !py-1 !text-[11px]"
                    >
                      <option value="static">Cor Fixa</option>
                      <option value="rainbow">Arco-íris</option>
                      <option value="breathe">Respiração</option>
                      <option value="chase">Sequencial</option>
                      <option value="wave">Ondas</option>
                    </select>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={st.power}
                      onChange={(e) =>
                        mutate('Potência Fita LED', (d) => {
                          const x = d.lighting.ledStrips.find((i) => i.id === st.id);
                          if (x) x.power = Number(e.target.value);
                        })
                      }
                      title={`Potência ${st.power}%`}
                    />
                  </div>
                </div>
              ))}
              {activeStrip && <span className="sr-only">{activeStrip.name}</span>}
            </div>
          </>
        )}

        {/* ======================== TAB 4: SCENE, AUDIT, CAMERAS, SLOTS ======================== */}
        {inspectorTab === 'scene' && (
          <>
            {/* Architectural & Ergonomics Auditor */}
            <div className="studio-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                  {issues.length === 0 ? (
                    <CheckCircle2 size={13} className="text-emerald-400" />
                  ) : (
                    <AlertTriangle size={13} className="text-amber-400" />
                  )}
                  Auditor da Cena ({issues.length})
                </span>
                <button
                  type="button"
                  onClick={toggleErgonomics}
                  className={`studio-btn !py-1 !px-2 !text-[10.5px] ${showErgonomics ? 'active' : ''}`}
                >
                  Raio-X 60cm
                </button>
              </div>
              {issues.length === 0 ? (
                <p className="text-xs text-emerald-300">
                  Sem colisões, bloqueios de porta ou conflitos entre arandelas e quadros!
                </p>
              ) : (
                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                  {issues.map((iss) => (
                    <button
                      key={iss.id}
                      type="button"
                      onClick={() => {
                        if (iss.itemId) selectItem(iss.itemId);
                        else if (iss.fixtureId) selectFixture(iss.fixtureId);
                      }}
                      className="text-left rounded-lg p-2 bg-rose-500/10 border border-rose-400/25 hover:border-rose-400 text-[11px]"
                    >
                      <div className="font-semibold text-rose-200">{iss.title}</div>
                      <div className="text-[var(--muted)]">{iss.detail}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Camera Bookmarks */}
            <div className="studio-card flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  Câmeras Salvas ({project.cameras.length})
                </span>
                <button type="button" onClick={onCaptureBookmark} className="studio-btn !py-1 !px-2 !text-[11px]">
                  <Camera size={12} /> Salvar Vista
                </button>
              </div>
              <div className="flex flex-col gap-1">
                {project.cameras.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => onFlyToCamera(cam.position, cam.target)}
                    className="studio-btn !justify-start !py-1.5"
                  >
                    <Camera size={12} className="text-[var(--accent)]" /> {cam.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Local Version Slots A/B/C/D (IndexedDB!) */}
            <div className="studio-card flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Comparar Versões Locais (IndexedDB)
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(['A', 'B', 'C', 'D'] as const).map((slot) => (
                  <div key={slot} className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => saveToSlot(slot)}
                      className="studio-btn !px-2 !py-1 !text-[11px]"
                      title={`Gravar versão atual no Slot ${slot}`}
                    >
                      Gravar {slot}
                    </button>
                    <button
                      type="button"
                      disabled={!slots[slot]}
                      onClick={() => loadFromSlot(slot)}
                      className="studio-btn flex-1 !px-1.5 !py-1 !text-[11px] truncate"
                      title={slots[slot]?.name ?? 'Vazio'}
                    >
                      {slots[slot] ? `Abrir ${slot}` : '—'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Scene Objects Layer Tree */}
            <div className="studio-card flex flex-col gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--muted)]">
                Objetos na Cena ({project.items.length})
              </span>
              <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
                {[...project.items].reverse().map((item) => (
                  <div key={item.id} className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => selectItem(item.id)}
                      className={`studio-btn flex-1 !justify-start !py-1 !text-[11px] truncate ${
                        selectedIds.includes(item.id) ? 'active' : ''
                      }`}
                    >
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: item.color }} />
                      <span className="truncate">{item.name || item.type}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        mutate('Alternar bloqueio', (d) => {
                          const x = d.items.find((i) => i.id === item.id);
                          if (x) x.locked = !x.locked;
                        })
                      }
                      className="studio-btn !py-1 !px-2"
                      aria-label={item.locked ? 'Desbloquear' : 'Bloquear'}
                    >
                      {item.locked ? <Lock size={11} /> : <Unlock size={11} />}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
};
