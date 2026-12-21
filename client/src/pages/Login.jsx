import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onAuth }) {
  const [mode, setMode] = useState('login'); // 'login' | 'signup'
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null); // 'form' | 'demo' | null

  const update = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));
  const isSignup = mode === 'signup';

  async function submit(event) {
    event.preventDefault();
    setError(null);
    setBusy('form');
    try {
      const body = isSignup ? form : { email: form.email, password: form.password };
      onAuth(await api(`/api/auth/${mode}`, { method: 'POST', body }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  // One click, no typing: logs in as the shared demo fan account.
  async function demoLogin() {
    setError(null);
    setBusy('demo');
    try {
      onAuth(await api('/api/auth/demo', { method: 'POST' }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page page-auth">
      <section className="panel auth">
        <h1>{isSignup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="muted">Log in to predict overs and join the fan chat.</p>

        <button type="button" className="btn btn-demo btn-lg" onClick={demoLogin} disabled={busy !== null}>
          {busy === 'demo' ? 'Signing you in…' : 'Continue as Demo Fan'}
        </button>
        <p className="divider"><span>or use your own account</span></p>

        <form onSubmit={submit} className="form">
          {isSignup && (
            <label>
              Name
              <input className="input" value={form.name} onChange={update('name')} required maxLength={40} autoComplete="name" />
            </label>
          )}
          <label>
            Email
            <input className="input" type="email" value={form.email} onChange={update('email')} required autoComplete="email" />
          </label>
          <label>
            Password
            <input
              className="input"
              type="password"
              value={form.password}
              onChange={update('password')}
              required
              minLength={6}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
            />
            {isSignup && <span className="hint">At least 6 characters.</span>}
          </label>

          {error && <p className="error" role="alert">{error}</p>}

          <button type="submit" className="btn btn-primary btn-lg" disabled={busy !== null}>
            {busy === 'form' ? 'Please wait…' : isSignup ? 'Sign up' : 'Log in'}
          </button>
        </form>

        <p className="hint center">
          {isSignup ? 'Already have an account? ' : 'New here? '}
          <button type="button" className="link" onClick={() => { setMode(isSignup ? 'login' : 'signup'); setError(null); }}>
            {isSignup ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </section>
    </div>
  );
}
