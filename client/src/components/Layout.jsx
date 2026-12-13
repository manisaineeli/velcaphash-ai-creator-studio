import { useEffect, useState } from 'react';
import { Button, ErrorBanner, Icon, Modal } from './ui.jsx';

export const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: 'home', short: 'Home' },
  { id: 'viral', label: 'Viral Finder', icon: 'search', short: 'Viral' },
  { id: 'story', label: 'Story Studio', icon: 'spark', short: 'Story' },
  { id: 'reel', label: 'Reel Optimizer', icon: 'film', short: 'Reels' },
  { id: 'thumbnails', label: 'Thumbnail Studio', icon: 'image', short: 'Studio' },
  { id: 'vault', label: 'Ideas Vault', icon: 'bookmark', short: 'Vault' },
  { id: 'setup', label: 'AI Setup', icon: 'settings', short: 'Setup' },
  { id: 'team', label: 'Team', icon: 'users', short: 'Team', adminOnly: true },
];

const BOTTOM_ITEMS = ['dashboard', 'viral', 'story', 'reel', 'thumbnails'];

function statusLabel(status) {
  const text = status?.ai?.text?.configured;
  const image = status?.ai?.image?.configured;
  if (text && image) return { label: 'AI ready', tone: 'ok' };
  if (text || image) return { label: 'Partial AI', tone: 'warn' };
  if (status) return { label: 'Setup needed', tone: 'warn' };
  return { label: 'Checking AI', tone: 'neutral' };
}

function initialsFor(user) {
  const source = user?.name || user?.email || '?';
  return source
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?';
}

export function Layout({
  page,
  navigate,
  vaultCount,
  status,
  user,
  usage,
  authRequired = true,
  onLogout,
  onChangePassword,
  children,
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' });
  const [passwordError, setPasswordError] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const state = statusLabel(status);
  const isAdmin = user?.role === 'admin';
  const visibleNav = NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin);

  async function submitPassword(event) {
    event.preventDefault();
    setPasswordError('');
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError('The new passwords do not match.');
      return;
    }
    setPasswordBusy(true);
    try {
      await onChangePassword({
        currentPassword: passwordForm.current,
        newPassword: passwordForm.next,
      });
      setPasswordForm({ current: '', next: '', confirm: '' });
      setPasswordOpen(false);
    } catch (error) {
      setPasswordError(error?.message || 'Password could not be changed.');
    } finally {
      setPasswordBusy(false);
    }
  }

  useEffect(() => {
    setDrawerOpen(false);
  }, [page]);

  useEffect(() => {
    if (!drawerOpen) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    function onKey(event) {
      if (event.key === 'Escape') setDrawerOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [drawerOpen]);

  function NavList({ compact = false }) {
    return (
      <nav className="side-nav" aria-label="Primary">
        {visibleNav.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${page === item.id ? 'is-active' : ''}`}
            onClick={() => navigate(item.id)}
            aria-current={page === item.id ? 'page' : undefined}
          >
            <span className="nav-icon">
              <Icon name={item.icon} size={18} />
            </span>
            <span className="nav-label">{item.label}</span>
            {item.id === 'vault' && vaultCount > 0 ? (
              <span className="nav-count">{vaultCount > 99 ? '99+' : vaultCount}</span>
            ) : null}
            {!compact && page === item.id ? <span className="nav-active-dot" /> : null}
          </button>
        ))}
      </nav>
    );
  }

  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Skip to main content
      </a>

      <aside className="sidebar" aria-label="VelCapHash navigation">
        <button type="button" className="brand" onClick={() => navigate('dashboard')} aria-label="VelCapHash dashboard">
          <span className="brand-mark">
            <Icon name="spark" size={20} />
          </span>
          <span className="brand-text">
            <strong>VelCapHash</strong>
            <small>AI Creator Studio</small>
          </span>
        </button>
        <div className="sidebar-rule" />
        <NavList />
        <div className="sidebar-foot">
          {user ? (
            <div className="account-card">
              <span className="account-avatar" aria-hidden="true">
                {initialsFor(user)}
              </span>
              <span className="account-meta">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
                <small className="account-usage">
                  {user.role === 'admin' ? 'Administrator' : 'Member'}
                  {authRequired
                    ? ` · Today ${usage?.text ?? 0}/${usage?.limits?.text ?? '–'} text, ${usage?.image ?? 0}/${usage?.limits?.image ?? '–'} images`
                    : ' · Local mode'}
                </small>
              </span>
            </div>
          ) : null}
          {authRequired && user ? (
            <div className="account-actions">
              <Button variant="ghost" size="sm" icon="key" onClick={() => setPasswordOpen(true)}>
                Password
              </Button>
              <Button variant="ghost" size="sm" icon="logout" onClick={onLogout}>
                Sign out
              </Button>
            </div>
          ) : null}
          <button type="button" className={`ai-status-card ${state.tone}`} onClick={() => navigate('setup')}>
            <span className="status-dot" />
            <span>
              <strong>{state.label}</strong>
              <small>
                {status?.ai?.text?.configured ? status.ai.text.name : 'No text provider'}
                {' · '}
                {status?.ai?.image?.configured ? status.ai.image.name : 'No image provider'}
              </small>
            </span>
            <Icon name="arrow" size={14} />
          </button>
          <p className="sidebar-version">v2.1 · No API keys in the browser</p>
        </div>
      </aside>

      <div className="app-main">
        <header className="mobile-header">
          <button type="button" className="brand brand-mobile" onClick={() => navigate('dashboard')}>
            <span className="brand-mark">
              <Icon name="spark" size={18} />
            </span>
            <span className="brand-text">
              <strong>VelCapHash</strong>
              <small>AI Creator Studio</small>
            </span>
          </button>
          <div className="mobile-header-actions">
            <button
              type="button"
              className="icon-btn vault-quick"
              onClick={() => navigate('vault')}
              aria-label={`Ideas Vault${vaultCount ? `, ${vaultCount} saved` : ''}`}
            >
              <Icon name="bookmark" size={19} />
              {vaultCount > 0 ? <span className="quick-count">{vaultCount > 99 ? '99+' : vaultCount}</span> : null}
            </button>
            <span className={`status-dot status-dot-${state.tone}`} title={state.label} />
            <button
              type="button"
              className="icon-btn"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="mobile-drawer"
            >
              <Icon name="menu" size={21} />
            </button>
          </div>
        </header>

        <main id="main-content" className="content" tabIndex={-1}>
          {children}
          <footer className="app-footer">
            <span>VelCapHash AI Creator Growth Studio</span>
            <span>AI drafts, clearly labelled · No auto-publishing</span>
          </footer>
        </main>

        <nav className="bottom-nav" aria-label="Mobile primary">
          {BOTTOM_ITEMS.map((id) => {
            const item = NAV_ITEMS.find((entry) => entry.id === id);
            return (
              <button
                key={id}
                type="button"
                className={`bottom-item ${page === id ? 'is-active' : ''}`}
                onClick={() => navigate(id)}
                aria-current={page === id ? 'page' : undefined}
              >
                <Icon name={item.icon} size={19} />
                <span>{item.short}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {drawerOpen ? (
        <div className="drawer-layer" role="presentation">
          <button
            type="button"
            className="drawer-scrim"
            aria-label="Close navigation menu"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="drawer" id="mobile-drawer" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div className="drawer-head">
              <span className="brand-text">
                <strong>VelCapHash</strong>
                <small>AI Creator Studio</small>
              </span>
              <button type="button" className="icon-btn" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                <Icon name="close" size={20} />
              </button>
            </div>
            <NavList compact />
            <div className="drawer-foot">
              <div className={`ai-status-row ${state.tone}`}>
                <span className="status-dot" />
                <span>{state.label}</span>
              </div>
              {user ? (
                <p className="drawer-account">
                  {user.name} · {user.email}
                </p>
              ) : null}
              {authRequired && user ? (
                <div className="account-actions">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="key"
                    onClick={() => {
                      setDrawerOpen(false);
                      setPasswordOpen(true);
                    }}
                  >
                    Password
                  </Button>
                  <Button variant="ghost" size="sm" icon="logout" onClick={onLogout}>
                    Sign out
                  </Button>
                </div>
              ) : null}
              <p>API keys stay on your server. This app never publishes for you.</p>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={passwordOpen}
        title="Change password"
        description="Your other sessions will be signed out."
        onClose={() => setPasswordOpen(false)}
      >
        <form onSubmit={submitPassword} className="modal-body">
          <ErrorBanner message={passwordError} onDismiss={() => setPasswordError('')} />
          <label className="field">
            <span>
              Current password <em>*</em>
            </span>
            <input
              type="password"
              value={passwordForm.current}
              onChange={(event) => setPasswordForm({ ...passwordForm, current: event.target.value })}
              autoComplete="current-password"
              required
            />
          </label>
          <label className="field">
            <span>
              New password <em>*</em>
            </span>
            <input
              type="password"
              value={passwordForm.next}
              onChange={(event) => setPasswordForm({ ...passwordForm, next: event.target.value })}
              autoComplete="new-password"
              minLength={10}
              maxLength={200}
              placeholder="At least 10 characters"
              required
            />
          </label>
          <label className="field">
            <span>
              Confirm new password <em>*</em>
            </span>
            <input
              type="password"
              value={passwordForm.confirm}
              onChange={(event) => setPasswordForm({ ...passwordForm, confirm: event.target.value })}
              autoComplete="new-password"
              minLength={10}
              maxLength={200}
              required
            />
          </label>
          <div className="modal-actions">
            <Button variant="secondary" onClick={() => setPasswordOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" icon="key" loading={passwordBusy}>
              Change password
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
