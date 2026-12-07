import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, ProgressBar } from './ui';
import type { Sprint } from '../types';

export default function SprintsTab({ projectId, sprints, canManage, onChange }: { projectId: string; sprints: Sprint[]; canManage: boolean; onChange: () => void }) {
  const [form, setForm] = useState({ name: '', goal: '', startDate: '', endDate: '' });
  const [error, setError] = useState('');

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try { await api.post(`/projects/${projectId}/sprints`, form); setForm({ name: '', goal: '', startDate: '', endDate: '' }); onChange(); } catch (err) { setError(errorMessage(err)); }
  };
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
          <div className="sm:col-span-5"><button className="btn">Create sprint</button></div>
        </form>
      )}
      {sprints.length === 0 ? <Empty>No sprints yet.</Empty> : sprints.map((s) => (
        <div key={s.id} className="card">
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <h3 className="font-semibold">{s.name}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700' : s.status === 'COMPLETED' ? 'bg-slate-200 text-slate-600' : 'bg-amber-100 text-amber-700'}`}>{s.status}</span>
            <span className="text-xs text-slate-500">{new Date(s.startDate).toLocaleDateString()} – {new Date(s.endDate).toLocaleDateString()}</span>
            {canManage && s.status === 'PLANNED' && <button className="btn-ghost ml-auto" onClick={() => setStatus(s.id, 'ACTIVE')}>Start sprint</button>}
            {canManage && s.status === 'ACTIVE' && <button className="btn-ghost ml-auto" onClick={() => setStatus(s.id, 'COMPLETED')}>Complete sprint</button>}
          </div>
          {s.goal && <p className="mb-3 text-sm text-slate-600">{s.goal}</p>}
          <ProgressBar value={s.doneTasks} max={s.totalTasks} />
          <p className="mt-2 text-xs text-slate-500">{s.doneTasks}/{s.totalTasks} tasks · {s.donePoints}/{s.totalPoints} points</p>
        </div>
      ))}
    </div>
  );
}
