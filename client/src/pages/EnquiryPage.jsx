import { useEffect, useState } from 'react';
import { apiRequest } from '../services/api.js';

const initialForm = { customerName: '', mobileNumber: '', city: '', serviceCode: 'SERVICE_1', description: '' };

export default function EnquiryPage() {
  const [form, setForm] = useState(initialForm);
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    apiRequest('/services').then((data) => setServices(data.services || [])).catch(() => setServices([
      { code: 'SERVICE_1', name: 'Service 1' },
      { code: 'SERVICE_2', name: 'Service 2' },
      { code: 'SERVICE_3', name: 'Service 3' }
    ]));
  }, []);

  function update(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setNotice(null);
    try {
      const data = await apiRequest('/leads', { method: 'POST', body: JSON.stringify(form) });
      setNotice({ type: data.lead.allocationStatus === 'allocated' ? 'success' : 'warning', text: data.message });
      setForm(initialForm);
    } catch (error) {
      setNotice({ type: 'error', text: error.message });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="split-layout">
      <div className="intro-panel">
        <span className="eyebrow">FIND THE RIGHT PROFESSIONAL</span>
        <h1>Tell us what you need. We'll connect you.</h1>
        <p>Share a few details about your requirement. Prowider routes your enquiry to three eligible service providers automatically.</p>
        <div className="feature-list">
          <div><span className="feature-icon">01</span><span><strong>One simple request</strong><small>Submit your requirement in one place.</small></span></div>
          <div><span className="feature-icon">02</span><span><strong>Smart distribution</strong><small>Eligible providers are selected automatically.</small></span></div>
          <div><span className="feature-icon">03</span><span><strong>Quick follow-up</strong><small>Your enquiry is shared with the assigned providers.</small></span></div>
        </div>
      </div>

      <div className="form-card">
        <div className="card-heading"><div><span className="eyebrow">CUSTOMER ENQUIRY</span><h2>Request a service</h2></div><span className="step-pill">FREE REQUEST</span></div>
        {notice && <div className={`notice ${notice.type}`} role="status">{notice.text}</div>}
        <form onSubmit={submit} className="form-grid">
          <label className="field full"><span>Full name</span><input name="customerName" value={form.customerName} onChange={update} placeholder="Your name" maxLength="100" required /></label>
          <label className="field"><span>Mobile number</span><input name="mobileNumber" value={form.mobileNumber} onChange={update} placeholder="10-digit mobile number" inputMode="numeric" pattern="[0-9]{10}" maxLength="10" required /></label>
          <label className="field"><span>City</span><input name="city" value={form.city} onChange={update} placeholder="Your city" maxLength="100" required /></label>
          <label className="field full"><span>Service type</span><select name="serviceCode" value={form.serviceCode} onChange={update} required>{services.map((service) => <option key={service.code} value={service.code}>{service.name}</option>)}</select></label>
          <label className="field full"><span>Describe your requirement</span><textarea name="description" value={form.description} onChange={update} placeholder="Tell us a little about what you need..." rows="4" maxLength="2000" required /></label>
          <button className="button primary full" type="submit" disabled={loading}>{loading ? 'Submitting…' : 'Submit enquiry'} <span>→</span></button>
        </form>
        <p className="form-footnote">By submitting, you agree that your enquiry details may be shared with relevant service providers.</p>
      </div>
    </section>
  );
}
