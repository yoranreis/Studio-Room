export interface MaterialPreset {
  id: string;
  name: string;
  category: 'Madeira' | 'Pedra / Piso' | 'Tecido' | 'Metal' | 'Arquitetura';
  kind: 'wood' | 'marble' | 'tile' | 'concrete' | 'fabric' | 'metal' | 'glass' | 'plaster';
  defaultColor: string;
  roughness: number;
  metalness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  sheen?: number;
  transmission?: number;
  ior?: number;
}

export const MATERIAL_LIBRARY: MaterialPreset[] = [
  {
    id: 'wood-oak',
    name: 'Carvalho Americano',
    category: 'Madeira',
    kind: 'wood',
    defaultColor: '#be976e',
    roughness: 0.48,
    metalness: 0.0,
    clearcoat: 0.18,
    clearcoatRoughness: 0.35,
  },
  {
    id: 'wood-walnut',
    name: 'Nogueira Escura',
    category: 'Madeira',
    kind: 'wood',
    defaultColor: '#6d4c35',
    roughness: 0.42,
    metalness: 0.0,
    clearcoat: 0.25,
    clearcoatRoughness: 0.3,
  },
  {
    id: 'wood-freijo',
    name: 'Freijó Natural',
    category: 'Madeira',
    kind: 'wood',
    defaultColor: '#a87d54',
    roughness: 0.52,
    metalness: 0.0,
    clearcoat: 0.12,
  },
  {
    id: 'mdf-matte',
    name: 'MDF Lacado Fosco',
    category: 'Arquitetura',
    kind: 'plaster',
    defaultColor: '#3a3d46',
    roughness: 0.58,
    metalness: 0.02,
  },
  {
    id: 'plaster-matte',
    name: 'Gesso / Pintura Acrílica',
    category: 'Arquitetura',
    kind: 'plaster',
    defaultColor: '#e2e0d8',
    roughness: 0.88,
    metalness: 0.0,
  },
  {
    id: 'marble-calacatta',
    name: 'Mármore Calacatta',
    category: 'Pedra / Piso',
    kind: 'marble',
    defaultColor: '#ebe8e2',
    roughness: 0.14,
    metalness: 0.0,
    clearcoat: 0.75,
    clearcoatRoughness: 0.12,
  },
  {
    id: 'porcelain-gloss',
    name: 'Porcelanato Polido',
    category: 'Pedra / Piso',
    kind: 'tile',
    defaultColor: '#d4ccc0',
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.65,
    clearcoatRoughness: 0.14,
  },
  {
    id: 'concrete-burnished',
    name: 'Cimento Queimado',
    category: 'Pedra / Piso',
    kind: 'concrete',
    defaultColor: '#989a97',
    roughness: 0.62,
    metalness: 0.0,
    clearcoat: 0.12,
  },
  {
    id: 'fabric-linen',
    name: 'Linho Natural',
    category: 'Tecido',
    kind: 'fabric',
    defaultColor: '#c7bfb3',
    roughness: 0.92,
    metalness: 0.0,
    sheen: 0.45,
  },
  {
    id: 'fabric-velvet',
    name: 'Veludo / Bouclé',
    category: 'Tecido',
    kind: 'fabric',
    defaultColor: '#7b848c',
    roughness: 0.85,
    metalness: 0.0,
    sheen: 0.85,
  },
  {
    id: 'fabric-leather',
    name: 'Couro Sintético',
    category: 'Tecido',
    kind: 'fabric',
    defaultColor: '#363b45',
    roughness: 0.44,
    metalness: 0.02,
    clearcoat: 0.15,
  },
  {
    id: 'metal-black',
    name: 'Aço Preto Fosco',
    category: 'Metal',
    kind: 'metal',
    defaultColor: '#252830',
    roughness: 0.36,
    metalness: 0.85,
  },
  {
    id: 'metal-brushed',
    name: 'Alumínio Escovado',
    category: 'Metal',
    kind: 'metal',
    defaultColor: '#b7bdc4',
    roughness: 0.28,
    metalness: 0.92,
  },
  {
    id: 'metal-brass',
    name: 'Latão Dourado',
    category: 'Metal',
    kind: 'metal',
    defaultColor: '#c9a45c',
    roughness: 0.24,
    metalness: 0.94,
  },
  {
    id: 'glass-clear',
    name: 'Vidro Temperado',
    category: 'Arquitetura',
    kind: 'glass',
    defaultColor: '#dcecf2',
    roughness: 0.06,
    metalness: 0.0,
    transmission: 0.88,
    ior: 1.52,
  },
];

export const MATERIAL_BY_ID: Record<string, MaterialPreset> = Object.fromEntries(
  MATERIAL_LIBRARY.map((m) => [m.id, m]),
);

export const WALL_PAINT_SWATCHES = [
  { name: 'Branco Neve', hex: '#f4f3ee' },
  { name: 'Areia Quente', hex: '#dfd2be' },
  { name: 'Crômio', hex: '#cbc9c3' },
  { name: 'Cinza Urbano', hex: '#8b9094' },
  { name: 'Grafite', hex: '#434852' },
  { name: 'Azul Petróleo', hex: '#2e515c' },
  { name: 'Verde Sálvia', hex: '#8ea38b' },
  { name: 'Terracota', hex: '#ad7663' },
];

export const FLOOR_SWATCHES = [
  { name: 'Carvalho', style: 'wood' as const, materialId: 'wood-oak', hex: '#be976e' },
  { name: 'Nogueira', style: 'wood' as const, materialId: 'wood-walnut', hex: '#6d4c35' },
  { name: 'Mármore Claro', style: 'marble' as const, materialId: 'marble-calacatta', hex: '#eae6df' },
  { name: 'Porcelanato Bege', style: 'tile' as const, materialId: 'porcelain-gloss', hex: '#cfc3b0' },
  { name: 'Cimento Queimado', style: 'concrete' as const, materialId: 'concrete-burnished', hex: '#979996' },
  { name: 'Grafite Fosco', style: 'tile' as const, materialId: 'concrete-burnished', hex: '#52555a' },
];
