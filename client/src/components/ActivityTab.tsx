import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { ErrorBox, Empty, timeAgo } from './ui';

type Activity = { id: string; entityType: string; entityId: string; action: string; summary: string; createdAt: string; actor: { id: string; name: string } | null };

export default function ActivityTab({ projectId }: { projectId: string }) {
  const [events, setEvents] = useState<Activity[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = useCallback(async (next?: string | null) => {
    setLoading(true); setError('');
    try {
      const response = await api.get(`/projects/${projectId}/activity`, { params: { limit: 25, cursor: next ?? undefined } });
      setEvents((current) => next ? [...current, ...response.data.events] : response.data.events);
      setCursor(response.data.nextCursor);
    } catch (e) { setError(errorMessage(e)); }
    finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { load(null); }, [load]);
  return <section className="space-y-3">
    <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Project activity</h2><span className="text-xs text-slate-500">{events.length} events loaded</span></div>
    <ErrorBox message={error} />
    {events.length === 0 && !loading ? <Empty>No activity recorded yet.</Empty> : <ol className="card divide-y divide-slate-100 p-0">
      {events.map((event) => <li key={event.id} className="flex gap-3 p-4">
        <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
        <div className="min-w-0 flex-1"><p className="text-sm"><strong>{event.actor?.name ?? 'A former member'}</strong> {event.summary}</p><p className="mt-1 text-xs text-slate-500">{event.entityType.toLowerCase()} · {timeAgo(event.createdAt)}</p></div>
      </li>)}
    </ol>}
    {cursor && <button className="btn-ghost" disabled={loading} onClick={() => load(cursor)}>{loading ? 'Loading…' : 'Load older activity'}</button>}
  </section>;
}
