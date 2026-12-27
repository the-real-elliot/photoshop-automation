import { ArrowRight, FolderPlus, Trash2 } from 'lucide-react';
import type { DashboardPayload } from '../../services/api';
import type { Project } from '../../types/studio';
import { formatBytes, formatShortDate, labelize, statusColorClass } from '../../utils/formatters';
import type { StudioView } from '../StudioSidebar';

interface Props {
  dashboard: DashboardPayload | null;
  loading: boolean;
  onCreateNew: () => void;
  onOpenProject: (project: Project, targetView?: StudioView) => void;
  onDeleteProject: (projectId: string) => void;
}

const PIPELINE_STEPS = [
  'Upload',
  'Analyze',
  'Plan',
  'Edit',
  'Enhance',
  'Organize',
  'Design',
  'Quality Check',
  'Export',
];

export function DashboardView({
  dashboard,
  loading,
  onCreateNew,
  onOpenProject,
  onDeleteProject,
}: Props) {
  const summary = dashboard?.summary;
  const projects = dashboard?.projects ?? [];
  const recentJobs = dashboard?.recentJobs ?? [];

  return (
    <div className="space-y-10">
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#26262D] pb-7">
        <div>
          <p className="text-xs font-medium text-[#C9A96E] tracking-[0.08em] mb-2">Post-Production Workspace</p>
          <h1 className="font-display text-4xl lg:text-[2.75rem] leading-tight font-medium text-[#F2EDE4]">
            Studio Overview
          </h1>
          <p className="text-sm text-[#B8B0A2] mt-2 max-w-2xl leading-relaxed">
            Autonomous wedding and event photography pipeline preserving immutable originals while automating analysis, deterministic colour correction, album composition, quality checks, and print-ready exports.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#C9A96E] text-[#0B0B0D] text-sm font-semibold hover:bg-[#D8BC87] transition-colors whitespace-nowrap shrink-0"
        >
          <FolderPlus className="w-4 h-4" />
          New Project
        </button>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#26262D] bg-[#141418]">
        <div className="p-5 lg:p-6 border-b border-r border-[#26262D] lg:border-b-0">
          <p className="text-xs text-[#847D72] mb-2">Active Projects</p>
          <p className="font-mono text-3xl text-[#F2EDE4] tabular-nums">
            {loading ? '—' : summary?.activeProjects ?? 0}
          </p>
          <p className="text-xs text-[#847D72] mt-1.5 tabular-nums">
            {summary?.completedProjects ?? 0} completed
          </p>
        </div>
        <div className="p-5 lg:p-6 border-b border-[#26262D] lg:border-b-0 lg:border-r">
          <p className="text-xs text-[#847D72] mb-2">Total Photographs</p>
          <p className="font-mono text-3xl text-[#F2EDE4] tabular-nums">
            {loading ? '—' : summary?.totalPhotos ?? 0}
          </p>
          <p className="text-xs text-[#847D72] mt-1.5 tabular-nums">
            {summary?.totalProcessed ?? 0} processed derivatives
          </p>
        </div>
        <div className="p-5 lg:p-6 border-r border-[#26262D]">
          <p className="text-xs text-[#847D72] mb-2">Queue Activity</p>
          <p className="font-mono text-3xl text-[#F2EDE4] tabular-nums">
            {loading ? '—' : summary?.activeJobs ?? 0}
          </p>
          <p className="text-xs text-[#847D72] mt-1.5">
            {recentJobs.length} recent job{recentJobs.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="p-5 lg:p-6">
          <p className="text-xs text-[#847D72] mb-2">Storage Footprint</p>
          <p className="font-mono text-3xl text-[#F2EDE4] tabular-nums">
            {loading ? '—' : formatBytes(summary?.totalStorageBytes ?? 0)}
          </p>
          <p className="text-xs text-[#847D72] mt-1.5">Originals preserved separately</p>
        </div>
      </div>

      {/* Autonomous Workflow Sequence */}
      <div className="border-y border-[#26262D] py-4 overflow-x-auto">
        <div className="flex items-center gap-3 min-w-max text-xs text-[#B8B0A2]">
          {PIPELINE_STEPS.map((step, i) => (
            <div key={step} className="flex items-center gap-3">
              <span className="font-mono text-[11px] text-[#847D72] tabular-nums">0{i + 1}</span>
              <span className="text-[#F2EDE4] font-medium whitespace-nowrap">{step}</span>
              {i < PIPELINE_STEPS.length - 1 && (
                <ArrowRight className="w-3 h-3 text-[#4F4A42]" aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Projects Directory */}
      <section aria-labelledby="projects-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="projects-heading" className="font-display text-2xl text-[#F2EDE4]">
            Projects
          </h2>
          <span className="text-xs text-[#847D72] tabular-nums">{projects.length} total</span>
        </div>

        {loading ? (
          <div className="border border-[#26262D] bg-[#141418] p-10 text-center text-sm text-[#847D72]">
            Loading studio projects…
          </div>
        ) : projects.length === 0 ? (
          <div className="border border-[#26262D] bg-[#141418] p-12 text-center space-y-4">
            <h3 className="font-display text-2xl text-[#F2EDE4]">No projects in your studio yet</h3>
            <p className="text-sm text-[#B8B0A2] max-w-md mx-auto">
              Create your first wedding or event project to ingest original photographs, run Gemini AI analysis, process colour corrections, design album sheets, and export print-ready files.
            </p>
            <button
              type="button"
              onClick={onCreateNew}
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-[#3A3327] text-[#C9A96E] text-sm font-medium hover:bg-[#1D1C19] transition-colors"
            >
              <FolderPlus className="w-4 h-4" />
              Create First Project
            </button>
          </div>
        ) : (
          <div className="border border-[#26262D] bg-[#141418] overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#26262D] text-xs font-medium text-[#847D72]">
                  <th className="px-5 py-3">Project</th>
                  <th className="px-5 py-3">Event</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Photos</th>
                  <th className="px-5 py-3 text-right">Processed</th>
                  <th className="px-5 py-3 text-right">Storage</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26262D] text-sm">
                {projects.map((p) => (
                  <tr key={p.id} className="hover:bg-[#19191E] transition-colors">
                    <td className="px-5 py-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenProject(p, 'library')}
                        className="font-medium text-[#F2EDE4] hover:text-[#C9A96E] transition-colors text-left"
                      >
                        {p.name}
                      </button>
                      {p.clientRef && <p className="text-xs text-[#847D72]">{p.clientRef}</p>}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#B8B0A2]">
                      {p.eventCategory} · {p.eventTradition}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-[#B8B0A2] font-mono tabular-nums whitespace-nowrap">
                      {formatShortDate(p.eventDate)}
                    </td>
                    <td className={`px-5 py-3.5 text-xs font-medium ${statusColorClass(p.status)}`}>
                      {labelize(p.status)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#F2EDE4] tabular-nums">
                      {p.assetCount}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#B8B0A2] tabular-nums">
                      {p.processedCount}
                      {p.failedCount > 0 && <span className="text-[#C45C5C]"> · {p.failedCount} failed</span>}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-xs text-[#B8B0A2] tabular-nums whitespace-nowrap">
                      {formatBytes(p.storageBytes)}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenProject(p, 'library')}
                          className="px-3 py-1.5 text-xs font-medium border border-[#26262D] text-[#F2EDE4] hover:border-[#C9A96E] hover:text-[#C9A96E] transition-colors"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(p.id)}
                          aria-label={`Delete project ${p.name}`}
                          className="p-1.5 text-[#847D72] hover:text-[#C45C5C] border border-[#26262D] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Processing Jobs */}
      {recentJobs.length > 0 && (
        <section aria-labelledby="recent-jobs-heading" className="space-y-4">
          <h2 id="recent-jobs-heading" className="font-display text-2xl text-[#F2EDE4]">
            Recent Jobs
          </h2>
          <div className="border border-[#26262D] bg-[#141418] divide-y divide-[#26262D]">
            {recentJobs.slice(0, 6).map((j) => (
              <div key={j.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-medium text-[#F2EDE4]">{labelize(j.type)}</span>
                  <span className="text-[#847D72]">·</span>
                  <span className={statusColorClass(j.status)}>{labelize(j.status)}</span>
                  {j.currentStage && (
                    <>
                      <span className="text-[#847D72]">·</span>
                      <span className="text-[#B8B0A2] truncate">{j.currentStage}</span>
                    </>
                  )}
                </div>
                <div className="font-mono text-[#B8B0A2] tabular-nums whitespace-nowrap">
                  {j.completedItems}/{j.totalItems} complete
                  {j.failedItems > 0 ? ` · ${j.failedItems} failed` : ''}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
