import { useEffect, useState, type FormEvent } from 'react';
import { ShieldAlert, Trash2 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';

type Risk = { id: string; title: string; description: string; mitigation: string; likelihood: string; impact: string; status: string; reviewDate: string | null; reporterId: string };
const levels = ['LOW','MEDIUM','HIGH','CRITICAL'], states = ['OPEN','MITIGATING','ACCEPTED','CLOSED'];
export default function RisksTab({ projectId, canManage }: { projectId: string; canManage: boolean }) {
  const [risks,setRisks]=useState<Risk[]>([]);
  const [form,setForm]=useState({title:'',description:'',mitigation:'',likelihood:'MEDIUM',impact:'MEDIUM',reviewDate:''});
  const [error,setError]=useState('');
  const load=async()=>{try{setRisks((await api.get(`/projects/${projectId}/risks`)).data.risks);}catch(e){setError(errorMessage(e));}};
  useEffect(()=>{void load();},[projectId]);
  const create=async(e:FormEvent)=>{e.preventDefault();try{await api.post(`/projects/${projectId}/risks`,{...form,reviewDate:form.reviewDate||null});setForm({title:'',description:'',mitigation:'',likelihood:'MEDIUM',impact:'MEDIUM',reviewDate:''});await load();}catch(e){setError(errorMessage(e));}};
  const update=async(risk:Risk,changes:Record<string,unknown>)=>{try{await api.patch(`/risks/${risk.id}`,changes);await load();}catch(e){setError(errorMessage(e));}};
  const remove=async(id:string)=>{try{await api.delete(`/risks/${id}`);await load();}catch(e){setError(errorMessage(e));}};
  return <div className="space-y-4"><ErrorBox message={error}/>
    {canManage && <form onSubmit={create} className="card grid gap-3 md:grid-cols-3"><input className="input" required placeholder="Risk title" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/><input className="input" placeholder="Description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/><input className="input" placeholder="Mitigation plan" value={form.mitigation} onChange={e=>setForm({...form,mitigation:e.target.value})}/>
      <select className="input" aria-label="Likelihood" value={form.likelihood} onChange={e=>setForm({...form,likelihood:e.target.value})}>{levels.map(x=><option key={x}>{x}</option>)}</select><select className="input" aria-label="Impact" value={form.impact} onChange={e=>setForm({...form,impact:e.target.value})}>{levels.map(x=><option key={x}>{x}</option>)}</select><input className="input" type="date" aria-label="Review date" value={form.reviewDate} onChange={e=>setForm({...form,reviewDate:e.target.value})}/><button className="btn md:col-span-3">Register risk</button></form>}
    {risks.length===0?<Empty>No project risks registered.</Empty>:risks.map(r=><article key={r.id} className="card space-y-2"><div className="flex items-start gap-2"><ShieldAlert className="mt-1 text-amber-600"/><div className="min-w-0 flex-1"><h3 className="font-semibold">{r.title}</h3><p className="text-sm text-slate-500">{r.description}</p></div>{canManage&&<button aria-label="Delete risk" className="text-slate-400 hover:text-red-600" onClick={()=>remove(r.id)}><Trash2 size={15}/></button>}</div><p className="text-sm"><strong>Mitigation:</strong> {r.mitigation||'Not defined'}</p><div className="flex flex-wrap items-center gap-2 text-xs"><span className="rounded bg-amber-50 px-2 py-1">Likelihood: {r.likelihood}</span><span className="rounded bg-red-50 px-2 py-1">Impact: {r.impact}</span>{r.reviewDate&&<span>Review {new Date(r.reviewDate).toLocaleDateString()}</span>}{canManage&&<select className="input ml-auto max-w-40" aria-label={`Status for ${r.title}`} value={r.status} onChange={e=>update(r,{status:e.target.value})}>{states.map(x=><option key={x}>{x}</option>)}</select>}</div></article>)}
  </div>;
}
