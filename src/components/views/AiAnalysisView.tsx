import { useEffect, useState } from 'react';
import { ScanEye, ShieldCheck } from 'lucide-react';
import type { PhotoAsset, Project } from '../../types/studio';
import { studioApi } from '../../services/api';
import { labelize, statusColorClass } from '../../utils/formatters';

interface Props {
  project: Project;
  assets: PhotoAsset[];
  onStartAnalyze: () => void;
  geminiConfigured: boolean;
}

export function AiAnalysisView({ project, assets, onStartAnalyze, geminiConfigured }: Props) {
  const [selectedId, setSelectedId] = useState<string | null>(assets[0]?.id ?? null);
  const [estimate, setEstimate] = useState<{
    totalAssets: number;
    unanalyzedAssets: number;
    estimateRemaining: { totalUsd: number };
  } | null>(null);

  useEffect(() => {
    studioApi.getEstimate(project.id).then(setEstimate).catch(() => setEstimate(null));
  }, [project.id, assets.length]);

  const analyzed = assets.filter((a) => a.analysis);
  const failed = assets.filter((a) => !a.analysis && a.lastError);
  const selected = assets.find((a) => a.id === selectedId) ?? analyzed[0] ?? assets[0] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs font-medium text-champagne tracking-[0.08em] mb-1.5">Gemini Visual Intelligence</p>
          <h1 className="font-display text-4xl text-ivory">AI Analysis & Editing Plans</h1>
          <p className="text-xs text-ivory-dim mt-1.5 font-mono tabular-nums">
            {analyzed.length} analyzed · {assets.length - analyzed.length} pending
            {estimate ? ` · Est. remaining cost: $${estimate.estimateRemaining.totalUsd.toFixed(4)}` : ''}
          </p>
        </div>
        <button
          type="button"
          disabled={assets.length === 0 || !geminiConfigured}
          onClick={onStartAnalyze}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-champagne text-obsidian text-sm font-semibold hover:bg-champagne-hover transition-colors disabled:opacity-40 whitespace-nowrap"
        >
          <ScanEye className="w-4 h-4" />
          {analyzed.length > 0 ? 'Re-Run AI Analysis' : 'Analyze All Photos'}
        </button>
      </div>

      {!geminiConfigured && (
        <div role="alert" className="border border-warn/50 bg-[#1D1912] px-4 py-3 text-xs text-ivory leading-relaxed">
          Gemini visual analysis is currently unavailable because <span className="font-mono">GEMINI_API_KEY</span> is not configured on the server. Deterministic exposure, colour balance, contrast, sharpening, album design, and print exports remain fully operational.
        </div>
      )}

      {failed.length > 0 && (
        <div role="alert" className="border border-err/50 bg-[#231517] px-4 py-3 text-xs text-ivory space-y-1">
          <p className="font-medium">{failed.length} photograph(s) failed AI analysis:</p>
          <p className="text-ivory-muted">{failed[0].lastError}</p>
        </div>
      )}

      {assets.length === 0 ? (
        <div className="border border-hairline bg-charcoal p-12 text-center text-sm text-ivory-dim">
          Upload photographs in Photo Library first to run visual analysis.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Asset List */}
          <div className="xl:col-span-4 border border-hairline bg-charcoal divide-y divide-hairline max-h-[680px] overflow-y-auto">
            {assets.map((asset) => {
              const active = selected?.id === asset.id;
              return (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => setSelectedId(asset.id)}
                  className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors ${
                    active ? 'bg-[#1D1C19]' : 'hover:bg-surface'
                  }`}
                >
                  <img
                    src={asset.thumbnailUrl}
                    alt={asset.filename}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 object-cover bg-obsidian shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-ivory truncate">{asset.filename}</p>
                    <p className="text-[11px] text-ivory-dim mt-0.5 truncate">
                      {asset.analysis
                        ? `${asset.collectionOverride ?? asset.collection} · Score ${asset.analysis.albumScore}`
                        : asset.lastError
                          ? 'Analysis failed'
                          : 'Awaiting analysis'}
                    </p>
                  </div>
                  {asset.analysis && (
                    <span className="font-mono text-[11px] text-champagne tabular-nums shrink-0">
                      {Math.round(asset.analysis.confidence * 100)}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Detail Panel */}
          <div className="xl:col-span-8 space-y-6">
            {selected && (
              <>
                <div className="border border-hairline bg-charcoal p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-2xl text-ivory">{selected.filename}</h2>
                      <p className="text-xs text-ivory-dim mt-1">
                        {selected.analysis
                          ? `Source: ${selected.analysis.source} · Confidence ${Math.round(selected.analysis.confidence * 100)}% · Print: ${labelize(selected.analysis.quality.printSuitability)}`
                          : 'No Gemini analysis recorded yet for this photograph.'}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-xs text-ok">
                      <ShieldCheck className="w-3.5 h-3.5" /> Identity preservation enforced
                    </span>
                  </div>

                  {/* Image with Detected Region Bounding Boxes */}
                  <div className="bg-obsidian flex justify-center p-2 border border-hairline">
                    <div className="relative inline-block max-w-full">
                      <img
                        src={selected.thumbnailUrl}
                        alt={selected.filename}
                        referrerPolicy="no-referrer"
                        className="max-h-[360px] w-auto object-contain block"
                      />
                      {selected.analysis?.detectedRegions.map((reg, idx) => (
                        <div
                          key={`${reg.label}-${idx}`}
                          title={`${reg.label}: ${reg.reason}`}
                          style={{
                            left: `${reg.box.x * 100}%`,
                            top: `${reg.box.y * 100}%`,
                            width: `${reg.box.w * 100}%`,
                            height: `${reg.box.h * 100}%`,
                          }}
                          className={`absolute border ${
                            reg.removalAllowed ? 'border-warn' : 'border-ok'
                          }`}
                        >
                          <span
                            className={`text-[10px] px-1 py-0.5 leading-none block w-fit ${
                              reg.removalAllowed
                                ? 'bg-warn text-obsidian'
                                : 'bg-ok text-obsidian'
                            }`}
                          >
                            {reg.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {selected.analysis ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 pt-2 border-t border-hairline text-xs">
                      {Object.entries(selected.analysis.quality).map(([k, v]) => (
                        <div key={k}>
                          <p className="text-ivory-dim">{labelize(k)}</p>
                          <p className={`font-medium mt-0.5 ${statusColorClass(String(v))}`}>{labelize(String(v))}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-ivory-dim leading-relaxed">
                      Run AI Analysis to evaluate exposure, white balance, colour cast, sharpness, noise, composition, face visibility, background distractions, and print suitability using Gemini.
                    </p>
                  )}

                  {selected.analysis && selected.analysis.detectedIssues.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-4 border-t border-hairline text-xs">
                      <div>
                        <h3 className="text-champagne font-medium mb-2">Detected Issues</h3>
                        <ul className="space-y-1 text-ivory-muted list-disc pl-4">
                          {selected.analysis.detectedIssues.map((issue, i) => (
                            <li key={i}>{issue}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <h3 className="text-champagne font-medium mb-2">Recommendations</h3>
                        <ul className="space-y-1 text-ivory-muted list-disc pl-4">
                          {selected.analysis.recommendations.map((rec, i) => (
                            <li key={i}>{rec}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  )}
                </div>

                {selected.editingPlan && (
                  <div className="border border-hairline bg-charcoal p-6 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <h3 className="font-display text-xl text-ivory">Validated Editing Plan</h3>
                      <span className="text-xs font-mono text-ivory-dim">
                        {selected.editingPlan.operations.length} operations · Non-generative
                      </span>
                    </div>
                    <div className="divide-y divide-hairline text-xs">
                      {selected.editingPlan.operations.map((op) => (
                        <div key={op.type} className="py-2.5 flex items-start justify-between gap-4">
                          <div>
                            <p className="font-medium text-ivory">
                              {labelize(op.type)} · Tier {op.tier}
                            </p>
                            <p className="text-ivory-dim mt-0.5">{op.rationale}</p>
                          </div>
                          <span className="font-mono text-[11px] text-champagne shrink-0">
                            {op.enabled ? labelize(op.priority) : 'Review Only'}
                          </span>
                        </div>
                      ))}
                    </div>
                    <details className="pt-2 border-t border-hairline">
                      <summary className="text-xs text-ivory-dim cursor-pointer hover:text-ivory">
                        View structured JSON plan
                      </summary>
                      <pre className="mt-3 p-3 bg-obsidian border border-hairline font-mono text-[11px] text-ivory-muted overflow-x-auto max-h-60">
                        {JSON.stringify(selected.editingPlan, null, 2)}
                      </pre>
                    </details>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
