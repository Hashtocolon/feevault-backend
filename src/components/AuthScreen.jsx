import { useEffect, useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { getAuthStatus, signIn, signUp } from '../lib/auth.js';

export default function AuthScreen({ onAuth }) {
  const [hasAdmin, setHasAdmin] = useState(true);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    getAuthStatus()
      .then((res) => {
        if (!active) return;
        const exists = Boolean(res?.hasAdmin);
        setHasAdmin(exists);
        setMode(exists ? 'login' : 'signup');
      })
      .catch(() => {
        if (!active) return;
        setHasAdmin(true);
        setMode('login');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => { active = false; };
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const session = mode === 'signup' ? await signUp(form) : await signIn(form);
      onAuth(session);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-logo">Z</div>
          <div>
            <div className="auth-brand-name">ZOOPP ADMIN</div>
            <div className="auth-brand-sub">Control tower</div>
          </div>
        </div>

        {checking ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: '32px 0' }}>
            <Loader2 size={24} className="spin" style={{ color: 'var(--accent-ink)' }} />
          </div>
        ) : (
          <form className="auth-form" onSubmit={submit} noValidate>
            <div style={{ marginBottom: 16, textAlign: 'center' }}>
              <b style={{ fontSize: 15, color: 'var(--ink)' }}>
                {!hasAdmin ? 'Create First Admin Account' : 'Admin Sign In'}
              </b>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                {!hasAdmin
                  ? 'Initial setup — registration closes automatically after this account.'
                  : 'Enter your administrator email and password.'}
              </p>
            </div>

            {mode === 'signup' && (
              <div className="field">
                <label>Full name</label>
                <input value={form.name} onChange={set('name')} placeholder="Your name" autoComplete="name" />
              </div>
            )}
            <div className="field">
              <label>Email</label>
              <input type="email" value={form.email} onChange={set('email')} placeholder="you@company.com" autoComplete="email" />
            </div>
            <div className="field">
              <label>Password</label>
              <input
                type="password"
                value={form.password}
                onChange={set('password')}
                placeholder="Minimum 6 characters"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>
            {mode === 'signup' && (
              <div className="field">
                <label>Confirm password</label>
                <input
                  type="password"
                  value={form.confirm}
                  onChange={set('confirm')}
                  placeholder="Re-enter password"
                  autoComplete="new-password"
                />
              </div>
            )}

            <div className="auth-msg" role="alert">{error}</div>
            <button className="btn btn-primary auth-submit" disabled={busy}>
              {busy ? <Loader2 size={16} className="spin" /> : null}
              {mode === 'login' ? 'Sign in' : 'Create admin & open dashboard'}
              {!busy && <ArrowRight size={16} />}
            </button>
            <div className="auth-fine">Zoopp Control Tower · Live Backend Auth</div>
          </form>
        )}
      </div>
    </div>
  );
}
