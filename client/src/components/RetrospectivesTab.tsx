import { useEffect, useState } from 'react';
import { ClipboardCheck } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';
import type { Sprint } from '../types';

type Notes = { wentWell: string; toImprove: string; actionItems: string };
export default function RetrospectivesTab({ sprints, canManage }: { sprints: Sprint[]; canManage: boolean }) {
  const [selected, setSelected] = useState('');
  const [notes, setNotes] = useState<Notes>({ wentWell: '', toImprove: '', actionItems: '' });
  const [savedAt, setSavedAt] = useState('');
  const [error, setError] = useState('');
  useEffect(() => { if (!selected && sprints.length) setSelected(sprints[0].id); }, [sprints, selected]);
  useEffect(() => {
    if (!selected) return;
    api.get(`/sprints/${selected}/retrospective`).then(r => {
      const item = r.data.retrospective;
      setNotes({ wentWell: item?.wentWell ?? '', toImprove: item?.toImprove ?? '', actionItems: item?.actionItems ?? '' });
      setSavedAt(item?.updatedAt ?? '');
    }).catch(e => setError(errorMessage(e)));
  }, [selected]);
  const save = async () => { setError(''); try { const r = await api.put(`/sprints/${selected}/retrospective`, notes); setSavedAt(r.data.retrospective.updatedAt); } catch (e) { setError(errorMessage(e)); } };
  if (!sprints.length) return <Empty>Create a sprint before writing a retrospective.</Empty>;
  return <div className="space-y-4"><div className="card flex items-center gap-3"><ClipboardCheck className="text-brand-600"/><label className="font-medium" htmlFor="retro-sprint">Sprint</label><select id="retro-sprint" className="input max-w-sm" value={selected} onChange={e=>setSelected(e.target.value)}>{sprints.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
    <ErrorBox message={error}/>
    {(['wentWell','toImprove','actionItems'] as const).map((field,i)=><section className="card" key={field}><label className="label" htmlFor={field}>{['What went well','What should improve','Action items'][i]}</label><textarea id={field} className="input min-h-32" disabled={!canManage} maxLength={5000} value={notes[field]} onChange={e=>setNotes({...notes,[field]:e.target.value})}/></section>)}
    {canManage && <div className="flex items-center gap-3"><button className="btn" onClick={save}>Save retrospective</button>{savedAt && <span className="text-xs text-slate-500">Last saved {new Date(savedAt).toLocaleString()}</span>}</div>}
  </div>;
}
