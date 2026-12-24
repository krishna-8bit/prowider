import crypto from 'node:crypto';
import { Router } from 'express';
import { requireTestToken } from '../middleware/requireTestToken.js';
import Provider from '../models/Provider.js';
import Lead from '../models/Lead.js';
import Notification from '../models/Notification.js';
import Payment from '../models/Payment.js';
import PaymentEvent from '../models/PaymentEvent.js';
import { createLeadAndAllocate, retryPendingLeadAllocation } from '../services/allocation.service.js';
import { retryNotification } from '../services/notification.service.js';
import { createSubscriptionPayment, simulatePaymentWebhook } from '../services/payment.service.js';
import { getPendingLeads } from '../services/dashboard.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';
import { currentQuotaMonth } from '../utils/month.js';

const router = Router();
router.use(requireTestToken);

function randomMobileNumber() {
  return `8${String(crypto.randomInt(100000000, 999999999))}`;
}

function sampleLead(serviceCode, index = 0) {
  const cities = ['Visakhapatnam', 'Vijayawada', 'Hyderabad', 'Bengaluru', 'Chennai'];
  return {
    customerName: `Test Customer ${Date.now()}-${index}`,
    mobileNumber: randomMobileNumber(),
    city: cities[index % cities.length],
    serviceCode,
    description: `Automated test enquiry for ${serviceCode}. Please contact the customer.`
  };
}

router.post('/leads', asyncHandler(async (req, res) => {
  const serviceCode = req.body?.serviceCode || 'SERVICE_1';
  const result = await createLeadAndAllocate(sampleLead(serviceCode), {
    isTestLead: true,
    simulateNotificationFailure: Boolean(req.body?.simulateNotificationFailure)
  });
  res.status(201).json({ success: true, result: { lead: result.lead, notificationResults: result.notificationResults } });
}));

router.post('/leads/bulk', asyncHandler(async (req, res) => {
  const count = Number(req.body?.count);
  if (![10, 20].includes(count)) throw new HttpError(400, 'Bulk generation count must be 10 or 20.');
  const serviceCodes = ['SERVICE_1', 'SERVICE_2', 'SERVICE_3'];

  // Promise.allSettled deliberately submits independent requests concurrently to exercise DB contention.
  const results = await Promise.allSettled(Array.from({ length: count }, (_, index) =>
    createLeadAndAllocate(sampleLead(serviceCodes[index % serviceCodes.length], index), {
      isTestLead: true,
      simulateNotificationFailure: Boolean(req.body?.simulateNotificationFailure)
    })
  ));

  const summary = results.map((result, index) => result.status === 'fulfilled'
    ? { index: index + 1, success: true, leadId: result.value.lead._id, allocationStatus: result.value.lead.allocationStatus }
    : { index: index + 1, success: false, error: result.reason.message });

  res.json({
    success: true,
    requested: count,
    completed: summary.filter((item) => item.success).length,
    failed: summary.filter((item) => !item.success).length,
    summary
  });
}));

router.get('/quotas', asyncHandler(async (req, res) => {
  await Provider.updateMany({ quotaMonth: { $ne: currentQuotaMonth() } }, { $set: { quotaMonth: currentQuotaMonth(), monthlyUsage: 0 } });
  const providers = await Provider.find({}).populate('services', 'code name').sort({ providerNumber: 1 }).lean();
  res.json({ success: true, providers: providers.map((provider) => ({
    _id: provider._id,
    name: provider.name,
    providerNumber: provider.providerNumber,
    isActive: provider.isActive,
    quotaLimit: provider.quotaLimit,
    monthlyUsage: provider.monthlyUsage,
    remainingQuota: Math.max(0, provider.quotaLimit - provider.monthlyUsage),
    subscriptionStatus: provider.subscriptionStatus
  })) });
}));

router.get('/pending', asyncHandler(async (req, res) => {
  const leads = await getPendingLeads();
  res.json({ success: true, leads });
}));

router.post('/retry-allocation/:leadId', asyncHandler(async (req, res) => {
  const lead = await retryPendingLeadAllocation(req.params.leadId);
  res.json({ success: true, lead });
}));

router.get('/notifications/failed', asyncHandler(async (req, res) => {
  const notifications = await Notification.find({ status: 'failed' })
    .populate('lead', 'customerName mobileNumber city')
    .populate('provider', 'name email')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({ success: true, notifications });
}));

router.post('/retry-notification/:notificationId', asyncHandler(async (req, res) => {
  const result = await retryNotification(req.params.notificationId);
  if (!result) throw new HttpError(404, 'Notification not found.');
  res.json({ success: true, notification: result });
}));

router.patch('/providers/:providerId/status', asyncHandler(async (req, res) => {
  if (typeof req.body?.isActive !== 'boolean') throw new HttpError(400, 'isActive must be a boolean.');
  const provider = await Provider.findByIdAndUpdate(req.params.providerId, { isActive: req.body.isActive }, { new: true });
  if (!provider) throw new HttpError(404, 'Provider not found.');
  res.json({ success: true, provider });
}));

router.post('/payments/create', asyncHandler(async (req, res) => {
  const payment = await createSubscriptionPayment(req.body?.providerId);
  res.status(201).json({ success: true, payment });
}));

router.post('/payments/simulate', asyncHandler(async (req, res) => {
  const { paymentId, status = 'success', duplicate = false, invalidSignature = false } = req.body || {};
  if (!paymentId) throw new HttpError(400, 'paymentId is required.');
  const result = await simulatePaymentWebhook({ paymentId, status, duplicate, invalidSignature });
  res.json({ success: true, result });
}));

router.get('/payments/history', asyncHandler(async (req, res) => {
  const [payments, events] = await Promise.all([
    Payment.find({}).populate('provider', 'name providerNumber').sort({ createdAt: -1 }).limit(30).lean(),
    PaymentEvent.find({}).sort({ createdAt: -1 }).limit(50).lean()
  ]);
  res.json({ success: true, payments, events });
}));

export default router;
