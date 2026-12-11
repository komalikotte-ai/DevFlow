import { useEffect, useState, type FormEvent } from 'react';
import { Clock3, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox } from './ui';

type Entry = { id: string; durationMinutes: number; description: string; startedAt: string; user: { id: string; name: string } };
export default function TimeEntriesPanel({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [total, setTotal] = useState(0);
  const [minutes, setMinutes] = useState('30');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const load = async () => { try { const r = await api.get(`/tasks/${taskId}/time-entries`); setEntries(r.data.entries); setTotal(r.data.totalMinutes); } catch (e) { setError(errorMessage(e)); } };
  useEffect(() => { void load(); }, [taskId]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError('');
    try { await api.post(`/tasks/${taskId}/time-entries`, { durationMinutes: Number(minutes), description }); setDescription(''); await load(); }
    catch (e) { setError(errorMessage(e)); }
  };
  const remove = async (id: string) => { try { await api.delete(`/time-entries/${id}`); await load(); } catch (e) { setError(errorMessage(e)); } };
  const format = (value: number) => value >= 60 ? `${Math.floor(value / 60)}h ${value % 60}m` : `${value}m`;
  return <section className="rounded-lg border border-slate-200 p-4 space-y-3">
    <div className="flex items-center justify-between"><h3 className="font-semibold flex items-center gap-2"><Clock3 size={16}/> Time tracking</h3><strong className="text-sm">{format(total)} logged</strong></div>
    <ErrorBox message={error}/>
    {canEdit && <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[100px_1fr_auto]">
      <input aria-label="Minutes spent" type="number" min="1" max="1440" required className="input" value={minutes} onChange={e=>setMinutes(e.target.value)}/>
      <input aria-label="Work description" className="input" maxLength={500} placeholder="What did you work on?" value={description} onChange={e=>setDescription(e.target.value)}/>
      <button className="btn">Log time</button>
    </form>}
    {entries.length===0 ? <p className="text-sm text-slate-500">No time logged yet.</p> : <ul className="divide-y divide-slate-100">{entries.map(entry=><li key={entry.id} className="flex items-center gap-2 py-2 text-sm">
      <span className="w-14 font-medium">{format(entry.durationMinutes)}</span><span className="min-w-0 flex-1">{entry.description || 'Work session'} <span className="text-xs text-slate-500">· {entry.user.name} · {new Date(entry.startedAt).toLocaleDateString()}</span></span>
      {canEdit && <button aria-label="Delete time entry" className="text-slate-400 hover:text-red-600" onClick={()=>remove(entry.id)}><Trash2 size={15}/></button>}
    </li>)}</ul>}
  </section>;
}
