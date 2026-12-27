import { useEffect, useState } from 'react';
import { AlertTriangle, Download } from 'lucide-react';
import type { Album, ExportJob, Project } from '../../types/studio';
import { studioApi } from '../../services/api';
import { formatBytes, formatShortDate, labelize, statusColorClass } from '../../utils/formatters';

interface Props {
  project: Project;
  albums: Album[];
  exportsHistory: ExportJob[];
  onExportCompleted: (job: ExportJob) => void;
}

export function ExportCenterView({ project, albums, exportsHistory, onExportCompleted }: Props) {
  const [format, setFormat] = useState<ExportJob['format']>('jpeg');
  const [scope, setScope] = useState<ExportJob['scope']>('edited_photos');
  const [dpi, setDpi] = useState(project.printSpecs.dpi);
  const [quality, setQuality] = useState(project.printSpecs.exportQuality);
  const [bleedIn, setBleedIn] = useState(project.printSpecs.bleedIn);
  const [allowUpscale, setAllowUpscale] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preflight, setPreflight] = useState<{
    insufficientCount: number;
    failedCount: number;
    checks: { assetId: string; filename: string; sufficient: boolean; effectiveDpi: number; message: string }[];
  } | null>(null);

  useEffect(() => {
    studioApi.getExportPreflight(project.id, dpi).then(setPreflight).catch(() => setPreflight(null));
  }, [project.id, dpi, project.processedCount]);

  const handleExport = async () => {
    setExporting(true);
    setErrorMsg(null);
    try {
      const { exportJob } = await studioApi.createExport(project.id, {
        format,
        scope: format === 'pdf_proof' ? 'album_sheets' : scope,
        allowUpscale,
        dpi,
        quality,
        bleedIn,
      });
      onExportCompleted(exportJob);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="border-b border-[#26262D] pb-6">
        <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-1.5">Print Production</p>
        <h1 className="font-display text-4xl text-[#F2EDE4]">Export Center</h1>
        <p className="text-xs text-[#847D72] mt-1.5 font-mono tabular-nums">
          Target: {project.printSpecs.widthIn}×{project.printSpecs.heightIn}" · {project.printSpecs.colorProfile} · Bleed {bleedIn}" · Safe margin {project.printSpecs.safeMarginIn}"
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="border border-[#C45C5C]/50 bg-[#231517] px-4 py-3 text-xs text-[#F2EDE4]">{errorMsg}</div>
      )}

      {/* Preflight Resolution Warning */}
      {preflight && (preflight.insufficientCount > 0 || preflight.failedCount > 0) && (
        <div className="border border-[#C8943A]/50 bg-[#1D1912] p-4 flex gap-3 text-xs text-[#F2EDE4]">
          <AlertTriangle className="w-4 h-4 text-[#C8943A] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium">
              Print preflight notice: {preflight.insufficientCount} photograph(s) below {dpi} DPI target
              {preflight.failedCount > 0 ? ` · ${preflight.failedCount} failed asset(s) will be excluded` : ''}.
            </p>
            <p className="text-[#B8B0A2]">
              STUDIOFLOW AI never upscales silently. Leave upscaling disabled to preserve native detail or opt in explicitly below.
            </p>
          </div>
        </div>
      )}

      {/* Export Controls */}
      <section className="border border-[#26262D] bg-[#141418] p-6 space-y-5">
        <h2 className="font-display text-2xl text-[#F2EDE4]">Export Configuration</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div>
            <label htmlFor="exp-format" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Output Format
            </label>
            <select
              id="exp-format"
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportJob['format'])}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 outline-none"
            >
              <option value="jpeg">High-Res JPEG</option>
              <option value="tiff">Print TIFF (LZW)</option>
              <option value="png">Lossless PNG</option>
              <option value="pdf_proof">PDF Album Proof</option>
              <option value="project_json">Editable Composition Project (JSON)</option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-scope" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Export Scope
            </label>
            <select
              id="exp-scope"
              disabled={format === 'pdf_proof' || format === 'project_json'}
              value={format === 'pdf_proof' ? 'album_sheets' : scope}
              onChange={(e) => setScope(e.target.value as ExportJob['scope'])}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 outline-none disabled:opacity-50"
            >
              <option value="edited_photos">Edited Individual Photos</option>
              <option value="album_sheets" disabled={albums.length === 0}>
                Album Spreads {albums.length === 0 ? '(Generate first)' : ''}
              </option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-dpi" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              DPI Metadata
            </label>
            <select
              id="exp-dpi"
              value={dpi}
              onChange={(e) => setDpi(Number(e.target.value))}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums outline-none"
            >
              <option value={150}>150 DPI (Web Proof)</option>
              <option value={240}>240 DPI (Large Format)</option>
              <option value={300}>300 DPI (Album Print Standard)</option>
            </select>
          </div>

          <div>
            <label htmlFor="exp-quality" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              JPEG Quality ({quality}%)
            </label>
            <input
              id="exp-quality"
              type="range"
              min={70}
              max={100}
              value={quality}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="w-full accent-[#C9A96E] mt-2"
            />
          </div>

          <div>
            <label htmlFor="exp-bleed" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Bleed Margin (in)
            </label>
            <input
              id="exp-bleed"
              type="number"
              step="0.0625"
              min={0}
              max={1}
              value={bleedIn}
              onChange={(e) => setBleedIn(Number(e.target.value))}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums outline-none"
            />
          </div>

          <div className="flex items-end pb-2">
            <label className="inline-flex items-center gap-2 text-xs text-[#B8B0A2] cursor-pointer">
              <input
                type="checkbox"
                checked={allowUpscale}
                onChange={(e) => setAllowUpscale(e.target.checked)}
                className="accent-[#C9A96E]"
              />
              Explicitly allow upscaling
            </label>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#C9A96E] text-[#0B0B0D] text-sm font-semibold hover:bg-[#D8BC87] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Rendering Export…' : 'Generate Export Package'}
          </button>
        </div>
      </section>

      {/* Export History */}
      <section className="space-y-4">
        <h2 className="font-display text-2xl text-[#F2EDE4]">Export History</h2>
        {exportsHistory.length === 0 ? (
          <div className="border border-[#26262D] bg-[#141418] p-10 text-center text-xs text-[#847D72]">
            Completed JPEG, TIFF, PNG, PDF proof, and project JSON exports will appear here with direct download links.
          </div>
        ) : (
          <div className="space-y-4">
            {exportsHistory.map((job) => (
              <div key={job.id} className="border border-[#26262D] bg-[#141418] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div>
                    <span className="font-medium text-[#F2EDE4]">{job.format.toUpperCase().replace('_', ' ')}</span>
                    <span className="text-[#4F4A42] mx-2">·</span>
                    <span className="text-[#B8B0A2]">{labelize(job.scope)}</span>
                    <span className="text-[#4F4A42] mx-2">·</span>
                    <span className={statusColorClass(job.status)}>{labelize(job.status)}</span>
                  </div>
                  <div className="font-mono text-[#847D72] tabular-nums">
                    {job.fileCount} file(s) · {formatBytes(job.totalBytes)} · {job.dpi} DPI · {formatShortDate(job.createdAt)}
                  </div>
                </div>
                {job.warnings.length > 0 && (
                  <ul className="text-[11px] text-[#C8943A] list-disc pl-4 space-y-0.5">
                    {job.warnings.slice(0, 5).map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {job.files.map((f) => (
                    <a
                      key={f.filename}
                      href={f.downloadUrl}
                      download={f.filename}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#26262D] text-[#F2EDE4] hover:border-[#C9A96E] hover:text-[#C9A96E] transition-colors"
                    >
                      <Download className="w-3 h-3" />
                      {f.filename}
                    </a>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
