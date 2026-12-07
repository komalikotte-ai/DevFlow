import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Bell, FolderKanban, GitBranch, LayoutDashboard, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../api/client';

const link = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const socket = useSocket();
  const [unread, setUnread] = useState(0);

  const refresh = useCallback(() => api.get('/notifications').then((r) => setUnread(r.data.unread)).catch(() => {}), []);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!socket) return;
    const onNew = () => setUnread((n) => n + 1);
    socket.on('notification:new', onNew);
    window.addEventListener('notifications:changed', refresh);
    return () => { socket.off('notification:new', onNew); window.removeEventListener('notifications:changed', refresh); };
  }, [socket, refresh]);

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white p-4 md:flex">
        <div className="mb-8 flex items-center gap-2 px-2 text-lg font-bold text-brand-700"><GitBranch size={22} /> DevFlow</div>
        <nav className="flex flex-1 flex-col gap-1">
          <NavLink to="/" end className={link}><LayoutDashboard size={18} /> Dashboard</NavLink>
          <NavLink to="/projects" className={link}><FolderKanban size={18} /> Projects</NavLink>
          <NavLink to="/notifications" className={link}>
            <Bell size={18} /> Notifications
            {unread > 0 && <span className="ml-auto rounded-full bg-red-500 px-2 text-xs text-white">{unread}</span>}
          </NavLink>
        </nav>
        <div className="border-t border-slate-200 pt-4">
          <p className="truncate text-sm font-medium">{user?.name}</p>
          <p className="truncate text-xs text-slate-500">{user?.email}</p>
          <button onClick={logout} className="mt-3 flex items-center gap-2 text-sm text-slate-600 hover:text-red-600"><LogOut size={16} /> Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8"><Outlet /></main>
    </div>
  );
}
