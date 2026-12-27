import type { ProcessingJob } from '../src/types/studio.ts';
import { signMediaPath } from './auth.ts';
import { analyzePhotoWithGemini } from './geminiService.ts';
import { processPhotoAssetDeterministic } from './imageEngine.ts';
import { computeAlbumColorAnchor, estimateProcessingCostUsd } from './imageMath.ts';
import { getStore, recalcProjectCounters, safeId, schedulePersist } from './storage.ts';

const cancelledJobIds = new Set<string>();
const pausedJobIds = new Set<string>();
const runningJobIds = new Set<string>();

function addLog(
  job: ProcessingJob,
  level: 'info' | 'warn' | 'error',
  message: string,
  assetId?: string,
): void {
  job.logs.push({
    timestamp: new Date().toISOString(),
    level,
    message,
    assetId,
  });
  if (job.logs.length > 250) {
    job.logs = job.logs.slice(job.logs.length - 250);
  }
  job.updatedAt = new Date().toISOString();
  schedulePersist();
}

export function cancelJob(jobId: string, ownerId: string): ProcessingJob | null {
  const store = getStore();
  const job = store.jobs[jobId];
  if (!job || job.ownerId !== ownerId) return null;
  cancelledJobIds.add(jobId);
  pausedJobIds.delete(jobId);
  job.status = 'cancelled';
  addLog(job, 'warn', 'Job cancelled by user request.');
  return job;
}

export function resumeJob(jobId: string, ownerId: string): ProcessingJob | null {
  const store = getStore();
  const job = store.jobs[jobId];
  if (!job || job.ownerId !== ownerId) return null;
  if (job.status !== 'paused' && job.status !== 'failed' && job.status !== 'cancelled') {
    return job;
  }
  cancelledJobIds.delete(jobId);
  pausedJobIds.delete(jobId);
  job.status = 'queued';
  addLog(job, 'info', 'Job resumed from persistent checkpoint.');
  if (job.type === 'analyze') {
    void executeAnalyzeJob(job.id);
  } else if (job.type === 'process') {
    void executeProcessJob(job.id);
  }
  return job;
}

export function startAnalyzeJob(
  ownerId: string,
  projectId: string,
  assetIds?: string[],
  concurrency = 2,
): ProcessingJob {
  const store = getStore();
  const project = store.projects[projectId];
  if (!project) throw new Error('Project not found.');
  const targetAssets = Object.values(store.assets).filter(
    (a) => a.projectId === projectId && a.ownerId === ownerId && (!assetIds || assetIds.includes(a.id)),
  );
  if (targetAssets.length === 0) {
    throw new Error('No photographs available to analyze.');
  }
  const cost = estimateProcessingCostUsd(targetAssets.length, true, 0);
  const now = new Date().toISOString();
  const job: ProcessingJob = {
    id: safeId('job'),
    projectId,
    ownerId,
    type: 'analyze',
    status: 'queued',
    priority: 'normal',
    concurrency: Math.max(1, Math.min(4, concurrency)),
    totalItems: targetAssets.length,
    completedItems: 0,
    skippedItems: 0,
    failedItems: 0,
    estimatedSecondsRemaining: targetAssets.length * 4,
    estimatedCostUsd: cost.totalUsd,
    logs: [],
    createdAt: now,
    updatedAt: now,
  };
  store.jobs[job.id] = job;
  project.status = 'analyzing';
  project.updatedAt = now;
  addLog(job, 'info', `Queued AI visual analysis for ${targetAssets.length} photograph(s) (est. $${cost.totalUsd.toFixed(4)}).`);
  schedulePersist();

  void executeAnalyzeJob(job.id, targetAssets.map((a) => a.id));
  return job;
}

async function executeAnalyzeJob(jobId: string, explicitIds?: string[]): Promise<void> {
  if (runningJobIds.has(jobId)) return;
  runningJobIds.add(jobId);

  const store = getStore();
  const job = store.jobs[jobId];
  if (!job) {
    runningJobIds.delete(jobId);
    return;
  }
  const project = store.projects[job.projectId];
  if (!project) {
    job.status = 'failed';
    addLog(job, 'error', 'Parent project no longer exists.');
    runningJobIds.delete(jobId);
    return;
  }

  job.status = 'running';
  job.currentStage = 'Analyzing photographs with Gemini';
  const startTime = Date.now();
  const pendingIds =
    explicitIds ??
    Object.values(store.assets)
      .filter((a) => a.projectId === job.projectId && !a.analysis)
      .map((a) => a.id);

  let cursor = 0;
  const maxRetries = 2;

  const worker = async () => {
    while (cursor < pendingIds.length) {
      if (cancelledJobIds.has(jobId) || pausedJobIds.has(jobId)) return;
      const assetId = pendingIds[cursor++];
      const asset = store.assets[assetId];
      if (!asset) {
        job.skippedItems++;
        continue;
      }

      job.currentAssetId = asset.id;
      let succeeded = false;
      let lastErr = '';

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (cancelledJobIds.has(jobId)) return;
        try {
          const { analysis, editingPlan } = await analyzePhotoWithGemini(project, asset);
          asset.analysis = analysis;
          asset.editingPlan = editingPlan;
          if (!asset.collectionOverride) {
            asset.collection = analysis.collection;
          }
          if (asset.status === 'uploaded') {
            asset.status = 'analyzed';
          }
          asset.lastError = undefined;
          asset.updatedAt = new Date().toISOString();
          job.completedItems++;
          addLog(
            job,
            'info',
            `Analyzed "${asset.filename}" → ${analysis.collection} (${analysis.quality.exposure}, WB: ${analysis.quality.whiteBalance}, Score: ${analysis.albumScore}).`,
            asset.id,
          );
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          // Do not retry missing API key or invalid auth errors
          if (
            lastErr.includes('GEMINI_API_KEY is not configured') ||
            lastErr.includes('API_KEY_INVALID') ||
            lastErr.includes('PERMISSION_DENIED')
          ) {
            break;
          }
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          }
        }
      }

      if (!succeeded) {
        job.failedItems++;
        asset.lastError = lastErr;
        asset.updatedAt = new Date().toISOString();
        addLog(job, 'error', `Analysis failed for "${asset.filename}": ${lastErr}`, asset.id);
        if (lastErr.includes('GEMINI_API_KEY is not configured')) {
          cancelledJobIds.add(jobId);
          job.status = 'failed';
          addLog(job, 'error', 'Stopped queue because GEMINI_API_KEY is not configured on the server.');
          break;
        }
      }

      const done = job.completedItems + job.failedItems + job.skippedItems;
      const elapsedSec = (Date.now() - startTime) / 1000;
      const rate = done > 0 ? elapsedSec / done : 3;
      job.estimatedSecondsRemaining = Math.max(0, Math.round(rate * (job.totalItems - done)));
      recalcProjectCounters(job.projectId);
    }
  };

  try {
    await Promise.all(Array.from({ length: job.concurrency }, () => worker()));
    if (!cancelledJobIds.has(jobId) && !pausedJobIds.has(jobId)) {
      job.status =
        job.failedItems > 0 && job.completedItems === 0
          ? 'failed'
          : job.failedItems > 0
            ? 'completed_with_errors'
            : 'completed';
      job.currentStage = 'Analysis complete';
      job.currentAssetId = undefined;
      job.estimatedSecondsRemaining = 0;
      addLog(
        job,
        job.failedItems > 0 ? 'warn' : 'info',
        `Analysis finished: ${job.completedItems} succeeded, ${job.skippedItems} skipped, ${job.failedItems} failed.`,
      );
    }
    const updatedProj = store.projects[job.projectId];
    if (updatedProj && updatedProj.status === 'analyzing') {
      updatedProj.status = 'review';
    }
    recalcProjectCounters(job.projectId);
    schedulePersist();
  } finally {
    runningJobIds.delete(jobId);
  }
}

export function startProcessJob(
  ownerId: string,
  projectId: string,
  assetIds?: string[],
  concurrency = 3,
): ProcessingJob {
  const store = getStore();
  const project = store.projects[projectId];
  if (!project) throw new Error('Project not found.');
  const targetAssets = Object.values(store.assets).filter(
    (a) => a.projectId === projectId && a.ownerId === ownerId && (!assetIds || assetIds.includes(a.id)),
  );
  if (targetAssets.length === 0) {
    throw new Error('No photographs available to process.');
  }
  const now = new Date().toISOString();
  const job: ProcessingJob = {
    id: safeId('job'),
    projectId,
    ownerId,
    type: 'process',
    status: 'queued',
    priority: 'high',
    concurrency: Math.max(1, Math.min(6, concurrency)),
    totalItems: targetAssets.length,
    completedItems: 0,
    skippedItems: 0,
    failedItems: 0,
    estimatedSecondsRemaining: Math.max(2, Math.round(targetAssets.length * 0.8)),
    estimatedCostUsd: 0,
    logs: [],
    createdAt: now,
    updatedAt: now,
  };
  store.jobs[job.id] = job;
  project.status = 'processing';
  project.updatedAt = now;
  addLog(job, 'info', `Queued deterministic & face-aware processing for ${targetAssets.length} photograph(s). Originals remain immutable.`);
  schedulePersist();

  void executeProcessJob(job.id, targetAssets.map((a) => a.id));
  return job;
}

async function executeProcessJob(jobId: string, explicitIds?: string[]): Promise<void> {
  if (runningJobIds.has(jobId)) return;
  runningJobIds.add(jobId);

  const store = getStore();
  const job = store.jobs[jobId];
  if (!job) {
    runningJobIds.delete(jobId);
    return;
  }
  const project = store.projects[job.projectId];
  if (!project) {
    job.status = 'failed';
    addLog(job, 'error', 'Parent project no longer exists.');
    runningJobIds.delete(jobId);
    return;
  }

  job.status = 'running';
  job.currentStage = 'Computing album colour consistency anchor';
  const allProjectAssets = Object.values(store.assets).filter((a) => a.projectId === job.projectId);
  const anchor = computeAlbumColorAnchor(allProjectAssets.map((a) => a.metadata));
  const profile = project.editingProfileId ? store.editingProfiles[project.editingProfileId] ?? null : null;

  addLog(
    job,
    'info',
    `Album anchor: target lum ${anchor.targetLuminance.toFixed(1)}, profile "${profile?.name ?? 'Balanced Default'}".`,
  );

  const pendingIds =
    explicitIds ??
    allProjectAssets.filter((a) => a.status !== 'edited' && a.status !== 'failed').map((a) => a.id);

  let cursor = 0;
  const maxRetries = 2;
  const startTime = Date.now();

  const worker = async () => {
    while (cursor < pendingIds.length) {
      if (cancelledJobIds.has(jobId) || pausedJobIds.has(jobId)) return;
      const assetId = pendingIds[cursor++];
      const asset = store.assets[assetId];
      if (!asset) {
        job.skippedItems++;
        continue;
      }

      job.currentAssetId = asset.id;
      job.currentStage = `Processing ${asset.filename}`;
      asset.status = 'processing';
      let succeeded = false;
      let lastErr = '';

      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const result = await processPhotoAssetDeterministic(asset, profile, anchor);
          asset.editedUrl = signMediaPath(asset.ownerId, result.editedRelPath, 24 * 60 * 60 * 1000);
          asset.editedThumbnailUrl = signMediaPath(asset.ownerId, result.editedThumbRelPath, 24 * 60 * 60 * 1000);
          asset.operationsHistory = [...asset.operationsHistory, ...result.operations];
          asset.qualityReport = result.qualityReport;
          asset.status = result.qualityReport.overallStatus === 'pass' ? 'edited' : 'review';
          asset.retryCount = attempt;
          asset.lastError = undefined;
          asset.updatedAt = new Date().toISOString();
          job.completedItems++;
          addLog(
            job,
            result.qualityReport.overallStatus === 'pass' ? 'info' : 'warn',
            `Processed "${asset.filename}" → QC ${result.qualityReport.overallStatus.toUpperCase()} (lum ${result.qualityReport.metricsDelta.luminanceBefore} → ${result.qualityReport.metricsDelta.luminanceAfter}).`,
            asset.id,
          );
          succeeded = true;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          asset.retryCount = attempt + 1;
          if (attempt < maxRetries) {
            await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          }
        }
      }

      if (!succeeded) {
        asset.status = 'failed';
        asset.lastError = lastErr;
        asset.updatedAt = new Date().toISOString();
        job.failedItems++;
        addLog(job, 'error', `Failed "${asset.filename}" after ${maxRetries + 1} attempts: ${lastErr}`, asset.id);
      }

      const done = job.completedItems + job.failedItems + job.skippedItems;
      const elapsedSec = (Date.now() - startTime) / 1000;
      const rate = done > 0 ? elapsedSec / done : 0.6;
      job.estimatedSecondsRemaining = Math.max(0, Math.round(rate * (job.totalItems - done)));
      recalcProjectCounters(job.projectId);
    }
  };

  try {
    await Promise.all(Array.from({ length: job.concurrency }, () => worker()));
    if (!cancelledJobIds.has(jobId) && !pausedJobIds.has(jobId)) {
      job.status =
        job.failedItems > 0 && job.completedItems === 0
          ? 'failed'
          : job.failedItems > 0
            ? 'completed_with_errors'
            : 'completed';
      job.currentStage = 'Processing complete';
      job.currentAssetId = undefined;
      job.estimatedSecondsRemaining = 0;
      addLog(
        job,
        job.failedItems > 0 ? 'warn' : 'info',
        `Batch complete: ${job.completedItems} processed, ${job.skippedItems} skipped, ${job.failedItems} failed.`,
      );
    }
    const updatedProj = store.projects[job.projectId];
    if (updatedProj && updatedProj.status === 'processing') {
      updatedProj.status = job.failedItems > 0 ? 'review' : 'review';
    }
    recalcProjectCounters(job.projectId);
    schedulePersist();
  } finally {
    runningJobIds.delete(jobId);
  }
}

export function resumePendingJobsOnBoot(): void {
  const store = getStore();
  for (const job of Object.values(store.jobs)) {
    if (job.status === 'running' || job.status === 'queued') {
      job.status = 'paused';
      addLog(job, 'warn', 'Server restarted while job was active; paused at last checkpoint. Ready to resume.');
    }
  }
  schedulePersist();
}
