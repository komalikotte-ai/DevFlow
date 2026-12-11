import { useEffect, useState, type FormEvent } from 'react';
import { CheckSquare, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox } from './ui';

type Item = { id: string; title: string; completed: boolean; position: number };
export default function TaskChecklistPanel({ taskId, canEdit }: { taskId: string; canEdit: boolean }) {
  const [items,setItems]=useState<Item[]>([]);
  const [title,setTitle]=useState('');
  const [error,setError]=useState('');
  const load=async()=>{try{setItems((await api.get(`/tasks/${taskId}/checklist`)).data.items);}catch(e){setError(errorMessage(e));}};
  useEffect(()=>{void load();},[taskId]);
  const create=async(e:FormEvent)=>{e.preventDefault();try{await api.post(`/tasks/${taskId}/checklist`,{title});setTitle('');await load();}catch(e){setError(errorMessage(e));}};
  const toggle=async(item:Item)=>{try{await api.patch(`/checklist-items/${item.id}`,{completed:!item.completed});await load();}catch(e){setError(errorMessage(e));}};
  const remove=async(id:string)=>{try{await api.delete(`/checklist-items/${id}`);await load();}catch(e){setError(errorMessage(e));}};
  const done=items.filter(i=>i.completed).length;
  return <section className="rounded-lg border border-slate-200 p-4 space-y-3"><div className="flex items-center justify-between"><h3 className="font-semibold flex items-center gap-2"><CheckSquare size={17}/> Checklist</h3><span className="text-xs text-slate-500">{done}/{items.length} complete</span></div><div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500" style={{width:items.length?done/items.length*100+'%':'0%'}}/></div><ErrorBox message={error}/>{items.map(item=><div key={item.id} className="flex items-center gap-2 text-sm"><input aria-label={`Complete ${item.title}`} type="checkbox" checked={item.completed} disabled={!canEdit} onChange={()=>toggle(item)}/><span className={item.completed?'flex-1 line-through text-slate-400':'flex-1'}>{item.title}</span>{canEdit&&<button aria-label={`Delete ${item.title}`} className="text-slate-400 hover:text-red-600" onClick={()=>remove(item.id)}><Trash2 size={14}/></button>}</div>)}{canEdit&&<form onSubmit={create} className="flex gap-2"><input className="input min-w-0" placeholder="Add checklist item…" value={title} onChange={e=>setTitle(e.target.value)} required maxLength={240}/><button className="btn" disabled={!title.trim()}><Plus size={15}/> Add</button></form>}</section>;
}
