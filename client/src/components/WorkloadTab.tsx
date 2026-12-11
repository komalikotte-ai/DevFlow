import { useEffect, useState } from 'react';
import { Users, AlertTriangle } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, ProgressBar } from './ui';

type Row = { user: { id: string; name: string }; totalTasks: number; openTasks: number; completedTasks: number; openPoints: number; overdueTasks: number };
type Workload = { members: Row[]; unassigned: { totalTasks: number; openTasks: number }; totals: { tasks: number; openTasks: number; overdueTasks: number } };
export default function WorkloadTab({ projectId }: { projectId: string }) {
  const [data, setData] = useState<Workload | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/projects/${projectId}/workload`).then(r=>setData(r.data)).catch(e=>setError(errorMessage(e))); }, [projectId]);
  if (error) return <ErrorBox message={error}/>;
  if (!data) return <p className="text-sm text-slate-500">Loading workload…</p>;
  const max = Math.max(1, ...data.members.map(m=>m.openPoints));
  return <div className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-3"><div className="card"><p className="text-2xl font-bold">{data.totals.openTasks}</p><p className="text-xs text-slate-500">Open tasks</p></div><div className="card"><p className="text-2xl font-bold">{data.totals.overdueTasks}</p><p className="text-xs text-slate-500">Overdue tasks</p></div><div className="card"><p className="text-2xl font-bold">{data.unassigned.openTasks}</p><p className="text-xs text-slate-500">Unassigned open tasks</p></div></div>
    <section className="card space-y-4"><h2 className="font-semibold flex items-center gap-2"><Users size={17}/> Open workload by member</h2>
      {data.members.length===0 ? <Empty>No project members found.</Empty> : data.members.map(row=><div key={row.user.id}>
        <div className="mb-1 flex flex-wrap justify-between gap-2 text-sm"><span className="font-medium">{row.user.name}</span><span className="text-slate-500">{row.openTasks} open · {row.openPoints} points · {row.completedTasks} done</span></div>
        <ProgressBar value={row.openPoints} max={max}/>
        {row.overdueTasks>0 && <p className="mt-1 flex items-center gap-1 text-xs text-red-600"><AlertTriangle size={12}/>{row.overdueTasks} overdue</p>}
      </div>)}
      <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">Unassigned: {data.unassigned.openTasks} open tasks. Workload is based on current open story points, not a contractual capacity limit.</p>
    </section>
  </div>;
}
