import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Layout } from './components/Layout.jsx';
import { Icon, Spinner } from './components/ui.jsx';
import { StudioContext } from './lib/context.js';
import { api, errorMessage } from './lib/api.js';
import { bumpStat, readStats, useVault } from './lib/storage.js';
import { Dashboard } from './pages/Dashboard.jsx';
import { ViralFinder } from './pages/ViralFinder.jsx';
import { StoryStudio } from './pages/StoryStudio.jsx';
import { ReelOptimizer } from './pages/ReelOptimizer.jsx';
import { ThumbnailStudio } from './pages/ThumbnailStudio.jsx';
import { IdeasVault } from './pages/IdeasVault.jsx';
import { Setup } from './pages/Setup.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { Team } from './pages/Team.jsx';

const PAGES = new Set(['dashboard', 'viral', 'story', 'reel', 'thumbnails', 'vault', 'setup', 'team']);

function pageFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0].trim();
  return PAGES.has(raw) ? raw : 'dashboard';
}

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    console.error('VelCapHash UI error:', error, info);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="fatal-error">
          <div className="empty-icon">
            <Icon name="alert" size={28} />
          </div>
          <h1>Something went wrong in the interface</h1>
          <p>Your Ideas Vault is stored on your account. Reload to try again.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload studio
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [page, setPage] = useState(pageFromHash);
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [statusLoading, setStatusLoading] = useState(false);
  const [storyRequest, setStoryRequest] = useState(null);
  const [stats, setStats] = useState(() => readStats(null));
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);

  const [authLoading, setAuthLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(true);
  const [user, setUser] = useState(null);
  const [usage, setUsage] = useState(null);
  const authRequiredRef = useRef(true);
  const userIdRef = useRef(null);

  const vault = useVault(user?.id || null);

  useEffect(() => {
    userIdRef.current = user?.id || null;
    if (user?.id) setStats(readStats(user.id));
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigate = useCallback((next) => {
    const target = PAGES.has(next) ? next : 'dashboard';
    if (window.location.hash !== `#/${target}`) {
      window.location.hash = `#/${target}`;
    }
    setPage(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    function onHashChange() {
      setPage(pageFromHash());
      window.scrollTo({ top: 0 });
    }
    window.addEventListener('hashchange', onHashChange);
    if (!window.location.hash) window.location.hash = '#/dashboard';
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Bootstrap the session: ask whether accounts are required, then load the
  // current account (the local account in AUTH_REQUIRED=0 dev mode).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const config = await api.authConfig();
        if (cancelled) return;
        const required = config.required !== false;
        setAuthRequired(required);
        authRequiredRef.current = required;
        try {
          const me = await api.me();
          if (!cancelled) {
            setUser(me.user);
            setUsage(me.usage || null);
          }
        } catch {
          if (!cancelled) {
            setUser(null);
            setUsage(null);
          }
        }
      } catch {
        // Backend unreachable: show the sign-in screen once it comes back.
        if (!cancelled) setUser(null);
      } finally {
        if (!cancelled) setAuthLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Any non-auth API call answering 401 means the session expired or the
  // account was disabled. Return to the sign-in screen.
  useEffect(() => {
    function onUnauthorized() {
      if (!authRequiredRef.current) return;
      setUser(null);
      setUsage(null);
    }
    window.addEventListener('velcaphash:unauthorized', onUnauthorized);
    return () => window.removeEventListener('velcaphash:unauthorized', onUnauthorized);
  }, []);

  const handleAuth = useCallback((data) => {
    setUser(data.user);
    setUsage(data.usage || null);
    setAuthLoading(false);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const me = await api.me();
      setUser(me.user);
      setUsage(me.usage || null);
      return me;
    } catch {
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Clear local state either way.
    }
    setUser(null);
    setUsage(null);
    navigate('dashboard');
  }, [navigate]);

  const changePassword = useCallback(async (payload) => {
    await api.changePassword(payload);
    await refreshMe();
  }, [refreshMe]);

  const refreshStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const data = await api.status();
      setStatus(data);
      setStatusError('');
      return data;
    } catch (error) {
      setStatusError(errorMessage(error));
      return null;
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) refreshStatus();
    // Status is a configuration read only; it never calls an AI provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const notify = useCallback((message, tone = 'success') => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  const recordStat = useCallback((key) => {
    const next = bumpStat(key, userIdRef.current);
    if (next) setStats(next);
  }, []);

  const openStory = useCallback(
    (tab = 'script', seed = null) => {
      setStoryRequest({ tab, seed, nonce: Date.now() });
      navigate('story');
    },
    [navigate],
  );

  const saveIdea = useCallback(
    async (entry) => {
      const item = await vault.addItem({
        ...entry,
        createdAt: entry.createdAt || new Date().toISOString(),
      });
      if (item) notify(`${item.type === 'script' ? 'Script' : 'Idea'} saved to your vault`);
      else notify('That item could not be saved to your vault. Check the vault sync message.', 'error');
      return item;
    },
    // vault.addItem is stable; vault object identity changes every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [vault.addItem, notify],
  );

  const contextValue = useMemo(
    () => ({
      page,
      navigate,
      status,
      statusError,
      statusLoading,
      refreshStatus,
      notify,
      vault,
      saveIdea,
      stats,
      recordStat,
      openStory,
      storyRequest,
      user,
      usage,
      authRequired,
      isAdmin: user?.role === 'admin',
      logout,
      refreshMe,
      changePassword,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, status, statusError, statusLoading, vault.items, vault.loading, vault.syncError, stats, storyRequest, user, usage, authRequired],
  );

  if (authLoading) {
    return (
      <div className="auth-screen">
        <div className="auth-card auth-card-loading">
          <span className="brand-mark">
            <Icon name="spark" size={22} />
          </span>
          <Spinner size="lg" label="Opening your studio" />
          <p>Opening your studio…</p>
        </div>
      </div>
    );
  }

  if (authRequired && !user) {
    return (
      <StudioContext.Provider value={contextValue}>
        <AuthPage onAuth={handleAuth} />
        <div className="toast-stack" aria-live="polite" aria-atomic="false">
          {toasts.map((toast) => (
            <div className={`toast toast-${toast.tone}`} key={toast.id} role="status">
              <span>{toast.message}</span>
            </div>
          ))}
        </div>
      </StudioContext.Provider>
    );
  }

  // Members never see the admin page even if they edit the URL hash.
  const effectivePage = page === 'team' && user?.role !== 'admin' ? 'dashboard' : page;

  let content;
  switch (effectivePage) {
    case 'viral':
      content = <ViralFinder />;
      break;
    case 'story':
      content = <StoryStudio request={storyRequest} />;
      break;
    case 'reel':
      content = <ReelOptimizer />;
      break;
    case 'thumbnails':
      content = <ThumbnailStudio />;
      break;
    case 'vault':
      content = <IdeasVault />;
      break;
    case 'setup':
      content = <Setup />;
      break;
    case 'team':
      content = <Team />;
      break;
    case 'dashboard':
    default:
      content = <Dashboard />;
      break;
  }

  return (
    <StudioContext.Provider value={contextValue}>
      <Layout
        page={effectivePage}
        navigate={navigate}
        vaultCount={vault.items.length}
        status={status}
        user={user}
        usage={usage}
        authRequired={authRequired}
        onLogout={logout}
        onChangePassword={changePassword}
      >
        <ErrorBoundary>{content}</ErrorBoundary>
      </Layout>
      <div className="toast-stack" aria-live="polite" aria-atomic="false">
        {toasts.map((toast) => (
          <div className={`toast toast-${toast.tone}`} key={toast.id} role="status">
            <Icon name={toast.tone === 'error' ? 'alert' : toast.tone === 'info' ? 'info' : 'check'} size={17} />
            <span>{toast.message}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => setToasts((current) => current.filter((item) => item.id !== toast.id))}
              aria-label="Dismiss message"
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
    </StudioContext.Provider>
  );
}
