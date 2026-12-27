import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { AssetCollection, PhotoAsset } from '../../types/studio';
import { formatBytes, labelize, statusColorClass } from '../../utils/formatters';

type Mode = 'original' | 'edited' | 'split' | 'side by side';
interface Props {
  asset: PhotoAsset; list: PhotoAsset[]; collections: AssetCollection[]; startEdited: boolean;
  onSelect: (asset: PhotoAsset) => void; onClose: () => void;
  onOverride: (assetId: string, collection: AssetCollection) => void;
}
const tool = 'px-3 py-1.5 text-xs border border-white/15 disabled:opacity-35';

export function PhotoInspector({ asset, list, collections, startEdited, onSelect, onClose, onOverride }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<Mode>(startEdited ? 'edited' : 'original');
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [split, setSplit] = useState(50);
  const index = list.findIndex((a) => a.id === asset.id);
  const shown: Mode = asset.editedUrl ? mode : 'original';
  const reset = () => setView({ z: 1, x: 0, y: 0 });
  const zoom = (f: number) => setView((v) => {
    const z = Math.min(8, Math.max(1, v.z * f));
    return z === 1 ? { z, x: 0, y: 0 } : { z, x: (v.x * z) / v.z, y: (v.y * z) / v.z };
  });
  const step = (d: number) => { const next = list[index + d]; if (next) onSelect(next); };
  const clamp = (n: number) => Math.min(100, Math.max(0, n));

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    reset();
    current.current?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [asset.id]);

  const pan = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => e.currentTarget.setPointerCapture(e.pointerId),
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const { movementX: dx, movementY: dy } = e;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) setView((v) => (v.z > 1 ? { z: v.z, x: v.x + dx, y: v.y + dy } : v));
    },
    onWheel: (e: { deltaY: number }) => zoom(e.deltaY < 0 ? 1.12 : 0.89),
    onDoubleClick: () => (view.z > 1 ? reset() : zoom(3)),
  };
  const layer = (src: string, label: string, clipPath?: string) => (
    <div className="absolute inset-0" style={{ clipPath }}>
      <img src={src} alt={`${label}: ${asset.filename}`} referrerPolicy="no-referrer" draggable={false}
        className="w-full h-full object-contain select-none"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})` }} />
    </div>
  );
  const pane = 'relative flex-1 min-w-0 overflow-hidden touch-none';

  return (
    <dialog ref={dialog} onClose={onClose} className="inspector" aria-label={`Inspect ${asset.filename}`}
      onKeyDown={(e) => {
        if ((e.target as Element).closest('select, [role="slider"]')) return;
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
        if (e.key === '+' || e.key === '=') zoom(1.25);
        if (e.key === '-') zoom(0.8);
        if (e.key === '0') reset();
      }}>
      <div className="flex-1 min-w-0 min-h-[70dvh] flex flex-col">
        <div className="flex flex-wrap items-center gap-2 p-3">
          {(['original', 'edited', 'split', 'side by side'] as Mode[]).map((m) => (
            <button key={m} type="button" aria-pressed={shown === m} disabled={m !== 'original' && !asset.editedUrl}
              onClick={() => setMode(m)} className={`${tool} ${shown === m ? 'bg-white/15' : ''}`}>{labelize(m)}</button>
          ))}
          <span className="ml-auto" />
          <button type="button" className={tool} aria-label="Zoom out" onClick={() => zoom(0.8)}>−</button>
          <button type="button" className={`${tool} font-mono w-20`} onClick={reset}>{view.z === 1 ? 'Fit' : `${view.z.toFixed(1)}×`}</button>
          <button type="button" className={tool} aria-label="Zoom in" onClick={() => zoom(1.25)}>+</button>
          <button type="button" className={tool} disabled={index <= 0} onClick={() => step(-1)}>Previous</button>
          <button type="button" className={tool} disabled={index < 0 || index >= list.length - 1} onClick={() => step(1)}>Next</button>
          <button type="button" className={tool} onClick={() => dialog.current?.close()}>Close</button>
        </div>

        <div key={asset.id} className="view-enter flex-1 min-h-0 flex gap-1">
          {shown === 'side by side' ? (
            <>
              <div className={pane} {...pan}>{layer(asset.originalUrl, 'Original')}</div>
              <div className={pane} {...pan}>{layer(asset.editedUrl!, 'Edited')}</div>
            </>
          ) : (
            <div className={pane} {...pan}>
              {layer(shown === 'original' ? asset.originalUrl : asset.editedUrl!, shown === 'original' ? 'Original' : 'Edited')}
              {shown === 'split' && (
                <>
                  {layer(asset.originalUrl, 'Original', `inset(0 ${100 - split}% 0 0)`)}
                  <div role="slider" tabIndex={0} aria-label="Original to edited divider" aria-valuemin={0} aria-valuemax={100}
                    aria-valuenow={Math.round(split)} style={{ left: `${split}%` }}
                    className="absolute inset-y-0 w-8 -translate-x-1/2 cursor-ew-resize flex justify-center"
                    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }}
                    onPointerMove={(e) => {
                      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                      const box = e.currentTarget.parentElement!.getBoundingClientRect();
                      setSplit(clamp(((e.clientX - box.left) / box.width) * 100));
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowLeft') setSplit((s) => clamp(s - 2));
                      if (e.key === 'ArrowRight') setSplit((s) => clamp(s + 2));
                    }}>
                    <span className="w-px bg-white shadow-[0_0_0_1px_rgb(0_0_0/.5)]" />
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex gap-1 overflow-x-auto p-2 shrink-0" aria-label="Filmstrip">
          {list.slice(Math.max(0, index - 20), Math.max(0, index) + 21).map((a) => (
            <button key={a.id} ref={a.id === asset.id ? current : undefined} type="button" onClick={() => onSelect(a)}
              aria-label={a.filename} aria-current={a.id === asset.id}
              className={`h-14 w-20 shrink-0 border ${a.id === asset.id ? 'border-white' : 'border-transparent opacity-55'}`}>
              <img src={a.thumbnailUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="w-full h-full object-contain" />
            </button>
          ))}
        </div>
      </div>

      <aside className="lg:w-[340px] shrink-0 lg:overflow-y-auto bg-charcoal p-6 space-y-5">
        <div>
          <h2 className="font-display text-2xl break-all">{asset.filename}</h2>
          <p className="text-xs text-ivory-dim mt-1">{labelize(asset.status)} · Original immutable</p>
          {asset.lastError && <p role="alert" className="text-xs text-err mt-2">{asset.lastError}</p>}
        </div>
        <div>
                <label htmlFor="inspector-collection" className="block text-xs text-ivory-dim mb-1.5">
                  Collection Assignment (Manual Override)
                </label>
                <select
                  id="inspector-collection"
                  value={asset.collectionOverride ?? asset.collection}
                  onChange={(e) => onOverride(asset.id, e.target.value as AssetCollection)}
                  className="w-full bg-surface border border-hairline text-ivory text-xs px-3 py-2 outline-none focus:border-champagne"
                >
                  {collections.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="border-t border-hairline pt-4 space-y-2 text-xs">
                <h3 className="text-champagne font-medium mb-2">Metadata & Measured Signals</h3>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Dimensions</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.width} × {asset.metadata.height} px</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">File Size</span><span className="font-mono tabular-nums text-ivory">{formatBytes(asset.metadata.fileSizeBytes)}</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Camera</span><span className="text-ivory truncate">{[asset.metadata.cameraMake, asset.metadata.cameraModel].filter(Boolean).join(' ') || 'Unavailable'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Exposure</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.aperture ? `f/${asset.metadata.aperture}` : '—'} · {asset.metadata.shutterSpeed ?? '—'} · ISO {asset.metadata.iso ?? '—'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Mean Luminance</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.meanLuminance} / 255</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">RGB Average</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.avgR}, {asset.metadata.avgG}, {asset.metadata.avgB}</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Colour Cast Delta</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.colorCastDelta}</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Shadow / Highlight Clip</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.shadowClipPct}% / {asset.metadata.highlightClipPct}%</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">Sharpness Index</span><span className="font-mono tabular-nums text-ivory">{asset.metadata.sharpnessEstimate}</span></div>
                <div className="flex justify-between gap-2"><span className="text-ivory-dim">SHA-256</span><span className="font-mono text-[10px] text-ivory-dim">{asset.metadata.sha256.slice(0, 16)}…</span></div>
              </div>

              {asset.operationsHistory.length > 0 && (
                <div className="border-t border-hairline pt-4 space-y-2">
                  <h3 className="text-xs text-champagne font-medium">Operation History</h3>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {asset.operationsHistory.map((op) => (
                      <div key={op.id} className="text-[11px] text-ivory-muted">
                        <span className="text-ivory font-medium">{labelize(op.type)}</span> ·{' '}
                        <span className={statusColorClass(op.status)}>{labelize(op.status)}</span>
                        <p className="text-ivory-dim">{op.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
        {asset.analysis && (
          <div className="border-t border-hairline pt-4 space-y-1.5 text-xs">
            <h3 className="text-champagne font-medium">Analysis, {Math.round(asset.analysis.confidence <= 1 ? asset.analysis.confidence * 100 : asset.analysis.confidence)}% confidence</h3>
            <p className="text-ivory-dim">{asset.analysis.source === 'gemini-helium' ? 'Gemini' : 'Measured image signals'}</p>
            {Object.entries(asset.analysis.quality).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2"><span className="text-ivory-dim">{labelize(k.replace(/([A-Z])/g, ' $1'))}</span><span>{labelize(v)}</span></div>
            ))}
            {asset.analysis.detectedIssues.map((issue) => <p key={issue} className="text-warn">{issue}</p>)}
          </div>
        )}
        {asset.qualityReport && (
          <div className="border-t border-hairline pt-4 space-y-1.5 text-xs">
            <h3 className="text-champagne font-medium">Quality check: {labelize(asset.qualityReport.overallStatus)}</h3>
            {asset.qualityReport.checks.map((c) => (
              <p key={c.name}><span className={c.status === 'pass' ? 'text-ok' : c.status === 'warn' ? 'text-warn' : 'text-err'}>{c.name}</span><span className="block text-ivory-dim">{c.detail}</span></p>
            ))}
          </div>
        )}
      </aside>
    </dialog>
  );
}
