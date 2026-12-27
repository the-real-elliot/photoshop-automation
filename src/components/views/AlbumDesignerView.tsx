import { useMemo, useState } from 'react';
import { Layers, Wand2 } from 'lucide-react';
import type { Album, LayoutTemplateId, PhotoAsset, Project } from '../../types/studio';
import { studioApi } from '../../services/api';

const TEMPLATE_OPTIONS: { id: LayoutTemplateId; label: string }[] = [
  { id: 'single_full_bleed', label: 'Single Full Bleed' },
  { id: 'single_framed_editorial', label: 'Single Framed Editorial' },
  { id: 'two_symmetrical', label: 'Two Symmetrical' },
  { id: 'two_asymmetric_feature', label: 'Two Asymmetric Feature' },
  { id: 'three_editorial_trio', label: 'Three Editorial Trio' },
  { id: 'four_grid_story', label: 'Four Grid Story' },
  { id: 'six_collage_mosaic', label: 'Six Collage Mosaic' },
];

interface Props {
  project: Project;
  assets: PhotoAsset[];
  albums: Album[];
  onAlbumUpdated: (album: Album) => void;
}

export function AlbumDesignerView({ project, assets, albums, onAlbumUpdated }: Props) {
  const activeAlbum = albums[0] ?? null;
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(activeAlbum?.sheets[0]?.id ?? null);
  const [allowReuse, setAllowReuse] = useState(false);
  const [showGuides, setShowGuides] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const assetsById = useMemo(
    () => Object.fromEntries(assets.map((a) => [a.id, a])),
    [assets],
  );

  const activeSheet =
    activeAlbum?.sheets.find((s) => s.id === selectedSheetId) ?? activeAlbum?.sheets[0] ?? null;

  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMsg(null);
    try {
      const { album } = await studioApi.generateAlbum(project.id, { allowReuse });
      setSelectedSheetId(album.sheets[0]?.id ?? null);
      onAlbumUpdated(album);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate album spreads.');
    } finally {
      setGenerating(false);
    }
  };

  const handleTemplateChange = async (templateId: LayoutTemplateId) => {
    if (!activeAlbum || !activeSheet) return;
    try {
      const { album } = await studioApi.updateAlbumSheet(project.id, activeAlbum.id, activeSheet.id, {
        templateId,
      });
      onAlbumUpdated(album);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update layout template.');
    }
  };

  const handleBackgroundChange = async (bg: string) => {
    if (!activeAlbum || !activeSheet) return;
    try {
      const { album } = await studioApi.updateAlbumSheet(project.id, activeAlbum.id, activeSheet.id, {
        backgroundColor: bg,
      });
      onAlbumUpdated(album);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update spread background.');
    }
  };

  const aspectRatio = activeAlbum
    ? activeAlbum.widthIn / Math.max(activeAlbum.heightIn, 1)
    : project.printSpecs.widthIn / Math.max(project.printSpecs.heightIn, 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <p className="text-xs font-medium text-champagne tracking-[0.08em] mb-1.5">
            Print Composition · {project.printSpecs.widthIn}×{project.printSpecs.heightIn}" @ {project.printSpecs.dpi} DPI
          </p>
          <h1 className="font-display text-4xl text-ivory">Album Designer</h1>
          <p className="text-xs text-ivory-dim mt-1.5">
            Automatic event sequencing, varied spread templates, face-aware focal crops, bleed guides, and gutter alignment.
          </p>
        </div>
        <button
          type="button"
          disabled={generating || assets.length === 0}
          onClick={() => void handleGenerate()}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-champagne text-obsidian text-sm font-semibold hover:bg-champagne-hover transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Wand2 className="w-4 h-4" />
          {generating ? 'Designing…' : activeAlbum ? 'Regenerate Album' : 'Generate Album Sheets'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-5 text-xs text-ivory-muted">
        <label className="inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={allowReuse}
            onChange={(e) => setAllowReuse(e.target.checked)}
            className="accent-champagne"
          />
          Allow photo reuse
        </label>
        <label className="inline-flex items-center gap-2 cursor-pointer whitespace-nowrap">
          <input
            type="checkbox"
            checked={showGuides}
            onChange={(e) => setShowGuides(e.target.checked)}
            className="accent-champagne"
          />
          Show print guides
        </label>
      </div>

      {errorMsg && (
        <div role="alert" className="border border-err/50 bg-[#231517] px-4 py-3 text-xs text-ivory">{errorMsg}</div>
      )}

      {!activeAlbum || activeAlbum.sheets.length === 0 ? (
        <div className="border border-hairline bg-charcoal p-14 text-center space-y-4">
          <Layers className="w-8 h-8 text-ivory-dim mx-auto" />
          <h2 className="font-display text-2xl text-ivory">No album spreads generated yet</h2>
          <p className="text-xs text-ivory-dim max-w-md mx-auto">
            Click Generate Album Sheets to automatically sequence your uploaded wedding photographs into print-ready spreads using face-aware cropping.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Sheet List */}
          <div className="xl:col-span-3 border border-hairline bg-charcoal divide-y divide-hairline max-h-[640px] overflow-y-auto">
            {activeAlbum.sheets.map((sheet) => {
              const selected = activeSheet?.id === sheet.id;
              return (
                <button
                  key={sheet.id}
                  type="button"
                  onClick={() => setSelectedSheetId(sheet.id)}
                  className={`w-full p-3.5 text-left transition-colors ${
                    selected ? 'bg-[#1D1C19] border-l-0' : 'hover:bg-surface'
                  }`}
                >
                  <p className="text-xs font-medium text-ivory">
                    Spread {sheet.sheetNumber} · {sheet.slots.length} photo{sheet.slots.length === 1 ? '' : 's'}
                  </p>
                  <p className="text-[11px] text-ivory-dim mt-0.5 truncate">{sheet.title}</p>
                </button>
              );
            })}
          </div>

          {/* Active Spread Canvas */}
          <div className="xl:col-span-9 space-y-5">
            {activeSheet && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-4 border border-hairline bg-charcoal px-5 py-3.5">
                  <div>
                    <h2 className="font-display text-2xl text-ivory">{activeSheet.title}</h2>
                    <p className="text-xs text-ivory-dim">{activeSheet.notes}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <select
                      aria-label="Layout template"
                      value={activeSheet.templateId}
                      onChange={(e) => void handleTemplateChange(e.target.value as LayoutTemplateId)}
                      className="bg-surface border border-hairline text-ivory text-xs px-3 py-2 outline-none"
                    >
                      {TEMPLATE_OPTIONS.map((t) => (
                        <option key={t.id} value={t.id}>{t.label}</option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1.5" aria-label="Sheet background colour">
                      {['#111114', '#F4F1EA', '#1E1B18'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => void handleBackgroundChange(hex)}
                          aria-label={`Set sheet background ${hex}`}
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 border ${
                            activeSheet.backgroundColor === hex ? 'border-champagne' : 'border-[#44444E]'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                {/* Proportional Print Spread Preview */}
                <div className="border border-hairline bg-[#202020] p-6 lg:p-10 flex items-center justify-center [perspective:1800px]">
                  <div
                    key={activeSheet.id}
                    data-testid="album-sheet-canvas"
                    className="print-sheet relative w-full max-w-[780px] overflow-hidden"
                    style={{
                      aspectRatio: String(Math.max(0.5, Math.min(3.5, aspectRatio))),
                      maxHeight: '560px',
                      backgroundColor: activeSheet.backgroundColor,
                    }}
                  >
                    {activeSheet.slots.map((slot) => {
                      const asset = assetsById[slot.assetId];
                      if (!asset) return null;
                      const src = asset.editedThumbnailUrl ?? asset.thumbnailUrl;
                      return (
                        <div
                          key={slot.id}
                          style={{
                            left: `${slot.x * 100}%`,
                            top: `${slot.y * 100}%`,
                            width: `${slot.w * 100}%`,
                            height: `${slot.h * 100}%`,
                          }}
                          className="absolute overflow-hidden bg-surface"
                        >
                          <img
                            src={src}
                            alt={asset.filename}
                            referrerPolicy="no-referrer"
                            style={{
                              objectPosition: `${Math.round(slot.cropX * 100)}% ${Math.round(slot.cropY * 100)}%`,
                            }}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      );
                    })}

                    {/* Print Guides Overlay */}
                    {showGuides && (
                      <>
                        {/* Center Fold Gutter */}
                        <div
                          className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 border-l border-dashed border-champagne/65 pointer-events-none"
                          aria-hidden="true"
                        />
                        {/* Safe Margin Frame */}
                        <div
                          className="absolute border border-dashed border-champagne/40 pointer-events-none"
                          style={{
                            left: `${(activeAlbum.safeMarginIn / Math.max(activeAlbum.widthIn, 1)) * 100}%`,
                            right: `${(activeAlbum.safeMarginIn / Math.max(activeAlbum.widthIn, 1)) * 100}%`,
                            top: `${(activeAlbum.safeMarginIn / Math.max(activeAlbum.heightIn, 1)) * 100}%`,
                            bottom: `${(activeAlbum.safeMarginIn / Math.max(activeAlbum.heightIn, 1)) * 100}%`,
                          }}
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
