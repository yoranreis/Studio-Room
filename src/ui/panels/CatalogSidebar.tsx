import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  Star,
  Sparkles,
  Upload,
  LayoutTemplate,
  Plus,
  X,
} from 'lucide-react';
import { CATALOG, CatalogCategory } from '../../catalog/registry';
import { useProjectStore } from '../../core/store/useProjectStore';
import { formatLength } from '../../core/units';
import { importExternal3DFile } from '../../catalog/importer';
import { uid } from '../../core/schema/project.v2';

const CATEGORIES: CatalogCategory[] = [
  'Dormitório',
  'Setup gamer',
  'Estar',
  'Organização',
  'Decoração',
];

export const CatalogSidebar: React.FC<{
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenTemplates: () => void;
}> = ({ searchInputRef, onOpenTemplates }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('');
  const [favOnly, setFavOnly] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('studio-room-v2-favs') || '[]');
    } catch {
      return [];
    }
  });
  const fileRef = useRef<HTMLInputElement>(null);

  const unit = useProjectStore((s) => s.project.unitDisplay);
  const addFurniture = useProjectStore((s) => s.addFurniture);
  const mutate = useProjectStore((s) => s.mutate);
  const pushToast = useProjectStore((s) => s.pushToast);

  const toggleFav = (type: string) => {
    const next = favorites.includes(type) ? favorites.filter((x) => x !== type) : [...favorites, type];
    setFavorites(next);
    try {
      localStorage.setItem('studio-room-v2-favs', JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const filtered = useMemo(() => {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    const q = norm(query.trim());
    return CATALOG.filter((item) => {
      if (favOnly && !favorites.includes(item.type)) return false;
      if (category && item.category !== category) return false;
      if (!q) return true;
      const hay = norm(`${item.name} ${item.category} ${item.synonyms.join(' ')}`);
      return hay.includes(q);
    });
  }, [query, category, favOnly, favorites]);

  const handleImport3D = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      pushToast(`Importando ${file.name}...`, 'info');
      const res = await importExternal3DFile(file);
      mutate(`Importar 3D: ${res.name}`, (draft) => {
        draft.items.push({
          id: uid('it'),
          type: 'custom',
          name: res.name,
          x: 1.75,
          z: 1.75,
          lift: 0,
          w: res.w,
          d: res.d,
          h: res.h,
          angle: 0,
          color: '#c4beb6',
          materialId: 'auto',
          roughness: null,
          metalness: null,
          parentId: null,
          groupId: null,
          locked: false,
          assetHash: res.hash,
          customImageUrl: null,
        });
      });
      pushToast(`Modelo "${res.name}" importado com texturas PBR!`, 'success', true);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Erro ao importar 3D', 'error');
    }
  };

  return (
    <aside
      className="w-[260px] shrink-0 h-full border-r border-[var(--border)] bg-[var(--surface)] flex flex-col overflow-hidden"
      aria-label="Biblioteca de móveis e objetos"
    >
      <div className="p-3 border-b border-[var(--border)] flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider uppercase text-[var(--muted)]">
            Catálogo Paramétrico
          </span>
          <span className="text-[11px] text-[var(--muted)]">
            {filtered.length}/{CATALOG.length}
          </span>
        </div>

        {/* Search with PT-BR synonyms */}
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar cama, escrivaninha, abajur... (/)"
            className="studio-input !pl-8 !pr-7"
            aria-label="Buscar móveis no catálogo"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--muted)] hover:text-[var(--ink)]"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Category & Favorite Filter */}
        <div className="flex gap-1.5">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="studio-input flex-1"
            aria-label="Filtrar por categoria"
          >
            <option value="">Todas categorias</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setFavOnly((v) => !v)}
            className={`studio-btn !px-2.5 ${favOnly ? 'active' : ''}`}
            title="Filtrar favoritos"
            aria-label="Mostrar apenas favoritos"
            aria-pressed={favOnly}
          >
            <Star size={14} className={favOnly ? 'fill-amber-400 text-amber-400' : ''} />
          </button>
        </div>

        {/* Quick Actions (single clean row — zero duplicate Neon buttons!) */}
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={onOpenTemplates} className="studio-btn">
            <LayoutTemplate size={13} /> Modelos
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="studio-btn"
            title="Importar GLB/GLTF 2.0 (Draco + texturas) ou OBJ"
          >
            <Upload size={13} /> Importar 3D
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".glb,.gltf,.obj"
            hidden
            onChange={handleImport3D}
          />
        </div>
        <button
          type="button"
          onClick={() => addFurniture('neon')}
          className="studio-btn primary w-full"
        >
          <Sparkles size={14} /> + Letreiro Neon 3D
        </button>
      </div>

      {/* Scrollable Compact Catalog Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 grid grid-cols-2 gap-2 content-start auto-rows-max">
        {filtered.map((item) => {
          const isFav = favorites.includes(item.type);
          return (
            <div
              key={item.type}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('text/plain', item.type);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              className="group relative min-h-[82px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--accent)] transition-colors overflow-hidden flex flex-col"
            >
              <button
                type="button"
                onClick={() => addFurniture(item.type)}
                className="flex-1 p-2.5 text-left flex flex-col gap-1.5 cursor-pointer"
                title={`Clique ou arraste para inserir: ${item.name}`}
              >
                <div className="flex items-center justify-between w-full">
                  <span
                    className="w-6 h-6 rounded-md border border-white/15 shadow-inner shrink-0"
                    style={{ background: item.defaultColor }}
                  />
                  <span className="w-5 h-5 rounded bg-white/5 text-[var(--muted)] group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-ink)] grid place-items-center transition-colors">
                    <Plus size={12} />
                  </span>
                </div>
                <div className="text-[11.5px] font-medium leading-tight text-[var(--ink)] line-clamp-2">
                  {item.name}
                </div>
                <div className="text-[10px] text-[var(--muted)] mt-auto">
                  {formatLength(item.w, unit)} × {formatLength(item.d, unit)}
                  {item.sizePresetsCm && (
                    <span className="ml-1 text-[var(--accent)]">· {item.sizePresetsCm.length} tam.</span>
                  )}
                </div>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleFav(item.type);
                }}
                aria-label={`Favoritar ${item.name}`}
                aria-pressed={isFav}
                className="absolute top-1.5 left-9 p-0.5 text-[var(--muted)] hover:text-amber-400 opacity-75 hover:opacity-100"
              >
                <Star size={11} className={isFav ? 'fill-amber-400 text-amber-400' : ''} />
              </button>
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="col-span-2 text-center py-8 text-xs text-[var(--muted)]">
            Nenhum item encontrado para &quot;{query}&quot;.
          </div>
        )}
      </div>
    </aside>
  );
};
