import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';

type Milestone = { id: string; name: string; description: string; targetDate: string | null; status: 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' };
export default function MilestonesTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [items, setItems] = useState<Milestone[]>([]);
  const [form, setForm] = useState({ name: '', description: '', targetDate: '' });
  const [error, setError] = useState('');
  const load = () => api.get(`/projects/${projectId}/milestones`).then((r) => setItems(r.data.milestones)).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, [projectId]);
  const create = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    try { await api.post(`/projects/${projectId}/milestones`, { ...form, targetDate: form.targetDate || null }); setForm({ name: '', description: '', targetDate: '' }); load(); }
    catch (e) { setError(errorMessage(e)); }
  };
  const update = async (id: string, status: Milestone['status']) => {
    try { await api.patch(`/milestones/${id}`, { status }); load(); }
    catch (e) { setError(errorMessage(e)); }
  };
  const remove = async (id: string) => {
    try { await api.delete(`/milestones/${id}`); load(); }
    catch (e) { setError(errorMessage(e)); }
  };
  return <section className="space-y-4">
    <h2 className="text-lg font-semibold">Project milestones</h2><ErrorBox message={error} />
    {canManage && <form onSubmit={create} className="card grid gap-3 sm:grid-cols-4">
      <input className="input" required minLength={2} placeholder="Milestone name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      <input className="input sm:col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <input className="input" type="date" value={form.targetDate} onChange={(e) => setForm({ ...form, targetDate: e.target.value })} />
      <button className="btn sm:col-span-4">Add milestone</button>
    </form>}
    {items.length === 0 ? <Empty>No milestones defined.</Empty> : <div className="space-y-2">{items.map((item) => <article key={item.id} className="card flex flex-wrap items-center gap-3">
      <div className="min-w-0 flex-1"><h3 className="font-semibold">{item.name}</h3>{item.description && <p className="text-sm text-slate-500">{item.description}</p>}<p className="mt-1 text-xs text-slate-500">{item.targetDate ? `Target ${new Date(item.targetDate).toLocaleDateString()}` : 'No target date'}</p></div>
      <select className="input max-w-40" disabled={!canManage} value={item.status} onChange={(e) => update(item.id, e.target.value as Milestone['status'])}><option value="PLANNED">Planned</option><option value="IN_PROGRESS">In progress</option><option value="COMPLETED">Completed</option></select>
      {canManage && <button className="btn-ghost text-red-600" onClick={() => remove(item.id)}>Delete</button>}
    </article>)}</div>}
  </section>;
}
