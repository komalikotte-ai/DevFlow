import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X, Link2, Unlink, Eye, EyeOff } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox, timeAgo } from './ui';
import TimeEntriesPanel from './TimeEntriesPanel';
import AttachmentsPanel from './AttachmentsPanel';
import TaskChecklistPanel from './TaskChecklistPanel';
import TaskApprovalsPanel from './TaskApprovalsPanel';
import { PRIORITIES, STATUSES, type Member, type Sprint, type Task, type TaskDependency, type TaskSummary } from '../types';

interface Props { taskId: string; members: Member[]; sprints: Sprint[]; canEdit: boolean; canDelete: boolean; onClose: () => void; onChange: () => void }

export default function TaskModal({ taskId, members, sprints, canEdit, canDelete, onClose, onChange }: Props) {
  const [task, setTask] = useState<Task | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [dependencies, setDependencies] = useState<TaskDependency[]>([]);
  const [dependents, setDependents] = useState<TaskDependency[]>([]);
  const [projectTasks, setProjectTasks] = useState<TaskSummary[]>([]);
  const [selectedDependency, setSelectedDependency] = useState('');
  const [watchers, setWatchers] = useState<{ user: { id: string; name: string }; createdAt: string }[]>([]);
  const [isWatching, setIsWatching] = useState(false);
  const [watcherCount, setWatcherCount] = useState(0);
  const [watcherBusy, setWatcherBusy] = useState(false);
  const [statusHistory, setStatusHistory] = useState<{ id: string; status: string; changedAt: string }[]>([]);

  const loadRelations = async (projectId: string) => {
    try {
      const [relationResponse, taskResponse, watcherResponse, historyResponse] = await Promise.all([
        api.get(`/tasks/${taskId}/dependencies`),
        api.get(`/projects/${projectId}/tasks`),
        api.get(`/tasks/${taskId}/watchers`),
        api.get(`/tasks/${taskId}/status-history`),
      ]);
      setDependencies(relationResponse.data.dependencies);
      setDependents(relationResponse.data.dependents);
      setWatchers(watcherResponse.data.watchers);
      setIsWatching(watcherResponse.data.isWatching);
      setWatcherCount(watcherResponse.data.total);
      setStatusHistory(historyResponse.data.history);
      setProjectTasks(taskResponse.data.tasks.map((item: Task) => ({
        id: item.id, number: item.number, title: item.title, status: item.status,
      })));
    } catch (e) { setError(errorMessage(e)); }
  };

  const load = async () => {
    try {
      const response = await api.get(`/tasks/${taskId}`);
      setTask(response.data.task);
      await loadRelations(response.data.task.projectId);
    } catch (e) { setError(errorMessage(e)); }
  };
  useEffect(() => { void load(); }, [taskId]);

  const patch = async (data: Record<string, unknown>) => {
    try { await api.patch(`/tasks/${taskId}`, data); await load(); onChange(); } catch (e) { setError(errorMessage(e)); }
  };
  const toggleWatching = async () => {
    setWatcherBusy(true);
    setError('');
    try {
      if (isWatching) await api.delete(`/tasks/${taskId}/watchers/me`);
      else await api.post(`/tasks/${taskId}/watchers/me`);
      await load();
    } catch (e) { setError(errorMessage(e)); }
    finally { setWatcherBusy(false); }
  };

  const addDependency = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDependency) return;
    try {
      await api.post(`/tasks/${taskId}/dependencies`, { dependsOnTaskId: selectedDependency });
      setSelectedDependency('');
      await load();
      onChange();
    } catch (e) { setError(errorMessage(e)); }
  };
  const removeDependency = async (dependencyId: string) => {
    try {
      await api.delete(`/tasks/${taskId}/dependencies/${dependencyId}`);
      await load();
      onChange();
    } catch (e) { setError(errorMessage(e)); }
  };
  const addComment = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post(`/tasks/${taskId}/comments`, { body: comment }); setComment(''); await load(); onChange(); } catch (err) { setError(errorMessage(err)); }
  };
  const remove = async () => {
    if (!confirm('Delete this task?')) return;
    try { await api.delete(`/tasks/${taskId}`); onChange(); onClose(); } catch (e) { setError(errorMessage(e)); }
  };

  const availableTasks = projectTasks.filter((item) => item.id !== taskId && !dependencies.some((dependency) => dependency.task.id === item.id));
  const statusLabel = (status: string) => status.replace('_', ' ').toLowerCase();

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div role="dialog" aria-label="Task details" className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm font-medium text-slate-500">{task ? `${task.project?.key}-${task.number}` : '…'}</span>
          <div className="flex gap-2">
            {canDelete && <button aria-label="Delete task" className="text-slate-400 hover:text-red-600" onClick={remove}><Trash2 size={18} /></button>}
            <button aria-label="Close" className="text-slate-400 hover:text-slate-700" onClick={onClose}><X size={20} /></button>
          </div>
        </div>
        <ErrorBox message={error} />
        {task && (
          <div className="space-y-5">
            <input className="w-full border-b border-transparent text-xl font-semibold outline-none focus:border-brand-500" defaultValue={task.title} disabled={!canEdit}
              onBlur={(e) => e.target.value.trim() && e.target.value !== task.title && patch({ title: e.target.value.trim() })} />
            <textarea className="input min-h-24" placeholder="Add a description…" defaultValue={task.description} disabled={!canEdit}
              onBlur={(e) => e.target.value !== task.description && patch({ description: e.target.value })} />
            <div>
              <label className="label" htmlFor="task-labels">Labels</label>
              <input id="task-labels" className="input" aria-describedby="task-label-help"
                key={task.id + task.labels.join('|')} defaultValue={task.labels.join(', ')} disabled={!canEdit}
                placeholder="bug, frontend, urgent"
                onBlur={(e) => {
                  const next = [...new Set(e.target.value.split(',').map((label) => label.trim().toLowerCase()).filter(Boolean))];
                  if (next.join('|') !== task.labels.join('|')) patch({ labels: next });
                }} />
              <p id="task-label-help" className="mt-1 text-xs text-slate-500">Comma-separated · up to 10 labels · 30 characters each.</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">Status</label>
                <select className="input" disabled={!canEdit} value={task.status} onChange={(e) => patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></div>
              <div><label className="label">Priority</label>
                <select className="input" disabled={!canEdit} value={task.priority} onChange={(e) => patch({ priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
              <div><label className="label">Assignee</label>
                <select className="input" disabled={!canEdit} value={task.assignee?.id ?? ''} onChange={(e) => patch({ assigneeId: e.target.value || null })}>
                  <option value="">Unassigned</option>{members.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}</select></div>
              <div><label className="label">Sprint</label>
                <select className="input" disabled={!canEdit} value={task.sprintId ?? ''} onChange={(e) => patch({ sprintId: e.target.value || null })}>
                  <option value="">Backlog</option>{sprints.filter((s) => s.status !== 'COMPLETED' || s.id === task.sprintId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
              <div><label className="label">Due date</label>
                <input type="date" className="input" disabled={!canEdit} value={task.dueDate?.slice(0, 10) ?? ''} onChange={(e) => patch({ dueDate: e.target.value || null })} /></div>
              <div><label className="label">Story points</label>
                <input type="number" min={0} className="input" disabled={!canEdit} defaultValue={task.points ?? ''} onBlur={(e) => patch({ points: e.target.value === '' ? null : Number(e.target.value) })} /></div>
            </div>

            <section className="rounded-lg border border-slate-200 p-4">
              <div className="mb-3 flex items-center gap-2"><Link2 size={17} /><h3 className="font-semibold">Dependencies</h3></div>
              <p className="mb-3 text-xs text-slate-500">Track work that must finish before this task can proceed. Cyclic dependencies are rejected.</p>
              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Blocked by ({dependencies.length})</h4>
                {dependencies.length === 0 && <p className="text-sm text-slate-500">No blockers linked.</p>}
                {dependencies.map((dependency) => (
                  <div key={dependency.id} className="flex items-center justify-between rounded bg-slate-50 px-3 py-2 text-sm">
                    <span><strong className="mr-2">{task.project?.key}-{dependency.task.number}</strong>{dependency.task.title}<span className="ml-2 text-xs text-slate-500">· {statusLabel(dependency.task.status)}</span></span>
                    {canEdit && <button aria-label="Remove dependency" title="Remove dependency" className="ml-2 text-slate-400 hover:text-red-600" onClick={() => removeDependency(dependency.id)}><Unlink size={15} /></button>}
                  </div>
                ))}
              </div>
              {canEdit && (
                <form onSubmit={addDependency} className="mt-3 flex gap-2">
                  <select aria-label="Select blocking task" className="input min-w-0 flex-1" value={selectedDependency} onChange={(e) => setSelectedDependency(e.target.value)}>
                    <option value="">Choose a task that blocks this one…</option>
                    {availableTasks.map((item) => <option key={item.id} value={item.id}>{task.project?.key}-{item.number} · {item.title}</option>)}
                  </select>
                  <button className="btn" disabled={!selectedDependency}>Add blocker</button>
                </form>
              )}
              <div className="mt-4 border-t border-slate-100 pt-3">
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Blocking ({dependents.length})</h4>
                {dependents.length === 0 && <p className="text-sm text-slate-500">No tasks are waiting on this task.</p>}
                {dependents.map((dependent) => (
                  <p key={dependent.id} className="mb-1 text-sm"><strong className="mr-2">{task.project?.key}-{dependent.task.number}</strong>{dependent.task.title}</p>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold">Watchers ({watcherCount})</h3>
                  <p className="mt-1 text-xs text-slate-500">Follow task changes and new comments without being assigned.</p>
                </div>
                <button type="button" className="btn inline-flex items-center gap-2" disabled={watcherBusy} onClick={toggleWatching}>
                  {isWatching ? <EyeOff size={15} /> : <Eye size={15} />}
                  {watcherBusy ? 'Saving…' : isWatching ? 'Stop watching' : 'Watch task'}
                </button>
              </div>
              {watchers.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {watchers.map((watcher) => (
                    <li key={watcher.user.id} className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700">{watcher.user.name}</li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-lg border border-slate-200 p-4">
              <h3 className="mb-3 font-semibold">Status history</h3>
              {statusHistory.length === 0 ? <p className="text-sm text-slate-500">No status changes recorded yet.</p> : (
                <ol className="space-y-3">
                  {statusHistory.map((entry, index) => (
                    <li key={entry.id} className="flex items-start gap-3 text-sm">
                      <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${index === 0 ? 'bg-brand-600' : 'bg-slate-300'}`} />
                      <div className="min-w-0 flex-1">
                        <p className="font-medium">{statusLabel(entry.status)}</p>
                        <p className="text-xs text-slate-500">{new Date(entry.changedAt).toLocaleString()}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <p className="text-xs text-slate-500">Reported by {task.reporter.name} · {timeAgo(task.createdAt)}. Mention <code>{task.project?.key}-{task.number}</code> in a commit or PR to link it.</p>
            <TimeEntriesPanel taskId={task.id} canEdit={canEdit} />
            <AttachmentsPanel taskId={task.id} canEdit={canEdit} />
            <TaskChecklistPanel taskId={task.id} canEdit={canEdit} />
            <TaskApprovalsPanel taskId={task.id} members={members} canEdit={canEdit} />
            <section>
              <h3 className="mb-2 font-semibold">Comments ({task.comments?.length ?? 0})</h3>
              <ul className="space-y-3">
                {task.comments?.map((c) => (
                  <li key={c.id} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="mb-1 text-xs font-medium text-slate-600">{c.author.name} · {timeAgo(c.createdAt)}</p><p className="whitespace-pre-wrap">{c.body}</p></li>
                ))}
              </ul>
              {canEdit && (
                <form onSubmit={addComment} className="mt-3 flex gap-2">
                  <input className="input" placeholder="Write a comment…" value={comment} onChange={(e) => setComment(e.target.value)} required />
                  <button className="btn">Send</button>
                </form>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
