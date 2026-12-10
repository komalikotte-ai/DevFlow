import { useEffect, useState, type FormEvent } from 'react';
import { Trash2, X } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox, timeAgo } from './ui';
import { PRIORITIES, STATUSES, type Member, type Sprint, type Task } from '../types';

interface Props { taskId: string; members: Member[]; sprints: Sprint[]; canEdit: boolean; canDelete: boolean; onClose: () => void; onChange: () => void }

export default function TaskModal({ taskId, members, sprints, canEdit, canDelete, onClose, onChange }: Props) {
  const [task, setTask] = useState<Task | null>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');

  const load = () => api.get(`/tasks/${taskId}`).then((r) => setTask(r.data.task)).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, [taskId]);

  const patch = async (data: Record<string, unknown>) => {
    try { await api.patch(`/tasks/${taskId}`, data); await load(); onChange(); } catch (e) { setError(errorMessage(e)); }
  };
  const addComment = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post(`/tasks/${taskId}/comments`, { body: comment }); setComment(''); await load(); onChange(); } catch (err) { setError(errorMessage(err)); }
  };
  const remove = async () => {
    if (!confirm('Delete this task?')) return;
    try { await api.delete(`/tasks/${taskId}`); onChange(); onClose(); } catch (e) { setError(errorMessage(e)); }
  };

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
            <p className="text-xs text-slate-500">Reported by {task.reporter.name} · {timeAgo(task.createdAt)}. Mention <code>{task.project?.key}-{task.number}</code> in a commit or PR to link it.</p>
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
