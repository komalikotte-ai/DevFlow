import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { useSocket } from '../context/SocketContext';
import { ErrorBox } from '../components/ui';
import Board from '../components/Board';
import TaskModal from '../components/TaskModal';
import SprintsTab from '../components/SprintsTab';
import GitHubTab from '../components/GitHubTab';
import TeamTab from '../components/TeamTab';
import ActivityTab from '../components/ActivityTab';
import MilestonesTab from '../components/MilestonesTab';
import CalendarTab from '../components/CalendarTab';
import GoalsTab from '../components/GoalsTab';
import ReleasesTab from '../components/ReleasesTab';
import RetrospectivesTab from '../components/RetrospectivesTab';
import WorkloadTab from '../components/WorkloadTab';
import DocumentsTab from '../components/DocumentsTab';
import RisksTab from '../components/RisksTab';
import SlaTab from '../components/SlaTab';
import ExportsTab from '../components/ExportsTab';
import AnnouncementsTab from '../components/AnnouncementsTab';
import DecisionsTab from '../components/DecisionsTab';
import AvailabilityTab from '../components/AvailabilityTab';
import LabelsTab from '../components/LabelsTab';
import ProjectReportPanel from '../components/ProjectReportPanel';
import type { Project, Sprint, Task } from '../types';

const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health', 'Sprint Insights'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health', 'Sprint Insights', 'Goal Insights'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health', 'Sprint Insights'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team'const TABS = ['Board', 'Sprints', 'Milestones', 'Calendar', 'Goals', 'Releases', 'Retrospectives', 'Workload', 'Docs', 'Risks', 'SLA', 'Exports', 'Announcements', 'Decisions', 'Availability', 'Labels', 'Activity', 'GitHub', 'Team', 'Health', 'Sprint Insights', 'Goal Insights', 'Time Report'] as const;
type Tab = (typeof TABS)[number];

export default function ProjectDetail() {
  const { id = '' } = useParams();
  const [search, setSearch] = useSearchParams();
  const socket = useSocket();
  const [project, setProject] = useState<Project | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [tab, setTab] = useState<Tab>('Board');
  const [error, setError] = useState('');
  const openTask = search.get('task');

  const load = useCallback(async () => {
    try {
      const [p, t, s] = await Promise.all([api.get(`/projects/${id}`), api.get(`/projects/${id}/tasks`), api.get(`/projects/${id}/sprints`)]);
      setProject(p.data.project); setTasks(t.data.tasks); setSprints(s.data.sprints);
    } catch (e) { setError(errorMessage(e)); }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!socket) return;
    socket.emit('project:join', id);
    socket.on('task:changed', load);
    return () => { socket.off('task:changed', load); };
  }, [socket, id, load]);

  if (error) return <ErrorBox message={error} />;
  if (!project) return <p className="text-slate-500">Loading project…</p>;

  const role = project.myRole!;
  const canEdit = role !== 'VIEWER';
  const canManage = role === 'MAINTAINER' || role === 'OWNER';

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-3"><span className="rounded bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">{project.key}</span><h1 className="text-2xl font-bold">{project.name}</h1></div>
        {project.description && <p className="mt-1 text-sm text-slate-600">{project.description}</p>}
      </div>
      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${tab === t ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{t}</button>
        ))}
      </div>
      {tab === 'Board' && <Board projectId={id} projectKey={project.key} tasks={tasks} members={project.members ?? []} sprints={sprints} canEdit={canEdit} onChange={load} onOpen={(tid) => setSearch({ task: tid })} />}
      {tab === 'Sprints' && <SprintsTab projectId={id} sprints={sprints} canManage={canManage} onChange={load} />}
      {tab === 'Milestones' && <MilestonesTab projectId={id} canManage={canManage} />}
      {tab === 'Calendar' && <CalendarTab projectId={id} />}
      {tab === 'Goals' && <GoalsTab projectId={id} canManage={canManage} />}
      {tab === 'Releases' && <ReleasesTab projectId={id} canManage={canManage} />}
      {tab === 'Retrospectives' && <RetrospectivesTab sprints={sprints} canManage={canManage} />}
      {tab === 'Workload' && <WorkloadTab projectId={id} />}
      {tab === 'Docs' && <DocumentsTab projectId={id} canEdit={canEdit} canManage={canManage} />}
      {tab === 'Risks' && <RisksTab projectId={id} canManage={canManage} />}
      {tab === 'SLA' && <SlaTab projectId={id} canManage={canManage} />}
      {tab === 'Exports' && <ExportsTab projectId={id} />}
      {tab === 'Announcements' && <AnnouncementsTab projectId={id} canManage={canManage} />}
      {tab === 'Decisions' && <DecisionsTab projectId={id} canEdit={canEdit} />}
      {tab === 'Availability' && <AvailabilityTab projectId={id} />}
      {tab === 'Labels' && <LabelsTab projectId={id} canManage={canManage} />}
      {tab === 'Activity' && <ActivityTab projectId={id} />}
      {tab === 'GitHub' && <GitHubTab project={project} canSync={canEdit} canManage={canManage} onChange={load} />}
      {tab === 'Health' && <ProjectReportPanel title="Project health overview" endpoint={`/projects/${id}/health`} description="A transparent delivery health score with overdue work, risk, milestone and approval signals." />}
      {tab === 'Sprint Insights' && (sprints.length ? <ProjectReportPanel title="Sprint commitment" endpoint={`/sprints/${sprints[0].id}/commitment`} description="Compare committed and completed points, capacity, estimation gaps and unassigned work." /> : <p className="text-sm text-slate-500">Create a sprint to view commitment insights.</p>)}
      {tab === 'Goal Insights' && <ProjectReportPanel title="Goal progress" endpoint={`/projects/${id}/goals/progress`} description="Track measurable goal progress and identify overdue, stale and at-risk objectives." />}
      {tab === 'Time Report' && <ProjectReportPanel title="Project time report" endpoint={`/projects/${id}/time-report`}, params={{ from: new Date(Date.now() - 30 * 86400000).toISOString(), to: new Date().toISOString() }} description="Review logged effort by contributor and task over the last 30 days." />}
      {tab === 'Team' && <TeamTab projectId={id} members={project.members ?? []} canManage={canManage} onChange={load} />}
      {openTask && <TaskModal taskId={openTask} members={project.members ?? []} sprints={sprints} canEdit={canEdit} canDelete={canManage} onClose={() => setSearch({})} onChange={load} />}
    </div>
  );
}
