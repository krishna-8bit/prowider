import { Router } from 'express';
import Service from '../models/Service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.get('/', asyncHandler(async (req, res) => {
  const services = await Service.find({}).sort({ code: 1 }).lean();
  res.json({ success: true, services });
}));

export default router;
