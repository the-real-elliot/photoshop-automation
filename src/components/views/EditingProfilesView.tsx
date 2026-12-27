import { useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import type { EditingProfile } from '../../types/studio';
import { studioApi } from '../../services/api';

const PROFILE_CATEGORIES = [
  'Muslim Weddings',
  'Hindu Weddings',
  'Outdoor Photography',
  'Indoor Photography',
  'Night & Reception',
  'Birthday Events',
  'Studio Portraits',
];

interface Props {
  profiles: EditingProfile[];
  geminiConfigured: boolean;
  onRefresh: () => void;
}

export function EditingProfilesView({ profiles, geminiConfigured, onRefresh }: Props) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState(PROFILE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [exposureBias, setExposureBias] = useState(0.08);
  const [contrast, setContrast] = useState(1.08);
  const [temperatureShift, setTemperatureShift] = useState(0.04);
  const [tintShift, setTintShift] = useState(0);
  const [saturation, setSaturation] = useState(1.03);
  const [sharpening, setSharpening] = useState(0.8);
  const [vignette, setVignette] = useState(0.06);
  const [preserveNaturalSkin, setPreserveNaturalSkin] = useState(true);
  const [referenceSummary, setReferenceSummary] = useState<string | undefined>(undefined);

  const [origFile, setOrigFile] = useState<File | null>(null);
  const [editFile, setEditFile] = useState<File | null>(null);
  const [inferring, setInferring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleInfer = async () => {
    if (!origFile || !editFile) {
      setErrorMsg('Select both an original and a professionally edited reference photograph.');
      return;
    }
    setInferring(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const { inferred } = await studioApi.inferStyle(origFile, editFile, category);
      setExposureBias(inferred.exposureBias);
      setContrast(inferred.contrast);
      setTemperatureShift(inferred.temperatureShift);
      setTintShift(inferred.tintShift);
      setSaturation(inferred.saturation);
      setSharpening(inferred.sharpening);
      setVignette(inferred.vignette);
      setPreserveNaturalSkin(inferred.preserveNaturalSkin);
      setReferenceSummary(inferred.referenceSummary);
      setNotice('Parameters inferred from your paired reference photographs. Review and save your profile.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to infer profile.');
    } finally {
      setInferring(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Provide a profile name.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      await studioApi.createStyle({
        name: name.trim(),
        category,
        description: description.trim(),
        exposureBias,
        contrast,
        temperatureShift,
        tintShift,
        saturation,
        sharpening,
        vignette,
        preserveNaturalSkin,
        referenceSummary,
      });
      setName('');
      setDescription('');
      setReferenceSummary(undefined);
      setNotice('Editing profile saved.');
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await studioApi.deleteStyle(id);
      onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete profile.');
    }
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="border-b border-[#26262D] pb-6">
        <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-1.5">My Editing Style</p>
        <h1 className="font-display text-4xl text-[#F2EDE4]">Editing Profiles</h1>
        <p className="text-sm text-[#B8B0A2] mt-2">
          Save reusable photographic grading profiles or upload paired original and edited reference photographs so AI can infer your studio look.
        </p>
      </div>

      {notice && <div className="border border-[#4E9A6E]/50 bg-[#131C16] px-4 py-2.5 text-xs text-[#F2EDE4]">{notice}</div>}
      {errorMsg && <div role="alert" className="border border-[#C45C5C]/50 bg-[#231517] px-4 py-2.5 text-xs text-[#F2EDE4]">{errorMsg}</div>}

      {/* Saved Profiles */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {profiles.map((p) => (
          <div key={p.id} className="border border-[#26262D] bg-[#141418] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl text-[#F2EDE4]">{p.name}</h2>
                  <p className="text-xs text-[#C9A96E]">{p.category}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDelete(p.id)}
                  aria-label={`Delete profile ${p.name}`}
                  className="p-1.5 text-[#847D72] hover:text-[#C45C5C] border border-[#26262D]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {p.description && <p className="text-xs text-[#B8B0A2] leading-relaxed">{p.description}</p>}
            </div>
            <div className="border-t border-[#26262D] pt-3 grid grid-cols-2 gap-1.5 font-mono text-[11px] text-[#847D72] tabular-nums">
              <span>Exp: {p.exposureBias > 0 ? `+${p.exposureBias}` : p.exposureBias}</span>
              <span>Contrast: {p.contrast}×</span>
              <span>Temp: {p.temperatureShift}</span>
              <span>Sat: {p.saturation}×</span>
              <span>Sharp: {p.sharpening}</span>
              <span>Vignette: {p.vignette}</span>
            </div>
          </div>
        ))}
      </section>

      {/* Reference Pair Inference + Create Profile Form */}
      <form onSubmit={handleSave} className="border border-[#26262D] bg-[#141418] p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#26262D] pb-4">
          <div>
            <h2 className="font-display text-2xl text-[#F2EDE4]">Create Style Profile</h2>
            <p className="text-xs text-[#847D72] mt-1">Tune parameters manually or infer from an Original + Edited reference pair.</p>
          </div>
        </div>

        {/* Paired Upload */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end border border-[#26262D] bg-[#0F0F13] p-4">
          <div>
            <label htmlFor="ref-orig" className="block text-xs text-[#B8B0A2] mb-1.5">Original Reference</label>
            <input
              id="ref-orig"
              type="file"
              accept="image/*"
              onChange={(e) => setOrigFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs text-[#B8B0A2]"
            />
          </div>
          <div>
            <label htmlFor="ref-edit" className="block text-xs text-[#B8B0A2] mb-1.5">Edited Reference</label>
            <input
              id="ref-edit"
              type="file"
              accept="image/*"
              onChange={(e) => setEditFile(e.target.files?.[0] ?? null)}
              className="w-full text-xs text-[#B8B0A2]"
            />
          </div>
          <button
            type="button"
            disabled={inferring || !geminiConfigured || !origFile || !editFile}
            onClick={() => void handleInfer()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium border border-[#3A3327] text-[#C9A96E] hover:bg-[#1D1C19] disabled:opacity-40 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {inferring ? 'Analyzing Pair…' : 'Infer Style with AI'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ep-name" className="block text-xs text-[#B8B0A2] mb-1.5">Profile Name *</label>
            <input
              id="ep-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Golden Hour Outdoor"
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2 outline-none focus:border-[#C9A96E]"
            />
          </div>
          <div>
            <label htmlFor="ep-cat" className="block text-xs text-[#B8B0A2] mb-1.5">Category</label>
            <select
              id="ep-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2 outline-none"
            >
              {PROFILE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="ep-desc" className="block text-xs text-[#B8B0A2] mb-1.5">Description</label>
            <input
              id="ep-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Notes on lighting mood, skin tone targets, and colour grading"
              className="w-full bg-[#1B1B20] border border-[#26262D] text-[#F2EDE4] text-sm px-3 py-2 outline-none focus:border-[#C9A96E]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Exposure Bias</span><span className="font-mono tabular-nums">{exposureBias}</span></span>
            <input type="range" min={-1} max={1} step={0.02} value={exposureBias} onChange={(e) => setExposureBias(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Contrast</span><span className="font-mono tabular-nums">{contrast}</span></span>
            <input type="range" min={0.85} max={1.35} step={0.01} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Temperature</span><span className="font-mono tabular-nums">{temperatureShift}</span></span>
            <input type="range" min={-0.5} max={0.5} step={0.02} value={temperatureShift} onChange={(e) => setTemperatureShift(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Tint</span><span className="font-mono tabular-nums">{tintShift}</span></span>
            <input type="range" min={-0.5} max={0.5} step={0.02} value={tintShift} onChange={(e) => setTintShift(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Saturation</span><span className="font-mono tabular-nums">{saturation}</span></span>
            <input type="range" min={0.8} max={1.35} step={0.01} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Sharpening</span><span className="font-mono tabular-nums">{sharpening}</span></span>
            <input type="range" min={0} max={2} step={0.05} value={sharpening} onChange={(e) => setSharpening(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="space-y-1">
            <span className="flex justify-between text-[#B8B0A2]"><span>Vignette</span><span className="font-mono tabular-nums">{vignette}</span></span>
            <input type="range" min={0} max={0.3} step={0.01} value={vignette} onChange={(e) => setVignette(Number(e.target.value))} className="w-full accent-[#C9A96E]" />
          </label>
          <label className="inline-flex items-center gap-2 text-[#B8B0A2] pt-4 cursor-pointer">
            <input type="checkbox" checked={preserveNaturalSkin} onChange={(e) => setPreserveNaturalSkin(e.target.checked)} className="accent-[#C9A96E]" />
            Protect natural skin tones
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C9A96E] text-[#0B0B0D] text-sm font-semibold hover:bg-[#D8BC87] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Saving…' : 'Save Editing Profile'}
          </button>
        </div>
      </form>
    </div>
  );
}
