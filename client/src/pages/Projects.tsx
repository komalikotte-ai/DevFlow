import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Users } from 'lucide-react';
import { api, errorMessage } from '../api/client';
import { Empty, ErrorBox } from '../components/ui';
import type { Project } from '../types';

interface ProjectPagination {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [show, setShow] = useState(false);
  const [form, setForm] = useState({ name: '', key: '', description: '', githubRepo: '' });
  const [error, setError] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'createdAt' | 'name' | 'key'>('createdAt');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<ProjectPagination>({
    page: 1, pageSize: 12, total: 0, totalPages: 0, hasPrevious: false, hasNext: false,
  });
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api.get('/projects', { params: { q: search || undefined, page, pageSize: 12, sort, order, includeArchived } })
      .then((response) => {
        if (!active) return;
        setProjects(response.data.projects);
        setPagination(response.data.pagination);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [search, page, sort, order, refresh, includeArchived]);

  const applySearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    try {
      await api.post('/projects', { ...form, githubRepo: form.githubRepo || undefined });
      setForm({ name: '', key: '', description: '', githubRepo: '' });
      setShow(false);
      setPage(1);
      setSearch('');
      setSearchInput('');
      setRefresh((current) => current + 1);
    } catch (err) {
      setError(errorMessage(err));
    }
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

      <div className="card flex flex-col gap-3 sm:flex-row">
        <form onSubmit={applySearch} className="flex min-w-0 flex-1 gap-2">
          <label className="sr-only" htmlFor="project-search">Search projects by name or key</label>
          <input id="project-search" className="input min-w-0 flex-1" placeholder="Search projects by name or key" value={searchInput} onChange={(event) => setSearchInput(event.target.value)} />
          <button className="btn" type="submit" aria-label="Search projects"><Search size={16} /> Search</button>
        </form>
        <div className="flex flex-wrap items-center gap-3">\n          <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={includeArchived} onChange={(event) => { setIncludeArchived(event.target.checked); setPage(1); }} /> Show archived</label>
          <label className="sr-only" htmlFor="project-sort">Sort projects</label>
          <select id="project-sort" className="input" value={sort} onChange={(event) => { setSort(event.target.value as typeof sort); setPage(1); }}>
            <option value="createdAt">Date created</option>
            <option value="name">Name</option>
            <option value="key">Project key</option>
          </select>
          <label className="sr-only" htmlFor="project-order">Sort direction</label>
          <select id="project-order" className="input" value={order} onChange={(event) => { setOrder(event.target.value as typeof order); setPage(1); }}>
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </div>
      </div>

      {loading ? <div className="card text-sm text-slate-500" role="status">Loading projects…</div> : projects.length === 0 ? (
        <Empty>{search ? 'No projects match your search.' : 'No projects yet. Create your first one.'}</Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => (
            <Link key={project.id} to={`/projects/${project.id}`} className="card transition hover:border-brand-500">
              <div className="mb-2 flex items-center justify-between">
                <span className="rounded bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">{project.key}</span>
                <span className="text-xs text-slate-500">{project.myRole}</span>
              </div>
              <h2 className="font-semibold">{project.name}{project.archivedAt && <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">ARCHIVED</span>}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-slate-600">{project.description || 'No description'}</p>
              <p className="mt-4 flex items-center gap-4 text-xs text-slate-500"><span>{project._count?.tasks ?? 0} tasks</span><span className="flex items-center gap-1"><Users size={12} />{project._count?.members ?? 0}</span></p>
            </Link>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>{pagination.total === 0 ? '0 projects' : `Showing ${(page - 1) * pagination.pageSize + 1}–${Math.min(page * pagination.pageSize, pagination.total)} of ${pagination.total} projects`}</span>
        <div className="flex gap-2">
          <button className="btn-secondary" type="button" disabled={!pagination.hasPrevious || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
          <span className="self-center" aria-live="polite">{pagination.totalPages === 0 ? 'Page 0 of 0' : `Page ${page} of ${pagination.totalPages}`}</span>
          <button className="btn-secondary" type="button" disabled={!pagination.hasNext || loading} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      </div>
    </div>
  );
}
