import { JobFlow } from '../studio/JobFlow';
import { useState } from 'react';
import { Play, RotateCcw, Square } from 'lucide-react';
import type { PhotoAsset, ProcessingJob, Project, RuntimeConfigStatus } from '../../types/studio';
import { studioApi } from '../../services/api';
import { formatDuration, formatTimeShort, labelize, statusColorClass } from '../../utils/formatters';

interface Props {
  project: Project;
  assets: PhotoAsset[];
  jobs: ProcessingJob[];
  runtime: RuntimeConfigStatus | null;
  onRefresh: () => void;
}

export function BatchEditorView({ project, assets, jobs, runtime, onRefresh }: Props) {
  const [concurrency, setConcurrency] = useState(3);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeJobs = jobs.filter((j) => j.status === 'running' || j.status === 'queued');
  const failedAssets = assets.filter((a) => a.status === 'failed');

  const triggerProcess = async (assetIds?: string[]) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await studioApi.startProcess(project.id, assetIds, concurrency);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start batch processing.');
    } finally {
      setBusy(false);
    }
  };

  const triggerCancel = async (jobId: string) => {
    try {
      await studioApi.cancelJob(jobId);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to cancel job.');
    }
  };

  const triggerResume = async (jobId: string) => {
    try {
      await studioApi.resumeJob(jobId);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to resume job.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs font-medium text-champagne tracking-[0.08em] mb-1.5">Autonomous Batch Engine</p>
          <h1 className="font-display text-4xl text-ivory">Batch Editor</h1>
          <p className="text-xs text-ivory-dim mt-1.5 font-mono tabular-nums">
            {activeJobs.length} active job(s) · {project.processedCount}/{project.assetCount} processed · {failedAssets.length} failed
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-ivory-muted">
            <label htmlFor="be-conc">Workers</label>
            <select
              id="be-conc"
              value={concurrency}
              onChange={(e) => setConcurrency(Number(e.target.value))}
              className="bg-charcoal border border-hairline text-ivory font-mono text-xs px-2.5 py-2 outline-none"
            >
              {[1, 2, 3, 4, 6].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          {failedAssets.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void triggerProcess(failedAssets.map((a) => a.id))}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-err/60 text-ivory hover:bg-[#231517] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Retry Failed ({failedAssets.length})
            </button>
          )}
          <button
            type="button"
            disabled={busy || assets.length === 0}
            onClick={() => void triggerProcess()}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-champagne text-obsidian text-sm font-semibold hover:bg-champagne-hover transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Play className="w-4 h-4" />
            Run Full Batch
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="border border-err/50 bg-[#231517] px-4 py-3 text-xs text-ivory">{errorMsg}</div>
      )}

      {/* Tiered Processing Strategy */}
      <div className="grid grid-cols-1 md:grid-cols-3 border border-hairline bg-charcoal divide-y md:divide-y-0 md:divide-x divide-hairline">
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-ok">Tier 1 · Deterministic</p>
          <p className="text-sm font-medium text-ivory">Exposure, Colour & Tone</p>
          <p className="text-xs text-ivory-dim leading-relaxed">
            Per-image exposure, highlight-safe gamma, white balance, album colour anchor, contrast curve, denoise, and natural sharpening. Zero API cost.
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-champagne">Tier 2 · Face-Aware Local</p>
          <p className="text-sm font-medium text-ivory">Identity-Safe Enhancement</p>
          <p className="text-xs text-ivory-dim leading-relaxed">
            Feathered elliptical clarity and gentle luminance balance strictly on detected face regions. Preserves natural skin texture, age, and identity.
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <p className="text-xs font-medium text-ivory-muted">
            Tier 3 · {runtime?.generativeEditingAvailable ? 'Configured' : 'Review Only'}
          </p>
          <p className="text-sm font-medium text-ivory">Generative Object Removal</p>
          <p className="text-xs text-ivory-dim leading-relaxed">
            {runtime?.generativeEditingAvailable
              ? `Using ${runtime.generativeImageModel} strictly on non-protected distraction masks.`
              : 'No paid image model configured (GEMINI_IMAGE_MODEL). Flagged clutter is held for review without modifying originals.'}
          </p>
        </div>
      </div>

      {/* Persistent Job Queue */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl text-ivory">Processing Queue</h2>
        {jobs.length === 0 ? (
          <div className="border border-hairline bg-charcoal p-12 text-center text-sm text-ivory-dim">
            No batch jobs queued yet. Click Run Full Batch to produce edited derivatives for every photograph while preserving immutable originals.
          </div>
        ) : (
          <div className="space-y-4">
            {jobs.map((job) => {
              const done = job.completedItems + job.failedItems + job.skippedItems;
              const pct = job.totalItems > 0 ? Math.min(100, Math.round((done / job.totalItems) * 100)) : 0;
              const isActive = job.status === 'running' || job.status === 'queued';
              const canResume = job.status === 'paused' || job.status === 'cancelled';

              return (
                <div key={job.id} className="border border-hairline bg-charcoal p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5 text-sm">
                        <span className="font-medium text-ivory">{labelize(job.type)} Job</span>
                        <span className="text-[#4F4A42]">·</span>
                        <span className={`text-xs font-medium ${statusColorClass(job.status)}`}>{labelize(job.status)}</span>
                      </div>
                      <p className="text-xs text-ivory-dim font-mono tabular-nums">
                        {job.completedItems} done · {job.skippedItems} skipped · {job.failedItems} failed · {job.concurrency} workers
                        {isActive ? ` · Est. ${formatDuration(job.estimatedSecondsRemaining)} left` : ''}
                        {job.estimatedCostUsd > 0 ? ` · Est. $${job.estimatedCostUsd.toFixed(4)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => void triggerCancel(job.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-hairline text-ivory hover:border-err hover:text-err transition-colors"
                        >
                          <Square className="w-3 h-3" /> Cancel
                        </button>
                      )}
                      {canResume && (
                        <button
                          type="button"
                          onClick={() => void triggerResume(job.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#3A3327] text-champagne hover:bg-[#1D1C19] transition-colors"
                        >
                          <Play className="w-3 h-3" /> Resume
                        </button>
                      )}
                    </div>
                  </div>

                  <JobFlow job={job} asset={assets.find((a) => a.id === job.currentAssetId)} />

                  {/* Deterministic Job Progress Bar */}
                  <div className="w-full h-1.5 bg-[#222229] overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`h-full transition-transform duration-300 origin-left ${
                        job.failedItems > 0 && job.completedItems === 0 ? 'bg-err' : 'bg-champagne'
                      }`}
                      style={{ transform: `scaleX(${pct / 100})` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-ivory-dim">
                    <span>{job.currentStage ?? 'Checkpoint saved'}</span>
                    <span className="font-mono tabular-nums">{pct}%</span>
                  </div>

                  {job.logs.length > 0 && (
                    <details className="border-t border-hairline pt-3">
                      <summary className="text-xs text-ivory-dim cursor-pointer hover:text-ivory">
                        Processing logs ({job.logs.length})
                      </summary>
                      <div className="mt-2.5 max-h-48 overflow-y-auto bg-obsidian border border-hairline p-3 space-y-1 font-mono text-[11px]">
                        {[...job.logs].reverse().map((log, i) => (
                          <div key={`${log.timestamp}-${i}`} className="flex gap-2">
                            <span className="text-[#5C5850] shrink-0">{formatTimeShort(log.timestamp)}</span>
                            <span className={log.level === 'error' ? 'text-err' : log.level === 'warn' ? 'text-warn' : 'text-ivory-muted'}>
                              {log.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
