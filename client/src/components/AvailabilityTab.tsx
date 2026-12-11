import {useEffect,useState,type FormEvent} from 'react';
import {CalendarOff,Trash2} from 'lucide-react';
import {api,errorMessage} from '../api/client';
import {Empty,ErrorBox} from './ui';
type Entry={id:string;kind:string;startDate:string;endDate:string;note:string;canDelete:boolean;user:{id:string;name:string}};
export default function AvailabilityTab({projectId,canManage}:{projectId:string;canManage:boolean}){
 const [entries,setEntries]=useState<Entry[]>([]),[form,setForm]=useState({kind:'TIME_OFF',startDate:'',endDate:'',note:''}),[error,setError]=useState('');
 const load=async()=>{try{setEntries((await api.get(`/projects/${projectId}/availability`)).data.entries);}catch(e){setError(errorMessage(e));}};
 useEffect(()=>{void load();},[projectId]);
 const create=async(e:FormEvent)=>{e.preventDefault();try{await api.post(`/projects/${projectId}/availability`,form);setForm({kind:'TIME_OFF',startDate:'',endDate:'',note:''});await load();}catch(e){setError(errorMessage(e));}};
 const remove=async(entry:Entry)=>{try{await api.delete(`/availability/${entry.id}`);await load();}catch(e){setError(errorMessage(e));}};
 const label=(kind:string)=>kind==='TIME_OFF'?'Time off':kind==='LIMITED'?'Limited availability':'Focus time';
 return <div className="space-y-4"><ErrorBox message={error}/><form onSubmit={create} className="card grid gap-3 sm:grid-cols-4"><h2 className="font-semibold sm:col-span-4 flex items-center gap-2"><CalendarOff size={17}/> Add your availability</h2><select className="input" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value})}><option value="TIME_OFF">Time off</option><option value="LIMITED">Limited availability</option><option value="FOCUS">Focus time</option></select><input type="date" required className="input" value={form.startDate} onChange={e=>setForm({...form,startDate:e.target.value})}/><input type="date" required min={form.startDate} className="input" value={form.endDate} onChange={e=>setForm({...form,endDate:e.target.value})}/><input className="input" placeholder="Optional note" maxLength={500} value={form.note} onChange={e=>setForm({...form,note:e.target.value})}/><button className="btn sm:col-span-4">Save availability</button></form>
 {entries.length===0?<Empty>No availability entries have been added.</Empty>:<div className="card divide-y divide-slate-100">{entries.map(entry=><div key={entry.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0"><div className="min-w-0 flex-1"><p className="font-medium text-sm">{entry.user.name} · {label(entry.kind)}</p><p className="text-xs text-slate-500">{new Date(entry.startDate).toLocaleDateString()} – {new Date(entry.endDate).toLocaleDateString()}{entry.note?' · '+entry.note:''}</p></div>{entry.canDelete&&<button aria-label={`Remove ${entry.user.name} availability`} onClick={()=>remove(entry)} className="text-slate-400 hover:text-red-600"><Trash2 size={15}/></button>}</div>)}</div>}</div>;
}
