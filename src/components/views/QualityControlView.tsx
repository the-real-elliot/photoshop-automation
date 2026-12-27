import { useEffect, useState } from 'react';
import { Check, Flag, RotateCcw } from 'lucide-react';
import type { PhotoAsset, Project } from '../../types/studio';
import { studioApi } from '../../services/api';
import { labelize, statusColorClass } from '../../utils/formatters';

interface Props {
  project: Project;
  assets: PhotoAsset[];
  onRefresh: () => void;
}

export function QualityControlView({ project, assets, onRefresh }: Props) {
  const [data, setData] = useState<{
    summary: { total: number; passed: number; review: number; failed: number; unprocessed: number };
    reports: {
      assetId: string;
      filename: string;
      status: PhotoAsset['status'];
      originalThumbnailUrl: string;
      editedThumbnailUrl?: string;
      originalUrl: string;
      editedUrl?: string;
      report: PhotoAsset['qualityReport'];
      operations: PhotoAsset['operationsHistory'];
    }[];
    failedAssets: { assetId: string; filename: string; error: string; retryCount: number }[];
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sliderPct, setSliderPct] = useState(50);

  const loadQuality = () => {
    studioApi.getQuality(project.id).then((res) => {
      setData(res);
      if (!selectedId && res.reports.length > 0) {
        setSelectedId(res.reports[0].assetId);
      }
    }).catch(() => {});
  };

  useEffect(() => {
    loadQuality();
  }, [project.id, assets.length, project.processedCount]);

  const activeItem =
    data?.reports.find((r) => r.assetId === selectedId) ?? data?.reports[0] ?? null;

  const setDecision = async (assetId: string, decision: 'approved' | 'flagged') => {
    await studioApi.updateAsset(project.id, assetId, { userDecision: decision });
    loadQuality();
    onRefresh();
  };

  const reprocessAsset = async (assetId: string) => {
    await studioApi.startProcess(project.id, [assetId], 1);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-[#26262D] pb-6">
        <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-1.5">Automated Verification</p>
        <h1 className="font-display text-4xl text-[#F2EDE4]">Quality Control</h1>
        <p className="text-xs text-[#847D72] mt-1.5 font-mono tabular-nums">
          {data?.summary.passed ?? 0} passed · {data?.summary.review ?? 0} review · {data?.summary.failed ?? 0} failed · {data?.summary.unprocessed ?? 0} awaiting processing
        </p>
      </div>

      {!data || data.reports.length === 0 ? (
        <div className="border border-[#26262D] bg-[#141418] p-14 text-center text-sm text-[#847D72]">
          No quality reports yet. Run Batch Edit to generate edited derivatives and automated QA inspections.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Processed list */}
          <div className="xl:col-span-4 border border-[#26262D] bg-[#141418] divide-y divide-[#26262D] max-h-[680px] overflow-y-auto">
            {data.reports.map((item) => {
              const selected = activeItem?.assetId === item.assetId;
              return (
                <button
                  key={item.assetId}
                  type="button"
                  onClick={() => setSelectedId(item.assetId)}
                  className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors ${
                    selected ? 'bg-[#1D1C19]' : 'hover:bg-[#19191E]'
                  }`}
                >
                  <img
                    src={item.editedThumbnailUrl ?? item.originalThumbnailUrl}
                    alt={item.filename}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 object-cover bg-[#0B0B0D] shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[#F2EDE4] truncate">{item.filename}</p>
                    <p className={`text-[11px] mt-0.5 ${statusColorClass(item.report?.overallStatus ?? '')}`}>
                      {labelize(item.report?.overallStatus ?? 'pending')}
                      {item.report?.userDecision && item.report.userDecision !== 'pending'
                        ? ` · ${labelize(item.report.userDecision)}`
                        : ''}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Comparison & QA Checks */}
          <div className="xl:col-span-8 space-y-6">
            {activeItem && activeItem.report && (
              <>
                <div className="border border-[#26262D] bg-[#141418] p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl text-[#F2EDE4]">{activeItem.filename}</h2>
                      <p className="text-xs text-[#847D72]">Drag slider to compare immutable Original (left) vs Edited (right)</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void setDecision(activeItem.assetId, 'approved')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#4E9A6E]/60 text-[#4E9A6E] hover:bg-[#131C16] transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => void setDecision(activeItem.assetId, 'flagged')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#C8943A]/60 text-[#C8943A] hover:bg-[#1D1912] transition-colors"
                      >
                        <Flag className="w-3.5 h-3.5" /> Flag
                      </button>
                      <button
                        type="button"
                        onClick={() => void reprocessAsset(activeItem.assetId)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#26262D] text-[#B8B0A2] hover:text-[#F2EDE4] transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Reprocess
                      </button>
                    </div>
                  </div>

                  {/* Interactive Before / After Compare */}
                  <div className="space-y-3">
                    <div className="relative bg-[#0B0B0D] border border-[#26262D] overflow-hidden select-none h-[380px]">
                      <img
                        src={activeItem.editedUrl ?? activeItem.originalUrl}
                        alt={`Edited ${activeItem.filename}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain pointer-events-none"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden pointer-events-none"
                        style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                      >
                        <img
                          src={activeItem.originalUrl}
                          alt={`Original ${activeItem.filename}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-px bg-[#C9A96E] pointer-events-none"
                        style={{ left: `${sliderPct}%` }}
                      />
                      <span className="absolute top-3 left-3 text-[11px] bg-[#0B0B0D]/80 px-2 py-0.5 text-[#F2EDE4]">Original</span>
                      <span className="absolute top-3 right-3 text-[11px] bg-[#0B0B0D]/80 px-2 py-0.5 text-[#C9A96E]">Edited</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Before and after comparison position"
                      min={0}
                      max={100}
                      value={sliderPct}
                      onChange={(e) => setSliderPct(Number(e.target.value))}
                      className="w-full accent-[#C9A96E]"
                    />
                  </div>

                  {/* Pixel Delta Telemetry */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-[#26262D] pt-4 text-xs">
                    <div>
                      <p className="text-[#847D72]">Mean Luminance</p>
                      <p className="font-mono text-[#F2EDE4] tabular-nums mt-0.5">
                        {activeItem.report.metricsDelta.luminanceBefore} → {activeItem.report.metricsDelta.luminanceAfter}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#847D72]">Contrast StdDev</p>
                      <p className="font-mono text-[#F2EDE4] tabular-nums mt-0.5">
                        {activeItem.report.metricsDelta.contrastBefore} → {activeItem.report.metricsDelta.contrastAfter}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#847D72]">Colour Cast Delta</p>
                      <p className="font-mono text-[#F2EDE4] tabular-nums mt-0.5">
                        {activeItem.report.metricsDelta.colorCastBefore} → {activeItem.report.metricsDelta.colorCastAfter}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#847D72]">Sharpness Index</p>
                      <p className="font-mono text-[#F2EDE4] tabular-nums mt-0.5">
                        {activeItem.report.metricsDelta.sharpnessBefore} → {activeItem.report.metricsDelta.sharpnessAfter}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Automated QA Checks */}
                <div className="border border-[#26262D] bg-[#141418] p-6 space-y-3">
                  <h3 className="font-display text-xl text-[#F2EDE4]">Validation Checks</h3>
                  <div className="divide-y divide-[#26262D] text-xs">
                    {activeItem.report.checks.map((chk) => (
                      <div key={chk.name} className="py-2.5 flex items-start justify-between gap-4">
                        <div>
                          <p className="font-medium text-[#F2EDE4]">{chk.name}</p>
                          <p className="text-[#847D72] mt-0.5">{chk.detail}</p>
                        </div>
                        <span className={`font-medium shrink-0 ${statusColorClass(chk.status)}`}>
                          {labelize(chk.status)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {data && data.failedAssets.length > 0 && (
        <section className="border border-[#C45C5C]/40 bg-[#1B1314] p-5 space-y-2 text-xs">
          <h2 className="font-medium text-[#C45C5C]">Failed Assets (Excluded from Export)</h2>
          {data.failedAssets.map((f) => (
            <div key={f.assetId} className="flex justify-between gap-4 text-[#B8B0A2]">
              <span>{f.filename} — {f.error}</span>
              <button
                type="button"
                onClick={() => void reprocessAsset(f.assetId)}
                className="text-[#C9A96E] hover:underline shrink-0"
              >
                Retry
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
