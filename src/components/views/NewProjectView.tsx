import { useRef, useState } from 'react';
import { FolderOpen, Upload } from 'lucide-react';
import {
  EVENT_CATEGORIES_BY_TRADITION,
  type EditingProfile,
  type EventCategory,
  type EventTradition,
  type PrintSpecs,
  type Project,
} from '../../types/studio';
import { studioApi } from '../../services/api';
import { formatBytes } from '../../utils/formatters';

interface Props {
  profiles: EditingProfile[];
  onProjectCreated: (project: Project) => void;
}

export function NewProjectView({ profiles, onProjectCreated }: Props) {
  const [name, setName] = useState('');
  const [clientRef, setClientRef] = useState('');
  const [tradition, setTradition] = useState<EventTradition>('Muslim');
  const [category, setCategory] = useState<EventCategory>('Nikah');
  const [eventDate, setEventDate] = useState(new Date().toISOString().slice(0, 10));
  const [editingProfileId, setEditingProfileId] = useState<string>(profiles[0]?.id ?? '');
  const [printSpecs, setPrintSpecs] = useState<PrintSpecs>({
    widthIn: 36,
    heightIn: 12,
    dpi: 300,
    bleedIn: 0.125,
    safeMarginIn: 0.5,
    gutterIn: 0.25,
    colorProfile: 'sRGB',
    exportQuality: 95,
  });

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleTraditionChange = (next: EventTradition) => {
    setTradition(next);
    setCategory(EVENT_CATEGORIES_BY_TRADITION[next][0]);
  };

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const incoming = Array.from(list).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp') ||
        lower.endsWith('.tif') ||
        lower.endsWith('.tiff') ||
        lower.endsWith('.zip')
      );
    });
    setSelectedFiles((prev) => [...prev, ...incoming]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Enter a project name before creating the project.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    setStatusMessage('Creating project workspace…');
    try {
      const { project } = await studioApi.createProject({
        name: name.trim(),
        clientRef: clientRef.trim(),
        eventCategory: category,
        eventTradition: tradition,
        eventDate,
        editingProfileId: editingProfileId || null,
        printSpecs,
      });

      let finalProject = project;
      if (selectedFiles.length > 0) {
        setStatusMessage(`Uploading and verifying ${selectedFiles.length} file(s)…`);
        // Chunk uploads in batches of 20 for large weddings
        const batchSize = 20;
        for (let i = 0; i < selectedFiles.length; i += batchSize) {
          const chunk = selectedFiles.slice(i, i + batchSize);
          setStatusMessage(
            `Ingesting batch ${Math.floor(i / batchSize) + 1} of ${Math.ceil(selectedFiles.length / batchSize)} (${Math.min(i + batchSize, selectedFiles.length)}/${selectedFiles.length})…`,
          );
          const result = await studioApi.uploadFiles(project.id, chunk);
          finalProject = result.project;
        }
      }
      onProjectCreated(finalProject);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create project.');
      setStatusMessage(null);
    } finally {
      setSubmitting(false);
    }
  };

  const totalSelectedBytes = selectedFiles.reduce((s, f) => s + f.size, 0);

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-5xl">
      <div className="border-b border-[#26262D] pb-6">
        <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-2">Bulk Ingestion</p>
        <h1 className="font-display text-4xl text-[#F2EDE4]">New Project</h1>
        <p className="text-sm text-[#B8B0A2] mt-2">
          Configure event context, album print specifications, and your studio editing profile, then upload photographs or ZIP archives. Originals are stored immutably.
        </p>
      </div>

      {errorMsg && (
        <div role="alert" className="border border-[#C45C5C]/50 bg-[#231517] px-4 py-3 text-sm text-[#F2EDE4]">
          {errorMsg}
        </div>
      )}

      {/* Project Metadata */}
      <section className="border border-[#26262D] bg-[#141418] p-6 space-y-5">
        <h2 className="font-display text-2xl text-[#F2EDE4]">Project & Event Details</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label htmlFor="np-name" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Project Name *
            </label>
            <input
              id="np-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Ayesha & Hamza Nikah"
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="np-client" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Client Reference
            </label>
            <input
              id="np-client"
              type="text"
              value={clientRef}
              onChange={(e) => setClientRef(e.target.value)}
              placeholder="e.g. SF-2026-041"
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="np-tradition" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Event Tradition Context
            </label>
            <select
              id="np-tradition"
              value={tradition}
              onChange={(e) => handleTraditionChange(e.target.value as EventTradition)}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            >
              <option value="Muslim">Muslim Events</option>
              <option value="Hindu">Hindu Events</option>
              <option value="General">Other Events</option>
            </select>
          </div>
          <div>
            <label htmlFor="np-category" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Event Category
            </label>
            <select
              id="np-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as EventCategory)}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            >
              {EVENT_CATEGORIES_BY_TRADITION[tradition].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="np-date" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Event Date
            </label>
            <input
              id="np-date"
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="np-profile" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Studio Editing Profile
            </label>
            <select
              id="np-profile"
              value={editingProfileId}
              onChange={(e) => setEditingProfileId(e.target.value)}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            >
              <option value="">Balanced Default</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} — {p.category}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Print Specifications */}
      <section className="border border-[#26262D] bg-[#141418] p-6 space-y-5">
        <h2 className="font-display text-2xl text-[#F2EDE4]">Album Print Specifications</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
          <div>
            <label htmlFor="ps-width" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Spread Width (in)
            </label>
            <input
              id="ps-width"
              type="number"
              step="0.5"
              min="4"
              max="60"
              value={printSpecs.widthIn}
              onChange={(e) => setPrintSpecs({ ...printSpecs, widthIn: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="ps-height" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Spread Height (in)
            </label>
            <input
              id="ps-height"
              type="number"
              step="0.5"
              min="4"
              max="60"
              value={printSpecs.heightIn}
              onChange={(e) => setPrintSpecs({ ...printSpecs, heightIn: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="ps-dpi" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Print DPI
            </label>
            <input
              id="ps-dpi"
              type="number"
              step="50"
              min="150"
              max="600"
              value={printSpecs.dpi}
              onChange={(e) => setPrintSpecs({ ...printSpecs, dpi: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="ps-bleed" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Bleed (in)
            </label>
            <input
              id="ps-bleed"
              type="number"
              step="0.0625"
              min="0"
              max="1"
              value={printSpecs.bleedIn}
              onChange={(e) => setPrintSpecs({ ...printSpecs, bleedIn: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="ps-margin" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Safe Margin (in)
            </label>
            <input
              id="ps-margin"
              type="number"
              step="0.125"
              min="0"
              max="2"
              value={printSpecs.safeMarginIn}
              onChange={(e) => setPrintSpecs({ ...printSpecs, safeMarginIn: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="ps-gutter" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Gutter (in)
            </label>
            <input
              id="ps-gutter"
              type="number"
              step="0.0625"
              min="0"
              max="2"
              value={printSpecs.gutterIn}
              onChange={(e) => setPrintSpecs({ ...printSpecs, gutterIn: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
          <div>
            <label htmlFor="ps-profile" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              Colour Profile
            </label>
            <select
              id="ps-profile"
              value={printSpecs.colorProfile}
              onChange={(e) =>
                setPrintSpecs({ ...printSpecs, colorProfile: e.target.value as PrintSpecs['colorProfile'] })
              }
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2.5 focus:border-[#C9A96E] outline-none"
            >
              <option value="sRGB">sRGB</option>
              <option value="Adobe RGB (1998)">Adobe RGB (1998)</option>
              <option value="CMYK Proof">CMYK Proof</option>
            </select>
          </div>
          <div>
            <label htmlFor="ps-quality" className="block text-xs font-medium text-[#B8B0A2] mb-1.5">
              JPEG Quality (%)
            </label>
            <input
              id="ps-quality"
              type="number"
              min="60"
              max="100"
              value={printSpecs.exportQuality}
              onChange={(e) => setPrintSpecs({ ...printSpecs, exportQuality: Number(e.target.value) })}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] font-mono text-sm px-3 py-2.5 tabular-nums focus:border-[#C9A96E] outline-none"
            />
          </div>
        </div>
      </section>

      {/* Bulk Upload Dropzone */}
      <section className="border border-[#26262D] bg-[#141418] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-display text-2xl text-[#F2EDE4]">Upload Photographs</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#26262D] text-[#F2EDE4] hover:border-[#C9A96E] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" /> Add Files / ZIP
            </button>
            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium border border-[#26262D] text-[#F2EDE4] hover:border-[#C9A96E] transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" /> Add Folder
            </button>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.tif,.tiff,.zip,image/*"
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={(e) => addFiles(e.target.files)}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            addFiles(e.dataTransfer.files);
          }}
          className={`border border-dashed px-6 py-12 text-center transition-colors ${
            dragActive ? 'border-[#C9A96E] bg-[#1D1C19]' : 'border-[#34343D] bg-[#0F0F13]'
          }`}
        >
          <p className="text-sm text-[#F2EDE4] mb-1">
            Drag and drop JPG, PNG, TIFF, WebP photographs or ZIP archives
          </p>
          <p className="text-xs text-[#847D72]">
            Automatic EXIF parsing, orientation correction, SHA-256 duplicate detection, perceptual near-duplicate grouping, and thumbnail generation run on ingestion.
          </p>
        </div>

        {selectedFiles.length > 0 && (
          <div className="flex items-center justify-between text-xs text-[#B8B0A2] pt-2">
            <span className="font-mono tabular-nums">
              {selectedFiles.length} file{selectedFiles.length === 1 ? '' : 's'} queued · {formatBytes(totalSelectedBytes)}
            </span>
            <button
              type="button"
              onClick={() => setSelectedFiles([])}
              className="text-[#847D72] hover:text-[#F2EDE4] transition-colors"
            >
              Clear selection
            </button>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
        <p className="text-xs text-[#847D72]">{statusMessage ?? 'You can also upload more photographs inside Photo Library.'}</p>
        <button
          type="submit"
          disabled={submitting}
          className="px-6 py-3 bg-[#C9A96E] text-[#0B0B0D] text-sm font-semibold hover:bg-[#D8BC87] transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          {submitting ? 'Creating & Ingesting…' : selectedFiles.length > 0 ? `Create Project & Upload (${selectedFiles.length})` : 'Create Project'}
        </button>
      </div>
    </form>
  );
}
