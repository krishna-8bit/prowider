import mongoose from 'mongoose';
import Provider from '../models/Provider.js';
import Service from '../models/Service.js';
import Lead from '../models/Lead.js';
import LeadAssignment from '../models/LeadAssignment.js';
import { currentQuotaMonth } from '../utils/month.js';

export async function getProviderDashboard({ search = '', serviceCode = '', page = 1, limit = 5 } = {}) {
  const month = currentQuotaMonth();
  await Provider.updateMany(
    { quotaMonth: { $ne: month } },
    { $set: { quotaMonth: month, monthlyUsage: 0 } }
  );

  const providers = await Provider.find({})
    .populate('services', 'code name')
    .sort({ providerNumber: 1 });

  let serviceId = null;
  if (serviceCode) {
    const service = await Service.findOne({ code: serviceCode });
    if (!service) {
      const error = new Error('Unknown service filter.');
      error.status = 400;
      throw error;
    }
    serviceId = service._id;
  }

  const leadFilter = { allocationStatus: 'allocated' };
  if (serviceId) leadFilter.service = serviceId;
  if (search.trim()) {
    const expression = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    leadFilter.$or = [
      { customerName: expression },
      { mobileNumber: expression },
      { city: expression },
      { description: expression }
    ];
  }

  const matchingLeads = await Lead.find(leadFilter)
    .populate('service', 'code name')
    .lean();
  const leadById = new Map(matchingLeads.map((lead) => [String(lead._id), lead]));
  const matchingLeadIds = matchingLeads.map((lead) => lead._id);
  const pageNumber = Math.max(1, Number(page) || 1);
  const pageSize = Math.min(50, Math.max(1, Number(limit) || 5));
  const skip = (pageNumber - 1) * pageSize;

  const providerSections = await Promise.all(providers.map(async (provider) => {
    const allAssignments = await LeadAssignment.find({
      provider: provider._id,
      lead: { $in: matchingLeadIds }
    }).sort({ assignedAt: -1 }).lean();

    const allLeads = allAssignments
      .map((assignment) => ({
        assignmentId: assignment._id,
        assignedAt: assignment.assignedAt,
        ...leadById.get(String(assignment.lead))
      }))
      .filter((lead) => lead._id);

    return {
      _id: provider._id,
      providerNumber: provider.providerNumber,
      name: provider.name,
      services: provider.services,
      isActive: provider.isActive,
      subscriptionStatus: provider.subscriptionStatus,
      quotaLimit: provider.quotaLimit,
      totalLeadsReceived: provider.monthlyUsage,
      remainingQuota: Math.max(0, provider.quotaLimit - provider.monthlyUsage),
      leads: allLeads.slice(skip, skip + pageSize),
      pagination: {
        page: pageNumber,
        limit: pageSize,
        total: allLeads.length,
        pages: Math.max(1, Math.ceil(allLeads.length / pageSize))
      }
    };
  }));

  return { providers: providerSections, quotaMonth: month };
}

export async function getPendingLeads() {
  return Lead.find({ allocationStatus: 'pending' })
    .populate('service', 'code name')
    .sort({ createdAt: 1 })
    .lean();
}
