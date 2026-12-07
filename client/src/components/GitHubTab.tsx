import { useEffect, useState } from 'react';
import { GitCommit, GitPullRequest, RefreshCw } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { useSocket } from '../context/SocketContext';
import { Empty, ErrorBox, timeAgo } from './ui';
import type { Commit, Project, Pull } from '../types';

export default function GitHubTab({ project, canSync, canManage, onChange }: { project: Project; canSync: boolean; canManage: boolean; onChange: () => void }) {
  const [commits, setCommits] = useState<Commit[]>([]);
  const [pulls, setPulls] = useState<Pull[]>([]);
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [repo, setRepo] = useState(project.githubRepo ?? '');
  const [secret, setSecret] = useState('');
  const [reviewing, setReviewing] = useState<{ id: string; status: string; body: string } | null>(null);
  const socket = useSocket();

  const load = () => Promise.all([api.get(`/projects/${project.id}/github/commits`), api.get(`/projects/${project.id}/github/pulls`)])
    .then(([c, p]) => { setCommits(c.data.commits); setPulls(p.data.pulls); }).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, [project.id]);
  useEffect(() => {
    if (!socket) return;
    socket.on('github:updated', load);
    return () => { socket.off('github:updated', load); };
  }, [socket, project.id]);

  const sync = async () => {
    setSyncing(true); setError('');
    try { await api.post(`/projects/${project.id}/github/sync`); await load(); } catch (e) { setError(errorMessage(e)); } finally { setSyncing(false); }
  };
  const saveConfig = async () => {
    setError('');
    try { await api.patch(`/projects/${project.id}`, { githubRepo: repo || null, ...(secret ? { webhookSecret: secret } : {}) }); setSecret(''); onChange(); } catch (e) { setError(errorMessage(e)); }
  };
  const submitReview = async () => {
    if (!reviewing) return;
    try { await api.post(`/pulls/${reviewing.id}/reviews`, { status: reviewing.status, body: reviewing.body }); setReviewing(null); load(); } catch (e) { setError(errorMessage(e)); }
  };

  return (
    <div className="space-y-6">
      <ErrorBox message={error} />
      {canManage && (
        <section className="card grid gap-3 sm:grid-cols-3">
          <div><label className="label" htmlFor="grepo">Repository (owner/repo)</label><input id="grepo" className="input" value={repo} onChange={(e) => setRepo(e.target.value)} /></div>
          <div><label className="label" htmlFor="gsecret">Webhook secret {project.webhookConfigured && '(set)'}</label><input id="gsecret" type="password" className="input" placeholder={project.webhookConfigured ? '••••••••' : 'min 8 characters'} value={secret} onChange={(e) => setSecret(e.target.value)} /></div>
          <div className="flex items-end"><button className="btn" onClick={saveConfig}>Save</button></div>
          <p className="text-xs text-slate-500 sm:col-span-3">Webhook URL: <code>{`${location.origin}/api/webhooks/github`}</code> · content type <code>application/json</code> · events: push, pull requests. Reference tasks as <code>{project.key}-12</code> in commits/PRs to auto-update them.</p>
        </section>
      )}
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">{project.githubRepo ?? 'No repository connected'}</h2>
        {canSync && project.githubRepo && <button className="btn-ghost" onClick={sync} disabled={syncing}><RefreshCw size={16} className={syncing ? 'animate-spin' : ''} /> Sync from GitHub</button>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><GitPullRequest size={18} /> Pull requests</h3>
          {pulls.length === 0 ? <Empty>No pull requests synced.</Empty> : pulls.map((p) => (
            <div key={p.id} className="border-b border-slate-100 py-3 last:border-0">
              <div className="flex items-start justify-between gap-2">
                <a href={p.url} target="_blank" rel="noreferrer" className="text-sm font-medium hover:text-brand-600">#{p.number} {p.title}</a>
                <span className={`rounded-full px-2 py-0.5 text-xs ${p.state === 'merged' ? 'bg-violet-100 text-violet-700' : p.state === 'open' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{p.state}</span>
              </div>
              <p className="text-xs text-slate-500">{p.authorLogin}{p.branch && ` · ${p.branch}`}</p>
              {p.reviews.map((r) => (
                <p key={r.id} className="mt-1 text-xs text-slate-600"><b>{r.reviewer.name}</b> {r.status.replace('_', ' ').toLowerCase()}{r.body && `: ${r.body}`}</p>
              ))}
              {canSync && (reviewing?.id === p.id ? (
                <div className="mt-2 space-y-2">
                  <select aria-label="Review status" className="input" value={reviewing.status} onChange={(e) => setReviewing({ ...reviewing, status: e.target.value })}>
                    <option value="APPROVED">Approve</option><option value="CHANGES_REQUESTED">Request changes</option><option value="COMMENTED">Comment</option></select>
                  <input aria-label="Review comment" className="input" placeholder="Review notes" value={reviewing.body} onChange={(e) => setReviewing({ ...reviewing, body: e.target.value })} />
                  <div className="flex gap-2"><button className="btn" onClick={submitReview}>Submit review</button><button className="btn-ghost" onClick={() => setReviewing(null)}>Cancel</button></div>
                </div>
              ) : <button className="mt-2 text-xs font-medium text-brand-600" onClick={() => setReviewing({ id: p.id, status: 'APPROVED', body: '' })}>Add review</button>)}
            </div>
          ))}
        </section>
        <section className="card">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><GitCommit size={18} /> Commits</h3>
          {commits.length === 0 ? <Empty>No commits synced.</Empty> : commits.map((c) => (
            <div key={c.id} className="border-b border-slate-100 py-2 last:border-0">
              <a href={c.url} target="_blank" rel="noreferrer" className="text-sm hover:text-brand-600">{c.message.split('\n')[0]}</a>
              <p className="text-xs text-slate-500">{c.authorName} · {timeAgo(c.committedAt)} · <code>{c.sha.slice(0, 7)}</code></p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
