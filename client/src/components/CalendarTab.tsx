import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Clock3 } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from './ui';

type CalendarEvent = { id: string; type: string; title: string; date: string; status: string; priority?: string; taskNumber?: number; assignee?: { id: string; name: string } | null };
const typeLabel: Record<string, string> = { TASK_DUE: 'Task due', MILESTONE: 'Milestone', SPRINT_START: 'Sprint starts', SPRINT_END: 'Sprint ends' };

export default function CalendarTab({ projectId }: { projectId: string }) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [error, setError] = useState('');
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  useEffect(() => {
    api.get(`/projects/${projectId}/calendar`).then((r) => setEvents(r.data.events)).catch((e) => setError(errorMessage(e)));
  }, [projectId]);
  const visible = useMemo(() => events.filter((event) => event.date?.startsWith(month)), [events, month]);
  const grouped = useMemo(() => visible.reduce<Record<string, CalendarEvent[]>>((acc, event) => {
    const key = new Date(event.date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
    (acc[key] ??= []).push(event);
    return acc;
  }, {}), [visible]);
  return <div className="space-y-4">
    <div className="card flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 font-semibold"><CalendarDays size={18} /> Project schedule</div>
      <input aria-label="Calendar month" type="month" className="input max-w-48" value={month} onChange={(e) => setMonth(e.target.value)} />
      <span className="text-sm text-slate-500">{visible.length} events</span>
    </div>
    <ErrorBox message={error} />
    {Object.keys(grouped).length === 0 ? <Empty>No deadlines or milestones in this month.</Empty> : Object.entries(grouped).map(([day, items]) =>
      <section key={day} className="card">
        <h3 className="mb-3 font-semibold">{day}</h3>
        <ul className="space-y-3">{items.map((item, index) => <li key={item.type + item.id + index} className="flex items-start gap-3">
          <Clock3 size={16} className="mt-0.5 text-slate-400" />
          <div className="min-w-0 flex-1"><p className="text-sm font-medium">{item.title}</p><p className="text-xs text-slate-500">{typeLabel[item.type] ?? item.type} · {item.status.replaceAll('_', ' ').toLowerCase()}{item.assignee ? ` · ${item.assignee.name}` : ''}</p></div>
          {item.priority && <span className="text-xs text-slate-500">{item.priority}</span>}
        </li>)}</ul>
      </section>)}
  </div>;
}
