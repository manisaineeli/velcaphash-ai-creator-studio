import { useMemo, useRef, useState } from 'react';
import { useStudio } from '../lib/context.js';
import { downloadBlob } from '../lib/media.js';
import { exportVault, parseImport } from '../lib/storage.js';
import {
  Badge,
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorBanner,
  Icon,
  Modal,
  Notice,
  SectionHeader,
} from '../components/ui.jsx';

const TYPE_LABELS = {
  idea: 'Idea',
  topic: 'Topic',
  script: 'Script',
  trend: 'Trend',
  optimization: 'Reel pack',
  custom: 'Custom',
};

const FILTERS = ['all', 'idea', 'topic', 'script', 'trend', 'optimization', 'custom'];

function formatDate(value) {
  try {
    return new Intl.DateTimeFormat('en', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  } catch {
    return '';
  }
}

function itemToText(item) {
  return [item.title, item.summary, item.body].filter(Boolean).join('\n\n');
}

export function IdeasVault() {
  const { vault, notify, openStory } = useStudio();
  const importInput = useRef(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [custom, setCustom] = useState({ title: '', note: '' });
  const [customError, setCustomError] = useState('');
  const [importError, setImportError] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const [expanded, setExpanded] = useState(null);

  const counts = useMemo(() => {
    const result = { all: vault.items.length };
    for (const item of vault.items) result[item.type] = (result[item.type] || 0) + 1;
    return result;
  }, [vault.items]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return vault.items.filter((item) => {
      if (filter !== 'all' && item.type !== filter) return false;
      if (!needle) return true;
      return `${item.title} ${item.summary} ${item.body}`.toLowerCase().includes(needle);
    });
  }, [vault.items, filter, query]);

  function addCustom(event) {
    event.preventDefault();
    if (!custom.title.trim()) {
      setCustomError('Add a title for your idea.');
      return;
    }
    setCustomError('');
    vault.addItem({
      type: 'custom',
      title: custom.title.trim(),
      summary: custom.note.trim().slice(0, 1200),
      body: custom.note.trim(),
      payload: { title: custom.title.trim(), note: custom.note.trim() },
      source: 'Added manually',
    });
    setCustom({ title: '', note: '' });
    notify('Custom idea saved to your vault');
  }

  function confirmDelete() {
    if (!pendingDelete) return;
    vault.removeItem(pendingDelete.id);
    notify(`Deleted “${pendingDelete.title}”`, 'info');
    setPendingDelete(null);
  }

  function exportAll() {
    if (!vault.items.length) return;
    const blob = new Blob([exportVault(vault.items)], { type: 'application/json' });
    downloadBlob(blob, `velcaphash-ideas-vault-${new Date().toISOString().slice(0, 10)}.json`);
    notify('Vault exported as JSON');
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setImportError('Import file must be 5MB or smaller.');
      return;
    }
    setImportError('');
    try {
      const text = await file.text();
      const parsed = parseImport(text);
      const added = vault.importItems(parsed);
      notify(added ? `${added} idea${added === 1 ? '' : 's'} imported` : 'No new ideas to import (duplicates skipped)', added ? 'success' : 'info');
    } catch (error) {
      setImportError(error.message || 'The import file could not be read.');
    }
  }

  function useInScript(item) {
    // Script Studio accepts up to 5,000 characters; trim large vault notes
    // here instead of letting the server reject the prefill.
    const idea = (item.body || [item.title, item.summary].filter(Boolean).join('\n\n') || item.title)
      .slice(0, 5000);
    openStory('script', {
      idea,
      title: item.title,
      source: 'Ideas Vault',
    });
  }

  return (
    <div className="page">
      <SectionHeader
        eyebrow="YOUR LIBRARY"
        title="Ideas Vault"
        description="Save AI ideas and scripts, add your own, and send anything straight into Script Studio. Stored in this browser with JSON export and import."
        actions={
          <div className="header-action-group">
            <Button variant="secondary" size="sm" icon="download" onClick={exportAll} disabled={!vault.items.length}>
              Export JSON
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="upload"
              onClick={() => importInput.current?.click()}
            >
              Import
            </Button>
            <input
              ref={importInput}
              type="file"
              accept="application/json,.json"
              onChange={importFile}
              hidden
            />
          </div>
        }
      />

      {vault.storageError ? (
        <Notice tone="warning" title="Browser storage is unavailable" icon="alert">
          This browser is blocking localStorage (private mode or storage restrictions). You can still use
          the session, but items may not persist after closing the tab. Export before leaving.
        </Notice>
      ) : null}

      <div className="vault-toolbar">
        <label className="search-field">
          <Icon name="search" size={17} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search titles, notes and scripts…"
            aria-label="Search saved ideas"
          />
          {query ? (
            <button type="button" className="icon-btn" onClick={() => setQuery('')} aria-label="Clear search">
              <Icon name="close" size={15} />
            </button>
          ) : null}
        </label>
        <div className="filter-row" role="group" aria-label="Filter by type">
          {FILTERS.map((type) => (
            <button
              type="button"
              key={type}
              className={`filter-chip ${filter === type ? 'is-active' : ''}`}
              onClick={() => setFilter(type)}
              aria-pressed={filter === type}
            >
              {type === 'all' ? 'All' : TYPE_LABELS[type]}
              <span>{counts[type] || 0}</span>
            </button>
          ))}
        </div>
      </div>

      <ErrorBanner message={importError} onDismiss={() => setImportError('')} />

      <div className="vault-layout">
        <div className="vault-list">
          {filtered.length ? (
            filtered.map((item) => (
              <Card className="vault-item" key={item.id}>
                <div className="vault-item-head">
                  <span className={`vault-type vault-type-${item.type}`}>{TYPE_LABELS[item.type] || item.type}</span>
                  <span className="vault-date">{formatDate(item.createdAt)}</span>
                </div>
                <h3>{item.title}</h3>
                {item.summary ? <p className="vault-summary">{item.summary}</p> : null}
                <div className="vault-source">{item.source}</div>
                <div className="card-actions">
                  <CopyButton text={itemToText(item)} />
                  <Button variant="ghost" size="sm" icon="spark" onClick={() => useInScript(item)}>
                    Use in Script Studio
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="eye"
                    onClick={() => setExpanded(expanded === item.id ? null : item.id)}
                    aria-expanded={expanded === item.id}
                  >
                    {expanded === item.id ? 'Hide' : 'View'}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="trash"
                    className="danger-text"
                    onClick={() => setPendingDelete(item)}
                  >
                    Delete
                  </Button>
                </div>
                {expanded === item.id && item.body ? (
                  <pre className="vault-body">{item.body}</pre>
                ) : null}
              </Card>
            ))
          ) : vault.items.length ? (
            <EmptyState
              icon="search"
              title="No matching saves"
              description="Try a different search term or filter."
              compact
            />
          ) : (
            <EmptyState
              icon="bookmark"
              title="Your vault is empty"
              description="Save ideas from Viral Finder, Story Studio or Reel Optimizer, or add your own custom idea on the right."
            />
          )}
        </div>

        <Card className="form-card custom-card">
          <form onSubmit={addCustom}>
            <div className="card-heading">
              <div>
                <div className="eyebrow">MANUAL ENTRY</div>
                <h2>Add a custom idea</h2>
              </div>
              <Icon name="plus" size={20} className="heading-icon" />
            </div>
            <label className="field">
              <span>Title <em>*</em></span>
              <input
                value={custom.title}
                onChange={(event) => setCustom({ ...custom, title: event.target.value })}
                placeholder="e.g. The village that lost its drums"
                maxLength={240}
              />
            </label>
            <label className="field">
              <span>Notes or script <small>optional</small></span>
              <textarea
                rows={8}
                value={custom.note}
                onChange={(event) => setCustom({ ...custom, note: event.target.value })}
                placeholder="Your angle, hook, references, rough script…"
                maxLength={40000}
              />
            </label>
            <ErrorBanner message={customError} onDismiss={() => setCustomError('')} />
            <Button type="submit" icon="plus" full>
              Save custom idea
            </Button>
          </form>
          <div className="vault-info">
            <div>
              <Icon name="shield" size={16} />
              <span>Data stays in this browser. Readable by this site only.</span>
            </div>
            <div>
              <Icon name="download" size={16} />
              <span>Export a JSON file before clearing browser data.</span>
            </div>
            <div>
              <Icon name="refresh" size={16} />
              <span>Legacy local-storage ideas are migrated automatically.</span>
            </div>
          </div>
        </Card>
      </div>

      <Modal
        open={Boolean(pendingDelete)}
        title="Delete this saved item?"
        description="This removes it from your browser vault. Export first if you might need it later."
        onClose={() => setPendingDelete(null)}
      >
        {pendingDelete ? (
          <div className="modal-body">
            <div className="delete-target">
              <span className={`vault-type vault-type-${pendingDelete.type}`}>
                {TYPE_LABELS[pendingDelete.type] || pendingDelete.type}
              </span>
              <strong>{pendingDelete.title}</strong>
            </div>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setPendingDelete(null)}>
                Keep it
              </Button>
              <Button variant="danger" icon="trash" onClick={confirmDelete}>
                Delete permanently
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
