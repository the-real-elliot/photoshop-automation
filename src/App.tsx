import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Menu } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CommandPalette } from './components/studio/CommandPalette';
import { Intro } from './components/studio/Intro';
import { StudioCursor } from './components/studio/StudioCursor';
import { NAV_ITEMS, StudioSidebar, type StudioView } from './components/StudioSidebar';
import { AlbumDesignerView } from './components/views/AlbumDesignerView';
import { AiAnalysisView } from './components/views/AiAnalysisView';
import { BatchEditorView } from './components/views/BatchEditorView';
import { DashboardView } from './components/views/DashboardView';
import { EditingProfilesView } from './components/views/EditingProfilesView';
import { ExportCenterView } from './components/views/ExportCenterView';
import { NewProjectView } from './components/views/NewProjectView';
import { PhotoLibraryView } from './components/views/PhotoLibraryView';
import { QualityControlView } from './components/views/QualityControlView';
import { SettingsView } from './components/views/SettingsView';
import { auth, googleProvider, testFirestoreConnection } from './firebase';
import { setAuthBearerToken, studioApi, type DashboardPayload } from './services/api';
import {
  syncAlbumToFirestore,
  syncProfileToFirestore,
  syncProjectToFirestore,
  syncUserProfileToFirestore,
} from './services/firestoreSync';
import type {
  Album,
  EditingProfile,
  ExportJob,
  PhotoAsset,
  ProcessingJob,
  Project,
  RuntimeConfigStatus,
} from './types/studio';

function StudioApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [activeView, setActiveView] = useState<StudioView>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);
  const [runtime, setRuntime] = useState<RuntimeConfigStatus | null>(null);
  const [profiles, setProfiles] = useState<EditingProfile[]>([]);

  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [assets, setAssets] = useState<PhotoAsset[]>([]);
  const [jobs, setJobs] = useState<ProcessingJob[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [exportsHistory, setExportsHistory] = useState<ExportJob[]>([]);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const activeProject =
    dashboard?.projects.find((p) => p.id === activeProjectId) ??
    dashboard?.projects[0] ??
    null;

  // Initialize Firebase connection check & auth state subscription
  useEffect(() => {
    void testFirestoreConnection();
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (nextUser) {
        try {
          const token = await nextUser.getIdToken();
          setAuthBearerToken(token);
          setUser(nextUser);
          void syncUserProfileToFirestore().catch(() => {});
        } catch {
          setAuthBearerToken(null);
          setUser(null);
        }
      } else {
        setAuthBearerToken(null);
        setUser(null);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const loadWorkspace = useCallback(async () => {
    if (!authReady) return;
    setLoadingDash(true);
    try {
      const [dash, styleRes, status] = await Promise.all([
        studioApi.getDashboard(),
        studioApi.listStyles(),
        studioApi.getSettingsStatus(),
      ]);
      setDashboard(dash);
      setProfiles(styleRes.profiles);
      setRuntime(status);
      setBannerError(null);
      setActiveProjectId((curr) =>
        curr && dash.projects.some((p) => p.id === curr) ? curr : dash.projects[0]?.id ?? null,
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to reach STUDIOFLOW AI backend.');
    } finally {
      setLoadingDash(false);
    }
  }, [authReady, user?.uid]);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const loadProjectDetails = useCallback(async (projectId: string) => {
    try {
      const [assetsRes, jobsRes, albumsRes, expRes] = await Promise.all([
        studioApi.listAssets(projectId),
        studioApi.listJobs(projectId),
        studioApi.listAlbums(projectId),
        studioApi.listExports(projectId),
      ]);
      setAssets(assetsRes.assets);
      setJobs(jobsRes.jobs);
      setAlbums(albumsRes.albums);
      setExportsHistory(expRes.exports);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load project workspace.');
    }
  }, []);

  useEffect(() => {
    if (activeProject?.id && authReady) {
      void loadProjectDetails(activeProject.id);
    } else {
      setAssets([]);
      setJobs([]);
      setAlbums([]);
      setExportsHistory([]);
    }
  }, [activeProject?.id, authReady, loadProjectDetails]);

  // Poll strictly while a job is actively running/queued
  const hasActiveJob = jobs.some((j) => j.status === 'running' || j.status === 'queued');
  useEffect(() => {
    if (!hasActiveJob || !activeProject?.id) return;
    const pid = activeProject.id;
    const timer = setInterval(() => {
      void loadProjectDetails(pid);
      void studioApi.getDashboard().then(setDashboard).catch(() => {});
    }, 1500);
    return () => clearInterval(timer);
  }, [hasActiveJob, activeProject?.id, loadProjectDetails]);

  const handleSignIn = async () => {
    setAuthBusy(true);
    setBannerError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const token = await cred.user.getIdToken();
      setAuthBearerToken(token);
      setUser(cred.user);
      await syncUserProfileToFirestore().catch(() => {});
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAuthBearerToken(null);
    setUser(null);
    setActiveProjectId(null);
    setActiveView('dashboard');
  };

  const handleProjectCreated = (project: Project) => {
    void syncProjectToFirestore(project).catch(() => {});
    setActiveProjectId(project.id);
    setActiveView('library');
    void loadWorkspace();
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      await studioApi.deleteProject(projectId);
      if (activeProjectId === projectId) {
        setActiveProjectId(null);
        setActiveView('dashboard');
      }
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const handleStartAnalyze = async (assetIds?: string[]) => {
    if (!activeProject) return;
    setBannerError(null);
    try {
      await studioApi.startAnalyze(activeProject.id, assetIds);
      setActiveView('batch');
      await loadProjectDetails(activeProject.id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not start AI analysis.');
    }
  };

  const handleStartProcess = async (assetIds?: string[]) => {
    if (!activeProject) return;
    setBannerError(null);
    try {
      await studioApi.startProcess(activeProject.id, assetIds);
      setActiveView('batch');
      await loadProjectDetails(activeProject.id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not start batch editing.');
    }
  };

  const handleAlbumUpdated = (album: Album) => {
    void syncAlbumToFirestore(album).catch(() => {});
    setAlbums((prev) => [album, ...prev.filter((a) => a.id !== album.id)]);
  };

  const handleExportCompleted = (job: ExportJob) => {
    setExportsHistory((prev) => [job, ...prev]);
    if (activeProject) void loadProjectDetails(activeProject.id);
  };

  const handleStylesRefresh = async () => {
    const res = await studioApi.listStyles();
    setProfiles(res.profiles);
    if (user) {
      for (const p of res.profiles) {
        void syncProfileToFirestore(p).catch(() => {});
      }
    }
  };

  const commands = [
    ...NAV_ITEMS.filter((i) => !i.needsProject || activeProject).map((i) => ({
      id: i.id, label: i.label, hint: 'Page', run: () => setActiveView(i.id),
    })),
    ...(dashboard?.projects ?? []).map((p) => ({
      id: p.id, label: p.name, hint: 'Project',
      run: () => { setActiveProjectId(p.id); setActiveView('library'); },
    })),
  ];

  return (
    <div className="min-h-screen flex bg-obsidian text-ivory">
      <Intro />
      <StudioCursor />
      <CommandPalette commands={commands} />
      <StudioSidebar
        activeView={activeView}
        onSelectView={setActiveView}
        projects={dashboard?.projects ?? []}
        activeProject={activeProject}
        onSelectProject={(id) => {
          setActiveProjectId(id);
          if (activeView === 'dashboard' || activeView === 'new-project') {
            setActiveView('library');
          }
        }}
        user={user}
        authBusy={authBusy}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Compact Mobile Header (well under 15% viewport cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-4 bg-charcoal border-b border-hairline">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 text-ivory hover:text-champagne"
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="font-display text-xl tracking-[0.06em] text-ivory whitespace-nowrap">
            STUDIOFLOW AI
          </span>
          <button
            type="button"
            onClick={() => setActiveView('new-project')}
            className="text-xs font-medium text-champagne whitespace-nowrap"
          >
            New
          </button>
        </header>

        <main className="flex-1 px-5 py-7 md:px-10 md:py-9 max-w-[1440px] w-full mx-auto">
          {bannerError && (
            <div role="alert" className="mb-6 border border-err/50 bg-[#231517] px-4 py-3 text-xs text-ivory flex items-center justify-between gap-4">
              <span>{bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="text-ivory-muted hover:text-ivory whitespace-nowrap"
              >
                Dismiss
              </button>
            </div>
          )}

          <div key={activeView} className="view-enter">
          {activeView === 'dashboard' && (
            <DashboardView
              frames={assets.slice(0, 14).map((a) => a.thumbnailUrl)}
              dashboard={dashboard}
              loading={loadingDash}
              onCreateNew={() => setActiveView('new-project')}
              onOpenProject={(proj, target = 'library') => {
                setActiveProjectId(proj.id);
                setActiveView(target);
              }}
              onDeleteProject={(id) => void handleDeleteProject(id)}
            />
          )}

          {activeView === 'new-project' && (
            <NewProjectView profiles={profiles} onProjectCreated={handleProjectCreated} />
          )}

          {activeView === 'library' && activeProject && (
            <PhotoLibraryView
              project={activeProject}
              assets={assets}
              onRefresh={() => {
                void loadProjectDetails(activeProject.id);
                void studioApi.getDashboard().then(setDashboard).catch(() => {});
              }}
              onStartAnalyze={(ids) => void handleStartAnalyze(ids)}
              onStartProcess={(ids) => void handleStartProcess(ids)}
            />
          )}

          {activeView === 'analysis' && activeProject && (
            <AiAnalysisView
              project={activeProject}
              assets={assets}
              onStartAnalyze={() => void handleStartAnalyze()}
              geminiConfigured={Boolean(runtime?.geminiConfigured)}
            />
          )}

          {activeView === 'batch' && activeProject && (
            <BatchEditorView
              project={activeProject}
              assets={assets}
              jobs={jobs}
              runtime={runtime}
              onRefresh={() => {
                void loadProjectDetails(activeProject.id);
                void studioApi.getDashboard().then(setDashboard).catch(() => {});
              }}
            />
          )}

          {activeView === 'album' && activeProject && (
            <AlbumDesignerView
              project={activeProject}
              assets={assets}
              albums={albums}
              onAlbumUpdated={handleAlbumUpdated}
            />
          )}

          {activeView === 'quality' && activeProject && (
            <QualityControlView
              project={activeProject}
              assets={assets}
              onRefresh={() => {
                void loadProjectDetails(activeProject.id);
                void studioApi.getDashboard().then(setDashboard).catch(() => {});
              }}
            />
          )}

          {activeView === 'export' && activeProject && (
            <ExportCenterView
              project={activeProject}
              albums={albums}
              exportsHistory={exportsHistory}
              onExportCompleted={handleExportCompleted}
            />
          )}

          {activeView === 'profiles' && (
            <EditingProfilesView
              profiles={profiles}
              geminiConfigured={Boolean(runtime?.geminiConfigured)}
              onRefresh={() => void handleStylesRefresh()}
            />
          )}

          {activeView === 'settings' && <SettingsView runtime={runtime} />}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioApp />
    </ErrorBoundary>
  );
}
