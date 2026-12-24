import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

export default function DashboardPage() {
  const [data, setData] = useState({ providers: [], quotaMonth: '' });
  const [search, setSearch] = useState('');
  const [service, setService] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ search, service, limit: '5' });
      params.set('page', String(page));
      const result = await apiRequest(`/dashboard/providers?${params.toString()}`);
      setData(result);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [search, service, page]);

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, [load]);

  const totalLeads = data.providers.reduce((sum, provider) => sum + provider.totalLeadsReceived, 0);
  const remaining = data.providers.reduce((sum, provider) => sum + provider.remainingQuota, 0);
  const maxPages = Math.max(1, ...data.providers.map((provider) => provider.pagination?.pages || 1));

  function resetFilters() { setPage(1); }

  return (
    <section className="dashboard-page">
      <div className="page-heading-row">
        <div><span className="eyebrow">OPERATIONS OVERVIEW</span><h1>Provider dashboard</h1><p>Lead distribution and monthly quota overview for all providers.</p></div>
        <div className="live-indicator"><span className="pulse-dot" /> Live updates · 3 sec</div>
      </div>
      <div className="stats-grid">
        <div className="stat-card"><span>Providers</span><strong>{data.providers.length || 8}</strong><small>Configured providers</small></div>
        <div className="stat-card"><span>Monthly leads assigned</span><strong>{totalLeads}</strong><small>Across all providers</small></div>
        <div className="stat-card"><span>Remaining capacity</span><strong>{remaining}</strong><small>Available monthly slots</small></div>
        <div className="stat-card"><span>Quota period</span><strong className="period-value">{data.quotaMonth || '—'}</strong><small>Resets each calendar month</small></div>
      </div>

      <div className="toolbar">
        <div className="toolbar-title"><h2>All providers</h2><span>{data.providers.length} providers</span></div>
        <div className="filters"><input value={search} onChange={(event) => { setSearch(event.target.value); resetFilters(); }} placeholder="Search customer, mobile or city…" /><select value={service} onChange={(event) => { setService(event.target.value); resetFilters(); }}><option value="">All services</option><option value="SERVICE_1">Service 1</option><option value="SERVICE_2">Service 2</option><option value="SERVICE_3">Service 3</option></select></div>
      </div>

      {error && <div className="notice error">{error}</div>}
      {loading ? <div className="loading-state">Loading provider dashboard…</div> : (
        <div className="provider-grid">
          {data.providers.map((provider) => {
            return (
              <article className="provider-card" key={provider._id}>
                <div className="provider-top">
                  <div className="provider-avatar">P{provider.providerNumber}</div>
                  <div className="provider-title"><h3>{provider.name}</h3><span>{provider.isActive ? 'Active provider' : 'Inactive provider'}</span></div>
                  <span className={`status-tag ${provider.isActive ? 'active' : 'inactive'}`}>{provider.isActive ? 'Active' : 'Inactive'}</span>
                </div>
                <div className="service-tags">{provider.services.map((item) => <span key={item._id}>{item.name}</span>)}</div>
                <div className="quota-row"><div><small>Monthly usage</small><strong>{provider.totalLeadsReceived} <em>/ {provider.quotaLimit}</em></strong></div><div className="quota-remaining"><small>Remaining</small><strong>{provider.remainingQuota}</strong></div></div>
                <div className="quota-track"><span style={{ width: `${Math.min(100, (provider.totalLeadsReceived / Math.max(1, provider.quotaLimit)) * 100)}%` }} /></div>
                <div className="leads-heading"><strong>Received leads</strong><span>{provider.pagination?.total || 0} total</span></div>
                {provider.leads.length ? <div className="lead-list">{provider.leads.map((lead) => (
                  <div className="lead-row" key={lead.assignmentId}>
                    <div className="lead-main"><strong>{lead.customerName}</strong><span>{lead.mobileNumber} · {lead.city}</span><small>{lead.service?.name} · {formatDate(lead.assignedAt)}</small><p>{lead.description}</p></div>
                  </div>
                ))}</div> : <div className="empty-state compact">No leads match the current filters.</div>}
              </article>
            );
          })}
        </div>
      )}
      {!loading && maxPages > 1 && <div className="pagination dashboard-pagination"><button disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button><span>Page {page} of {maxPages}</span><button disabled={page >= maxPages} onClick={() => setPage(page + 1)}>Next →</button></div>}
      <p className="subtle-note">Dashboard data is loaded from MongoDB. It refreshes automatically every three seconds.</p>
    </section>
  );
}
