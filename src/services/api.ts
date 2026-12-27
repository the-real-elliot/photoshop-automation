import type {
  Album,
  AssetCollection,
  EditingProfile,
  EventCategory,
  EventTradition,
  ExportJob,
  LayoutTemplateId,
  PhotoAsset,
  PrintSpecs,
  ProcessingJob,
  Project,
  RuntimeConfigStatus,
} from '../types/studio';

let activeBearerToken: string | null = null;
let guestBootstrapPromise: Promise<string> | null = null;

export function setAuthBearerToken(token: string | null): void {
  activeBearerToken = token;
}

export function getAuthBearerToken(): string | null {
  return activeBearerToken;
}

export async function ensureStudioToken(): Promise<string> {
  if (activeBearerToken) return activeBearerToken;
  if (!guestBootstrapPromise) {
    guestBootstrapPromise = fetch('/api/auth/guest', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'studioflow',
      },
      body: JSON.stringify({}),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to start studio session.');
        const data = (await res.json()) as { token: string };
        if (!activeBearerToken) {
          activeBearerToken = data.token;
        }
        return activeBearerToken;
      })
      .finally(() => {
        guestBootstrapPromise = null;
      });
  }
  return guestBootstrapPromise;
}

async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = await ensureStudioToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(url, { ...init, headers, credentials: 'same-origin' });
  if (!response.ok) {
    let errMsg = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body?.error) errMsg = body.error;
    } catch {
      // Keep default status error
    }
    throw new Error(errMsg);
  }
  return (await response.json()) as T;
}

export interface DashboardPayload {
  summary: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    totalPhotos: number;
    totalProcessed: number;
    totalStorageBytes: number;
    activeJobs: number;
  };
  projects: Project[];
  recentJobs: ProcessingJob[];
}

export const studioApi = {
  getDashboard: () => apiRequest<DashboardPayload>('/api/dashboard'),
  getSettingsStatus: () => apiRequest<RuntimeConfigStatus>('/api/settings/status'),
  listProjects: () => apiRequest<{ projects: Project[] }>('/api/projects'),
  getProject: (id: string) => apiRequest<{ project: Project }>(`/api/projects/${id}`),
  createProject: (payload: {
    name: string;
    clientRef?: string;
    eventCategory: EventCategory;
    eventTradition: EventTradition;
    eventDate?: string;
    editingProfileId?: string | null;
    printSpecs?: PrintSpecs;
  }) =>
    apiRequest<{ project: Project }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateProject: (id: string, payload: Partial<Project>) =>
    apiRequest<{ project: Project }>(`/api/projects/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteProject: (id: string) =>
    apiRequest<{ deleted: boolean; id: string }>(`/api/projects/${id}`, { method: 'DELETE' }),
  uploadFiles: (projectId: string, files: File[]) => {
    const form = new FormData();
    for (const f of files) {
      form.append('files', f, f.name);
    }
    return apiRequest<{
      uploadedCount: number;
      duplicateCount: number;
      nearDuplicateCount: number;
      errors: { filename: string; reason: string }[];
      assets: PhotoAsset[];
      project: Project;
    }>(`/api/projects/${projectId}/upload`, { method: 'POST', body: form });
  },
  listAssets: (projectId: string) => apiRequest<{ assets: PhotoAsset[] }>(`/api/projects/${projectId}/assets`),
  updateAsset: (
    projectId: string,
    assetId: string,
    payload: { collectionOverride?: AssetCollection; userDecision?: 'pending' | 'approved' | 'flagged' },
  ) =>
    apiRequest<{ asset: PhotoAsset }>(`/api/projects/${projectId}/assets/${assetId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getEstimate: (projectId: string) =>
    apiRequest<{
      totalAssets: number;
      unanalyzedAssets: number;
      estimateAll: { analysisUsd: number; deterministicUsd: number; generativeUsd: number; totalUsd: number };
      estimateRemaining: { analysisUsd: number; deterministicUsd: number; generativeUsd: number; totalUsd: number };
    }>(`/api/projects/${projectId}/estimate`),
  startAnalyze: (projectId: string, assetIds?: string[], concurrency = 2) =>
    apiRequest<{ job: ProcessingJob }>(`/api/projects/${projectId}/analyze`, {
      method: 'POST',
      body: JSON.stringify({ assetIds, concurrency }),
    }),
  getAnalysis: (projectId: string) =>
    apiRequest<{
      analyses: {
        assetId: string;
        filename: string;
        thumbnailUrl: string;
        collection: AssetCollection;
        analysis: PhotoAsset['analysis'];
        editingPlan: PhotoAsset['editingPlan'];
        lastError?: string;
      }[];
      pendingCount: number;
      errors: { assetId: string; filename: string; error?: string }[];
    }>(`/api/projects/${projectId}/analysis`),
  startProcess: (projectId: string, assetIds?: string[], concurrency = 3) =>
    apiRequest<{ job: ProcessingJob }>(`/api/projects/${projectId}/process`, {
      method: 'POST',
      body: JSON.stringify({ assetIds, concurrency }),
    }),
  listJobs: (projectId: string) => apiRequest<{ jobs: ProcessingJob[] }>(`/api/projects/${projectId}/jobs`),
  cancelJob: (jobId: string) => apiRequest<{ job: ProcessingJob }>(`/api/jobs/${jobId}/cancel`, { method: 'POST' }),
  resumeJob: (jobId: string) => apiRequest<{ job: ProcessingJob }>(`/api/jobs/${jobId}/resume`, { method: 'POST' }),
  listAlbums: (projectId: string) => apiRequest<{ albums: Album[] }>(`/api/projects/${projectId}/albums`),
  generateAlbum: (projectId: string, payload: { title?: string; allowReuse?: boolean }) =>
    apiRequest<{ album: Album }>(`/api/projects/${projectId}/albums/generate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateAlbumSheet: (
    projectId: string,
    albumId: string,
    sheetId: string,
    payload: { templateId?: LayoutTemplateId; title?: string; backgroundColor?: string },
  ) =>
    apiRequest<{ album: Album }>(`/api/projects/${projectId}/albums/${albumId}/sheets/${sheetId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getQuality: (projectId: string) =>
    apiRequest<{
      summary: { total: number; passed: number; review: number; failed: number; unprocessed: number };
      reports: {
        assetId: string;
        filename: string;
        status: PhotoAsset['status'];
        originalThumbnailUrl: string;
        editedThumbnailUrl?: string;
        originalUrl: string;
        editedUrl?: string;
        report: PhotoAsset['qualityReport'];
        operations: PhotoAsset['operationsHistory'];
      }[];
      failedAssets: { assetId: string; filename: string; error: string; retryCount: number }[];
    }>(`/api/projects/${projectId}/quality`),
  listExports: (projectId: string) => apiRequest<{ exports: ExportJob[] }>(`/api/projects/${projectId}/exports`),
  getExportPreflight: (projectId: string, dpi?: number) =>
    apiRequest<{
      dpi: number;
      widthIn: number;
      heightIn: number;
      insufficientCount: number;
      failedCount: number;
      checks: {
        assetId: string;
        filename: string;
        status: string;
        sufficient: boolean;
        effectiveDpi: number;
        requiredWidthPx: number;
        requiredHeightPx: number;
        scaleFactorRequired: number;
        message: string;
      }[];
    }>(`/api/projects/${projectId}/export/preflight${dpi ? `?dpi=${dpi}` : ''}`),
  createExport: (
    projectId: string,
    payload: {
      format: ExportJob['format'];
      scope: ExportJob['scope'];
      allowUpscale: boolean;
      dpi: number;
      quality: number;
      bleedIn: number;
    },
  ) =>
    apiRequest<{ exportJob: ExportJob }>(`/api/projects/${projectId}/export`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  listStyles: () => apiRequest<{ profiles: EditingProfile[] }>('/api/styles'),
  createStyle: (payload: Omit<EditingProfile, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) =>
    apiRequest<{ profile: EditingProfile }>('/api/styles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateStyle: (id: string, payload: Partial<EditingProfile>) =>
    apiRequest<{ profile: EditingProfile }>(`/api/styles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  deleteStyle: (id: string) => apiRequest<{ deleted: boolean }>(`/api/styles/${id}`, { method: 'DELETE' }),
  inferStyle: (original: File, edited: File, category: string) => {
    const form = new FormData();
    form.append('original', original);
    form.append('edited', edited);
    form.append('category', category);
    return apiRequest<{
      inferred: Omit<EditingProfile, 'id' | 'ownerId' | 'name' | 'description' | 'createdAt' | 'updatedAt'>;
    }>('/api/styles/infer', { method: 'POST', body: form });
  },
};
