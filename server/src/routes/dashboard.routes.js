import { Router } from 'express';
import { getProviderDashboard } from '../services/dashboard.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get('/providers', asyncHandler(async (req, res) => {
  const data = await getProviderDashboard({
    search: req.query.search || '',
    serviceCode: req.query.service || '',
    page: req.query.page || 1,
    limit: req.query.limit || 5
  });

  res.json({
    success: true,
    ...data
  });
}));

export default router;