import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Move,
  RotateCw,
  Maximize2,
  Orbit,
  Home,
  ArrowUpFromLine,
  Eye,
  Sun,
  Moon,
  Sparkles,
  Camera,
  DoorOpen,
  Blinds,
  Armchair,
  BedDouble,
  LogOut,
  MousePointerClick,
  Layers,
} from 'lucide-react';
import { StudioEngine3D } from './StudioEngine3D';
import { useProjectStore } from '../core/store/useProjectStore';

export interface Viewport3DHandle {
  capturePhoto: (w: number, h: number) => Promise<Blob | null>;
  getExportRoot: () => import('three').Group | null;
  flyTo: (pos: [number, number, number], target: [number, number, number]) => void;
  getCurrentPose: () => { position: [number, number, number]; target: [number, number, number] } | null;
  resetCamera: (preset?: 'home' | 'top' | 'front') => void;
}

export const Viewport3D = React.forwardRef<Viewport3DHandle, { onOpenPhotoModal: () => void }>(
  ({ onOpenPhotoModal }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<StudioEngine3D | null>(null);
    const [crosshairLabel, setCrosshairLabel] = useState<string | null>(null);
    const [pointerLocked, setPointerLocked] = useState(false);

    const project = useProjectStore((s) => s.project);
    const viewMode = useProjectStore((s) => s.viewMode);
    const gizmoMode = useProjectStore((s) => s.gizmoMode);
    const wallMode = useProjectStore((s) => s.wallMode);
    const quality = useProjectStore((s) => s.quality);
    const showRoofIn3D = useProjectStore((s) => s.showRoofIn3D);
    const focalLengthMm = useProjectStore((s) => s.focalLengthMm);
    const twoPointCamera = useProjectStore((s) => s.twoPointCamera);
    const isometric = useProjectStore((s) => s.isometric);
    const selectedIds = useProjectStore((s) => s.selectedIds);
    const snapStep = useProjectStore((s) => s.snapStep);
    const telemetry = useProjectStore((s) => s.telemetry);

    const setGizmoMode = useProjectStore((s) => s.setGizmoMode);
    const cycleWallMode = useProjectStore((s) => s.cycleWallMode);
    const cycleQuality = useProjectStore((s) => s.cycleQuality);
    const toggleIsometric = useProjectStore((s) => s.toggleIsometric);
    const toggleTwoPointCamera = useProjectStore((s) => s.toggleTwoPointCamera);
    const toggleShowRoofIn3D = useProjectStore((s) => s.toggleShowRoofIn3D);
    const setViewMode = useProjectStore((s) => s.setViewMode);
    const applyLightingPreset = useProjectStore((s) => s.applyLightingPreset);
    const toggleDoorOpen = useProjectStore((s) => s.toggleDoorOpen);
    const toggleBlinds = useProjectStore((s) => s.toggleBlinds);

    useImperativeHandle(ref, () => ({
      capturePhoto: (w, h) => engineRef.current?.captureHighResPhoto(w, h) ?? Promise.resolve(null),
      getExportRoot: () => engineRef.current?.getExportSceneRoot() ?? null,
      flyTo: (p, t) => engineRef.current?.flyToCamera(p, t),
      getCurrentPose: () => engineRef.current?.getCurrentCameraPose() ?? null,
      resetCamera: (preset) => engineRef.current?.resetOrbitCamera(preset),
    }));

    useEffect(() => {
      if (!containerRef.current) return;
      const engine = new StudioEngine3D(containerRef.current, {
        onSelectItem: (id, additive) => useProjectStore.getState().selectItem(id, additive),
        onHoverItem: (id) => useProjectStore.getState().setHovered(id),
        onTransformEnd: (id, patch) => useProjectStore.getState().updateItem(id, patch, 'Mover/Girar no 3D'),
        onInteractiveHit: (data) => {
          const st = useProjectStore.getState();
          if (data.type === 'door') st.toggleDoorOpen(data.openingId);
          else if (data.type === 'blinds') st.toggleBlinds(data.openingId);
          else if (data.type === 'sit') engine.seatAt('chair');
          else if (data.type === 'bed') engine.seatAt('bed');
          else if (data.type === 'fixture' && data.fixtureId) {
            st.mutate('Alternar luminária', (d) => {
              const f = d.lighting.fixtures.find((x) => x.id === data.fixtureId);
              if (f) f.on = !f.on;
            });
          }
        },
        onCrosshairHover: (label) => setCrosshairLabel(label),
        onTelemetry: (stats) => useProjectStore.getState().setTelemetry(stats),
        onPointerLockChange: (locked) => setPointerLocked(locked),
      });
      engineRef.current = engine;
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    }, []);

    useEffect(() => {
      engineRef.current?.syncState(project, {
        viewMode,
        gizmoMode,
        wallMode,
        quality,
        showRoofIn3D,
        focalLengthMm,
        twoPointCamera,
        isometric,
        selectedId: selectedIds[0] ?? null,
        snapStep,
      });
    }, [
      project,
      viewMode,
      gizmoMode,
      wallMode,
      quality,
      showRoofIn3D,
      focalLengthMm,
      twoPointCamera,
      isometric,
      selectedIds,
      snapStep,
    ]);

    const isNight = project.lighting.hour < 6 || project.lighting.hour >= 19;
    const isFirstPerson = viewMode === 'visit' || viewMode === 'noclip';

    return (
      <div
        className="relative w-full h-full overflow-hidden bg-[#14161e] select-none"
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
        }}
        onDrop={(e) => {
          e.preventDefault();
          const type = e.dataTransfer.getData('text/plain');
          if (type) useProjectStore.getState().addFurniture(type);
        }}
      >
        <div ref={containerRef} className="w-full h-full" />

        {/* Telemetry pill (top-left, crisp dark glass) */}
        <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 rounded-lg bg-[#161822]/85 border border-white/10 px-2.5 py-1 text-[11px] text-[#cfd3e3] backdrop-blur-md">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="font-medium text-white">{telemetry.fps} FPS</span>
          <span className="text-white/30">·</span>
          <span>{telemetry.drawCalls} draws</span>
          <span className="text-white/30">·</span>
          <span>{(telemetry.triangles / 1000).toFixed(1)}k tris</span>
        </div>

        {/* Standard 3D Single-Row Sleek Dark Glass Floating HUD (bottom center) */}
        {!isFirstPerson && (
          <div
            className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1 rounded-xl bg-[#171923]/92 border border-white/12 p-1 shadow-2xl backdrop-blur-md max-w-[96%] overflow-x-auto"
            role="toolbar"
            aria-label="Controles da câmera e edição 3D"
          >
            <button
              type="button"
              onClick={() => setGizmoMode('orbit')}
              className={`hud-pill ${gizmoMode === 'orbit' ? 'active' : ''}`}
              title="Orbitar livremente sem selecionar (Alt)"
              aria-label="Modo Orbitar"
            >
              <Orbit size={14} /> Orbitar
            </button>
            <button
              type="button"
              onClick={() => setGizmoMode('translate')}
              className={`hud-pill ${gizmoMode === 'translate' ? 'active' : ''}`}
              title="Mover objeto nos eixos X/Y/Z (G)"
              aria-label="Gizmo Mover"
            >
              <Move size={14} /> Mover
            </button>
            <button
              type="button"
              onClick={() => setGizmoMode('rotate')}
              className={`hud-pill ${gizmoMode === 'rotate' ? 'active' : ''}`}
              title="Rotacionar objeto (R)"
              aria-label="Gizmo Girar"
            >
              <RotateCw size={14} /> Girar
            </button>
            <button
              type="button"
              onClick={() => setGizmoMode('scale')}
              className={`hud-pill ${gizmoMode === 'scale' ? 'active' : ''}`}
              title="Redimensionar objeto (S)"
              aria-label="Gizmo Escalar"
            >
              <Maximize2 size={14} /> Escalar
            </button>

            <span className="w-px h-5 bg-white/12 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => engineRef.current?.resetOrbitCamera('home')}
              className="hud-pill"
              title="Enquadrar ambiente"
              aria-label="Enquadrar câmera"
            >
              <Home size={14} />
            </button>
            <button
              type="button"
              onClick={cycleWallMode}
              className="hud-pill"
              title="Alternar corte automático das paredes"
              aria-label="Modo de paredes"
            >
              <Layers size={14} />{' '}
              {wallMode === 'auto' ? 'Paredes Auto' : wallMode === 'full' ? 'Completas' : 'Cortadas'}
            </button>
            <button
              type="button"
              onClick={toggleShowRoofIn3D}
              className={`hud-pill ${showRoofIn3D ? 'active' : ''}`}
              title="Mostrar/ocultar forro completo no 3D"
              aria-label="Alternar forro completo"
            >
              <ArrowUpFromLine size={14} /> Forro
            </button>
            <button
              type="button"
              onClick={toggleTwoPointCamera}
              className={`hud-pill ${twoPointCamera ? 'active' : ''}`}
              title="Correção de verticais arquitetônicas (Perspectiva 2 Pontos)"
              aria-label="Perspectiva 2 pontos"
            >
              2-Pt
            </button>
            <button
              type="button"
              onClick={toggleIsometric}
              className={`hud-pill ${isometric ? 'active' : ''}`}
              title="Alternar Perspectiva / Isométrica"
              aria-label="Vista isométrica"
            >
              <Eye size={14} /> {isometric ? 'Iso' : `${focalLengthMm}mm`}
            </button>

            <span className="w-px h-5 bg-white/12 mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => applyLightingPreset(isNight ? 'day' : 'gamer')}
              className="hud-pill"
              title="Alternar Dia / Gamer"
              aria-label="Alternar Dia e Noite"
            >
              {isNight ? <Moon size={14} /> : <Sun size={14} />}
              {isNight ? 'Noite' : 'Dia'}
            </button>
            <button
              type="button"
              onClick={cycleQuality}
              className="hud-pill"
              title="Perfil gráfico (Baixo / Médio / Alto / Ultra)"
              aria-label="Qualidade gráfica"
            >
              <Sparkles size={14} /> {quality.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onOpenPhotoModal}
              className="hud-pill !bg-[#a99af4] !text-[#141222] !font-semibold hover:!bg-[#bdb0ff]"
              title="Renderizar e exportar Foto 2K/4K"
              aria-label="Exportar Foto 4K"
            >
              <Camera size={14} /> Foto 4K
            </button>
          </div>
        )}

        {/* First-Person Visit / Noclip Interactive Overlay */}
        {isFirstPerson && (
          <>
            {/* Top Bar */}
            <div className="absolute top-3 right-3 flex items-center gap-1.5 rounded-xl bg-[#161822]/90 border border-white/12 p-1.5 backdrop-blur-md">
              <button
                type="button"
                onClick={() => engineRef.current?.requestPointerLock()}
                className={`hud-pill ${pointerLocked ? 'active' : ''}`}
                title="Travar mouse livre estilo FPS (Esc para soltar)"
              >
                <MousePointerClick size={14} /> {pointerLocked ? 'Mouse FPS Ativo' : 'Mouse Livre (FPS)'}
              </button>
              <button type="button" onClick={() => toggleDoorOpen()} className="hud-pill">
                <DoorOpen size={14} /> Porta
              </button>
              <button type="button" onClick={() => toggleBlinds()} className="hud-pill">
                <Blinds size={14} /> Persiana
              </button>
              <button
                type="button"
                onClick={() => applyLightingPreset(isNight ? 'day' : 'gamer')}
                className="hud-pill"
              >
                {isNight ? <Sun size={14} /> : <Moon size={14} />} {isNight ? 'Dia' : 'Gamer'}
              </button>
              {viewMode === 'visit' && (
                <>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.seatAt('chair')}
                    className="hud-pill"
                  >
                    <Armchair size={14} /> Sentar
                  </button>
                  <button
                    type="button"
                    onClick={() => engineRef.current?.seatAt('bed')}
                    className="hud-pill"
                  >
                    <BedDouble size={14} /> Cama
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setViewMode(viewMode === 'noclip' ? 'visit' : 'noclip')}
                className={`hud-pill ${viewMode === 'noclip' ? 'active' : ''}`}
              >
                {viewMode === 'noclip' ? 'Caminhar' : 'Voar (Noclip)'}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className="hud-pill !bg-rose-500/20 !text-rose-200 border border-rose-400/30"
              >
                <LogOut size={14} /> Sair
              </button>
            </div>

            {/* Interactive Crosshair */}
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-2">
              <div
                className={`w-3 h-3 rounded-full border-2 transition-transform ${
                  crosshairLabel
                    ? 'scale-125 border-[#a99af4] bg-[#a99af4]/40'
                    : 'border-white/80 bg-transparent'
                }`}
              />
              {crosshairLabel && (
                <span className="rounded-md bg-[#161822]/90 border border-[#a99af4]/50 px-2.5 py-1 text-xs font-medium text-[#ede8ff] shadow-lg">
                  [Clique / E] {crosshairLabel}
                </span>
              )}
            </div>

            {/* Bottom Movement Hint & Touch Pad */}
            <div className="absolute bottom-3 left-3 flex items-end gap-3">
              <div className="grid grid-cols-3 gap-1 bg-[#161822]/85 border border-white/10 p-1.5 rounded-xl backdrop-blur-md">
                <div />
                <button
                  type="button"
                  aria-label="Andar frente"
                  onPointerDown={() => engineRef.current?.setWalkKey('w', true)}
                  onPointerUp={() => engineRef.current?.setWalkKey('w', false)}
                  onPointerLeave={() => engineRef.current?.setWalkKey('w', false)}
                  className="w-9 h-9 rounded-lg bg-white/10 text-white hover:bg-[#a99af4]/30"
                >
                  ↑
                </button>
                <div />
                <button
                  type="button"
                  aria-label="Andar esquerda"
                  onPointerDown={() => engineRef.current?.setWalkKey('a', true)}
                  onPointerUp={() => engineRef.current?.setWalkKey('a', false)}
                  onPointerLeave={() => engineRef.current?.setWalkKey('a', false)}
                  className="w-9 h-9 rounded-lg bg-white/10 text-white hover:bg-[#a99af4]/30"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label="Andar trás"
                  onPointerDown={() => engineRef.current?.setWalkKey('s', true)}
                  onPointerUp={() => engineRef.current?.setWalkKey('s', false)}
                  onPointerLeave={() => engineRef.current?.setWalkKey('s', false)}
                  className="w-9 h-9 rounded-lg bg-white/10 text-white hover:bg-[#a99af4]/30"
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label="Andar direita"
                  onPointerDown={() => engineRef.current?.setWalkKey('d', true)}
                  onPointerUp={() => engineRef.current?.setWalkKey('d', false)}
                  onPointerLeave={() => engineRef.current?.setWalkKey('d', false)}
                  className="w-9 h-9 rounded-lg bg-white/10 text-white hover:bg-[#a99af4]/30"
                >
                  →
                </button>
              </div>
              <div className="pointer-events-none rounded-xl bg-[#161822]/85 border border-white/10 px-3 py-2 text-[11px] text-[#cfd3e3] backdrop-blur-md">
                <strong className="text-white">
                  {viewMode === 'noclip' ? 'WASD Voar · Q/E Subir/Descer' : 'WASD Caminhar · Shift Correr · Ctrl Agachar'}
                </strong>
                <div>Clique em &quot;Mouse Livre (FPS)&quot; ou arraste para olhar · Mire e clique em portas/persianas/móveis.</div>
              </div>
            </div>
          </>
        )}
      </div>
    );
  },
);
