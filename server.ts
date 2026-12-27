import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import AdmZip from 'adm-zip';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import sharp from 'sharp';
import { z } from 'zod';
import {
  getFirebaseProjectId,
  issueGuestToken,
  requireAuth,
  signMediaPath,
  verifyMediaSignature,
} from './server/auth.ts';
import { getGeminiRuntimeInfo, inferEditingProfileFromPair } from './server/geminiService.ts';
import {
  executeExportJob,
  ingestImageBuffer,
  resolveSafeMediaFile,
} from './server/imageEngine.ts';
import {
  applyTemplateToSheet,
  estimateProcessingCostUsd,
  generateAlbumSheetsFromAssets,
  isNearDuplicateHash,
  validatePrintDimensions,
} from './server/imageMath.ts';
import {
  cancelJob,
  resumeJob,
  resumePendingJobsOnBoot,
  startAnalyzeJob,
  startProcessJob,
} from './server/jobQueue.ts';
import {
  assertValidSegment,
  ensureDefaultProfiles,
  ensureProjectDirs,
  getStore,
  initStorage,
  recalcProjectCounters,
  removeDirectorySafe,
  resolveStoragePath,
  safeId,
  schedulePersist,
} from './server/storage.ts';
import type {
  Album,
  AssetCollection,
  EditingProfile,
  EventCategory,
  EventTradition,
  LayoutTemplateId,
  PhotoAsset,
  Project,
  RuntimeConfigStatus,
} from './src/types/studio.ts';

const PORT = Number(process.env.PORT || 3000);
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '5mb' }));

initStorage();
getStore();
resumePendingJobsOnBoot();

const ALLOWED_IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.tif', '.tiff']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 55 * 1024 * 1024, files: 120 },
});

const PrintSpecsSchema = z.object({
  widthIn: z.number().min(4).max(60).default(36),
  heightIn: z.number().min(4).max(60).default(12),
  dpi: z.number().int().min(150).max(600).default(300),
  bleedIn: z.number().min(0).max(1).default(0.125),
  safeMarginIn: z.number().min(0).max(2).default(0.5),
  gutterIn: z.number().min(0).max(2).default(0.25),
  colorProfile: z.enum(['sRGB', 'Adobe RGB (1998)', 'CMYK Proof']).default('sRGB'),
  exportQuality: z.number().int().min(60).max(100).default(95),
});

const CreateProjectSchema = z.object({
  name: z.string().trim().min(1).max(160),
  clientRef: z.string().trim().max(120).optional().default(''),
  eventCategory: z.enum([
    'Nikah', 'Walima', 'Mehndi', 'Manjha', 'Engagement', 'Baraat',
    'Family Portraits', 'Reception', 'Couple Photography', 'Haldi',
    'Sangeet', 'Wedding Ceremony', 'Mandap', 'Vidaai', 'Birthday',
    'Anniversary', 'Family Function', 'Pre-Wedding', 'Corporate', 'Graduation',
  ]),
  eventTradition: z.enum(['Muslim', 'Hindu', 'General']),
  eventDate: z.string().max(40).optional().default(''),
  editingProfileId: z.string().max(128).nullable().optional().default(null),
  printSpecs: PrintSpecsSchema.optional(),
});

const EditingProfileSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).optional().default(''),
  exposureBias: z.number().min(-2).max(2).default(0),
  contrast: z.number().min(0.5).max(2).default(1.06),
  temperatureShift: z.number().min(-1).max(1).default(0),
  tintShift: z.number().min(-1).max(1).default(0),
  saturation: z.number().min(0.5).max(1.8).default(1.02),
  sharpening: z.number().min(0).max(3).default(0.8),
  vignette: z.number().min(0).max(1).default(0.06),
  preserveNaturalSkin: z.boolean().default(true),
});

const CollectionEnum = z.enum([
  'Bride', 'Groom', 'Couple Portraits', 'Family Portraits', 'Friends',
  'Group Photographs', 'Ceremony Moments', 'Stage Photographs',
  'Candid Moments', 'Decorations', 'Venue Photographs', 'Unclassified',
]);

function refreshAssetSignedUrls(asset: PhotoAsset): PhotoAsset {
  const dirs = ensureProjectDirs(asset.ownerId, asset.projectId);
  const origMatch = fs.existsSync(dirs.originals)
    ? fs.readdirSync(dirs.originals).find((f) => f.startsWith(`${asset.id}.`))
    : undefined;
  const thumbMatch = fs.existsSync(dirs.thumbnails)
    ? fs.readdirSync(dirs.thumbnails).find((f) => f === `${asset.id}_thumb.jpg`)
    : undefined;
  const editedMatch = fs.existsSync(dirs.edited)
    ? fs.readdirSync(dirs.edited).find((f) => f === `${asset.id}_edited.jpg`)
    : undefined;
  const editedThumbMatch = fs.existsSync(dirs.editedThumbnails)
    ? fs.readdirSync(dirs.editedThumbnails).find((f) => f === `${asset.id}_edited_thumb.jpg`)
    : undefined;

  return {
    ...asset,
    originalUrl: origMatch ? signMediaPath(asset.ownerId, `${asset.projectId}/originals/${origMatch}`) : asset.originalUrl,
    thumbnailUrl: thumbMatch ? signMediaPath(asset.ownerId, `${asset.projectId}/thumbnails/${thumbMatch}`) : asset.thumbnailUrl,
    editedUrl: editedMatch ? signMediaPath(asset.ownerId, `${asset.projectId}/edited/${editedMatch}`) : undefined,
    editedThumbnailUrl: editedThumbMatch
      ? signMediaPath(asset.ownerId, `${asset.projectId}/edited_thumbnails/${editedThumbMatch}`)
      : undefined,
  };
}

function getOwnedProject(projectId: string, ownerId: string): Project | null {
  const store = getStore();
  const project = store.projects[projectId];
  if (!project || project.ownerId !== ownerId) return null;
  return project;
}

// ---------- Health & Signed Media ----------
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'STUDIOFLOW AI' });
});

function parseCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const parts = header.split(';');
  for (const part of parts) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

app.post('/api/auth/guest', (req: Request, res: Response) => {
  if (req.headers['x-requested-with'] !== 'studioflow') {
    res.status(403).json({ error: 'Missing required studio request header.' });
    return;
  }
  const cookieGuestId = parseCookie(req.headers.cookie, 'sf_guest_id');
  const bodyGuestId = typeof req.body?.existingGuestId === 'string' ? req.body.existingGuestId : undefined;
  const issued = issueGuestToken(cookieGuestId || bodyGuestId);
  ensureDefaultProfiles(issued.ownerId);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.cookie('sf_guest_id', issued.ownerId, {
    httpOnly: true,
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
    partitioned: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
  res.json(issued);
});

app.get('/api/media', (req: Request, res: Response) => {
  const owner = typeof req.query.owner === 'string' ? req.query.owner : '';
  const relPath = typeof req.query.path === 'string' ? req.query.path : '';
  const exp = typeof req.query.exp === 'string' ? req.query.exp : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
  const download = req.query.download === '1';

  if (!verifyMediaSignature(owner, relPath, exp, sig)) {
    res.status(403).json({ error: 'Invalid or expired media signature.' });
    return;
  }

  try {
    const filePath = resolveSafeMediaFile(owner, relPath);
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      res.status(404).json({ error: 'Media file not found.' });
      return;
    }
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (download) {
      res.download(filePath, path.basename(filePath));
      return;
    }
    res.sendFile(filePath);
  } catch {
    res.status(403).json({ error: 'Access denied.' });
  }
});

// ---------- Settings / Runtime Status ----------
app.get('/api/settings/status', requireAuth, (req: Request, res: Response) => {
  const gemini = getGeminiRuntimeInfo();
  const status: RuntimeConfigStatus = {
    geminiConfigured: gemini.configured,
    analysisModel: gemini.analysisModel,
    generativeImageModel: gemini.generativeImageModel,
    generativeEditingAvailable: gemini.generativeEditingAvailable,
    imageEngine: `Sharp ${sharp.versions.sharp} (libvips ${sharp.versions.vips}) + exifr + pdf-lib`,
    storageBackend: 'Isolated server filesystem (immutable originals + separate derivatives)',
    firestoreConfigured: Boolean(getFirebaseProjectId()),
    defaultConcurrency: 3,
    maxRetries: 2,
    defaultDpi: 300,
  };
  res.json(status);
});

// ---------- Dashboard Summary ----------
app.get('/api/dashboard', requireAuth, (req: Request, res: Response) => {
  const ownerId = req.auth!.ownerId;
  const store = getStore();
  ensureDefaultProfiles(ownerId);

  const projects = Object.values(store.projects)
    .filter((p) => p.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const jobs = Object.values(store.jobs)
    .filter((j) => j.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 12);

  const totalPhotos = projects.reduce((s, p) => s + p.assetCount, 0);
  const totalProcessed = projects.reduce((s, p) => s + p.processedCount, 0);
  const totalStorageBytes = projects.reduce((s, p) => s + p.storageBytes, 0);
  const activeJobs = jobs.filter((j) => j.status === 'running' || j.status === 'queued').length;

  res.json({
    summary: {
      totalProjects: projects.length,
      activeProjects: projects.filter((p) => p.status !== 'completed').length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      totalPhotos,
      totalProcessed,
      totalStorageBytes,
      activeJobs,
    },
    projects,
    recentJobs: jobs,
  });
});

// ---------- Projects CRUD ----------
app.get('/api/projects', requireAuth, (req: Request, res: Response) => {
  const ownerId = req.auth!.ownerId;
  const store = getStore();
  const projects = Object.values(store.projects)
    .filter((p) => p.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ projects });
});

app.post('/api/projects', requireAuth, (req: Request, res: Response) => {
  const parsed = CreateProjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid project payload.', details: parsed.error.flatten() });
    return;
  }
  const ownerId = req.auth!.ownerId;
  const id = safeId('proj');
  const now = new Date().toISOString();
  const project: Project = {
    id,
    ownerId,
    name: parsed.data.name,
    clientRef: parsed.data.clientRef,
    eventCategory: parsed.data.eventCategory as EventCategory,
    eventTradition: parsed.data.eventTradition as EventTradition,
    eventDate: parsed.data.eventDate || now.slice(0, 10),
    status: 'draft',
    editingProfileId: parsed.data.editingProfileId,
    printSpecs: parsed.data.printSpecs ?? {
      widthIn: 36,
      heightIn: 12,
      dpi: 300,
      bleedIn: 0.125,
      safeMarginIn: 0.5,
      gutterIn: 0.25,
      colorProfile: 'sRGB',
      exportQuality: 95,
    },
    assetCount: 0,
    analyzedCount: 0,
    processedCount: 0,
    failedCount: 0,
    storageBytes: 0,
    createdAt: now,
    updatedAt: now,
  };
  ensureProjectDirs(ownerId, id);
  getStore().projects[id] = project;
  schedulePersist();
  res.status(201).json({ project });
});

app.get('/api/projects/:id', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const refreshed = recalcProjectCounters(project.id) ?? project;
  res.json({ project: refreshed });
});

app.patch('/api/projects/:id', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  if (typeof req.body?.name === 'string' && req.body.name.trim().length > 0) {
    project.name = req.body.name.trim().slice(0, 160);
  }
  if (typeof req.body?.clientRef === 'string') {
    project.clientRef = req.body.clientRef.trim().slice(0, 120);
  }
  if (typeof req.body?.editingProfileId === 'string' || req.body?.editingProfileId === null) {
    project.editingProfileId = req.body.editingProfileId;
  }
  if (req.body?.status && ['draft', 'review', 'completed'].includes(req.body.status)) {
    project.status = req.body.status;
  }
  if (req.body?.printSpecs) {
    const ps = PrintSpecsSchema.safeParse(req.body.printSpecs);
    if (ps.success) project.printSpecs = ps.data;
  }
  project.updatedAt = new Date().toISOString();
  schedulePersist();
  res.json({ project });
});

app.delete('/api/projects/:id', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const store = getStore();
  for (const [aid, a] of Object.entries(store.assets)) {
    if (a.projectId === project.id) delete store.assets[aid];
  }
  for (const [jid, j] of Object.entries(store.jobs)) {
    if (j.projectId === project.id) delete store.jobs[jid];
  }
  for (const [alid, al] of Object.entries(store.albums)) {
    if (al.projectId === project.id) delete store.albums[alid];
  }
  for (const [eid, e] of Object.entries(store.exports)) {
    if (e.projectId === project.id) delete store.exports[eid];
  }
  delete store.projects[project.id];
  try {
    removeDirectorySafe(resolveStoragePath(assertValidSegment(project.ownerId), assertValidSegment(project.id)));
  } catch {
    // Directory may not exist
  }
  schedulePersist();
  res.json({ deleted: true, id: project.id });
});

// ---------- Bulk Upload (Multi-file, Folder, ZIP Extraction) ----------
app.post('/api/projects/:id/upload', requireAuth, upload.array('files', 120), async (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const files = (req.files as Express.Multer.File[]) ?? [];
  if (files.length === 0) {
    res.status(400).json({ error: 'No files provided.' });
    return;
  }

  const store = getStore();
  const existingAssets = Object.values(store.assets).filter((a) => a.projectId === project.id);
  const shaMap = new Map<string, string>(existingAssets.map((a) => [a.metadata.sha256, a.id]));
  const hashEntries: { id: string; phash: string }[] = existingAssets.map((a) => ({
    id: a.id,
    phash: a.metadata.perceptualHash,
  }));

  const ingested: PhotoAsset[] = [];
  const errors: { filename: string; reason: string }[] = [];

  const processSingle = async (filename: string, mimeType: string, buffer: Buffer) => {
    const ext = path.extname(filename).toLowerCase();
    if (!ALLOWED_IMAGE_EXT.has(ext) && !mimeType.startsWith('image/')) {
      errors.push({ filename, reason: `Unsupported format (${ext || mimeType}). Use JPG, PNG, TIFF, or WebP.` });
      return;
    }
    const assetId = safeId('ast');
    try {
      const { metadata, originalRelPath, thumbnailRelPath } = await ingestImageBuffer(
        project.ownerId,
        project.id,
        filename,
        mimeType,
        buffer,
        assetId,
      );

      const dupOf = shaMap.get(metadata.sha256);
      const nearMatch = !dupOf
        ? hashEntries.find((h) => isNearDuplicateHash(h.phash, metadata.perceptualHash))
        : undefined;

      const now = new Date().toISOString();
      const asset: PhotoAsset = {
        id: assetId,
        projectId: project.id,
        ownerId: project.ownerId,
        filename: metadata.originalFilename,
        status: 'uploaded',
        collection: 'Unclassified',
        isDuplicate: Boolean(dupOf),
        duplicateOfId: dupOf,
        isNearDuplicate: Boolean(nearMatch),
        nearDuplicateGroupId: nearMatch ? `grp_${nearMatch.id}` : undefined,
        metadata,
        originalUrl: signMediaPath(project.ownerId, originalRelPath),
        thumbnailUrl: signMediaPath(project.ownerId, thumbnailRelPath),
        operationsHistory: [],
        retryCount: 0,
        createdAt: now,
        updatedAt: now,
      };
      store.assets[asset.id] = asset;
      if (!dupOf) shaMap.set(metadata.sha256, asset.id);
      hashEntries.push({ id: asset.id, phash: metadata.perceptualHash });
      ingested.push(asset);
    } catch (err) {
      errors.push({ filename, reason: err instanceof Error ? err.message : 'Failed to ingest file.' });
    }
  };

  for (const file of files) {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.zip' || file.mimetype === 'application/zip') {
      try {
        const zip = new AdmZip(file.buffer);
        const entries = zip.getEntries();
        for (const entry of entries) {
          if (entry.isDirectory) continue;
          const base = path.basename(entry.entryName);
          if (base.startsWith('.') || base.startsWith('__MACOSX')) continue;
          const entryExt = path.extname(base).toLowerCase();
          if (!ALLOWED_IMAGE_EXT.has(entryExt)) continue;
          const buf = entry.getData();
          await processSingle(base, `image/${entryExt === '.jpg' ? 'jpeg' : entryExt.slice(1)}`, buf);
        }
      } catch (err) {
        errors.push({
          filename: file.originalname,
          reason: `ZIP extraction failed: ${err instanceof Error ? err.message : 'Invalid archive'}`,
        });
      }
    } else {
      await processSingle(file.originalname, file.mimetype, file.buffer);
    }
  }

  const updatedProject = recalcProjectCounters(project.id);
  schedulePersist();
  res.status(201).json({
    uploadedCount: ingested.length,
    duplicateCount: ingested.filter((a) => a.isDuplicate).length,
    nearDuplicateCount: ingested.filter((a) => a.isNearDuplicate).length,
    errors,
    assets: ingested,
    project: updatedProject,
  });
});

// ---------- Assets ----------
app.get('/api/projects/:id/assets', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const store = getStore();
  const assets = Object.values(store.assets)
    .filter((a) => a.projectId === project.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(refreshAssetSignedUrls);
  res.json({ assets });
});

app.patch('/api/projects/:id/assets/:assetId', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const asset = getStore().assets[req.params.assetId];
  if (!asset || asset.projectId !== project.id) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }
  if (req.body?.collectionOverride !== undefined) {
    const c = CollectionEnum.safeParse(req.body.collectionOverride);
    if (c.success) {
      asset.collectionOverride = c.data as AssetCollection;
    }
  }
  if (req.body?.userDecision && ['pending', 'approved', 'flagged'].includes(req.body.userDecision)) {
    if (asset.qualityReport) {
      asset.qualityReport.userDecision = req.body.userDecision;
      if (req.body.userDecision === 'approved' && asset.status === 'review') {
        asset.status = 'edited';
      }
    }
  }
  asset.updatedAt = new Date().toISOString();
  schedulePersist();
  res.json({ asset: refreshAssetSignedUrls(asset) });
});

// ---------- AI Analysis & Cost Estimate ----------
app.get('/api/projects/:id/estimate', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const assets = Object.values(getStore().assets).filter((a) => a.projectId === project.id);
  const unanalyzed = assets.filter((a) => !a.analysis).length;
  res.json({
    totalAssets: assets.length,
    unanalyzedAssets: unanalyzed,
    estimateAll: estimateProcessingCostUsd(assets.length, true, 0),
    estimateRemaining: estimateProcessingCostUsd(unanalyzed, true, 0),
  });
});

app.post('/api/projects/:id/analyze', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  try {
    const assetIds = Array.isArray(req.body?.assetIds) ? req.body.assetIds : undefined;
    const concurrency = typeof req.body?.concurrency === 'number' ? req.body.concurrency : 2;
    const job = startAnalyzeJob(req.auth!.ownerId, project.id, assetIds, concurrency);
    res.status(202).json({ job });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start analysis.' });
  }
});

app.get('/api/projects/:id/analysis', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const assets = Object.values(getStore().assets)
    .filter((a) => a.projectId === project.id)
    .map(refreshAssetSignedUrls);
  res.json({
    analyses: assets.filter((a) => a.analysis).map((a) => ({
      assetId: a.id,
      filename: a.filename,
      thumbnailUrl: a.thumbnailUrl,
      collection: a.collectionOverride ?? a.collection,
      analysis: a.analysis,
      editingPlan: a.editingPlan,
      lastError: a.lastError,
    })),
    pendingCount: assets.filter((a) => !a.analysis).length,
    errors: assets.filter((a) => !a.analysis && a.lastError).map((a) => ({
      assetId: a.id,
      filename: a.filename,
      error: a.lastError,
    })),
  });
});

// ---------- Batch Processing & Jobs ----------
app.post('/api/projects/:id/process', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  try {
    const assetIds = Array.isArray(req.body?.assetIds) ? req.body.assetIds : undefined;
    const concurrency = typeof req.body?.concurrency === 'number' ? req.body.concurrency : 3;
    const job = startProcessJob(req.auth!.ownerId, project.id, assetIds, concurrency);
    res.status(202).json({ job });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to start processing.' });
  }
});

app.get('/api/projects/:id/jobs', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const jobs = Object.values(getStore().jobs)
    .filter((j) => j.projectId === project.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({ jobs });
});

app.post('/api/jobs/:id/cancel', requireAuth, (req: Request, res: Response) => {
  const job = cancelJob(req.params.id, req.auth!.ownerId);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }
  res.json({ job });
});

app.post('/api/jobs/:id/resume', requireAuth, (req: Request, res: Response) => {
  const job = resumeJob(req.params.id, req.auth!.ownerId);
  if (!job) {
    res.status(404).json({ error: 'Job not found.' });
    return;
  }
  res.json({ job });
});

// ---------- Album Designer ----------
app.get('/api/projects/:id/albums', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const albums = Object.values(getStore().albums)
    .filter((al) => al.projectId === project.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  res.json({ albums });
});

app.post('/api/projects/:id/albums/generate', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const assets = Object.values(getStore().assets)
    .filter((a) => a.projectId === project.id)
    .map(refreshAssetSignedUrls);
  if (assets.length === 0) {
    res.status(400).json({ error: 'Upload photographs before generating album sheets.' });
    return;
  }
  const allowReuse = Boolean(req.body?.allowReuse);
  const title =
    typeof req.body?.title === 'string' && req.body.title.trim().length > 0
      ? req.body.title.trim().slice(0, 160)
      : `${project.name} — Signature Album`;

  const sheets = generateAlbumSheetsFromAssets(assets, project.printSpecs, allowReuse);
  const now = new Date().toISOString();
  const album: Album = {
    id: safeId('alb'),
    projectId: project.id,
    ownerId: project.ownerId,
    title,
    widthIn: project.printSpecs.widthIn,
    heightIn: project.printSpecs.heightIn,
    dpi: project.printSpecs.dpi,
    bleedIn: project.printSpecs.bleedIn,
    safeMarginIn: project.printSpecs.safeMarginIn,
    gutterIn: project.printSpecs.gutterIn,
    sheets,
    createdAt: now,
    updatedAt: now,
  };
  getStore().albums[album.id] = album;
  schedulePersist();
  res.status(201).json({ album });
});

app.patch('/api/projects/:id/albums/:albumId/sheets/:sheetId', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const album = getStore().albums[req.params.albumId];
  if (!album || album.projectId !== project.id) {
    res.status(404).json({ error: 'Album not found.' });
    return;
  }
  const idx = album.sheets.findIndex((s) => s.id === req.params.sheetId);
  if (idx === -1) {
    res.status(404).json({ error: 'Sheet not found.' });
    return;
  }
  const templateId = req.body?.templateId as LayoutTemplateId | undefined;
  if (templateId) {
    const assetsById = Object.fromEntries(
      Object.values(getStore().assets)
        .filter((a) => a.projectId === project.id)
        .map((a) => [a.id, a]),
    );
    album.sheets[idx] = applyTemplateToSheet(album.sheets[idx], templateId, assetsById, project.printSpecs);
  }
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    album.sheets[idx].title = req.body.title.trim().slice(0, 120);
  }
  if (typeof req.body?.backgroundColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.backgroundColor)) {
    album.sheets[idx].backgroundColor = req.body.backgroundColor;
  }
  album.updatedAt = new Date().toISOString();
  schedulePersist();
  res.json({ album });
});

// ---------- Quality Control ----------
app.get('/api/projects/:id/quality', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const assets = Object.values(getStore().assets)
    .filter((a) => a.projectId === project.id)
    .map(refreshAssetSignedUrls);
  const reports = assets.filter((a) => a.qualityReport).map((a) => ({
    assetId: a.id,
    filename: a.filename,
    status: a.status,
    originalThumbnailUrl: a.thumbnailUrl,
    editedThumbnailUrl: a.editedThumbnailUrl,
    originalUrl: a.originalUrl,
    editedUrl: a.editedUrl,
    report: a.qualityReport,
    operations: a.operationsHistory,
  }));
  res.json({
    summary: {
      total: assets.length,
      passed: reports.filter((r) => r.report?.overallStatus === 'pass').length,
      review: reports.filter((r) => r.report?.overallStatus === 'review').length,
      failed: assets.filter((a) => a.status === 'failed').length,
      unprocessed: assets.filter((a) => !a.qualityReport && a.status !== 'failed').length,
    },
    reports,
    failedAssets: assets.filter((a) => a.status === 'failed').map((a) => ({
      assetId: a.id,
      filename: a.filename,
      error: a.lastError ?? 'Processing error',
      retryCount: a.retryCount,
    })),
  });
});

// ---------- Export Center ----------
app.get('/api/projects/:id/exports', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const exportsList = Object.values(getStore().exports)
    .filter((e) => e.projectId === project.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Refresh download signatures
  const refreshed = exportsList.map((e) => ({
    ...e,
    files: e.files.map((f) => ({
      ...f,
      downloadUrl: `${signMediaPath(project.ownerId, `${project.id}/exports/${e.id}/${f.filename}`, 24 * 60 * 60 * 1000)}&download=1`,
    })),
  }));
  res.json({ exports: refreshed });
});

app.get('/api/projects/:id/export/preflight', requireAuth, (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const assets = Object.values(getStore().assets).filter((a) => a.projectId === project.id);
  const dpi = Number(req.query.dpi ?? project.printSpecs.dpi) || project.printSpecs.dpi;
  const checks = assets.map((a) => ({
    assetId: a.id,
    filename: a.filename,
    status: a.status,
    ...validatePrintDimensions(
      a.metadata.width,
      a.metadata.height,
      project.printSpecs.widthIn,
      project.printSpecs.heightIn,
      dpi,
    ),
  }));
  res.json({
    dpi,
    widthIn: project.printSpecs.widthIn,
    heightIn: project.printSpecs.heightIn,
    insufficientCount: checks.filter((c) => !c.sufficient).length,
    failedCount: assets.filter((a) => a.status === 'failed').length,
    checks,
  });
});

app.post('/api/projects/:id/export', requireAuth, async (req: Request, res: Response) => {
  const project = getOwnedProject(req.params.id, req.auth!.ownerId);
  if (!project) {
    res.status(404).json({ error: 'Project not found.' });
    return;
  }
  const format = ['jpeg', 'tiff', 'png', 'pdf_proof', 'project_json'].includes(req.body?.format)
    ? req.body.format
    : 'jpeg';
  const scope = req.body?.scope === 'album_sheets' ? 'album_sheets' : 'edited_photos';
  const allowUpscale = Boolean(req.body?.allowUpscale);
  const dpi = typeof req.body?.dpi === 'number' ? Math.max(150, Math.min(600, req.body.dpi)) : project.printSpecs.dpi;
  const quality = typeof req.body?.quality === 'number' ? Math.max(60, Math.min(100, req.body.quality)) : project.printSpecs.exportQuality;
  const bleedIn = typeof req.body?.bleedIn === 'number' ? Math.max(0, Math.min(1, req.body.bleedIn)) : project.printSpecs.bleedIn;

  const store = getStore();
  const assets = Object.values(store.assets).filter((a) => a.projectId === project.id);
  const album = Object.values(store.albums)
    .filter((al) => al.projectId === project.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

  try {
    const job = await executeExportJob(project.ownerId, project.id, assets, album, project.printSpecs, {
      format,
      scope,
      allowUpscale,
      dpi,
      quality,
      bleedIn,
    });
    store.exports[job.id] = job;
    recalcProjectCounters(project.id);
    schedulePersist();
    res.status(201).json({
      exportJob: {
        ...job,
        files: job.files.map((f) => ({
          ...f,
          downloadUrl: `${f.downloadUrl}&download=1`,
        })),
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Export failed.' });
  }
});

// ---------- Studio Editing Profiles ("MY EDITING STYLE") ----------
app.get('/api/styles', requireAuth, (req: Request, res: Response) => {
  const profiles = ensureDefaultProfiles(req.auth!.ownerId);
  res.json({ profiles });
});

app.post('/api/styles', requireAuth, (req: Request, res: Response) => {
  const parsed = EditingProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid editing profile.', details: parsed.error.flatten() });
    return;
  }
  const now = new Date().toISOString();
  const profile: EditingProfile = {
    id: safeId('prf'),
    ownerId: req.auth!.ownerId,
    ...parsed.data,
    createdAt: now,
    updatedAt: now,
  };
  getStore().editingProfiles[profile.id] = profile;
  schedulePersist();
  res.status(201).json({ profile });
});

app.put('/api/styles/:id', requireAuth, (req: Request, res: Response) => {
  const existing = getStore().editingProfiles[req.params.id];
  if (!existing || existing.ownerId !== req.auth!.ownerId) {
    res.status(404).json({ error: 'Editing profile not found.' });
    return;
  }
  const parsed = EditingProfileSchema.safeParse({ ...existing, ...req.body });
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update.', details: parsed.error.flatten() });
    return;
  }
  const updated: EditingProfile = {
    ...existing,
    ...parsed.data,
    updatedAt: new Date().toISOString(),
  };
  getStore().editingProfiles[updated.id] = updated;
  schedulePersist();
  res.json({ profile: updated });
});

app.delete('/api/styles/:id', requireAuth, (req: Request, res: Response) => {
  const existing = getStore().editingProfiles[req.params.id];
  if (!existing || existing.ownerId !== req.auth!.ownerId) {
    res.status(404).json({ error: 'Editing profile not found.' });
    return;
  }
  delete getStore().editingProfiles[req.params.id];
  schedulePersist();
  res.json({ deleted: true });
});

app.post(
  '/api/styles/infer',
  requireAuth,
  upload.fields([
    { name: 'original', maxCount: 1 },
    { name: 'edited', maxCount: 1 },
  ]),
  async (req: Request, res: Response) => {
    const fileMap = req.files as Record<string, Express.Multer.File[]> | undefined;
    const orig = fileMap?.original?.[0];
    const edited = fileMap?.edited?.[0];
    if (!orig || !edited) {
      res.status(400).json({ error: 'Upload both an original and an edited reference photograph.' });
      return;
    }
    try {
      const origResized = await sharp(orig.buffer).rotate().resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 82 }).toBuffer();
      const editResized = await sharp(edited.buffer).rotate().resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 82 }).toBuffer();
      const category = typeof req.body?.category === 'string' && req.body.category.trim() ? req.body.category.trim() : 'Outdoor Photography';
      const inferred = await inferEditingProfileFromPair(
        origResized.toString('base64'),
        'image/jpeg',
        editResized.toString('base64'),
        'image/jpeg',
        category,
      );
      res.json({ inferred });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to infer editing profile.' });
    }
  },
);

// ---------- Vite / Static Serving ----------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`STUDIOFLOW AI server running at http://localhost:${PORT}`);
  });
}

void startServer();
