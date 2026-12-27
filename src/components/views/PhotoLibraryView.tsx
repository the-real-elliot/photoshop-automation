import { useMemo, useRef, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import type { AssetCollection, PhotoAsset, Project } from '../../types/studio';
import { PhotoInspector } from '../studio/PhotoInspector';
import { studioApi } from '../../services/api';
import { labelize, statusColorClass } from '../../utils/formatters';

const COLLECTIONS: AssetCollection[] = [
  'Bride',
  'Groom',
  'Couple Portraits',
  'Family Portraits',
  'Friends',
  'Group Photographs',
  'Ceremony Moments',
  'Stage Photographs',
  'Candid Moments',
  'Decorations',
  'Venue Photographs',
  'Unclassified',
];

interface Props {
  project: Project;
  assets: PhotoAsset[];
  onRefresh: () => void;
  onStartAnalyze: (assetIds?: string[]) => void;
  onStartProcess: (assetIds?: string[]) => void;
}

export function PhotoLibraryView({ project, assets, onRefresh, onStartAnalyze, onStartProcess }: Props) {
  const [search, setSearch] = useState('');
  const [collectionFilter, setCollectionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'date' | 'name' | 'score' | 'luminance'>('date');
  const [selectedAsset, setSelectedAsset] = useState<PhotoAsset | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [viewEdited, setViewEdited] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [picked, setPicked] = useState<Set<string>>(new Set());
  const anchor = useRef(0);

  const filtered = useMemo(() => {
    return assets
      .filter((a) => {
        const effCol = a.collectionOverride ?? a.collection;
        if (collectionFilter !== 'all' && effCol !== collectionFilter) return false;
        if (statusFilter === 'duplicates' && !a.isDuplicate && !a.isNearDuplicate) return false;
        if (statusFilter !== 'all' && statusFilter !== 'duplicates' && a.status !== statusFilter) return false;
        if (search.trim()) {
          const q = search.trim().toLowerCase();
          return (
            a.filename.toLowerCase().includes(q) ||
            effCol.toLowerCase().includes(q) ||
            (a.metadata.cameraModel?.toLowerCase().includes(q) ?? false)
          );
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'name') return a.filename.localeCompare(b.filename);
        if (sortBy === 'score') return (b.analysis?.albumScore ?? 0) - (a.analysis?.albumScore ?? 0);
        if (sortBy === 'luminance') return a.metadata.meanLuminance - b.metadata.meanLuminance;
        const ta = a.metadata.capturedAt ?? a.createdAt;
        const tb = b.metadata.capturedAt ?? b.createdAt;
        return ta.localeCompare(tb);
      });
  }, [assets, search, collectionFilter, statusFilter, sortBy]);

  const handleUpload = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setUploadError(null);
    setUploadNotice(null);
    try {
      const files = Array.from(fileList);
      const result = await studioApi.uploadFiles(project.id, files);
      const parts = [`Uploaded ${result.uploadedCount} photograph(s).`];
      if (result.duplicateCount > 0) parts.push(`${result.duplicateCount} exact duplicate(s) flagged.`);
      if (result.nearDuplicateCount > 0) parts.push(`${result.nearDuplicateCount} near-duplicate(s) flagged.`);
      if (result.errors.length > 0) parts.push(`${result.errors.length} rejected.`);
      setUploadNotice(parts.join(' '));
      onRefresh();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleOverrideCollection = async (assetId: string, collection: AssetCollection) => {
    try {
      const { asset } = await studioApi.updateAsset(project.id, assetId, { collectionOverride: collection });
      setSelectedAsset(asset);
      onRefresh();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Could not update collection.');
    }
  };

  const ids = assets.filter((a) => picked.has(a.id)).map((a) => a.id);
  const toggle = (idx: number, range: boolean) => {
    const from = range ? Math.min(anchor.current, filtered.length - 1) : idx;
    const add = !picked.has(filtered[idx].id);
    const next = new Set(picked);
    for (const a of filtered.slice(Math.min(from, idx), Math.max(from, idx) + 1)) {
      if (add) next.add(a.id); else next.delete(a.id);
    }
    anchor.current = idx;
    setPicked(next);
  };

  const duplicateCount = assets.filter((a) => a.isDuplicate || a.isNearDuplicate).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs font-medium text-champagne tracking-[0.08em] mb-1.5">
            {project.eventCategory} · {project.eventTradition}
          </p>
          <h1 className="font-display text-4xl text-ivory">{project.name}</h1>
          <p className="text-xs text-ivory-dim mt-1.5 font-mono tabular-nums">
            {assets.length} photographs · {project.analyzedCount} analyzed · {project.processedCount} processed · {duplicateCount} duplicate flags
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.webp,.tif,.tiff,.zip,image/*"
            className="hidden"
            onChange={(e) => void handleUpload(e.target.files)}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-hairline text-ivory hover:border-champagne transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Ingesting…' : 'Upload More'}
          </button>
          <button
            type="button"
            disabled={assets.length === 0}
            onClick={() => onStartAnalyze()}
            className="px-4 py-2 text-xs font-medium border border-[#3A3327] text-champagne hover:bg-[#1D1C19] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            Analyze with AI
          </button>
          <button
            type="button"
            disabled={assets.length === 0}
            onClick={() => onStartProcess()}
            className="px-4 py-2 bg-champagne text-obsidian text-xs font-semibold hover:bg-champagne-hover transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            Run Batch Edit
          </button>
        </div>
      </div>

      {uploadNotice && (
        <div className="border border-ok/50 bg-[#131C16] px-4 py-2.5 text-xs text-ivory">{uploadNotice}</div>
      )}
      {uploadError && (
        <div role="alert" className="border border-err/50 bg-[#231517] px-4 py-2.5 text-xs text-ivory">{uploadError}</div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-ivory-dim absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search photographs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, collection, camera…"
            className="w-full bg-charcoal border border-hairline text-ivory text-xs pl-9 pr-3 py-2 focus:border-champagne outline-none"
          />
        </div>

        <select
          aria-label="Filter by collection"
          value={collectionFilter}
          onChange={(e) => setCollectionFilter(e.target.value)}
          className="bg-charcoal border border-hairline text-ivory text-xs px-3 py-2 outline-none"
        >
          <option value="all">All Collections</option>
          {COLLECTIONS.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="bg-charcoal border border-hairline text-ivory text-xs px-3 py-2 outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="uploaded">Uploaded</option>
          <option value="analyzed">Analyzed</option>
          <option value="edited">Edited</option>
          <option value="review">Needs Review</option>
          <option value="failed">Failed</option>
          <option value="duplicates">Duplicates & Near-Dups</option>
        </select>

        <select
          aria-label="Sort photographs"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          className="bg-charcoal border border-hairline text-ivory text-xs px-3 py-2 outline-none"
        >
          <option value="date">Capture Sequence</option>
          <option value="name">Filename</option>
          <option value="score">Album Score</option>
          <option value="luminance">Luminance</option>
        </select>

        <div className="flex items-center border border-hairline bg-charcoal ml-auto">
          <button
            type="button"
            onClick={() => setViewEdited(false)}
            className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              !viewEdited ? 'bg-[#1D1C19] text-champagne font-medium' : 'text-ivory-dim hover:text-ivory'
            }`}
          >
            Original
          </button>
          <button
            type="button"
            onClick={() => setViewEdited(true)}
            className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              viewEdited ? 'bg-[#1D1C19] text-champagne font-medium' : 'text-ivory-dim hover:text-ivory'
            }`}
          >
            Edited
          </button>
        </div>
      </div>

      {/* Contact Sheet Grid */}
      {filtered.length === 0 ? (
        <div className="border border-hairline bg-charcoal p-14 text-center space-y-3">
          <p className="font-display text-2xl text-ivory">
            {assets.length === 0 ? 'No photographs uploaded yet' : 'No photographs match your filters'}
          </p>
          <p className="text-xs text-ivory-dim">
            {assets.length === 0
              ? 'Upload JPG, PNG, TIFF, WebP files or a ZIP archive to begin automated post-production.'
              : 'Clear search or filter selections to view all photographs in this project.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1" data-testid="photo-library-grid"
          onKeyDown={(e) => {
            const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
            if (!d) return;
            const all = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-photo]')];
            all[all.indexOf(document.activeElement as HTMLButtonElement) + d]?.focus();
          }}>
          {filtered.map((asset, idx) => {
            const thumb = viewEdited && asset.editedThumbnailUrl ? asset.editedThumbnailUrl : asset.thumbnailUrl;
            const ratio = asset.metadata.width / asset.metadata.height || 1.5;
            const on = picked.has(asset.id);
            const flag = asset.isDuplicate ? 'Duplicate' : asset.isNearDuplicate ? 'Near-duplicate' : asset.status === 'review' || asset.status === 'failed' ? labelize(asset.status) : '';
            return (
              <figure key={asset.id} className={on ? 'shot shot-on' : 'shot'} style={{ flexGrow: ratio * 100, flexBasis: ratio * 210, aspectRatio: ratio }}>
                <button type="button" data-photo data-cursor="Inspect" className="block w-full h-full"
                  onClick={(e) => (e.shiftKey || e.ctrlKey || e.metaKey ? toggle(idx, e.shiftKey) : setSelectedAsset(asset))}>
                  <img src={thumb} alt={asset.filename} referrerPolicy="no-referrer" decoding="async" loading={idx < 12 ? 'eager' : 'lazy'} />
                  <span className="shot-meta">
                    <span className="block truncate">{asset.filename}</span>
                    <span className="block truncate text-ivory-muted">{asset.collectionOverride ?? asset.collection} · <span className={statusColorClass(asset.status)}>{labelize(asset.status)}</span></span>
                    <span className="block font-mono text-ivory-muted">{asset.metadata.width}×{asset.metadata.height} · Lum {asset.metadata.meanLuminance}</span>
                  </span>
                  {flag && <span className="absolute top-2 right-2 bg-black/70 text-warn text-[11px] px-1.5 py-0.5">{flag}</span>}
                </button>
                <button type="button" className="shot-pick" aria-pressed={on} aria-label={`Select ${asset.filename}`} onClick={(e) => toggle(idx, e.shiftKey)}>{on ? '✓' : ''}</button>
              </figure>
            );
          })}
          <i aria-hidden="true" style={{ flexGrow: 1e6 }} />
        </div>
      )}

      {ids.length > 0 && (
        <div role="toolbar" aria-label="Selected photographs" className="sticky bottom-3 z-20 flex flex-wrap items-center gap-3 bg-charcoal border border-champagne/40 px-4 py-3 text-xs">
          <span className="mr-auto tabular-nums">{ids.length} selected</span>
          <button type="button" className="text-champagne" onClick={() => onStartAnalyze(ids)}>Analyze selected</button>
          <button type="button" className="text-champagne" onClick={() => onStartProcess(ids)}>Edit selected</button>
          <button type="button" className="text-ivory-dim" onClick={() => setPicked(new Set())}>Clear</button>
        </div>
      )}

      {selectedAsset && (
        <PhotoInspector asset={selectedAsset} list={filtered} collections={COLLECTIONS} startEdited={viewEdited}
          onSelect={setSelectedAsset} onClose={() => setSelectedAsset(null)}
          onOverride={(id, c) => void handleOverrideCollection(id, c)} />
      )}
    </div>
  );
}
