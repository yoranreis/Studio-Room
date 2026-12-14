import React, { useMemo, useState } from 'react';
import {
  X,
  Camera,
  FileText,
  Box,
  Archive,
  Download,
  Search,
  LayoutTemplate,
} from 'lucide-react';
import { useProjectStore } from '../../core/store/useProjectStore';
import { calculateProjectBOM } from '../../io/bomCalculator';
import {
  downloadBlob,
  exportProjectJSON,
  exportSceneGLB,
  exportStudioRoomZip,
  exportTechnicalBlueprintPDF,
} from '../../io/exporters';
import { formatArea, formatLength } from '../../core/units';
import { ROOM_TEMPLATES } from '../../core/presets/templates';
import { CATALOG } from '../../catalog/registry';
import { Viewport3DHandle } from '../../engine3d/Viewport3D';

export const ExportAndBomModal: React.FC<{
  open: boolean;
  onClose: () => void;
  viewportRef: React.RefObject<Viewport3DHandle | null>;
}> = ({ open, onClose, viewportRef }) => {
  const project = useProjectStore((s) => s.project);
  const pushToast = useProjectStore((s) => s.pushToast);
  const [photoPreset, setPhotoPreset] = useState<'1080p' | '4k' | 'reels' | 'square'>('4k');
  const [rendering, setRendering] = useState(false);

  const bom = useMemo(() => calculateProjectBOM(project), [project]);
  if (!open) return null;

  const PRESETS = {
    '1080p': { label: 'Full HD 16:9 (1920×1080)', w: 1920, h: 1080 },
    '4k': { label: 'Ultra HD 4K 16:9 (3840×2160)', w: 3840, h: 2160 },
    reels: { label: 'Vertical Reels/TikTok 9:16 (1080×1920)', w: 1080, h: 1920 },
    square: { label: 'Feed Quadrado 1:1 (2048×2048)', w: 2048, h: 2048 },
  };

  const handlePhotoExport = async () => {
    const p = PRESETS[photoPreset];
    setRendering(true);
    try {
      const blob = await viewportRef.current?.capturePhoto(p.w, p.h);
      if (blob) {
        downloadBlob(blob, `studio-room-${photoPreset}.png`);
        pushToast(`Foto ${p.w}×${p.h} exportada!`, 'success');
      } else {
        pushToast('Abra a vista 3D para capturar a foto.', 'warning');
      }
    } finally {
      setRendering(false);
    }
  };

  const handleGLBExport = async () => {
    const root = viewportRef.current?.getExportRoot();
    if (!root) {
      pushToast('Abra a vista 3D para exportar em GLB.', 'warning');
      return;
    }
    await exportSceneGLB(root, project.name);
    pushToast('Cena 3D exportada em .glb!', 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm grid place-items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Exportar projeto e quantitativo de materiais"
    >
      <div className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold m-0">Exportação Profissional & Quantitativo (BOM)</h2>
            <p className="text-xs text-[var(--muted)] m-0 mt-0.5">
              Render 4K sem gizmos, prancha técnica vetorial PDF, arquivo 3D `.glb` e lista automática de materiais.
            </p>
          </div>
          <button type="button" onClick={onClose} className="studio-btn !p-1.5" aria-label="Fechar modal">
            <X size={16} />
          </button>
        </div>

        {/* High-Res Photo Capture */}
        <div className="studio-card flex flex-col gap-2.5">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
            1. Foto Studio em Alta Resolução
          </span>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={photoPreset}
              onChange={(e) => setPhotoPreset(e.target.value as typeof photoPreset)}
              className="studio-input flex-1"
            >
              {Object.entries(PRESETS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={rendering}
              onClick={handlePhotoExport}
              className="studio-btn primary"
            >
              <Camera size={14} /> {rendering ? 'Renderizando...' : 'Capturar PNG'}
            </button>
          </div>
        </div>

        {/* Technical & 3D Exports */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() => {
              exportTechnicalBlueprintPDF(project);
              pushToast('Prancha Técnica PDF gerada!', 'success');
            }}
            className="studio-btn flex-col !py-3"
          >
            <FileText size={18} className="text-[var(--accent)]" />
            <span>Prancha PDF</span>
          </button>
          <button type="button" onClick={handleGLBExport} className="studio-btn flex-col !py-3">
            <Box size={18} className="text-emerald-400" />
            <span>Exportar .GLB</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportStudioRoomZip(project);
              pushToast('Pacote .studioroom.zip salvo!', 'success');
            }}
            className="studio-btn flex-col !py-3"
          >
            <Archive size={18} className="text-sky-400" />
            <span>Pacote .ZIP</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportProjectJSON(project);
              pushToast('Projeto JSON salvo!', 'success');
            }}
            className="studio-btn flex-col !py-3"
          >
            <Download size={18} className="text-amber-400" />
            <span>JSON v2.0</span>
          </button>
        </div>

        {/* Automatic Bill of Materials (BOM) */}
        <div className="studio-card flex flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)]">
            Quantitativo Automático de Obra (Estimativa)
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
              <div className="text-[var(--muted)] text-[10.5px]">Piso (+10% perda)</div>
              <div className="text-sm font-bold mt-0.5">{formatArea(bom.floorWithWasteM2)}</div>
              <div className="text-[10px] text-[var(--muted)]">Líquido: {formatArea(bom.floorAreaM2)}</div>
            </div>
            <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
              <div className="text-[var(--muted)] text-[10.5px]">Tinta (2 demãos)</div>
              <div className="text-sm font-bold mt-0.5">{bom.paintLiters2Coats.toFixed(1)} L</div>
              <div className="text-[10px] text-[var(--muted)]">{formatArea(bom.wallPaintAreaM2)} úteis</div>
            </div>
            <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
              <div className="text-[var(--muted)] text-[10.5px]">Fitas LED & Fonte</div>
              <div className="text-sm font-bold mt-0.5">{bom.ledTotalMeters.toFixed(2)} m</div>
              <div className="text-[10px] text-[var(--muted)]">Fonte mín. ~{bom.estimatedLedWatts} W</div>
            </div>
            <div className="rounded-lg bg-[var(--bg)] p-2.5 border border-[var(--border)]">
              <div className="text-[var(--muted)] text-[10.5px]">Rodapé & Iluminação</div>
              <div className="text-sm font-bold mt-0.5">{formatLength(bom.baseboardMeters)}</div>
              <div className="text-[10px] text-[var(--muted)]">{bom.totalFixtures} pontos de luz</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const TemplatesModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const loadTemplateProject = useProjectStore((s) => s.loadTemplateProject);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm grid place-items-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Escolher modelo de ambiente"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <LayoutTemplate size={18} className="text-[var(--accent)]" />
            <h2 className="text-base font-bold m-0">Modelos Prontos de Ambiente</h2>
          </div>
          <button type="button" onClick={onClose} className="studio-btn !p-1.5" aria-label="Fechar modelos">
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {ROOM_TEMPLATES.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => {
                loadTemplateProject(tpl.build(), 'Modelo carregado');
                onClose();
              }}
              className="text-left rounded-xl border border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] p-3.5 transition-colors cursor-pointer flex flex-col gap-1"
            >
              <strong className="text-sm text-[var(--ink)]">{tpl.name}</strong>
              <span className="text-xs text-[var(--accent)] font-medium">{tpl.dimensions}</span>
              <span className="text-[11.5px] text-[var(--muted)] leading-snug">{tpl.subtitle}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export const CommandPaletteModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onOpenExport: () => void;
  onOpenTemplates: () => void;
}> = ({ open, onClose, onOpenExport, onOpenTemplates }) => {
  const [q, setQ] = useState('');
  const addFurniture = useProjectStore((s) => s.addFurniture);
  const applyLightingPreset = useProjectStore((s) => s.applyLightingPreset);
  const setViewMode = useProjectStore((s) => s.setViewMode);

  if (!open) return null;

  const actions = [
    { id: 'v_2d', label: 'Alternar para Planta 2D', group: 'Vistas', run: () => setViewMode('2d') },
    { id: 'v_3d', label: 'Alternar para 3D Perspectiva', group: 'Vistas', run: () => setViewMode('3d') },
    { id: 'v_split', label: 'Abrir Vista Split (2D + 3D lado a lado)', group: 'Vistas', run: () => setViewMode('split') },
    { id: 'v_visit', label: 'Entrar no Modo Visita (FPS)', group: 'Vistas', run: () => setViewMode('visit') },
    { id: 'l_day', label: 'Iluminação: Cena Dia', group: 'Luz', run: () => applyLightingPreset('day') },
    { id: 'l_gamer', label: 'Iluminação: Cena Gamer (Noite RGB)', group: 'Luz', run: () => applyLightingPreset('gamer') },
    { id: 'l_sunset', label: 'Iluminação: Entardecer', group: 'Luz', run: () => applyLightingPreset('sunset') },
    { id: 'm_tpl', label: 'Abrir Modelos Prontos (Quarto em L, Gamer, Office)', group: 'Projeto', run: onOpenTemplates },
    { id: 'm_exp', label: 'Exportar Foto 4K / Prancha PDF / BOM / GLB', group: 'Projeto', run: onOpenExport },
    ...CATALOG.map((c) => ({
      id: `add_${c.type}`,
      label: `Inserir: ${c.name}`,
      group: c.category,
      run: () => addFurniture(c.type),
    })),
  ];

  const needle = q.trim().toLowerCase();
  const matches = needle
    ? actions.filter((a) => a.label.toLowerCase().includes(needle) || a.group.toLowerCase().includes(needle))
    : actions.slice(0, 12);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-start justify-center pt-[12vh] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3.5 py-2.5 border-b border-[var(--border)]">
          <Search size={15} className="text-[var(--muted)]" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Digite um comando, cena ou móvel para inserir..."
            className="flex-1 bg-transparent border-0 outline-none text-sm text-[var(--ink)]"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--surface-2)] text-[var(--muted)]">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5 flex flex-col gap-0.5">
          {matches.slice(0, 16).map((act) => (
            <button
              key={act.id}
              type="button"
              onClick={() => {
                act.run();
                onClose();
              }}
              className="flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs hover:bg-[var(--accent-soft)] text-[var(--ink)] cursor-pointer"
            >
              <span>{act.label}</span>
              <span className="text-[10px] text-[var(--muted)]">{act.group}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
