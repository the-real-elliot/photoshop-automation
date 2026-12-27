import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  Album,
  EditingProfile,
  ExportJob,
  PhotoAsset,
  ProcessingJob,
  Project,
} from '../src/types/studio.ts';

export interface StudioStoreData {
  projects: Record<string, Project>;
  assets: Record<string, PhotoAsset>;
  jobs: Record<string, ProcessingJob>;
  albums: Record<string, Album>;
  editingProfiles: Record<string, EditingProfile>;
  exports: Record<string, ExportJob>;
}

const DATA_ROOT = path.resolve(process.cwd(), 'data');
export const STORAGE_ROOT = process.env.STORAGE_DIR
  ? path.resolve(process.env.STORAGE_DIR)
  : path.resolve(DATA_ROOT, 'storage');
const STORE_FILE = path.resolve(DATA_ROOT, 'studioflow-store.json');

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

export function initStorage(): void {
  ensureDir(DATA_ROOT);
  ensureDir(STORAGE_ROOT);
}

export function safeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function assertValidSegment(segment: string): string {
  if (!/^[a-zA-Z0-9_\-]+$/.test(segment)) {
    throw new Error('Invalid path identifier.');
  }
  return segment;
}

export function resolveStoragePath(...segments: string[]): string {
  const joined = path.resolve(STORAGE_ROOT, ...segments);
  const basePrefix = STORAGE_ROOT.endsWith(path.sep) ? STORAGE_ROOT : STORAGE_ROOT + path.sep;
  if (joined !== STORAGE_ROOT && !joined.startsWith(basePrefix)) {
    throw new Error('Access denied: resolved path escapes storage root.');
  }
  return joined;
}

export function resolveRelativeStoragePath(ownerId: string, relPath: string): string {
  const safeOwner = assertValidSegment(ownerId);
  const cleanRel = relPath.replace(/^\/+/, '');
  const ownerRoot = resolveStoragePath(safeOwner);
  const target = path.resolve(ownerRoot, cleanRel);
  const prefix = ownerRoot.endsWith(path.sep) ? ownerRoot : ownerRoot + path.sep;
  if (!target.startsWith(prefix)) {
    throw new Error('Access denied: invalid media path.');
  }
  return target;
}

export function ensureProjectDirs(ownerId: string, projectId: string): {
  base: string;
  originals: string;
  thumbnails: string;
  edited: string;
  editedThumbnails: string;
  exports: string;
} {
  const o = assertValidSegment(ownerId);
  const p = assertValidSegment(projectId);
  const base = resolveStoragePath(o, p);
  const originals = resolveStoragePath(o, p, 'originals');
  const thumbnails = resolveStoragePath(o, p, 'thumbnails');
  const edited = resolveStoragePath(o, p, 'edited');
  const editedThumbnails = resolveStoragePath(o, p, 'edited_thumbnails');
  const exportsDir = resolveStoragePath(o, p, 'exports');
  [base, originals, thumbnails, edited, editedThumbnails, exportsDir].forEach(ensureDir);
  return { base, originals, thumbnails, edited, editedThumbnails, exports: exportsDir };
}

export function ensureProfileDir(ownerId: string): string {
  const dir = resolveStoragePath(assertValidSegment(ownerId), 'profiles');
  ensureDir(dir);
  return dir;
}

export function removeDirectorySafe(dirPath: string): void {
  const basePrefix = STORAGE_ROOT.endsWith(path.sep) ? STORAGE_ROOT : STORAGE_ROOT + path.sep;
  const resolved = path.resolve(dirPath);
  if (!resolved.startsWith(basePrefix)) {
    throw new Error('Refusing to remove path outside storage root.');
  }
  if (fs.existsSync(resolved)) {
    fs.rmSync(resolved, { recursive: true, force: true });
  }
}

export function getDirectorySizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      total += getDirectorySizeBytes(full);
    } else if (entry.isFile()) {
      total += fs.statSync(full).size;
    }
  }
  return total;
}

const emptyStore = (): StudioStoreData => ({
  projects: {},
  assets: {},
  jobs: {},
  albums: {},
  editingProfiles: {},
  exports: {},
});

let memoryStore: StudioStoreData | null = null;
let flushTimer: NodeJS.Timeout | null = null;

export function getStore(): StudioStoreData {
  if (memoryStore) return memoryStore;
  initStorage();
  if (fs.existsSync(STORE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as Partial<StudioStoreData>;
      memoryStore = {
        projects: parsed.projects ?? {},
        assets: parsed.assets ?? {},
        jobs: parsed.jobs ?? {},
        albums: parsed.albums ?? {},
        editingProfiles: parsed.editingProfiles ?? {},
        exports: parsed.exports ?? {},
      };
      return memoryStore;
    } catch {
      memoryStore = emptyStore();
      return memoryStore;
    }
  }
  memoryStore = emptyStore();
  persistStoreImmediate();
  return memoryStore;
}

export function persistStoreImmediate(): void {
  initStorage();
  const data = memoryStore ?? emptyStore();
  const tmpFile = `${STORE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STORE_FILE);
}

export function schedulePersist(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    try {
      persistStoreImmediate();
    } catch (err) {
      console.error('Failed to persist store:', err);
    }
  }, 120);
}

export function ensureDefaultProfiles(ownerId: string): EditingProfile[] {
  const store = getStore();
  const existing = Object.values(store.editingProfiles).filter((p) => p.ownerId === ownerId);
  if (existing.length > 0) return existing;

  const now = new Date().toISOString();
  const defaults: Omit<EditingProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>[] = [
    {
      name: 'Ivory Editorial',
      category: 'Muslim Weddings',
      description: 'Clean luminous highlights, balanced warm neutral whites, gentle filmic contrast, and faithful natural skin rendering for Nikah and Walima ceremonies.',
      exposureBias: 0.12,
      contrast: 1.08,
      temperatureShift: 0.06,
      tintShift: 0.0,
      saturation: 1.03,
      sharpening: 0.85,
      vignette: 0.08,
      preserveNaturalSkin: true,
      referenceSummary: 'Built-in studio baseline calibration',
    },
    {
      name: 'Heritage Rich',
      category: 'Hindu Weddings',
      description: 'Vibrant yet true-to-life marigold, crimson, and gold separation with deep shadow control and zero skin-tone shift for Haldi, Mehndi, and Mandap photography.',
      exposureBias: 0.08,
      contrast: 1.12,
      temperatureShift: 0.1,
      tintShift: -0.02,
      saturation: 1.09,
      sharpening: 0.95,
      vignette: 0.06,
      preserveNaturalSkin: true,
      referenceSummary: 'Built-in studio baseline calibration',
    },
    {
      name: 'Evening Ambient',
      category: 'Night & Reception',
      description: 'Controlled shadow lift, tungsten cast neutralization, restrained highlights, and mild noise cleanup for stage and reception lighting.',
      exposureBias: 0.18,
      contrast: 1.06,
      temperatureShift: -0.08,
      tintShift: 0.02,
      saturation: 1.0,
      sharpening: 0.65,
      vignette: 0.1,
      preserveNaturalSkin: true,
      referenceSummary: 'Built-in studio baseline calibration',
    },
  ];

  const created: EditingProfile[] = defaults.map((def, idx) => {
    const profile: EditingProfile = {
      id: `profile_${assertValidSegment(ownerId).slice(0, 12)}_${idx + 1}`,
      ownerId,
      ...def,
      createdAt: now,
      updatedAt: now,
    };
    store.editingProfiles[profile.id] = profile;
    return profile;
  });
  schedulePersist();
  return created;
}

export function recalcProjectCounters(projectId: string): Project | null {
  const store = getStore();
  const project = store.projects[projectId];
  if (!project) return null;
  const assets = Object.values(store.assets).filter((a) => a.projectId === projectId);
  project.assetCount = assets.length;
  project.analyzedCount = assets.filter((a) => Boolean(a.analysis)).length;
  project.processedCount = assets.filter((a) => a.status === 'edited' || a.status === 'review').length;
  project.failedCount = assets.filter((a) => a.status === 'failed').length;
  const dir = resolveStoragePath(assertValidSegment(project.ownerId), assertValidSegment(project.id));
  project.storageBytes = getDirectorySizeBytes(dir);
  project.updatedAt = new Date().toISOString();
  schedulePersist();
  return project;
}
