export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`;
}

export function formatShortDate(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatTimeShort(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined || seconds <= 0) return '—';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

export function labelize(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export function statusColorClass(status: string): string {
  switch (status) {
    case 'edited':
    case 'pass':
    case 'completed':
    case 'approved':
    case 'applied':
    case 'excellent':
      return 'text-[#4E9A6E]';
    case 'review':
    case 'warn':
    case 'paused':
    case 'completed_with_errors':
    case 'completed_with_warnings':
    case 'caution':
    case 'skipped':
    case 'unavailable':
      return 'text-[#C8943A]';
    case 'failed':
    case 'fail':
    case 'error':
    case 'cancelled':
    case 'unsuitable':
    case 'flagged':
      return 'text-[#C45C5C]';
    default:
      return 'text-[#B8B0A2]';
  }
}

export function isSafeMediaUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/api/media?')) return true;
  if (url.startsWith('https://')) return true;
  return false;
}
