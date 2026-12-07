import { useState, type FormEvent } from 'react';
import { UserMinus } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { ErrorBox } from './ui';
import type { Member } from '../types';

export default function TeamTab({ projectId, members, canManage, onChange }: { projectId: string; members: Member[]; canManage: boolean; onChange: () => void }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('DEVELOPER');
  const [error, setError] = useState('');

  const add = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    try { await api.post(`/projects/${projectId}/members`, { email, role }); setEmail(''); onChange(); } catch (err) { setError(errorMessage(err)); }
  };
  const remove = async (userId: string) => {
    try { await api.delete(`/projects/${projectId}/members/${userId}`); onChange(); } catch (err) { setError(errorMessage(err)); }
  };

  return (
    <div className="space-y-4">
      <ErrorBox message={error} />
      {canManage && (
        <form onSubmit={add} className="card flex flex-wrap items-end gap-3">
          <div className="min-w-56 flex-1"><label className="label" htmlFor="memail">Teammate email</label><input id="memail" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><label className="label" htmlFor="mrole">Role</label>
            <select id="mrole" className="input" value={role} onChange={(e) => setRole(e.target.value)}><option>VIEWER</option><option>DEVELOPER</option><option>MAINTAINER</option></select></div>
          <button className="btn">Add member</button>
        </form>
      )}
      <ul className="card divide-y divide-slate-100 p-0">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 font-semibold text-brand-700">{m.user.name[0]}</div>
            <div className="flex-1"><p className="text-sm font-medium">{m.user.name}</p><p className="text-xs text-slate-500">{m.user.email}</p></div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{m.role}</span>
            {canManage && m.role !== 'OWNER' && <button aria-label={`Remove ${m.user.name}`} onClick={() => remove(m.user.id)} className="text-slate-400 hover:text-red-600"><UserMinus size={16} /></button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
