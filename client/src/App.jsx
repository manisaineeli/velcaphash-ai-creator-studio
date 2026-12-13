import { Component, useEffect, useMemo, useRef, useState } from 'react';
import { Layout } from './components/Layout.jsx';
import { Icon } from './components/ui.jsx';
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

const PAGES = new Set(['dashboard', 'viral', 'story', 'reel', 'thumbnails', 'vault', 'setup']);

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
          <p>Your saved Ideas Vault is stored separately in this browser. Reload to try again.</p>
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
  const [stats, setStats] = useState(() => readStats());
  const [toasts, setToasts] = useState([]);
  const toastId = useRef(0);
  const vault = useVault();

  function navigate(next) {
    const target = PAGES.has(next) ? next : 'dashboard';
    if (window.location.hash !== `#/${target}`) {
      window.location.hash = `#/${target}`;
    }
    setPage(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  useEffect(() => {
    function onHashChange() {
      setPage(pageFromHash());
      window.scrollTo({ top: 0 });
    }
    window.addEventListener('hashchange', onHashChange);
    if (!window.location.hash) window.location.hash = '#/dashboard';
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  async function refreshStatus() {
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
  }

  useEffect(() => {
    refreshStatus();
    // Status is a configuration read only; it never calls an AI provider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function notify(message, tone = 'success') {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4200);
  }

  function recordStat(key) {
    const next = bumpStat(key);
    if (next) setStats(next);
  }

  function openStory(tab = 'script', seed = null) {
    setStoryRequest({ tab, seed, nonce: Date.now() });
    navigate('story');
  }

  function saveIdea(entry) {
    const item = vault.addItem({ ...entry, createdAt: entry.createdAt || new Date().toISOString() });
    if (item) notify(`${item.type === 'script' ? 'Script' : 'Idea'} saved to your vault`);
    else notify('That item could not be saved.', 'error');
    return item;
  }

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
    }),
    // Values are intentionally rebuilt when the state they depend on changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page, status, statusError, statusLoading, vault.items, stats, storyRequest],
  );

  let content;
  switch (page) {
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
    case 'dashboard':
    default:
      content = <Dashboard />;
      break;
  }

  return (
    <StudioContext.Provider value={contextValue}>
      <Layout page={page} navigate={navigate} vaultCount={vault.items.length} status={status}>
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
