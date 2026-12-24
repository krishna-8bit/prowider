import { Router } from 'express';
import { createSubscriptionPayment } from '../services/payment.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

router.post('/', asyncHandler(async (req, res) => {
  const { providerId } = req.body || {};
  if (!providerId) throw new HttpError(400, 'providerId is required.');
  const payment = await createSubscriptionPayment(providerId);
  res.status(201).json({
    success: true,
    message: 'Pending payment created. Subscription activates only after a verified webhook.',
    payment
  });
}));

export default router;
