import type { RuntimeConfigStatus } from '../../types/studio';

interface Props {
  runtime: RuntimeConfigStatus | null;
}

export function SettingsView({ runtime }: Props) {
  return (
    <div className="space-y-8 max-w-4xl">
      <div className="border-b border-[#26262D] pb-6">
        <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-1.5">System Configuration</p>
        <h1 className="font-display text-4xl text-[#F2EDE4]">Settings</h1>
        <p className="text-sm text-[#B8B0A2] mt-2">
          Runtime configuration for AI analysis, image processing, storage isolation, and print defaults. Server credentials are managed externally through environment secrets.
        </p>
      </div>

      <section className="border border-[#26262D] bg-[#141418] divide-y divide-[#26262D] text-sm">
        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-[#F2EDE4]">Gemini Visual Analysis</p>
            <p className="text-xs text-[#847D72] mt-0.5">Model: {runtime?.analysisModel ?? 'gemini-helium'}</p>
          </div>
          <span className={`text-xs font-medium ${runtime?.geminiConfigured ? 'text-[#4E9A6E]' : 'text-[#C8943A]'}`}>
            {runtime?.geminiConfigured ? 'Configured on server' : 'API key not configured'}
          </span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-[#F2EDE4]">Generative Object Removal (Tier 3)</p>
            <p className="text-xs text-[#847D72] mt-0.5">
              {runtime?.generativeImageModel ?? 'Unconfigured (flagged distractions stay protected for manual review)'}
            </p>
          </div>
          <span className={`text-xs font-medium ${runtime?.generativeEditingAvailable ? 'text-[#4E9A6E]' : 'text-[#B8B0A2]'}`}>
            {runtime?.generativeEditingAvailable ? 'Enabled' : 'Review Only'}
          </span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-[#F2EDE4]">Image Processing Engine</p>
            <p className="text-xs text-[#847D72] mt-0.5">{runtime?.imageEngine ?? 'Sharp (libvips) + exifr + pdf-lib'}</p>
          </div>
          <span className="text-xs font-medium text-[#4E9A6E]">Active</span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-[#F2EDE4]">Asset Storage Isolation</p>
            <p className="text-xs text-[#847D72] mt-0.5">{runtime?.storageBackend ?? 'Immutable originals + separate derivatives'}</p>
          </div>
          <span className="text-xs font-medium text-[#4E9A6E]">Active</span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-[#F2EDE4]">Firebase Authentication & Firestore</p>
            <p className="text-xs text-[#847D72] mt-0.5">Cloud sync for authenticated Google accounts</p>
          </div>
          <span className={`text-xs font-medium ${runtime?.firestoreConfigured ? 'text-[#4E9A6E]' : 'text-[#C8943A]'}`}>
            {runtime?.firestoreConfigured ? 'Provisioned' : 'Not configured'}
          </span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-[#F2EDE4]">Default Worker Concurrency & Retries</p>
            <p className="text-xs text-[#847D72] mt-0.5">Isolated failure handling preserves original photographs</p>
          </div>
          <span className="font-mono text-xs text-[#F2EDE4] tabular-nums">
            {runtime?.defaultConcurrency ?? 3} workers · {runtime?.maxRetries ?? 2} retries · {runtime?.defaultDpi ?? 300} DPI
          </span>
        </div>
      </section>
    </div>
  );
}
