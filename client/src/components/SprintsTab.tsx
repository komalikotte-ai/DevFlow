import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, ProgressBar } from './ui';
import type { Sprint } from '../types';

export default function SprintsTab({ projectId, sprints, canManage, onChange }: { projectId: string; sprints: Sprint[]; canManage: boolean; onChange: () => void }) {
  const [form, setForm] = useState({ name: '', goal: '', startDate: '', endDate: '', capacityPoints: '' });
  const [error, setError] = useState('');
  const [scopeHistory, setScopeHistory] = useState<{ sprintId: string; changes: { id: string; taskNumber: number; taskTitle: string; changeType: string; createdAt: string; actor: { name: string } | null }[] } | null>(null);
  const [burndown, setBurndown] = useState<{ sprintId: string; days: { date: string; remainingPoints: number; completedPoints: number }[]; totalScope: number } | null>(null);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try { await api.post(`/projects/${projectId}/sprints`, { ...form, capacityPoints: form.capacityPoints ? Number(form.capacityPoints) : null }); setForm({ name: '', goal: '', startDate: '', endDate: '', capacityPoints: '' }); onChange(); } catch (err) { setError(errorMessage(err)); }
  };
  const showBurndown = async (id: string) => {
    setError('');
    try { const response = await api.get(`/sprints/${id}/burndown`); setBurndown({ sprintId: id, days: response.data.days, totalScope: response.data.totalScope }); }
    catch (err) { setError(errorMessage(err)); }
  };
  const showScopeHistory = async (id: string) => { setError(''); try { const response = await api.get(`/sprints/${id}/scope-history`); setScopeHistory({ sprintId: id, changes: response.data.changes }); } catch (err) { setError(errorMessage(err)); } };
  const setStatus = async (id: string, status: string) => {
    setError('');
    try { await api.patch(`/sprints/${id}`, { status }); onChange(); } catch (err) { setError(errorMessage(err)); }
  };

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />
      {canManage && (
        <form onSubmit={create} className="card grid gap-3 sm:grid-cols-5">
          <div><label className="label" htmlFor="sname">Name</label><input id="sname" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="sgoal">Goal</label><input id="sgoal" className="input" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} /></div>
          <div><label className="label" htmlFor="sstart">Start</label><input id="sstart" type="date" className="input" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></div>
          <div><label className="label" htmlFor="send">End</label><input id="send" type="date" className="input" required value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></div>
          <div><label className="label" htmlFor="scapacity">Capacity (points)</label><input id="scapacity" type="number" min="1" max="10000" className="input" value={form.capacityPoints} onChange={(e) => setForm({ ...form, capacityPoints: e.target.value })} placeholder="Optional" /></div>
          <div className="sm:col-span-5"><button className="btn">Create sprint</button></div>
        </form>
      )}
      {sprints.length === 0 ? <Empty>No sprints yet.</Empty> : sprints.map((s) => (
        <div key={s.id} className="card">
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <h3 className="font-semibold">{s.name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : s.status === 'COMPLETED' ? 'bg-slate-200 text-slate-600' : 'bg-amber-100 text-amber-700'}`}>{s.status}</span>
            <span className="text-xs text-slate-500">{new Date(s.startDate).toLocaleDateString()} – {new Date(s.endDate).toLocaleDateString()}</span>
            <button className="btn-ghost" onClick={() => showBurndown(s.id)}>Burndown</button>
            <button className="btn-ghost" onClick={() => showScopeHistory(s.id)}>Scope history</button>
            {canManage && s.status === 'PLANNED' && <button className="btn-ghost ml-auto" onClick={() => setStatus(s.id, 'ACTIVE')}>Start sprint</button>}
            {canManage && s.status === 'ACTIVE' && <button className="btn-ghost ml-auto" onClick={() => setStatus(s.id, 'COMPLETED')}>Complete sprint</button>}
          </div>
          {s.goal && <p className="mb-3 text-sm text-slate-600">{s.goal}</p>}
          <ProgressBar value={s.doneTasks} max={s.totalTasks} />
          <p className="mt-2 text-xs text-slate-500">{s.doneTasks}/{s.totalTasks} tasks · {s.donePoints}/{s.totalPoints} points{s.capacityPoints ? ` · ${s.totalPoints}/${s.capacityPoints} capacity` : ""}</p>
          {s.capacityPoints && <div className="mt-2"><div className="mb-1 flex justify-between text-xs text-slate-500"><span>Capacity used</span><span>{s.capacityUsed}%</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${Number(s.capacityUsed) > 100 ? "bg-red-500" : "bg-brand-500"}`} style={{ width: Math.min(100, s.capacityUsed ?? 0) + "%" }} /></div>{Number(s.capacityUsed) > 100 && <p className="mt-1 text-xs text-red-600">Sprint is over capacity.</p>}</div>}
          {scopeHistory?.sprintId === s.id && <div className="mt-4 rounded-lg bg-slate-50 p-3"><h4 className="mb-2 text-sm font-semibold">Sprint scope changes</h4>{scopeHistory.changes.length === 0 ? <p className="text-xs text-slate-500">No scope changes recorded.</p> : <ul className="space-y-2">{scopeHistory.changes.map(change => <li key={change.id} className="text-xs"><strong className={change.changeType === 'ADDED' ? 'text-emerald-700' : 'text-amber-700'}>{change.changeType}</strong> · {change.taskTitle} · {change.actor?.name ?? 'Former member'} · {new Date(change.createdAt).toLocaleString()}</li>)}</ul>}</div>}
          {burndown?.sprintId === s.id && <div className="mt-4 rounded-lg bg-slate-50 p-3"><div className="mb-2 flex justify-between text-xs text-slate-500"><span>Daily remaining points</span><span>Scope: {burndown.totalScope}</span></div><div className="flex h-24 items-end gap-1 overflow-x-auto">{burndown.days.map((day) => <div key={day.date} title={day.date + ': ' + day.remainingPoints + ' remaining'} className="min-w-3 flex-1 rounded-t bg-brand-500" style={{ height: Math.max(3, burndown.totalScope ? day.remainingPoints / burndown.totalScope * 100 : 3) + '%' }} />)}</div><p className="mt-2 text-xs text-slate-500">Bars show remaining work by day. Hover a bar to see its date and points.</p></div>}
        </div>
      ))}
    </div>
  );
}
