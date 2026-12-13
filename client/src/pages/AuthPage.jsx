import { useMemo, useState } from 'react';
import { Button, ErrorBanner, Icon, Notice } from '../components/ui.jsx';
import { api, errorMessage } from '../lib/api.js';

function inviteFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get('invite');
    if (fromQuery) return fromQuery.toUpperCase();
    const hashQuery = window.location.hash.split('?')[1];
    if (hashQuery) return new URLSearchParams(hashQuery).get('invite')?.toUpperCase() || '';
  } catch {
    // URL parsing is a convenience only.
  }
  return '';
}

export function AuthPage({ onAuth }) {
  const presetInvite = useMemo(inviteFromUrl, []);
  const [mode, setMode] = useState(presetInvite ? 'register' : 'login');
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    inviteCode: presetInvite,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data =
        mode === 'login'
          ? await api.login({ email: form.email.trim(), password: form.password })
          : await api.register({
              name: form.name.trim(),
              email: form.email.trim(),
              password: form.password,
              inviteCode: form.inviteCode.trim().toUpperCase(),
            });
      onAuth(data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next) {
    setMode(next);
    setError('');
  }

  return (
    <div className="auth-screen">
      <div className="auth-card">
        <div className="auth-brand">
          <span className="brand-mark">
            <Icon name="spark" size={22} />
          </span>
          <div>
            <strong>VelCapHash</strong>
            <small>AI Creator Growth Studio</small>
          </div>
        </div>

        <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="auth-lead">
          {mode === 'login'
            ? 'Sign in to open your studio. Your Ideas Vault syncs to your account on the server.'
            : 'Accounts are invite-only. Enter the invite code from your studio administrator.'}
        </p>

        <div className="auth-tabs" role="tablist" aria-label="Sign in or create account">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => switchMode('login')}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => switchMode('register')}
          >
            Create account
          </button>
        </div>

        <ErrorBanner message={error} onDismiss={() => setError('')} />

        <form onSubmit={submit} className="auth-form">
          {mode === 'register' ? (
            <>
              <label className="field">
                <span>
                  Your name <em>*</em>
                </span>
                <input
                  value={form.name}
                  onChange={(event) => setForm({ ...form, name: event.target.value })}
                  placeholder="e.g. Ravi Kumar"
                  autoComplete="name"
                  maxLength={80}
                  required
                />
              </label>
              <label className="field">
                <span>
                  Invite code <em>*</em>
                </span>
                <input
                  value={form.inviteCode}
                  onChange={(event) => setForm({ ...form, inviteCode: event.target.value })}
                  placeholder="Ask your administrator"
                  autoComplete="off"
                  maxLength={40}
                  required
                />
              </label>
            </>
          ) : null}

          <label className="field">
            <span>
              Email <em>*</em>
            </span>
            <input
              type="email"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>

          <label className="field">
            <span>
              Password <em>*</em>
            </span>
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              placeholder={mode === 'register' ? 'At least 10 characters' : 'Your password'}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={mode === 'register' ? 10 : undefined}
              maxLength={200}
              required
            />
          </label>

          <Button type="submit" full loading={busy} icon={mode === 'login' ? 'key' : 'plus'}>
            {mode === 'login' ? 'Sign in' : 'Create account'}
          </Button>
        </form>

        <Notice tone="info" title="Invite-only studio" icon="shield">
          New accounts need an invite code from an administrator. Each account keeps its own Ideas
          Vault and daily AI usage limits.
        </Notice>

        <p className="auth-foot">
          <Icon name="shield" size={14} /> API keys stay on the server — never in this browser.
        </p>
      </div>
    </div>
  );
}
