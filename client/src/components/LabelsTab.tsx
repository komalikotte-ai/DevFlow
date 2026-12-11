import {useEffect,useState,type FormEvent} from 'react';
import {Tags,Trash2} from 'lucide-react';
import {api,errorMessage} from '../api/client';
import {Empty,ErrorBox} from './ui';
type Label={id:string;name:string;color:string;description:string;usageCount:number};
export default function LabelsTab({projectId,canManage}:{projectId:string;canManage:boolean}){
 const [items,setItems]=useState<Label[]>([]),[form,setForm]=useState({name:'',color:'#64748b',description:''}),[error,setError]=useState('');
 const load=async()=>{try{setItems((await api.get(`/projects/${projectId}/labels`)).data.labels);}catch(e){setError(errorMessage(e));}};
 useEffect(()=>{void load();},[projectId]);
 const create=async(e:FormEvent)=>{e.preventDefault();try{await api.post(`/projects/${projectId}/labels`,form);setForm({name:'',color:'#64748b',description:''});await load();}catch(e){setError(errorMessage(e));}};
 const update=async(label:Label,changes:Record<string,unknown>)=>{try{await api.patch(`/labels/${label.id}`,changes);await load();}catch(e){setError(errorMessage(e));}};
 const remove=async(label:Label)=>{try{await api.delete(`/labels/${label.id}`);await load();}catch(e){setError(errorMessage(e));}};
 return <div className="space-y-4"><ErrorBox message={error}/>{canManage&&<form onSubmit={create} className="card grid gap-3 sm:grid-cols-[1fr_90px_2fr_auto]"><input className="input" placeholder="Label name" required maxLength={30} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/><input type="color" aria-label="Label color" className="input h-10 p-1" value={form.color} onChange={e=>setForm({...form,color:e.target.value})}/><input className="input" placeholder="Description (optional)" maxLength={300} value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/><button className="btn">Add label</button></form>}
 <section className="card"><h2 className="mb-3 font-semibold flex items-center gap-2"><Tags size={17}/> Shared label catalog</h2>{items.length===0?<Empty>No shared labels yet.</Empty>:<div className="divide-y divide-slate-100">{items.map(label=><div key={label.id} className="flex items-center gap-3 py-3"><span className="h-3 w-3 rounded-full" style={{backgroundColor:label.color}}/><div className="min-w-0 flex-1"><p className="text-sm font-semibold">{label.name}</p><p className="text-xs text-slate-500">{label.description||'No description'} · Used on {label.usageCount} task(s)</p></div>{canManage&&<><input type="color" aria-label={`Color for ${label.name}`} className="h-8 w-10" value={label.color} onChange={e=>update(label,{color:e.target.value})}/><button aria-label={`Delete ${label.name}`} onClick={()=>remove(label)} className="text-slate-400 hover:text-red-600"><Trash2 size={15}/></button></>}</div>)}</div>}</section></div>;
}
