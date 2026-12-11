import { useEffect, useState, type FormEvent } from 'react';
import { PackageCheck, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';

type Release = { id: string; name: string; version: string; description: string; status: string; targetDate: string | null; releasedAt: string | null };
const states = ['PLANNED', 'IN_PROGRESS', 'RELEASED', 'CANCELLED'];
export default function ReleasesTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [items, setItems] = useState<Release[]>([]);
  const [form, setForm] = useState({ name: '', version: '', description: '', targetDate: '' });
  const [error, setError] = useState('');
  const load = async () => { try { setItems((await api.get(`/projects/${projectId}/releases`)).data.releases); } catch (e) { setError(errorMessage(e)); } };
  useEffect(() => { void load(); }, [projectId]);
  const create = async (event: FormEvent) => { event.preventDefault(); try { await api.post(`/projects/${projectId}/releases`, { ...form, targetDate: form.targetDate || null }); setForm({ name: '', version: '', description: '', targetDate: '' }); await load(); } catch (e) { setError(errorMessage(e)); } };
  const update = async (item: Release, status: string) => { try { await api.patch(`/releases/${item.id}`, { status }); await load(); } catch (e) { setError(errorMessage(e)); } };
  const remove = async (id: string) => { try { await api.delete(`/releases/${id}`); await load(); } catch (e) { setError(errorMessage(e)); } };
  return <div className="space-y-4"><ErrorBox message={error}/>
    {canManage && <form onSubmit={create} className="card grid gap-3 md:grid-cols-4">
      <input className="input" required placeholder="Release name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
      <input className="input" required placeholder="Version (e.g. 1.2.0)" value={form.version} onChange={e=>setForm({...form,version:e.target.value})}/>
      <input className="input" placeholder="Release notes summary" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
      <input className="input" type="date" aria-label="Target release date" value={form.targetDate} onChange={e=>setForm({...form,targetDate:e.target.value})}/>
      <button className="btn md:col-span-4">Plan release</button>
    </form>}
    {items.length===0 ? <Empty>No releases planned.</Empty> : items.map(item=><article key={item.id} className="card flex flex-wrap items-center gap-3">
      <PackageCheck className="text-brand-600"/><div className="min-w-0 flex-1"><h3 className="font-semibold">{item.name} <span className="text-sm text-slate-500">v{item.version}</span></h3><p className="text-sm text-slate-500">{item.description || 'No release notes yet.'}</p><p className="text-xs text-slate-500">{item.targetDate ? `Target: ${new Date(item.targetDate).toLocaleDateString()}` : 'No target date'}{item.releasedAt ? ` · Released ${new Date(item.releasedAt).toLocaleDateString()}` : ''}</p></div>
      {canManage && <><select aria-label={`Status for ${item.name}`} className="input max-w-40" value={item.status} onChange={e=>update(item,e.target.value)}>{states.map(s=><option key={s}>{s}</option>)}</select><button aria-label="Delete release" className="text-slate-400 hover:text-red-600" onClick={()=>remove(item.id)}><Trash2 size={16}/></button></>}
      {!canManage && <span className="rounded-full bg-slate-100 px-2 py-1 text-xs">{item.status}</span>}
    </article>)}
  </div>;
}
