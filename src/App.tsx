import React, { useEffect, useRef, useState } from 'react';
import {
  Undo2,
  Redo2,
  Command,
  Download,
  FolderOpen,
  Maximize,
  Minimize,
  Sun,
  Moon,
  Grid3x3,
  Columns2,
  Eye,
  Footprints,
  Plane,
  Ruler,
} from 'lucide-react';
import { useProjectStore, ViewMode } from './core/store/useProjectStore';
import { Viewport3D, Viewport3DHandle } from './engine3d/Viewport3D';
import { Floorplan2D } from './plan2d/Floorplan2D';
import { CatalogSidebar } from './ui/panels/CatalogSidebar';
import { InspectorSidebar } from './ui/panels/InspectorSidebar';
import { CommandPaletteModal, ExportAndBomModal, TemplatesModal } from './ui/modals/StudioModals';
import { formatArea } from './core/units';
import { polygonArea } from './core/geometry2d';

export const App: React.FC = () => {
  const viewportRef = useRef<Viewport3DHandle>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileOpenRef = useRef<HTMLInputElement>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);

  const project = useProjectStore((s) => s.project);
  const viewMode = useProjectStore((s) => s.viewMode);
  const history = useProjectStore((s) => s.history);
  const future = useProjectStore((s) => s.future);
  const theme = useProjectStore((s) => s.theme);
  const wideMode = useProjectStore((s) => s.wideMode);
  const saveStatus = useProjectStore((s) => s.saveStatus);
  const toasts = useProjectStore((s) => s.toasts);

  const hydrate = useProjectStore((s) => s.hydrate);
  const setViewMode = useProjectStore((s) => s.setViewMode);
  const undo = useProjectStore((s) => s.undo);
  const redo = useProjectStore((s) => s.redo);
  const toggleTheme = useProjectStore((s) => s.toggleTheme);
  const toggleWideMode = useProjectStore((s) => s.toggleWideMode);
  const mutate = useProjectStore((s) => s.mutate);
  const importProjectJson = useProjectStore((s) => s.importProjectJson);
  const pushToast = useProjectStore((s) => s.pushToast);
  const addCameraBookmark = useProjectStore((s) => s.addCameraBookmark);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && /INPUT|TEXTAREA|SELECT/.test(target.tagName);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (cmdOpen) setCmdOpen(false);
        else if (exportOpen) setExportOpen(false);
        else if (templatesOpen) setTemplatesOpen(false);
        else if (useProjectStore.getState().viewMode === 'visit' || useProjectStore.getState().viewMode === 'noclip') {
          setViewMode('3d');
        } else {
          useProjectStore.getState().selectItem(null);
        }
        return;
      }
      if (inInput) return;

      const st = useProjectStore.getState();
      const k = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) st.redo();
        else st.undo();
      } else if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        st.redo();
      } else if ((e.ctrlKey || e.metaKey) && k === 'd') {
        e.preventDefault();
        st.duplicateSelected();
      } else if ((e.ctrlKey || e.metaKey) && k === 'c') {
        st.copySelected();
      } else if ((e.ctrlKey || e.metaKey) && k === 'v') {
        st.pasteClipboard();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selectedIds.length) {
          e.preventDefault();
          st.removeSelected();
        }
      } else if (e.key === '/' && !e.ctrlKey) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (st.viewMode !== 'visit' && st.viewMode !== 'noclip') {
        if (k === 'g') st.setGizmoMode('translate');
        else if (k === 'r') st.setGizmoMode('rotate');
        else if (k === 's' && !e.ctrlKey && !e.metaKey) st.setGizmoMode('scale');
        else if (k === '1') st.setViewMode('2d');
        else if (k === '2') st.setViewMode('3d');
        else if (k === '3') st.setViewMode('split');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cmdOpen, exportOpen, templatesOpen, setViewMode]);

  const handleOpenFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const json = JSON.parse(await file.text());
      importProjectJson(json);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Arquivo JSON inválido', 'error');
    }
  };

  const cycleUnits = () => {
    const order = ['m', 'cm', 'mm'] as const;
    const next = order[(order.indexOf(project.unitDisplay) + 1) % order.length];
    mutate(`Unidade: ${next}`, (d) => {
      d.unitDisplay = next;
    });
  };

  const isImmersive = viewMode === 'visit' || viewMode === 'noclip';
  const area = polygonArea(project.architecture.vertices);

  const VIEW_TABS: Array<{ id: ViewMode; label: string; icon: React.ReactNode }> = [
    { id: '2d', label: '2D Planta', icon: <Grid3x3 size={13} /> },
    { id: '3d', label: '3D', icon: <Eye size={13} /> },
    { id: 'split', label: 'Split 2D+3D', icon: <Columns2 size={13} /> },
    { id: 'visit', label: 'Visita FPS', icon: <Footprints size={13} /> },
    { id: 'noclip', label: 'Noclip', icon: <Plane size={13} /> },
  ];

  return (
    <div className="h-full w-full flex flex-col overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      {/* Compact 48px Single-Row Studio Header */}
      {!isImmersive && (
        <header className="h-12 shrink-0 border-b border-[var(--border)] bg-[var(--surface)] px-3 flex items-center justify-between gap-2">
          {/* Brand + Editable Project Name */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex items-center gap-1.5 font-extrabold tracking-wider text-sm shrink-0">
              <span>STUDIO</span>
              <span className="text-[var(--accent)]">ROOM</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent)]/30">
                2.0
              </span>
            </div>
            <input
              type="text"
              value={project.name}
              onChange={(e) =>
                mutate('Renomear projeto', (d) => {
                  d.name = e.target.value;
                })
              }
              aria-label="Nome do projeto"
              className="hidden md:block bg-transparent border border-transparent hover:border-[var(--border)] focus:border-[var(--accent)] rounded px-2 py-0.5 text-xs font-medium w-44 truncate"
            />
            <span className="hidden lg:inline text-[11px] text-[var(--muted)] shrink-0">
              {formatArea(area)} · {saveStatus}
            </span>
          </div>

          {/* Center View Mode Switcher */}
          <nav
            role="tablist"
            aria-label="Modos de visualização"
            className="flex items-center gap-1 rounded-lg bg-[var(--bg)] p-0.5 border border-[var(--border)]"
          >
            {VIEW_TABS.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={viewMode === v.id}
                onClick={() => setViewMode(v.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                  viewMode === v.id
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] font-semibold'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {v.icon}
                <span className="hidden sm:inline">{v.label}</span>
              </button>
            ))}
          </nav>

          {/* Right Action Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={undo}
              disabled={!history.length}
              className="studio-btn !px-2"
              title={history.length ? `Desfazer: ${history[history.length - 1].label} (Ctrl+Z)` : 'Desfazer'}
              aria-label="Desfazer"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              onClick={redo}
              disabled={!future.length}
              className="studio-btn !px-2"
              title={future.length ? `Refazer: ${future[0].label} (Ctrl+Y)` : 'Refazer'}
              aria-label="Refazer"
            >
              <Redo2 size={14} />
            </button>
            <button
              type="button"
              onClick={cycleUnits}
              className="studio-btn !px-2"
              title="Alternar unidade de medida (m / cm / mm)"
              aria-label="Alternar unidade de medida"
            >
              <Ruler size={13} /> {project.unitDisplay}
            </button>
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              className="studio-btn !px-2 hidden xl:inline-flex"
              title="Paleta de Comandos (Ctrl+K)"
              aria-label="Abrir busca rápida"
            >
              <Command size={13} /> Ctrl+K
            </button>
            <button
              type="button"
              onClick={() => fileOpenRef.current?.click()}
              className="studio-btn !px-2"
              title="Abrir projeto JSON (compatível v1–v2)"
              aria-label="Abrir projeto JSON"
            >
              <FolderOpen size={14} />
            </button>
            <input ref={fileOpenRef} type="file" accept=".json,application/json" hidden onChange={handleOpenFile} />
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="studio-btn primary"
              title="Exportar Foto 4K, Prancha PDF, Quantitativo BOM ou GLB"
            >
              <Download size={14} /> <span className="hidden sm:inline">Exportar</span>
            </button>
            <button
              type="button"
              onClick={toggleWideMode}
              className="studio-btn !px-2"
              title={wideMode ? 'Mostrar painéis' : 'Tela ampla'}
              aria-label="Alternar tela ampla"
            >
              {wideMode ? <Minimize size={14} /> : <Maximize size={14} />}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="studio-btn !px-2"
              title="Alternar tema escuro / claro"
              aria-label="Alternar tema"
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>
        </header>
      )}

      {/* Main Viewport-First Workspace (>75% canvas area!) */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {!isImmersive && !wideMode && (
          <CatalogSidebar searchInputRef={searchRef} onOpenTemplates={() => setTemplatesOpen(true)} />
        )}

        <section className="flex-1 min-w-0 h-full flex overflow-hidden relative">
          {(viewMode === '2d' || viewMode === 'split') && (
            <div className={viewMode === 'split' ? 'w-1/2 h-full border-r border-[var(--border)]' : 'w-full h-full'}>
              <Floorplan2D />
            </div>
          )}

          {viewMode !== '2d' && (
            <div className={viewMode === 'split' ? 'w-1/2 h-full' : 'w-full h-full'}>
              <Viewport3D ref={viewportRef} onOpenPhotoModal={() => setExportOpen(true)} />
            </div>
          )}
        </section>

        {!isImmersive && !wideMode && (
          <InspectorSidebar
            onFlyToCamera={(pos, target) => viewportRef.current?.flyTo(pos, target)}
            onCaptureBookmark={() => {
              const pose = viewportRef.current?.getCurrentPose();
              if (!pose) return;
              addCameraBookmark({
                name: `Vista ${project.cameras.length + 1}`,
                position: pose.position,
                target: pose.target,
                focalLengthMm: useProjectStore.getState().focalLengthMm,
                twoPoint: useProjectStore.getState().twoPointCamera,
              });
            }}
          />
        )}
      </main>

      {/* Non-overlapping Top-Right Accessible Toast Stack with Undo action */}
      <div
        className="fixed top-14 right-4 z-50 flex flex-col gap-2 pointer-events-none"
        aria-live="polite"
        role="status"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)]/95 px-3.5 py-2 text-xs shadow-xl backdrop-blur-md"
          >
            <span>{t.text}</span>
            {t.canUndo && (
              <button
                type="button"
                onClick={undo}
                className="text-[var(--accent)] font-semibold hover:underline cursor-pointer"
              >
                Desfazer
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Modals */}
      <ExportAndBomModal open={exportOpen} onClose={() => setExportOpen(false)} viewportRef={viewportRef} />
      <TemplatesModal open={templatesOpen} onClose={() => setTemplatesOpen(false)} />
      <CommandPaletteModal
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onOpenExport={() => setExportOpen(true)}
        onOpenTemplates={() => setTemplatesOpen(true)}
      />
    </div>
  );
};
