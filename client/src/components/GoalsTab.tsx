import { useEffect, useState, type FormEvent } from 'react';
import { Target, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, ProgressBar } from './ui';

type Goal = { id: string; title: string; description: string; targetValue: number | null; currentValue: number | null; unit: string; status: string; dueDate: string | null };
const statuses = ['NOT_STARTED', 'ON_TRACK', 'AT_RISK', 'COMPLETED'];
export default function GoalsTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [form, setForm] = useState({ title: '', description: '', targetValue: '', currentValue: '', unit: '', dueDate: '' });
  const [error, setError] = useState('');
  const load = async () => { try { setGoals((await api.get(`/projects/${projectId}/goals`)).data.goals); } catch (e) { setError(errorMessage(e)); } };
  useEffect(() => { void load(); }, [projectId]);
  const create = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try { await api.post(`/projects/${projectId}/goals`, { ...form, targetValue: form.targetValue ? Number(form.targetValue) : null, currentValue: form.currentValue ? Number(form.currentValue) : null, dueDate: form.dueDate || null }); setForm({ title: '', description: '', targetValue: '', currentValue: '', unit: '', dueDate: '' }); await load(); }
    catch (e) { setError(errorMessage(e)); }
  };
  const update = async (goal: Goal, changes: Record<string, unknown>) => { try { await api.patch(`/goals/${goal.id}`, changes); await load(); } catch (e) { setError(errorMessage(e)); } };
  const remove = async (id: string) => { try { await api.delete(`/goals/${id}`); await load(); } catch (e) { setError(errorMessage(e)); } };
  return <div className="space-y-4"><ErrorBox message={error}/>
    {canManage && <form onSubmit={create} className="card grid gap-3 md:grid-cols-3">
      <input className="input" required minLength={2} maxLength={160} placeholder="Objective" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
      <input className="input" placeholder="Description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
      <input className="input" placeholder="Unit (%, users, points)" value={form.unit} onChange={e=>setForm({...form,unit:e.target.value})}/>
      <input className="input" type="number" placeholder="Target value" value={form.targetValue} onChange={e=>setForm({...form,targetValue:e.target.value})}/>
      <input className="input" type="number" placeholder="Current value" value={form.currentValue} onChange={e=>setForm({...form,currentValue:e.target.value})}/>
      <input className="input" type="date" aria-label="Goal due date" value={form.dueDate} onChange={e=>setForm({...form,dueDate:e.target.value})}/>
      <button className="btn md:col-span-3">Create objective</button>
    </form>}
    {goals.length===0 ? <Empty>No project objectives defined.</Empty> : goals.map(goal => {
      const progress = goal.targetValue && goal.currentValue != null ? Math.min(100, Math.max(0, goal.currentValue / goal.targetValue * 100)) : null;
      return <article key={goal.id} className="card space-y-3">
        <div className="flex items-start gap-3"><Target className="mt-1 text-brand-600"/><div className="min-w-0 flex-1"><h3 className="font-semibold">{goal.title}</h3><p className="text-sm text-slate-500">{goal.description}</p></div>
          {canManage && <button aria-label="Delete objective" className="text-slate-400 hover:text-red-600" onClick={()=>remove(goal.id)}><Trash2 size={16}/></button>}</div>
        <div className="flex flex-wrap items-center gap-3 text-sm"><span>{goal.currentValue ?? '—'} / {goal.targetValue ?? '—'} {goal.unit}</span>{goal.dueDate && <span className="text-slate-500">Due {new Date(goal.dueDate).toLocaleDateString()}</span>}
          {canManage && <select aria-label={`Status for ${goal.title}`} className="input ml-auto max-w-44" value={goal.status} onChange={e=>update(goal,{status:e.target.value})}>{statuses.map(s=><option key={s}>{s}</option>)}</select>}</div>
        {progress != null && <><ProgressBar value={progress} max={100}/><p className="text-xs text-slate-500">{Math.round(progress)}% of target</p></>}
      </article>;
    })}
  </div>;
}
