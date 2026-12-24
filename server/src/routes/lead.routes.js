import { Router } from 'express';
import { createLeadAndAllocate } from '../services/allocation.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { HttpError } from '../utils/httpError.js';

const router = Router();

router.post('/', asyncHandler(async (req, res) => {
  const { customerName, mobileNumber, city, serviceCode, description } = req.body || {};
  if (!customerName?.trim() || !city?.trim() || !description?.trim() || !serviceCode) {
    throw new HttpError(400, 'Name, mobile number, city, service type and description are required.');
  }
  if (!/^\d{10}$/.test(String(mobileNumber || ''))) {
    throw new HttpError(400, 'Enter a valid 10-digit mobile number.');
  }
  if (customerName.trim().length > 100 || city.trim().length > 100 || description.trim().length > 2000) {
    throw new HttpError(400, 'One or more fields exceed the allowed length.');
  }

  try {
    const result = await createLeadAndAllocate({
      customerName: customerName.trim(),
      mobileNumber: String(mobileNumber),
      city: city.trim(),
      serviceCode,
      description: description.trim()
    });

    res.status(201).json({
      success: true,
      message: result.lead.allocationStatus === 'allocated'
        ? 'Enquiry submitted and distributed successfully.'
        : 'Enquiry saved. Allocation is pending.',
      lead: result.lead,
      notificationResults: result.notificationResults
    });
  } catch (error) {
    if (error.code === 11000) throw new HttpError(409, 'This mobile number has already submitted an enquiry for this service.');
    throw error;
  }
}));

export default router;
