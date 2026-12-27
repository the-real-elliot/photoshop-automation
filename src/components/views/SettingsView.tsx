import type { RuntimeConfigStatus } from '../../types/studio';

interface Props {
  runtime: RuntimeConfigStatus | null;
}

export function SettingsView({ runtime }: Props) {
  return (
    <div className="space-y-8 max-w-4xl">
      <div className="border-b border-hairline pb-6">
        <p className="text-xs font-medium text-champagne tracking-[0.08em] mb-1.5">System Configuration</p>
        <h1 className="font-display text-4xl text-ivory">Settings</h1>
        <p className="text-sm text-ivory-muted mt-2">
          Runtime configuration for AI analysis, image processing, storage isolation, and print defaults. Server credentials are managed externally through environment secrets.
        </p>
      </div>

      <section className="border border-hairline bg-charcoal divide-y divide-hairline text-sm">
        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-ivory">Gemini Visual Analysis</p>
            <p className="text-xs text-ivory-dim mt-0.5">Model: {runtime?.analysisModel ?? 'gemini-helium'}</p>
          </div>
          <span className={`text-xs font-medium ${runtime?.geminiConfigured ? 'text-ok' : 'text-warn'}`}>
            {runtime?.geminiConfigured ? 'Configured on server' : 'API key not configured'}
          </span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-ivory">Generative Object Removal (Tier 3)</p>
            <p className="text-xs text-ivory-dim mt-0.5">
              {runtime?.generativeImageModel ?? 'Unconfigured (flagged distractions stay protected for manual review)'}
            </p>
          </div>
          <span className={`text-xs font-medium ${runtime?.generativeEditingAvailable ? 'text-ok' : 'text-ivory-muted'}`}>
            {runtime?.generativeEditingAvailable ? 'Enabled' : 'Review Only'}
          </span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-ivory">Image Processing Engine</p>
            <p className="text-xs text-ivory-dim mt-0.5">{runtime?.imageEngine ?? 'Sharp (libvips) + exifr + pdf-lib'}</p>
          </div>
          <span className="text-xs font-medium text-ok">Active</span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-ivory">Asset Storage Isolation</p>
            <p className="text-xs text-ivory-dim mt-0.5">{runtime?.storageBackend ?? 'Immutable originals + separate derivatives'}</p>
          </div>
          <span className="text-xs font-medium text-ok">Active</span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-ivory">Firebase Authentication & Firestore</p>
            <p className="text-xs text-ivory-dim mt-0.5">Cloud sync for authenticated Google accounts</p>
          </div>
          <span className={`text-xs font-medium ${runtime?.firestoreConfigured ? 'text-ok' : 'text-warn'}`}>
            {runtime?.firestoreConfigured ? 'Provisioned' : 'Not configured'}
          </span>
        </div>

        <div className="p-5 flex flex-wrap justify-between gap-4">
          <div>
            <p className="font-medium text-ivory">Default Worker Concurrency & Retries</p>
            <p className="text-xs text-ivory-dim mt-0.5">Isolated failure handling preserves original photographs</p>
          </div>
          <span className="font-mono text-xs text-ivory tabular-nums">
            {runtime?.defaultConcurrency ?? 3} workers · {runtime?.maxRetries ?? 2} retries · {runtime?.defaultDpi ?? 300} DPI
          </span>
        </div>
      </section>
    </div>
  );
}
