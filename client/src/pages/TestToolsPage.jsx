import { useCallback, useState } from 'react';
import { adminHeaders, apiRequest } from '../services/api.js';


export default function TestToolsPage() {
  const [token, setToken] = useState('');
  const [providerId, setProviderId] = useState('');
  const [paymentId, setPaymentId] = useState('');
  const [quotaData, setQuotaData] = useState([]);
  const [pending, setPending] = useState([]);
  const [failedNotifications, setFailedNotifications] = useState([]);
  const [paymentHistory, setPaymentHistory] = useState({ payments: [], events: [] });
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const request = (path, options = {}) => apiRequest(path, {
    ...options,
    headers: { ...adminHeaders(token), ...(options.headers || {}) }
  });

  const run = async (label, action) => {
    setBusy(true);
    setMessage(`${label}…`);
    try {
      const result = await action();
      setMessage(`${label}: completed.`);
      return result;
    } catch (error) {
      setMessage(`${label}: ${error.message}`);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const refreshData = useCallback(async () => {
    const [quotasResult, pendingResult, failedResult, historyResult] = await Promise.all([
      request('/test-tools/quotas'),
      request('/test-tools/pending'),
      request('/test-tools/notifications/failed'),
      request('/test-tools/payments/history')
    ]);
    setQuotaData(quotasResult.providers || []);
    setPending(pendingResult.leads || []);
    setFailedNotifications(failedResult.notifications || []);
    setPaymentHistory({ payments: historyResult.payments || [], events: historyResult.events || [] });
    if (!providerId && quotasResult.providers?.length) setProviderId(quotasResult.providers[0]._id);
  }, [token, providerId]);

  async function loadDashboard() {
    await run('Refreshing test data', refreshData);
  }

  async function createTestLead(simulateNotificationFailure = false) {
    const result = await run('Generating test lead', () => request('/test-tools/leads', {
      method: 'POST', body: JSON.stringify({ serviceCode: 'SERVICE_1', simulateNotificationFailure })
    }));
    if (result) await refreshData();
  }

  async function generateBulk(count) {
    const result = await run(`Generating ${count} leads simultaneously`, () => request('/test-tools/leads/bulk', {
      method: 'POST', body: JSON.stringify({ count })
    }));
    if (result) {
      setMessage(`Bulk test: ${result.completed}/${result.requested} succeeded; ${result.failed} failed. Check pending allocations and quotas below.`);
      await refreshData();
    }
  }

  async function createPayment() {
    const result = await run('Creating pending subscription payment', () => request('/test-tools/payments/create', {
      method: 'POST', body: JSON.stringify({ providerId })
    }));
    if (result?.payment) {
      setPaymentId(result.payment._id);
      await refreshData();
    }
  }

  async function simulatePayment(status, duplicate = false, invalidSignature = false) {
    if (!paymentId) {
      setMessage('Create a pending payment first.');
      return;
    }
    const result = await run('Simulating payment webhook', () => request('/test-tools/payments/simulate', {
      method: 'POST', body: JSON.stringify({ paymentId, status, duplicate, invalidSignature })
    }));
    if (result) {
      const first = result.result?.first;
      const second = result.result?.second;
      setMessage(first?.message || 'Webhook request completed.');
      if (second) setMessage(`${first?.message || 'First delivery processed.'} Second delivery: ${second.message}`);
      await refreshData();
    }
  }

  async function retryAllocation(leadId) {
    const result = await run('Retrying pending allocation', () => request(`/test-tools/retry-allocation/${leadId}`, { method: 'POST' }));
    if (result) await refreshData();
  }

  async function retryNotification(notificationId) {
    const result = await run('Retrying notification', () => request(`/test-tools/retry-notification/${notificationId}`, { method: 'POST' }));
    if (result) await refreshData();
  }

  async function toggleProvider(provider) {
    const result = await run(`Updating ${provider.name}`, () => request(`/test-tools/providers/${provider._id}/status`, {
      method: 'PATCH', body: JSON.stringify({ isActive: !provider.isActive })
    }));
    if (result) await refreshData();
  }

  return (
    <section className="test-page">
      <div className="page-heading-row"><div><span className="eyebrow">ADMINISTRATIVE SIMULATOR</span><h1>Testing tools</h1><p>Exercise lead distribution, quota enforcement, payment webhooks and recovery flows.</p></div><span className="protected-label">🔒 Protected</span></div>
      <div className="notice warning">This page requires the protected testing token configured on the server. Never expose a production admin token in a public frontend build.</div>
      <div className="token-row"><label className="field"><span>Testing bearer token</span><input type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Enter TEST_TOOLS_TOKEN" /></label><button className="button secondary" onClick={loadDashboard} disabled={busy || !token}>Connect & load data</button></div>
      {message && <div className="notice info" role="status">{message}</div>}

      <div className="test-grid">
        <article className="tool-card"><div className="tool-title"><span className="tool-icon">↗</span><div><h2>Lead generation</h2><p>Generate one or multiple enquiries to exercise allocation.</p></div></div>
          <div className="button-row"><button className="button primary" disabled={busy || !token} onClick={() => createTestLead(false)}>Generate test lead</button><button className="button secondary" disabled={busy || !token} onClick={() => createTestLead(true)}>Generate lead + fail notification</button></div>
          <div className="button-row"><button className="button secondary" disabled={busy || !token} onClick={() => generateBulk(10)}>Generate 10 simultaneously</button><button className="button secondary" disabled={busy || !token} onClick={() => generateBulk(20)}>Generate 20 simultaneously</button></div>
        </article>

        <article className="tool-card"><div className="tool-title"><span className="tool-icon">₹</span><div><h2>Subscription & webhooks</h2><p>Create a pending payment, then simulate the gateway callback.</p></div></div>
          <label className="field"><span>Provider</span><select value={providerId} onChange={(event) => setProviderId(event.target.value)}><option value="">Choose provider</option>{quotaData.map((provider) => <option value={provider._id} key={provider._id}>{provider.name}</option>)}</select></label>
          <button className="button primary" disabled={busy || !token || !providerId} onClick={createPayment}>Create pending subscription payment</button>
          <label className="field"><span>Payment ID</span><input value={paymentId} onChange={(event) => setPaymentId(event.target.value)} placeholder="Created payment ID appears here" /></label>
          <div className="button-row wrap"><button className="button secondary" disabled={busy || !token || !paymentId} onClick={() => simulatePayment('success')}>Successful payment</button><button className="button secondary" disabled={busy || !token || !paymentId} onClick={() => simulatePayment('failed')}>Failed payment</button></div>
          <div className="button-row wrap"><button className="button secondary" disabled={busy || !token || !paymentId} onClick={() => simulatePayment('success', true)}>Duplicate webhook</button><button className="button danger-outline" disabled={busy || !token || !paymentId} onClick={() => simulatePayment('success', false, true)}>Invalid signature</button></div>
        </article>
      </div>

      <div className="section-header"><div><h2>Provider quotas</h2><p>Toggle activity to test mandatory-provider pending allocations.</p></div><button className="button small secondary" disabled={busy || !token} onClick={loadDashboard}>Refresh</button></div>
      <div className="table-wrap"><table><thead><tr><th>Provider</th><th>Status</th><th>Usage</th><th>Remaining</th><th>Subscription</th><th>Test action</th></tr></thead><tbody>
        {quotaData.map((provider) => <tr key={provider._id}><td><strong>{provider.name}</strong></td><td><span className={`status-tag ${provider.isActive ? 'active' : 'inactive'}`}>{provider.isActive ? 'Active' : 'Inactive'}</span></td><td>{provider.monthlyUsage} / {provider.quotaLimit}</td><td>{provider.remainingQuota}</td><td>{provider.subscriptionStatus}</td><td><button className="text-button" disabled={busy} onClick={() => toggleProvider(provider)}>{provider.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>)}
        {!quotaData.length && <tr><td colSpan="6" className="empty-cell">Connect with the testing token to load provider data.</td></tr>}
      </tbody></table></div>

      <div className="two-column-sections">
        <section><div className="section-header"><div><h2>Pending allocations</h2><p>Leads waiting for all three required providers.</p></div></div>
          <div className="stack-list">{pending.map((lead) => <div className="list-card" key={lead._id}><div><strong>{lead.customerName}</strong><span>{lead.mobileNumber} · {lead.service?.name}</span><small>{lead.allocationReason}</small></div><button className="button small secondary" disabled={busy} onClick={() => retryAllocation(lead._id)}>Retry</button></div>)}{!pending.length && <div className="empty-state">No pending allocations.</div>}</div>
        </section>
        <section><div className="section-header"><div><h2>Failed notifications</h2><p>Retry delivery without duplicating assignments.</p></div></div>
          <div className="stack-list">{failedNotifications.map((item) => <div className="list-card" key={item._id}><div><strong>{item.provider?.name || item.recipient}</strong><span>{item.lead?.customerName} · {item.lead?.mobileNumber}</span><small>{item.lastError}</small></div><button className="button small secondary" disabled={busy} onClick={() => retryNotification(item._id)}>Retry</button></div>)}{!failedNotifications.length && <div className="empty-state">No failed notifications.</div>}</div>
        </section>
      </div>

      <div className="section-header"><div><h2>Payment event history</h2><p>Includes successful, failed, duplicate and rejected webhook events.</p></div></div>
      <div className="table-wrap"><table><thead><tr><th>Event ID</th><th>Type</th><th>Signature</th><th>Processing</th><th>Created</th></tr></thead><tbody>{paymentHistory.events.map((event) => <tr key={event._id}><td className="mono">{event.eventId}</td><td>{event.eventType}</td><td>{event.signatureValid ? 'Valid' : 'Invalid'}</td><td>{event.processingStatus}</td><td>{new Date(event.createdAt).toLocaleString()}</td></tr>)}{!paymentHistory.events.length && <tr><td colSpan="5" className="empty-cell">No webhook events recorded yet.</td></tr>}</tbody></table></div>
    </section>
  );
}
