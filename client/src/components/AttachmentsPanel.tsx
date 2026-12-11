import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Paperclip, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, timeAgo } from './ui';

type Attachment = { id: string; name: string; url: string; createdAt: string; uploadedBy: { id: string; name: string } };
export default function AttachmentsPanel({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const [items, setItems] = useState<Attachment[]>([]);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const load = async () => { try { setItems((await api.get(`/tasks/${taskId}/attachments`)).data.attachments); } catch (e) { setError(errorMessage(e)); } };
  useEffect(() => { void load(); }, [taskId]);
  const submit = async (event: FormEvent) => { event.preventDefault(); setError(''); try { await api.post(`/tasks/${taskId}/attachments`, { name, url }); setName(''); setUrl(''); await load(); } catch (e) { setError(errorMessage(e)); } };
  const remove = async (id: string) => { try { await api.delete(`/attachments/${id}`); await load(); } catch (e) { setError(errorMessage(e)); } };
  return <section className="rounded-lg border border-slate-200 p-4 space-y-3"><h3 className="font-semibold flex items-center gap-2"><Paperclip size={16}/> Attachments ({items.length})</h3><ErrorBox message={error}/>
    {canEdit && <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]"><input className="input" required maxLength={180} placeholder="Link name" value={name} onChange={e=>setName(e.target.value)}/><input className="input" type="url" required placeholder="https://…" value={url} onChange={e=>setUrl(e.target.value)}/><button className="btn">Add link</button></form>}
    {items.length===0 ? <Empty>No attachments linked.</Empty> : <ul className="divide-y divide-slate-100">{items.map(item=><li key={item.id} className="flex items-center gap-2 py-2 text-sm"><a href={item.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-2 text-brand-700 hover:underline"><ExternalLink size={14}/><span className="truncate">{item.name}</span></a><span className="text-xs text-slate-500">{item.uploadedBy.name} · {timeAgo(item.createdAt)}</span>{canEdit && <button aria-label="Remove attachment" className="text-slate-400 hover:text-red-600" onClick={()=>remove(item.id)}><Trash2 size={15}/></button>}</li>)}</ul>}
  </section>;
}
