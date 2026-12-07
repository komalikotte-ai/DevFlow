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
  const socket = useSocket();
  const navigate = useNavigate();
  const changed = () => window.dispatchEvent(new Event('notifications:changed'));

  const load = () => api.get('/notifications').then((r) => setItems(r.data.notifications)).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);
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

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Notifications</h1>
        <button className="btn-ghost" onClick={readAll}><CheckCheck size={16} /> Mark all read</button>
      </div>
      <ErrorBox message={error} />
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
