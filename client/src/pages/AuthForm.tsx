import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { GitBranch } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/client';
import { ErrorBox } from '../components/ui';

export default function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (isLogin) await login(form.email, form.password);
      else await register(form.name, form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <div className="flex items-center gap-2 text-xl font-bold text-brand-700"><GitBranch /> DevFlow</div>
        <h1 className="text-lg font-semibold">{isLogin ? 'Sign in' : 'Create your account'}</h1>
        <ErrorBox message={error} />
        {!isLogin && (
          <div><label htmlFor="name" className="label">Name</label>
            <input id="name" className="input" required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        )}
        <div><label htmlFor="email" className="label">Email</label>
          <input id="email" type="email" className="input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
        <div><label htmlFor="password" className="label">Password</label>
          <input id="password" type="password" className="input" required minLength={isLogin ? 1 : 8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          {!isLogin && <p className="mt-1 text-xs text-slate-500">At least 8 characters.</p>}</div>
        <button className="btn w-full" disabled={busy}>{busy ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}</button>
        <p className="text-center text-sm text-slate-600">
          {isLogin ? <>New to DevFlow? <Link className="font-medium text-brand-600" to="/register">Create an account</Link></>
            : <>Already registered? <Link className="font-medium text-brand-600" to="/login">Sign in</Link></>}
        </p>
      </form>
    </div>
  );
}
