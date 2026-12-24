import { Router } from 'express';
import { processPaymentWebhook } from '../services/payment.service.js';

const router = Router();

router.post('/payment-success', async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({ success: false, message: 'Expected raw JSON webhook body.' });
    }
    const result = await processPaymentWebhook(req.body, req.get('x-webhook-signature'));
    return res.status(result.status || (result.accepted ? 200 : 400)).json({ success: result.accepted, ...result });
  } catch (error) {
    return next(error);
  }
});

export default router;
