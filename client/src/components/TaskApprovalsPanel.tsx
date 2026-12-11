import {useEffect,useState,type FormEvent} from 'react';
import {BadgeCheck,Clock3,Send} from 'lucide-react';
import {api,errorMessage} from '../api/client';
import {ErrorBox} from './ui';
type Approval={id:string;status:string;note:string;requestedAt:string;requester:{id:string;name:string};reviewer:{id:string;name:string}};
export default function TaskApprovalsPanel({taskId,members,canEdit}:{taskId:string;members:{user:{id:string;name:string};role:string}[];canEdit:boolean}){
 const [items,setItems]=useState<Approval[]>([]),[reviewerId,setReviewerId]=useState(''),[note,setNote]=useState(''),[error,setError]=useState('');
 const load=async()=>{try{setItems((await api.get(`/tasks/${taskId}/approvals`)).data.approvals);}catch(e){setError(errorMessage(e));}};
 useEffect(()=>{void load();},[taskId]);
 const create=async(e:FormEvent)=>{e.preventDefault();try{await api.post(`/tasks/${taskId}/approvals`,{reviewerId,note});setNote('');await load();}catch(e){setError(errorMessage(e));}};
 const resolve=async(item:Approval,status:'APPROVED'|'REJECTED')=>{try{await api.patch(`/task-approvals/${item.id}`,{status});await load();}catch(e){setError(errorMessage(e));}};
 const reviewers=members.filter(m=>['OWNER','MAINTAINER'].includes(m.role));
 return <section className="rounded-lg border border-slate-200 p-4 space-y-3"><h3 className="font-semibold flex items-center gap-2"><BadgeCheck size={17}/> Approval requests</h3><ErrorBox message={error}/>{items.map(item=><div key={item.id} className="rounded bg-slate-50 p-3 text-sm"><div className="flex justify-between gap-2"><strong>{item.status}</strong><span className="text-xs text-slate-500">{new Date(item.requestedAt).toLocaleString()}</span></div><p className="text-xs text-slate-500">Requested by {item.requester.name} · Reviewer {item.reviewer.name}</p>{item.note&&<p className="mt-1">{item.note}</p>}{item.status==='PENDING'&&<div className="mt-2 flex gap-2"><button className="btn" onClick={()=>resolve(item,'APPROVED')}>Approve</button><button className="btn-ghost text-red-600" onClick={()=>resolve(item,'REJECTED')}>Reject</button></div>}</div>)}{canEdit&&<form onSubmit={create} className="space-y-2"><select className="input" required value={reviewerId} onChange={e=>setReviewerId(e.target.value)}><option value="">Choose an owner or maintainer…</option>{reviewers.map(m=><option key={m.user.id} value={m.user.id}>{m.user.name} ({m.role})</option>)}</select><input className="input" placeholder="Optional review context" value={note} onChange={e=>setNote(e.target.value)}/><button className="btn" disabled={!reviewerId}><Send size={14}/> Request approval</button></form>}</section>;
}
