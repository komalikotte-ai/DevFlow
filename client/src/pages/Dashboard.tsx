import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, FolderKanban, GitPullRequest, Settings2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, PriorityBadge, ProgressBar, StatusBadge, timeAgo } from '../components/ui';
import { STATUSES, type Commit, type Priority, type TaskStatus } from '../types';

interface DashboardData {
  stats: { projects: number; openPulls: number; overdue: number; totalTasks: number };
  byStatus: Record<TaskStatus, number>;
  velocity: { date: string; completed: number }[];
  myTasks: { id: string; number: number; title: string; status: TaskStatus; priority: Priority; project: { id: string; key: string } }[];
  recentCommits: Commit[];
  topContributors: { name: string; completed: number }[];
  activeSprints: { id: string; name: string; projectKey: string; projectId: string; total: number; done: number }[];
}
const widgetOptions = [
  { key: 'stats', label: 'Summary cards' },
  { key: 'velocity', label: 'Team velocity' },
  { key: 'status', label: 'Tasks by status' },
  { key: 'myTasks', label: 'My open tasks' },
  { key: 'activeSprints', label: 'Active sprints' },
  { key: 'recentCommits', label: 'Recent commits' },
  { key: 'topContributors', label: 'Top contributors' },
];
const defaults = widgetOptions.map(option => option.key);

const Stat = ({ icon, label, value, tone = 'text-brand-600' }: { icon: React.ReactNode; label: string; value: number; tone?: string }) => (
  <div className="card flex items-center gap-4">
    <div className={`rounded-lg bg-slate-50 p-3 ${tone}`}>{icon}</div>
    <div><p className="text-2xl font-bold">{value}</p><p className="text-xs text-slate-500">{label}</p></div>
  </div>
);

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [visibleWidgets, setVisibleWidgets] = useState<string[]>(defaults);
  const [customizing, setCustomizing] = useState(false);
  const [savingPreferences, setSavingPreferences] = useState(false);
  const [preferenceMessage, setPreferenceMessage] = useState('');

  useEffect(() => {
    Promise.all([api.get('/dashboard'), api.get('/dashboard/preferences')])
      .then(([dashboard, preferences]) => {
        setData(dashboard.data);
        setVisibleWidgets(Array.isArray(preferences.data.visibleWidgets) ? preferences.data.visibleWidgets : defaults);
      })
      .catch((e) => setError(errorMessage(e)));
  }, []);

  const toggleWidget = (key: string) => setVisibleWidgets(current =>
    current.includes(key) ? current.filter(item => item !== key) : [...current, key]);
  const savePreferences = async () => {
    setSavingPreferences(true);
    setPreferenceMessage('');
    try {
      await api.put('/dashboard/preferences', { visibleWidgets });
      setPreferenceMessage('Dashboard preferences saved.');
      setCustomizing(false);
    } catch (e) { setError(errorMessage(e)); }
    finally { setSavingPreferences(false); }
  };

  if (error) return <ErrorBox message={error} />;
  if (!data) return <p className="text-slate-500">Loading dashboard…</p>;
  const maxV = Math.max(1, ...data.velocity.map(v => v.completed));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <button className="btn-ghost inline-flex items-center gap-2" onClick={() => setCustomizing(!customizing)}><Settings2 size={16}/> Customize</button>
      </div>
      {preferenceMessage && <p role="status" className="text-sm text-emerald-700">{preferenceMessage}</p>}
      {customizing && <section className="card space-y-3">
        <h2 className="font-semibold">Choose dashboard widgets</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {widgetOptions.map(option => <label key={option.key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={visibleWidgets.includes(option.key)} onChange={() => toggleWidget(option.key)}/>{option.label}</label>)}
        </div>
        <div className="flex gap-2">
          <button className="btn" disabled={savingPreferences} onClick={savePreferences}>{savingPreferences ? 'Saving…' : 'Save layout'}</button>
          <button className="btn-ghost" onClick={() => setVisibleWidgets(defaults)}>Show all</button>
        </div>
      </section>}
      {visibleWidgets.includes('stats') && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<FolderKanban />} label="Projects" value={data.stats.projects} />
        <Stat icon={<CheckCircle2 />} label="Total tasks" value={data.stats.totalTasks} tone="text-emerald-600" />
        <Stat icon={<GitPullRequest />} label="Open pull requests" value={data.stats.openPulls} tone="text-violet-600" />
        <Stat icon={<AlertTriangle />} label="Overdue tasks" value={data.stats.overdue} tone="text-red-600" />
      </div>}
      <div className="grid gap-4 lg:grid-cols-3">
        {visibleWidgets.includes('velocity') && <section className="card lg:col-span-2">
          <h2 className="mb-4 font-semibold">Team velocity – tasks completed (last 7 days)</h2>
          <div className="flex h-40 items-end gap-3">
            {data.velocity.map(v => <div key={v.date} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs text-slate-500">{v.completed}</span>
              <div className="w-full rounded-t bg-brand-500" style={{ height: `${(v.completed / maxV) * 100}%`, minHeight: 4 }} />
              <span className="text-[10px] text-slate-400">{new Date(v.date).toLocaleDateString(undefined, { weekday: 'short' })}</span>
            </div>)}
          </div>
        </section>}
        {visibleWidgets.includes('status') && <section className="card">
          <h2 className="mb-4 font-semibold">Tasks by status</h2>
          <div className="space-y-3">{STATUSES.map(s => <div key={s.value}>
            <div className="mb-1 flex justify-between text-sm"><span>{s.label}</span><span className="text-slate-500">{data.byStatus[s.value]}</span></div>
            <ProgressBar value={data.byStatus[s.value]} max={data.stats.totalTasks} />
          </div>)}</div>
        </section>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {visibleWidgets.includes('myTasks') && <section className="card">
          <h2 className="mb-3 font-semibold">My open tasks</h2>
          {data.myTasks.length === 0 ? <Empty>Nothing assigned to you. 🎉</Empty> : <ul className="divide-y divide-slate-100">
            {data.myTasks.map(t => <li key={t.id} className="flex items-center gap-3 py-2">
              <Link to={`/projects/${t.project.id}?task=${t.id}`} className="flex-1 truncate text-sm hover:text-brand-600"><span className="mr-2 text-xs text-slate-400">{t.project.key}-{t.number}</span>{t.title}</Link>
              <PriorityBadge priority={t.priority}/><StatusBadge status={t.status}/>
            </li>)}
          </ul>}
        </section>}
        {visibleWidgets.includes('activeSprints') && <section className="card">
          <h2 className="mb-3 font-semibold">Active sprints</h2>
          {data.activeSprints.length === 0 ? <Empty>No active sprints.</Empty> : data.activeSprints.map(s => <Link key={s.id} to={`/projects/${s.projectId}`} className="mb-3 block">
            <div className="mb-1 flex justify-between text-sm"><span>{s.projectKey} · {s.name}</span><span className="text-slate-500">{s.done}/{s.total}</span></div>
            <ProgressBar value={s.done} max={s.total}/>
          </Link>)}
        </section>}
        {visibleWidgets.includes('recentCommits') && <section className="card">
          <h2 className="mb-3 font-semibold">Recent commits</h2>
          {data.recentCommits.length === 0 ? <Empty>Connect a GitHub repo to see commits.</Empty> : <ul className="divide-y divide-slate-100">
            {data.recentCommits.map(c => <li key={c.id} className="py-2 text-sm">
              <a href={c.url} target="_blank" rel="noreferrer" className="hover:text-brand-600">{c.message.split('\n')[0]}</a>
              <p className="text-xs text-slate-500">{c.authorName} · {timeAgo(c.committedAt)} · <code>{c.sha.slice(0, 7)}</code></p>
            </li>)}
          </ul>}
        </section>}
        {visibleWidgets.includes('topContributors') && <section className="card">
          <h2 className="mb-3 font-semibold">Top contributors (30 days)</h2>
          {data.topContributors.length === 0 ? <Empty>No completed tasks yet.</Empty> : data.topContributors.map((c, i) =>
            <div key={c.name} className="flex items-center justify-between py-1.5 text-sm"><span>{i + 1}. {c.name}</span><span className="font-medium">{c.completed} done</span></div>)}
        </section>}
      </div>
    </div>
  );
}
