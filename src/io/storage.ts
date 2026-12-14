import Dexie, { Table } from 'dexie';
import { ProjectV2 } from '../core/schema/project.v2';

export interface StoredProjectRecord {
  id: string; // 'current' | 'slot-A' | 'slot-B' | 'slot-C' | 'slot-D' | 'backup'
  name: string;
  updatedAt: number;
  data: ProjectV2;
}

export interface StoredAssetRecord {
  hash: string;
  filename: string;
  mimeType: string;
  byteLength: number;
  blob: Blob;
  createdAt: number;
}

class StudioRoomDB extends Dexie {
  projects!: Table<StoredProjectRecord, string>;
  assets!: Table<StoredAssetRecord, string>;

  constructor() {
    super('StudioRoomV2DB');
    this.version(1).stores({
      projects: 'id, updatedAt',
      assets: 'hash, createdAt',
    });
  }
}

export const db = new StudioRoomDB();

export async function saveCurrentProject(project: ProjectV2): Promise<void> {
  const existing = await db.projects.get('current');
  if (existing && JSON.stringify(existing.data) !== JSON.stringify(project)) {
    await db.projects.put({
      id: 'backup',
      name: existing.name,
      updatedAt: existing.updatedAt,
      data: existing.data,
    });
  }
  await db.projects.put({
    id: 'current',
    name: project.name,
    updatedAt: Date.now(),
    data: project,
  });
}

export async function loadCurrentProject(): Promise<ProjectV2 | null> {
  const rec = await db.projects.get('current');
  return rec?.data ?? null;
}

export async function loadBackupProject(): Promise<ProjectV2 | null> {
  const rec = await db.projects.get('backup');
  return rec?.data ?? null;
}

export async function saveSlot(slot: 'A' | 'B' | 'C' | 'D', project: ProjectV2): Promise<void> {
  await db.projects.put({
    id: `slot-${slot}`,
    name: project.name,
    updatedAt: Date.now(),
    data: structuredClone(project),
  });
}

export async function loadSlot(slot: 'A' | 'B' | 'C' | 'D'): Promise<ProjectV2 | null> {
  const rec = await db.projects.get(`slot-${slot}`);
  return rec?.data ?? null;
}

export async function listSlots(): Promise<Record<'A' | 'B' | 'C' | 'D', { name: string; updatedAt: number } | null>> {
  const keys = ['slot-A', 'slot-B', 'slot-C', 'slot-D'] as const;
  const rows = await db.projects.bulkGet([...keys]);
  return {
    A: rows[0] ? { name: rows[0].name, updatedAt: rows[0].updatedAt } : null,
    B: rows[1] ? { name: rows[1].name, updatedAt: rows[1].updatedAt } : null,
    C: rows[2] ? { name: rows[2].name, updatedAt: rows[2].updatedAt } : null,
    D: rows[3] ? { name: rows[3].name, updatedAt: rows[3].updatedAt } : null,
  };
}

export async function computeHash(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 24);
  }
  return `buf_${buffer.byteLength}_${Date.now().toString(36)}`;
}

export async function storeAssetBlob(file: File): Promise<{ hash: string; byteLength: number }> {
  const buffer = await file.arrayBuffer();
  const hash = await computeHash(buffer);
  const existing = await db.assets.get(hash);
  if (!existing) {
    await db.assets.put({
      hash,
      filename: file.name,
      mimeType: file.type || 'application/octet-stream',
      byteLength: buffer.byteLength,
      blob: new Blob([buffer], { type: file.type || 'application/octet-stream' }),
      createdAt: Date.now(),
    });
  }
  return { hash, byteLength: buffer.byteLength };
}

export async function getAssetBlob(hash: string): Promise<StoredAssetRecord | undefined> {
  return db.assets.get(hash);
}
