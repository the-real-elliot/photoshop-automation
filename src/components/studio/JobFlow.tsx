import type { PhotoAsset, ProcessingJob } from '../../types/studio';

/** Draws only what the backend reports: counts, current stage and current photo. */
export function JobFlow({ job, asset }: { job: ProcessingJob; asset?: PhotoAsset }) {
  const done = job.completedItems + job.skippedItems + job.failedItems;
  const running = job.status === 'running';
  const node = (n: number, label: string) => (
    <div className="text-center shrink-0 w-20">
      <p className="font-display text-3xl tabular-nums">{n}</p>
      <p className="text-[11px] text-ivory-dim">{label}</p>
    </div>
  );
  return (
    <div className="flex items-center gap-3 py-3">
      {node(Math.max(0, job.totalItems - done), 'Remaining')}
      <span className={running ? 'beam beam-on' : 'beam'} />
      <div className="w-32 aspect-[4/3] shrink-0 bg-[#202020] border border-champagne/50 grid place-items-center">
        {running && asset ? <img src={asset.thumbnailUrl} alt={`Now processing ${asset.filename}`} referrerPolicy="no-referrer" className="w-full h-full object-contain" /> : <span className="text-[11px] text-ivory-dim">{job.status.replace(/_/g, ' ')}</span>}
      </div>
      <span className={running ? 'beam beam-on' : 'beam'} />
      {node(job.completedItems, 'Completed')}
      {job.failedItems > 0 && node(job.failedItems, 'Failed')}
    </div>
  );
}
