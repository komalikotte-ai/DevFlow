import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Save, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, timeAgo } from './ui';

type Document = { id: string; title: string; content: string; updatedAt: string; author: { id: string; name: string } };
export default function DocumentsTab({ projectId, canEdit, canManage }: { projectId: string; canEdit: boolean; canManage: boolean }) {
  const [items, setItems] = useState<Document[]>([]);
  const [selected, setSelected] = useState<Document | null>(null);
  const [form, setForm] = useState({ title: '', content: '' });
  const [error, setError] = useState('');
  const load = async () => { try { const list=(await api.get(`/projects/${projectId}/documents`)).data.documents as Document[]; setItems(list); if(selected) setSelected(list.find(d=>d.id===selected.id) ?? null); } catch (e) { setError(errorMessage(e)); } };
  useEffect(() => { void load(); }, [projectId]);
  const create = async (event: FormEvent) => { event.preventDefault(); try { const r=await api.post(`/projects/${projectId}/documents`,form); setForm({title:'',content:''}); await load(); setSelected(r.data.document); } catch (e) { setError(errorMessage(e)); } };
  const save = async () => { if(!selected) return; try { await api.patch(`/documents/${selected.id}`,{title:selected.title,content:selected.content}); await load(); } catch (e) { setError(errorMessage(e)); } };
  const remove = async () => { if(!selected) return; try { await api.delete(`/documents/${selected.id}`); setSelected(null); await load(); } catch (e) { setError(errorMessage(e)); } };
  return <div className="grid gap-4 lg:grid-cols-[260px_1fr]"><aside className="card space-y-3"><h2 className="font-semibold flex items-center gap-2"><BookOpen size={17}/> Project docs</h2>
    {canEdit && <form onSubmit={create} className="space-y-2"><input className="input" required minLength={2} placeholder="New page title" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/><button className="btn w-full">Create page</button></form>}
    {items.length===0 ? <Empty>No knowledge pages yet.</Empty> : items.map(d=><button key={d.id} onClick={()=>setSelected(d)} className={`block w-full rounded-lg p-2 text-left text-sm ${selected?.id===d.id?'bg-brand-50 text-brand-700':'hover:bg-slate-50'}`}>{d.title}<span className="block text-xs text-slate-400">{timeAgo(d.updatedAt)}</span></button>)}
  </aside><section className="card min-h-80 space-y-3"><ErrorBox message={error}/>
    {!selected ? <Empty>Select a page to read or create a new one.</Empty> : <><input className="input text-lg font-semibold" value={selected.title} disabled={!canEdit} onChange={e=>setSelected({...selected,title:e.target.value})}/><p className="text-xs text-slate-500">Last updated {timeAgo(selected.updatedAt)} · {selected.author.name}</p><textarea className="input min-h-80 font-mono text-sm" value={selected.content} disabled={!canEdit} maxLength={30000} onChange={e=>setSelected({...selected,content:e.target.value})}/>{canEdit && <div className="flex gap-2"><button className="btn" onClick={save}><Save size={15}/> Save page</button>{canManage && <button className="btn-ghost text-red-600" onClick={remove}><Trash2 size={15}/> Delete</button>}</div>}</>}
  </section></div>;
}
