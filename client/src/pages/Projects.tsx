import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Users } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from '../components/ui';
import type { Project } from '../types';

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ name: '', key: '', description: '', githubRepo: '' });
  const [error, setError] = useState('');

  const load = () => api.get('/projects').then((r) => setProjects(r.data.projects)).catch((e) => setError(errorMessage(e)));
  useEffect(() => { load(); }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/projects', { ...form, githubRepo: form.githubRepo || undefined });
      setForm({ name: '', key: '', description: '', githubRepo: '' });
      setShow(false);
      load();
    } catch (err) { setError(errorMessage(err)); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Projects</h1>
        <button className="btn" onClick={() => setShow(!show)}><Plus size={16} /> New project</button>
      </div>
      <ErrorBox message={error} />
      {show && (
        <form onSubmit={create} className="card grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="pname">Name</label><input id="pname" className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div><label className="label" htmlFor="pkey">Key (2–6 letters)</label><input id="pkey" className="input uppercase" required maxLength={6} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value.toUpperCase() })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="pdesc">Description</label><input id="pdesc" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label" htmlFor="prepo">GitHub repository (optional, owner/repo)</label><input id="prepo" className="input" placeholder="octocat/hello-world" value={form.githubRepo} onChange={(e) => setForm({ ...form, githubRepo: e.target.value })} /></div>
          <div className="sm:col-span-2"><button className="btn">Create project</button></div>
        </form>
      )}
      {projects.length === 0 ? <Empty>No projects yet. Create your first one.</Empty> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <Link key={p.id} to={`/projects/${p.id}`} className="card transition hover:border-brand-500">
              <div className="mb-2 flex items-center justify-between">
                <span className="rounded bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">{p.key}</span>
                <span className="text-xs text-slate-500">{p.myRole}</span>
              </div>
              <h2 className="font-semibold">{p.name}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{p.description || 'No description'}</p>
              <p className="mt-4 flex items-center gap-4 text-xs text-slate-500"><span>{p._count?.tasks ?? 0} tasks</span><span className="flex items-center gap-1"><Users size={12} />{p._count?.members ?? 0}</span></p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
