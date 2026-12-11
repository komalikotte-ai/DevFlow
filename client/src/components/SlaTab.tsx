import { useEffect, useState, type FormEvent } from 'react';
import { TimerReset, AlertTriangle } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';

type Policy = { criticalHours: number; highHours: number; mediumHours: number; lowHours: number };
type Item = { id: string; number: number; title: string; priority: string; status: string; elapsedHours: number; targetHours: number; breached: boolean; assignee: { name: string } | null };
const defaults: Policy = { criticalHours: 4, highHours: 24, mediumHours: 72, lowHours: 120 };
export default function SlaTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [policy,setPolicy]=useState<Policy>(defaults);
  const [tasks,setTasks]=useState<Item[]>([]);
  const [error,setError]=useState('');
  const load=async()=>{try{const [p,o]=await Promise.all([api.get(`/projects/${projectId}/sla`),api.get(`/projects/${projectId}/sla/overview`)]);setPolicy(p.data.policy);setTasks(o.data.tasks);}catch(e){setError(errorMessage(e));}};
  useEffect(()=>{void load();},[projectId]);
  const save=async(e:FormEvent)=>{e.preventDefault();try{await api.put(`/projects/${projectId}/sla`,policy);await load();}catch(e){setError(errorMessage(e));}};
  return <div className="space-y-4"><ErrorBox message={error}/><form onSubmit={save} className="card space-y-3"><h2 className="font-semibold flex items-center gap-2"><TimerReset size={17}/> Response targets (hours)</h2><div className="grid gap-3 sm:grid-cols-4">{(Object.keys(defaults) as (keyof Policy)[]).map(key=><label key={key} className="text-sm"><span className="label">{key.replace('Hours','')}</span><input className="input" type="number" min="1" max="720" disabled={!canManage} value={policy[key]} onChange={e=>setPolicy({...policy,[key]:Number(e.target.value)})}/></label>)}</div>{canManage&&<button className="btn">Save SLA policy</button>}</form>
    <section className="card space-y-3"><h2 className="font-semibold">Open task response status</h2>{tasks.length===0?<Empty>No open tasks to evaluate.</Empty>:tasks.map(task=><div key={task.id} className="flex items-center gap-3 border-b border-slate-100 py-2 last:border-0"><div className="min-w-0 flex-1"><p className="text-sm font-medium">DF-{task.number} · {task.title}</p><p className="text-xs text-slate-500">{task.priority} · {task.assignee?.name ?? 'Unassigned'} · {task.elapsedHours}h elapsed / {task.targetHours}h target</p></div>{task.breached?<span className="flex items-center gap-1 text-xs font-semibold text-red-600"><AlertTriangle size={14}/> Breached</span>:<span className="text-xs text-emerald-700">Within target</span>}</div>)}</section>
  </div>;
}
