import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';

type ReportValue = string | number | boolean | null | undefined;
interface Props {
  title: string;
  endpoint: string;
  params?: Record<string, string | number>;
  description: string;
}
const label = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').replace(/^./, (s) => s.toUpperCase());
const display = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'object') return Array.isArray(value) ? `${value.length} items` : JSON.stringify(value);
  return String(value);
};
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

export default function ProjectReportPanel({ title, endpoint, params, description }: Props) {
  const [data, setData] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true); setError('');
    try { const response = await api.get(endpoint, { params }); setData(response.data); }
    catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [endpoint, JSON.stringify(params)]);
  if (error) return <div className="space-y-3"><ErrorBox message={error} /><button className="btn" onClick={() => void load()}>Retry</button></div>;
  if (!data && loading) return <p className="text-sm text-slate-500">Loading {title.toLowerCase()}…</p>;
  const summary = isRecord(data?.summary) ? data.summary : isRecord(data?.totals) ? data.totals : null;
  const collections = Object.entries(data ?? {}).filter(([, value]) => Array.isArray(value) && value.length > 0) as [string, unknown[]][];
  const metrics = Object.entries(data ?? {}).filter(([key, value]) => !['summary', 'totals', 'range', 'generatedAt', 'cutoff', 'sprint'].includes(key) && (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean'));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-lg font-semibold">{title}</h2><p className="mt-1 text-sm text-slate-500">{description}</p></div>
        <button className="btn-ghost inline-flex items-center gap-2" onClick={() => void load()} disabled={loading}><RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Refresh</button>
      </div>
      {summary && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(summary).filter(([, value]) => typeof value !== 'object').map(([key, value]) => <div className="card" key={key}><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label(key)}</p><p className="mt-2 text-2xl font-bold text-slate-800">{display(value as ReportValue)}</p></div>)}
      </section>}
      {metrics.length > 0 && <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {metrics.map(([key, value]) => <div className="card" key={key}><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label(key)}</p><p className="mt-2 text-xl font-semibold text-slate-800">{display(value)}</p></div>)}
      </section>}
      {collections.map(([key, rows]) => <section className="card overflow-hidden" key={key}>
        <h3 className="mb-3 font-semibold">{label(key)} <span className="text-xs font-normal text-slate-400">({rows.length})</span></h3>
        <div className="space-y-2">
          {rows.map((row, index) => <div key={isRecord(row) && typeof row.id === 'string' ? row.id : index} className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
            {isRecord(row) ? <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(row).filter(([k, v]) => !['id', 'userId'].includes(k) && (typeof v !== 'object' || v === null)).map(([field, value]) => <div key={field} className="min-w-0"><p className="text-[11px] uppercase tracking-wide text-slate-400">{label(field)}</p><p className="break-words text-sm font-medium text-slate-700">{display(value)}</p></div>)}
              {Object.entries(row).filter(([, v]) => isRecord(v)).map(([field, value]) => <div key={field} className="sm:col-span-2"><p className="text-[11px] uppercase tracking-wide text-slate-400">{label(field)}</p><p className="text-sm text-slate-700">{Object.entries(value as Record<string, unknown>).map(([k,v]) => `${label(k)}: ${display(v)}`).join(' · ')}</p></div>)}</div> : <p className="text-sm">{display(row)}</p>}
          </div>)}
        </div>
      </section>)}
      {!summary && metrics.length === 0 && collections.length === 0 && <Empty>No report data is available yet.</Empty>}
      {Boolean(data?.generatedAt) && <p className="text-right text-xs text-slate-400">Generated {new Date(String(data?.generatedAt)).toLocaleString()}</p>}
    </div>
  );
}