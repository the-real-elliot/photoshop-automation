import { useMemo, useRef, useState } from 'react';
import { Search, Upload, X } from 'lucide-react';
import type { AssetCollection, PhotoAsset, Project } from '../../types/studio';
import { studioApi } from '../../services/api';
import { formatBytes, labelize, statusColorClass } from '../../utils/formatters';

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
  onStartAnalyze: () => void;
  onStartProcess: () => void;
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

  const duplicateCount = assets.filter((a) => a.isDuplicate || a.isNearDuplicate).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-[#26262D] pb-6">
        <div>
          <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-1.5">
            {project.eventCategory} · {project.eventTradition}
          </p>
          <h1 className="font-display text-4xl text-[#F2EDE4]">{project.name}</h1>
          <p className="text-xs text-[#847D72] mt-1.5 font-mono tabular-nums">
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
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#26262D] text-[#F2EDE4] hover:border-[#C9A96E] transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Ingesting…' : 'Upload More'}
          </button>
          <button
            type="button"
            disabled={assets.length === 0}
            onClick={onStartAnalyze}
            className="px-4 py-2 text-xs font-medium border border-[#3A3327] text-[#C9A96E] hover:bg-[#1D1C19] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            Analyze with AI
          </button>
          <button
            type="button"
            disabled={assets.length === 0}
            onClick={onStartProcess}
            className="px-4 py-2 bg-[#C9A96E] text-[#0B0B0D] text-xs font-semibold hover:bg-[#D8BC87] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            Run Batch Edit
          </button>
        </div>
      </div>

      {uploadNotice && (
        <div className="border border-[#4E9A6E]/50 bg-[#131C16] px-4 py-2.5 text-xs text-[#F2EDE4]">{uploadNotice}</div>
      )}
      {uploadError && (
        <div role="alert" className="border border-[#C45C5C]/50 bg-[#231517] px-4 py-2.5 text-xs text-[#F2EDE4]">{uploadError}</div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[#847D72] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search photographs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search filename, collection, camera…"
            className="w-full bg-[#141418] border border-[#26262D] text-[#F2EDE4] text-xs pl-9 pr-3 py-2 focus:border-[#C9A96E] outline-none"
          />
        </div>

        <select
          aria-label="Filter by collection"
          value={collectionFilter}
          onChange={(e) => setCollectionFilter(e.target.value)}
          className="bg-[#141418] border border-[#26262D] text-[#F2EDE4] text-xs px-3 py-2 outline-none"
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
          className="bg-[#141418] border border-[#26262D] text-[#F2EDE4] text-xs px-3 py-2 outline-none"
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
          className="bg-[#141418] border border-[#26262D] text-[#F2EDE4] text-xs px-3 py-2 outline-none"
        >
          <option value="date">Capture Sequence</option>
          <option value="name">Filename</option>
          <option value="score">Album Score</option>
          <option value="luminance">Luminance</option>
        </select>

        <div className="flex items-center border border-[#26262D] bg-[#141418] ml-auto">
          <button
            type="button"
            onClick={() => setViewEdited(false)}
            className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              !viewEdited ? 'bg-[#1D1C19] text-[#C9A96E] font-medium' : 'text-[#847D72] hover:text-[#F2EDE4]'
            }`}
          >
            Original
          </button>
          <button
            type="button"
            onClick={() => setViewEdited(true)}
            className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              viewEdited ? 'bg-[#1D1C19] text-[#C9A96E] font-medium' : 'text-[#847D72] hover:text-[#F2EDE4]'
            }`}
          >
            Edited
          </button>
        </div>
      </div>

      {/* Contact Sheet Grid */}
      {filtered.length === 0 ? (
        <div className="border border-[#26262D] bg-[#141418] p-14 text-center space-y-3">
          <p className="font-display text-2xl text-[#F2EDE4]">
            {assets.length === 0 ? 'No photographs uploaded yet' : 'No photographs match your filters'}
          </p>
          <p className="text-xs text-[#847D72]">
            {assets.length === 0
              ? 'Upload JPG, PNG, TIFF, WebP files or a ZIP archive to begin automated post-production.'
              : 'Clear search or filter selections to view all photographs in this project.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4" data-testid="photo-library-grid">
          {filtered.map((asset, idx) => {
            const thumb = viewEdited && asset.editedThumbnailUrl ? asset.editedThumbnailUrl : asset.thumbnailUrl;
            const effCol = asset.collectionOverride ?? asset.collection;
            return (
              <button
                key={asset.id}
                type="button"
                onClick={() => setSelectedAsset(asset)}
                className="group text-left border border-[#26262D] bg-[#141418] hover:border-[#C9A96E]/60 transition-colors flex flex-col overflow-hidden"
              >
                <div className="aspect-[4/3] w-full bg-[#19191F] overflow-hidden relative">
                  <img
                    src={thumb}
                    alt={asset.filename}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    loading={idx < 12 ? 'eager' : 'lazy'}
                  />
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-xs font-medium text-[#F2EDE4] truncate">{asset.filename}</p>
                  <p className="text-[11px] text-[#847D72] truncate">
                    {effCol} · <span className={statusColorClass(asset.status)}>{labelize(asset.status)}</span>
                    {asset.isDuplicate ? ' · Duplicate' : asset.isNearDuplicate ? ' · Near-Dup' : ''}
                  </p>
                  <p className="text-[11px] font-mono text-[#6F685D] tabular-nums">
                    {asset.metadata.width}×{asset.metadata.height} · Lum {asset.metadata.meanLuminance}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Asset Inspector Modal */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80" role="dialog" aria-modal="true" aria-label={`Inspect ${selectedAsset.filename}`}>
          <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto border border-[#26262D] bg-[#141418] grid grid-cols-1 lg:grid-cols-12">
            <div className="lg:col-span-7 bg-[#0B0B0D] flex items-center justify-center p-4 border-b lg:border-b-0 lg:border-r border-[#26262D]">
              <img
                src={viewEdited && selectedAsset.editedUrl ? selectedAsset.editedUrl : selectedAsset.originalUrl}
                alt={selectedAsset.filename}
                referrerPolicy="no-referrer"
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            <div className="lg:col-span-5 p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-2xl text-[#F2EDE4] truncate">{selectedAsset.filename}</h2>
                  <p className="text-xs text-[#847D72] mt-1">
                    {labelize(selectedAsset.status)} · Original immutable
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAsset(null)}
                  aria-label="Close inspector"
                  className="p-1.5 text-[#847D72] hover:text-[#F2EDE4] border border-[#26262D]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label htmlFor="inspector-collection" className="block text-xs text-[#847D72] mb-1.5">
                  Collection Assignment (Manual Override)
                </label>
                <select
                  id="inspector-collection"
                  value={selectedAsset.collectionOverride ?? selectedAsset.collection}
                  onChange={(e) => void handleOverrideCollection(selectedAsset.id, e.target.value as AssetCollection)}
                  className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-xs px-3 py-2 outline-none focus:border-[#C9A96E]"
                >
                  {COLLECTIONS.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="border-t border-[#26262D] pt-4 space-y-2 text-xs">
                <h3 className="text-[#C9A96E] font-medium mb-2">Metadata & Measured Signals</h3>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Dimensions</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.width} × {selectedAsset.metadata.height} px</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">File Size</span><span className="font-mono tabular-nums text-[#F2EDE4]">{formatBytes(selectedAsset.metadata.fileSizeBytes)}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Camera</span><span className="text-[#F2EDE4] truncate">{[selectedAsset.metadata.cameraMake, selectedAsset.metadata.cameraModel].filter(Boolean).join(' ') || 'Unavailable'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Exposure</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.aperture ? `f/${selectedAsset.metadata.aperture}` : '—'} · {selectedAsset.metadata.shutterSpeed ?? '—'} · ISO {selectedAsset.metadata.iso ?? '—'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Mean Luminance</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.meanLuminance} / 255</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">RGB Average</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.avgR}, {selectedAsset.metadata.avgG}, {selectedAsset.metadata.avgB}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Colour Cast Delta</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.colorCastDelta}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Shadow / Highlight Clip</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.shadowClipPct}% / {selectedAsset.metadata.highlightClipPct}%</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">Sharpness Index</span><span className="font-mono tabular-nums text-[#F2EDE4]">{selectedAsset.metadata.sharpnessEstimate}</span></div>
                <div className="flex justify-between gap-2"><span className="text-[#847D72]">SHA-256</span><span className="font-mono text-[10px] text-[#847D72]">{selectedAsset.metadata.sha256.slice(0, 16)}…</span></div>
              </div>

              {selectedAsset.operationsHistory.length > 0 && (
                <div className="border-t border-[#26262D] pt-4 space-y-2">
                  <h3 className="text-xs text-[#C9A96E] font-medium">Operation History</h3>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                    {selectedAsset.operationsHistory.map((op) => (
                      <div key={op.id} className="text-[11px] text-[#B8B0A2]">
                        <span className="text-[#F2EDE4] font-medium">{labelize(op.type)}</span> ·{' '}
                        <span className={statusColorClass(op.status)}>{labelize(op.status)}</span>
                        <p className="text-[#847D72]">{op.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
