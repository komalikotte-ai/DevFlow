import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox, timeAgo } from '../components/ui';
import { useSocket } from '../context/SocketContext';
import type { Notification } from '../types';

export default function Notifications() {
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState('');
  const [preferences, setPreferences] = useState({ taskUpdates: true, comments: true, assignments: true, codeReviews: true, githubActivity: true });
  const [savingPreferences, setSavingPreferences] = useState(false);
  const socket = useSocket();
  const navigate = useNavigate();
  const changed = () => window.dispatchEvent(new Event('notifications:changed'));

  const load = () => api.get('/notifications').then((r) => setItems(r.data.notifications)).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); api.get('/notifications/preferences').then((r) => setPreferences(r.data.preferences)).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(() => {
    if (!socket) return;
    socket.on('notification:new', load);
    return () => { socket.off('notification:new', load); };
  }, [socket]);

  const open = async (n: Notification) => {
    if (!n.read) { await api.patch(`/notifications/${n.id}/read`); changed(); }
    if (n.link) navigate(n.link); else load();
  };
  const readAll = async () => { await api.post('/notifications/read-all'); changed(); load(); };
  const updatePreference = async (key: keyof typeof preferences, value: boolean) => {
    const previous = preferences; const next = { ...preferences, [key]: value }; setPreferences(next); setSavingPreferences(true);
    try { await api.patch('/notifications/preferences', { [key]: value }); }
    catch (e) { setPreferences(previous); setError(errorMessage(e)); }
    finally { setSavingPreferences(false); }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Notifications</h1>
        <button className="btn-ghost" onClick={readAll}><CheckCheck size={16} /> Mark all read</button>
      </div>
      <ErrorBox message={error} />
      <section className="card space-y-3">
        <div className="flex items-center justify-between"><h2 className="font-semibold">Notification preferences</h2><span className="text-xs text-slate-500">{savingPreferences ? 'Saving…' : 'Saved automatically'}</span></div>
        {([
          ['taskUpdates', 'Task updates'], ['comments', 'New comments'], ['assignments', 'Task assignments'],
          ['codeReviews', 'Code review activity'], ['githubActivity', 'GitHub activity'],
        ] as const).map(([key, label]) => <label key={key} className="flex items-center justify-between gap-3 text-sm">
          <span>{label}</span><input type="checkbox" checked={preferences[key]} disabled={savingPreferences} onChange={(e) => updatePreference(key, e.target.checked)} />
        </label>)}
      </section>
      {items.length === 0 ? <Empty>You're all caught up.</Empty> : (
        <ul className="card divide-y divide-slate-100 p-0">
          {items.map((n) => (
            <li key={n.id}>
              <button onClick={() => open(n)} className={`flex w-full items-start gap-3 p-4 text-left hover:bg-slate-50 ${n.read ? '' : 'bg-brand-50/50'}`}>
                <Bell size={16} className={n.read ? 'text-slate-400' : 'text-brand-600'} />
                <span className="flex-1 text-sm">{n.message}<span className="block text-xs text-slate-500">{timeAgo(n.createdAt)}</span></span>
                {!n.read && <span className="mt-1 h-2 w-2 rounded-full bg-brand-500" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
