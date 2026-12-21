import React, { useEffect, useMemo, useState } from 'react';
import { Globe2, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { api } from '../auth.js';

export function SourcesModal({ onClose, onRefreshed, notify }) {
  const [catalog, setCatalog] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [catTab, setCatTab] = useState('all');
  const [boardName, setBoardName] = useState('');
  const [boardUrl, setBoardUrl] = useState('');
  const [boardProvider, setBoardProvider] = useState('');
  const [error, setError] = useState('');

  async function loadCatalog() {
    setLoading(true);
    setError('');
    try {
      const data = await api('/sources/catalog');
      setCatalog(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCatalog();
  }, []);

  async function handleRefresh() {
    setRefreshing(true);
    setError('');
    try {
      const res = await api('/sources/refresh', { method: 'POST', body: '{}' });
      notify?.(`Refreshed ${res.sources} sources · ${res.records} internships`);
      await loadCatalog();
      onRefreshed?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleAddBoard(e) {
    e.preventDefault();
    setAdding(true);
    setError('');
    try {
      const res = await api('/sources/boards', {
        method: 'POST',
        body: JSON.stringify({
          name: boardName.trim(),
          careers_url: boardUrl.trim(),
          provider: boardProvider.trim(),
        }),
      });
      notify?.(
        res.previewError
          ? `Saved ${res.board.name} (${res.providerId}), preview note: ${res.previewError}`
          : `Added ${res.board.name} via ${res.providerId} (${res.previewCount} roles found)`
      );
      setBoardName('');
      setBoardUrl('');
      setBoardProvider('');
      await loadCatalog();
      onRefreshed?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setAdding(false);
    }
  }

  async function handleRemoveBoard(id) {
    try {
      await api(`/sources/boards/${encodeURIComponent(id)}`, { method: 'DELETE' });
      notify?.('Removed custom board');
      await loadCatalog();
    } catch (e) {
      setError(e.message);
    }
  }

  const filteredProviders = useMemo(() => {
    const list = catalog?.providers || [];
    const q = filterText.trim().toLowerCase();
    return list.filter((p) => {
      if (catTab !== 'all' && p.category !== catTab) return false;
      if (q && !p.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [catalog, filterText, catTab]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal modal-wide eval-modal">
        <button className="modal-close" onClick={onClose} aria-label="Close sources">
          <X size={18} />
        </button>

        <div className="eval-head">
          <div>
            <div className="eyebrow"><Globe2 size={12} /> JOB BOARDS &amp; COMPANY PAGES</div>
            <h2>Connected Internship Sources</h2>
            <p className="eval-sub">
              Public job boards refresh automatically. You can also connect a company careers page URL below.
            </p>
          </div>
          <button className="search-submit" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw size={15} /> {refreshing ? 'Refreshing…' : 'Refresh all sources'}
          </button>
        </div>

        {error && <div className="form-error">{error}</div>}

        {loading && !catalog ? (
          <div className="loading-state">
            <span className="spinner" />
            <p>Loading 207 provider modules…</p>
          </div>
        ) : catalog && (
          <>
            <div className="stats-grid">
              <div><b>{catalog.counts.job_board}</b><small>Job boards</small></div>
              <div><b>{catalog.counts.ats}</b><small>ATS platforms</small></div>
              <div><b>{catalog.counts.company}</b><small>Company APIs</small></div>
              <div><b>{catalog.cachedJobs}</b><small>Cached internships</small></div>
            </div>

            <form className="admin-add form-grid" onSubmit={handleAddBoard}>
              <label>
                Company / Board name
                <input
                  required
                  value={boardName}
                  onChange={(e) => setBoardName(e.target.value)}
                  placeholder="e.g. Razorpay or Acme India"
                />
              </label>
              <label>
                Careers / ATS URL (auto-detected)
                <input
                  value={boardUrl}
                  onChange={(e) => setBoardUrl(e.target.value)}
                  placeholder="https://boards.greenhouse.io/company or https://tenant.darwinbox.in/..."
                />
              </label>
              <label className="span-all">
                Optional explicit provider ID (auto-detected if URL matches)
                <select value={boardProvider} onChange={(e) => setBoardProvider(e.target.value)}>
                  <option value="">Auto-detect from URL</option>
                  {catalog.providers.filter((p) => p.category !== 'retired').map((p) => (
                    <option key={p.id} value={p.id}>{p.id} ({p.category})</option>
                  ))}
                </select>
              </label>
              <button className="search-submit" disabled={adding}>
                <Plus size={15} /> {adding ? 'Testing & adding…' : 'Add zero-auth board'}
              </button>
            </form>

            {catalog.customBoards?.length > 0 && (
              <>
                <h4 className="section-subhead">Your Added Company Boards ({catalog.customBoards.length})</h4>
                <div className="source-status">
                  {catalog.customBoards.map((b) => (
                    <div key={b.id}>
                      <span>{b.name} ({b.provider})</span>
                      <button type="button" onClick={() => handleRemoveBoard(b.id)}>
                        <Trash2 size={12} /> Remove
                      </button>
                      <small>{b.careers_url || 'Explicit provider config'}</small>
                    </div>
                  ))}
                </div>
              </>
            )}

            <h4 className="section-subhead">Live Feed Statuses ({catalog.liveStatuses?.length || 0})</h4>
            <div className="source-status source-status-grid">
              {(catalog.liveStatuses || []).map((s) => (
                <div key={s.id}>
                  <span>{s.source}</span>
                  <b className={`status-${s.status}`}>{s.status}</b>
                  <small>{s.error || `${s.internships ?? 0} internships (${s.received ?? 0} raw)`}</small>
                </div>
              ))}
            </div>

            <div className="sources-catalog-head">
              <h4 className="section-subhead">All {catalog.totalProviders} Supported Providers</h4>
              <div className="sources-filter-row">
                <div className="sources-search">
                  <Search size={13} />
                  <input
                    value={filterText}
                    onChange={(e) => setFilterText(e.target.value)}
                    placeholder="Filter e.g. internshala, darwinbox, keka, workday…"
                  />
                </div>
                <select value={catTab} onChange={(e) => setCatTab(e.target.value)}>
                  <option value="all">All ({catalog.totalProviders})</option>
                  <option value="job_board">Job boards ({catalog.counts.job_board})</option>
                  <option value="ats">ATS ({catalog.counts.ats})</option>
                  <option value="company">Direct company ({catalog.counts.company})</option>
                </select>
              </div>
            </div>

            <div className="provider-chips">
              {filteredProviders.map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`provider-chip ${p.enabledByDefault ? 'active' : ''} ${p.indiaPopular ? 'india' : ''}`}
                  onClick={() => setBoardProvider(p.id)}
                  title={`${p.id} · ${p.category}${p.enabledByDefault ? ' · active by default' : ''}`}
                >
                  <span>{p.id}</span>
                  <small>{p.enabledByDefault ? 'active' : p.category}</small>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
