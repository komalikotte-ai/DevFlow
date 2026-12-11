import { useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox } from './ui';

const datasets = [
  { value: 'tasks', label: 'Tasks' },
  { value: 'time-entries', label: 'Time entries' },
  { value: 'milestones', label: 'Milestones' },
  { value: 'releases', label: 'Releases' },
  { value: 'risks', label: 'Risk register' },
];
export default function ExportsTab({ projectId }: { projectId: string }) {
  const [dataset,setDataset]=useState('tasks');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const download=async()=>{setBusy(true);setError('');try{const response=await api.get(`/projects/${projectId}/exports.csv`,{params:{dataset},responseType:'blob'});const url=URL.createObjectURL(new Blob([response.data],{type:'text/csv;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=`devflow-${dataset}.csv`;document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);}catch(e){setError(errorMessage(e));}finally{setBusy(false);}};
  return <section className="card max-w-2xl space-y-4"><div className="flex items-center gap-2"><FileSpreadsheet className="text-brand-600"/><h2 className="font-semibold">Export project data</h2></div><p className="text-sm text-slate-500">Download project data as CSV for reporting and spreadsheet analysis. Exports are limited to data in this project that your account can access.</p><ErrorBox message={error}/><label className="label" htmlFor="export-dataset">Dataset</label><select id="export-dataset" className="input" value={dataset} onChange={e=>setDataset(e.target.value)}>{datasets.map(d=><option key={d.value} value={d.value}>{d.label}</option>)}</select><button className="btn" disabled={busy} onClick={download}><Download size={16}/>{busy?'Preparing export…':'Download CSV'}</button></section>;
}
