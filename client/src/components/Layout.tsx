import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, FolderKanban, GitBranch, LayoutDashboard, LogOut, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { api } from '../api/client';

const link = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const socket = useSocket();
  const [unread, setUnread] = useState(0);
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any>(null);
  const [searchError, setSearchError] = useState('');
  const navigate = useNavigate();
  const runSearch = async (event: React.FormEvent) => {
    event.preventDefault(); if (query.trim().length < 2) return;
    setSearchError('');
    try { const response = await api.get('/search', { params: { q: query.trim(), limit: 6 } }); setSearchResults(response.data.results); }
    catch { setSearchError('Search failed. Try again.'); }
  };
  const openResult = (type: string, item: any) => {
    setSearchResults(null);
    if (type === 'project') navigate(`/projects/${item.id}`);
    else if (type === 'task') navigate(`/projects/${item.project.id}?task=${item.id}`);
    else window.open(item.url, '_blank', 'noopener,noreferrer');
  };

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
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <div className="relative mb-6 max-w-2xl">
          <form onSubmit={runSearch} className="flex gap-2">
            <div className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" /><input aria-label="Search workspace" className="input pl-9" placeholder="Search projects, tasks, pull requests…" value={query} onChange={(e) => setQuery(e.target.value)} onFocus={() => setSearchError('')} /></div>
            <button className="btn" disabled={query.trim().length < 2}>Search</button>
            {searchResults && <button type="button" className="btn-ghost" onClick={() => setSearchResults(null)} aria-label="Close search results"><X size={16} /></button>}
          </form>
          {searchError && <p className="mt-1 text-xs text-red-600">{searchError}</p>}
          {searchResults && <div className="absolute z-30 mt-2 max-h-96 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-xl">
            {(['projects', 'tasks', 'pullRequests'] as const).map((group) => searchResults[group]?.length > 0 && <section key={group} className="mb-3 last:mb-0"><h3 className="mb-1 text-xs font-semibold uppercase text-slate-500">{group === 'pullRequests' ? 'Pull requests' : group}</h3>{searchResults[group].map((item: any) => <button key={item.id} onClick={() => openResult(group === 'projects' ? 'project' : group === 'tasks' ? 'task' : 'pullRequest', item)} className="block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-50"><span className="font-medium">{group === 'tasks' ? `${item.project.key}-${item.number} · ` : group === 'pullRequests' ? `#${item.number} · ` : ''}{item.name ?? item.title}</span>{item.project && <span className="ml-2 text-xs text-slate-500">{item.project.name}</span>}</button>)}</section>)}
            {searchResults.projects.length + searchResults.tasks.length + searchResults.pullRequests.length === 0 && <p className="p-3 text-sm text-slate-500">No matching workspace items.</p>}
          </div>}
        </div>
        <Outlet />
      </main>
    </div>
  );
}
