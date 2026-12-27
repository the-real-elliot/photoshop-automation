import {
  Camera,
  CheckCircle2,
  FolderPlus,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogIn,
  LogOut,
  Palette,
  ScanEye,
  Settings,
  Sparkles,
  Download,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Project } from '../types/studio';

export type StudioView =
  | 'dashboard'
  | 'new-project'
  | 'library'
  | 'analysis'
  | 'batch'
  | 'album'
  | 'quality'
  | 'export'
  | 'profiles'
  | 'settings';

interface Props {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  projects: Project[];
  activeProject: Project | null;
  onSelectProject: (id: string) => void;
  user: User | null;
  authBusy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export const NAV_ITEMS: { id: StudioView; label: string; icon: typeof LayoutDashboard; needsProject?: boolean }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'new-project', label: 'New Project', icon: FolderPlus },
  { id: 'library', label: 'Photo Library', icon: Camera, needsProject: true },
  { id: 'analysis', label: 'AI Analysis', icon: ScanEye, needsProject: true },
  { id: 'batch', label: 'Batch Editor', icon: ListChecks, needsProject: true },
  { id: 'album', label: 'Album Designer', icon: Layers, needsProject: true },
  { id: 'quality', label: 'Quality Control', icon: CheckCircle2, needsProject: true },
  { id: 'export', label: 'Export Studio', icon: Download, needsProject: true },
  { id: 'profiles', label: 'Editing Profiles', icon: Palette },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function StudioSidebar({
  activeView,
  onSelectView,
  projects,
  activeProject,
  onSelectProject,
  user,
  authBusy,
  onSignIn,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: Props) {
  const sidebarBody = (
    <div className="h-full flex flex-col bg-charcoal border-r border-hairline w-[256px] shrink-0">
      <div className="px-6 py-5 border-b border-hairline flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            onSelectView('dashboard');
            onCloseMobile();
          }}
          className="font-display text-2xl tracking-[0.06em] text-ivory whitespace-nowrap shrink-0 text-left hover:text-champagne transition-colors"
        >
          STUDIOFLOW AI
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 text-ivory-muted hover:text-ivory"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Active Project Switcher */}
      <div className="px-4 py-4 border-b border-hairline">
        <label htmlFor="sidebar-project-select" className="block text-[11px] font-medium text-ivory-dim mb-1.5">
          Active Project
        </label>
        {projects.length === 0 ? (
          <p className="text-xs text-ivory-dim">No projects yet</p>
        ) : (
          <select
            id="sidebar-project-select"
            value={activeProject?.id ?? ''}
            onChange={(e) => onSelectProject(e.target.value)}
            className="w-full bg-surface border border-hairline text-ivory text-xs px-2.5 py-2 focus:border-champagne outline-none"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.assetCount})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Primary Navigation */}
      <nav aria-label="Studio workspace navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        <p className="hidden lg:block px-3 pb-2 text-[11px] text-ivory-dim">Ctrl K to search</p>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          const isDisabled = Boolean(item.needsProject && !activeProject);
          return (
            <button
              key={item.id}
              type="button"
              disabled={isDisabled}
              onClick={() => {
                onSelectView(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm transition-colors whitespace-nowrap shrink-0 text-left ${
                isActive
                  ? 'nav-active text-ivory font-medium border border-transparent'
                  : isDisabled
                    ? 'text-[#5C5850] cursor-not-allowed border border-transparent'
                    : 'text-ivory-muted hover:text-ivory hover:bg-surface border border-transparent'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.id === 'analysis' && activeProject && activeProject.analyzedCount > 0 && (
                <span className="ml-auto font-mono text-[11px] tabular-nums text-ivory-dim">
                  {activeProject.analyzedCount}/{activeProject.assetCount}
                </span>
              )}
              {item.id === 'library' && activeProject && activeProject.assetCount > 0 && (
                <span className="ml-auto font-mono text-[11px] tabular-nums text-ivory-dim">
                  {activeProject.assetCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account & Cloud Sync */}
      <div className="p-4 border-t border-hairline space-y-2">
        {user ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-ivory truncate">{user.displayName || 'Studio User'}</p>
                <p className="text-[11px] text-ivory-dim truncate">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="p-2 text-ivory-muted hover:text-ivory border border-hairline hover:bg-surface transition-colors shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-ok flex items-center gap-1.5">
              <Sparkles className="w-3 h-3" /> Cloud sync active
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[11px] text-ivory-dim leading-snug">
              Local studio session active. Sign in to sync projects to your account.
            </p>
            <button
              type="button"
              disabled={authBusy}
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium border border-[#3A3327] text-champagne hover:bg-[#1D1C19] transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              {authBusy ? 'Signing in…' : 'Sign in with Google'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block h-screen sticky top-0 shrink-0">{sidebarBody}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={onCloseMobile} aria-hidden="true" />
          <div className="relative z-10 h-full">{sidebarBody}</div>
        </div>
      )}
    </>
  );
}
