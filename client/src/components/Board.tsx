import { useEffect, useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox, PriorityBadge } from './ui';
import { PRIORITIES, STATUSES, type Member, type Sprint, type Task, type TaskStatus } from '../types';

interface Props {
  projectId: string; projectKey: string; tasks: Task[]; members: Member[]; sprints: Sprint[];
  canEdit: boolean; onChange: () => void; onOpen: (id: string) => void;
}

export default function Board({ projectId, projectKey, tasks, members, sprints, canEdit, onChange, onOpen }: Props) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'active' | 'backlog'>('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<TaskStatus>('TODO');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [savedViews, setSavedViews] = useState<{ id: string; name: string; filters: { boardFilter?: 'all' | 'active' | 'backlog' } }[]>([]);
  const [viewName, setViewName] = useState('');
  const [selectedViewId, setSelectedViewId] = useState('');
  const [form, setForm] = useState({ title: '', priority: 'MEDIUM', assigneeId: '', sprintId: '', points: '' });
  const activeSprint = sprints.find((s) => s.status === 'ACTIVE');
  useEffect(() => { api.get(`/projects/${projectId}/saved-views`).then((r) => setSavedViews(r.data.views)).catch((e) => setError(errorMessage(e))); }, [projectId]);
  const saveView = async () => {
    if (viewName.trim().length < 2) return;
    try { const r = await api.post(`/projects/${projectId}/saved-views`, { name: viewName.trim(), filters: { boardFilter: filter } }); setSavedViews((items) => [...items, r.data.view].sort((a, b) => a.name.localeCompare(b.name))); setViewName(''); }
    catch (e) { setError(errorMessage(e)); }
  };
  const deleteView = async (id: string) => { try { await api.delete(`/saved-views/${id}`); setSavedViews((items) => items.filter((v) => v.id !== id)); } catch (e) { setError(errorMessage(e)); } };

  const visible = tasks.filter((t) => filter === 'all' ? true : filter === 'backlog' ? !t.sprintId : t.sprintId === activeSprint?.id);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post(`/projects/${projectId}/tasks`, {
        title: form.title, priority: form.priority,
        assigneeId: form.assigneeId || null, sprintId: form.sprintId || null,
        points: form.points ? Number(form.points) : null,
      });
      setForm({ title: '', priority: 'MEDIUM', assigneeId: '', sprintId: '', points: '' });
      setAdding(false);
      onChange();
    } catch (err) { setError(errorMessage(err)); }
  };

  const toggleSelected = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
  const applyBulkStatus = async () => {
    if (!selectedIds.length) return;
    setBulkBusy(true); setError('');
    try { await api.patch(`/projects/${projectId}/tasks/bulk`, { taskIds: selectedIds, status: bulkStatus }); setSelectedIds([]); onChange(); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBulkBusy(false); }
  };

  const move = async (id: string, status: TaskStatus) => {
    const task = tasks.find((t) => t.id === id);
    if (!task || task.status === status) return;
    try { await api.patch(`/tasks/${id}`, { status }); onChange(); } catch (err) { setError(errorMessage(err)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border border-slate-300 bg-white text-sm">
          {(['all', 'active', 'backlog'] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 capitalize ${filter === f ? 'bg-brand-600 text-white' : 'text-slate-600'} first:rounded-l-lg last:rounded-r-lg`}>
              {f === 'active' ? 'Active sprint' : f}
            </button>
          ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">{savedViews.length > 0 && <select className="input max-w-48" value={selectedViewId} onChange={(e) => { setSelectedViewId(e.target.value); const view = savedViews.find((v) => v.id === e.target.value); if (view?.filters.boardFilter) setFilter(view.filters.boardFilter); }}><option value="">Saved views…</option>{savedViews.map((view) => <option key={view.id} value={view.id}>{view.name}</option>)}</select>}{canEdit && <><input className="input max-w-36" placeholder="View name" value={viewName} onChange={(e) => setViewName(e.target.value)} /><button className="btn-ghost" disabled={viewName.trim().length < 2} onClick={saveView}>Save view</button>{selectedViewId && <button className="btn-ghost text-red-600" onClick={() => { deleteView(selectedViewId); setSelectedViewId(""); }}>Delete view</button>}<button className="btn" onClick={() => setAdding(!adding)}><Plus size={16} /> New task</button></>}</div>
      </div>
      {selectedIds.length > 0 && <div className="card flex flex-wrap items-center gap-3"><strong className="text-sm">{selectedIds.length} selected</strong><select className="input max-w-48" value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value as TaskStatus)}>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select><button className="btn" disabled={bulkBusy} onClick={applyBulkStatus}>{bulkBusy ? 'Updating…' : 'Update selected'}</button><button className="btn-ghost" onClick={() => setSelectedIds([])}>Clear</button></div>}
      <ErrorBox message={error} />
      {adding && (
        <form onSubmit={create} className="card grid gap-3 sm:grid-cols-5">
          <div className="sm:col-span-2"><label className="label" htmlFor="ttitle">Title</label><input id="ttitle" className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div><label className="label" htmlFor="tprio">Priority</label>
            <select id="tprio" className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
          <div><label className="label" htmlFor="tassn">Assignee</label>
            <select id="tassn" className="input" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
              <option value="">Unassigned</option>{members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}</select></div>
          <div><label className="label" htmlFor="tsprint">Sprint</label>
            <select id="tsprint" className="input" value={form.sprintId} onChange={(e) => setForm({ ...form, sprintId: e.target.value })}>
              <option value="">Backlog</option>{sprints.filter((s) => s.status !== 'COMPLETED').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div><label className="label" htmlFor="tpts">Points</label><input id="tpts" type="number" min={0} className="input" value={form.points} onChange={(e) => setForm({ ...form, points: e.target.value })} /></div>
          <div className="flex items-end"><button className="btn">Add task</button></div>
        </form>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STATUSES.map((col) => {
          const colTasks = visible.filter((t) => t.status === col.value);
          return (
            <div key={col.value} className="rounded-xl bg-slate-100 p-3"
              onDragOver={(e) => canEdit && e.preventDefault()}
              onDrop={(e) => canEdit && move(e.dataTransfer.getData('text/plain'), col.value)}>
              <h3 className="mb-3 flex items-center justify-between text-sm font-semibold text-slate-700">{col.label}<span className="rounded-full bg-white px-2 text-xs">{colTasks.length}</span></h3>
              <div className="space-y-2">
                {colTasks.map((t) => (
                  <div key={t.id} draggable={canEdit} onDragStart={(e) => e.dataTransfer.setData('text/plain', t.id)} onClick={() => onOpen(t.id)}
                    className="cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-sm hover:border-brand-500">
                    <div className="mb-2 flex items-center gap-2"><input aria-label={'Select ' + t.title} type="checkbox" checked={selectedIds.includes(t.id)} onClick={(e) => e.stopPropagation()} onChange={() => toggleSelected(t.id)} /><p className="text-sm font-medium">{t.title}</p></div>
                    {t.labels.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{t.labels.map((label) => (
                      <span key={label} className="rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-medium text-brand-700">{label}</span>
                    ))}</div>}
                    <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                      <span>{projectKey}-{t.number}{t.points != null && ` · ${t.points} pts`}</span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                    {t.assignee && <p className="mt-2 text-xs text-slate-600">👤 {t.assignee.name}</p>}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
