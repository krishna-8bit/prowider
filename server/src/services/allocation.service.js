import mongoose from 'mongoose';
import Service from '../models/Service.js';
import Provider from '../models/Provider.js';
import Lead from '../models/Lead.js';
import LeadAssignment from '../models/LeadAssignment.js';
import AllocationCursor from '../models/AllocationCursor.js';
import Notification from '../models/Notification.js';
import { currentQuotaMonth } from '../utils/month.js';
import { deliverNotificationsForLead } from './notification.service.js';

const RULES = {
  SERVICE_1: { mandatory: [1], rotating: [2, 3, 4] },
  SERVICE_2: { mandatory: [5], rotating: [6, 7, 8] },
  SERVICE_3: { mandatory: [1, 4], rotating: [2, 3, 5, 6, 7, 8] }
};

class AllocationRaceError extends Error {
  constructor() {
    super('Provider quota changed during allocation. Please retry.');
    this.code = 'ALLOCATION_RACE';
  }
}

function pending(lead, reason, session) {
  lead.allocationStatus = 'pending';
  lead.allocationReason = reason;
  return lead.save({ session });
}

async function allocateLeadInTransaction(lead, session) {
  const month = currentQuotaMonth();
  await Provider.updateMany(
    { quotaMonth: { $ne: month } },
    { $set: { monthlyUsage: 0, quotaMonth: month } },
    { session }
  );

  const service = await Service.findById(lead.service).session(session);
  if (!service || !RULES[service.code]) {
    return pending(lead, 'No allocation rules are configured for this service.', session);
  }

  const rule = RULES[service.code];
  const providerNumbers = [...rule.mandatory, ...rule.rotating];
  const providers = await Provider.find({ providerNumber: { $in: providerNumbers } })
    .session(session)
    .sort({ providerNumber: 1 });
  const byNumber = new Map(providers.map((provider) => [provider.providerNumber, provider]));

  for (const number of rule.mandatory) {
    const provider = byNumber.get(number);
    if (!provider) return pending(lead, `Mandatory Provider ${number} is missing.`, session);
    if (!provider.isActive) return pending(lead, `Mandatory Provider ${number} is inactive.`, session);
    if (provider.monthlyUsage >= provider.quotaLimit) {
      return pending(lead, `Mandatory Provider ${number} has exhausted the monthly quota.`, session);
    }
  }

  let cursor = await AllocationCursor.findOne({ service: service._id }).session(session);
  if (!cursor) {
    [cursor] = await AllocationCursor.create([{ service: service._id, nextIndex: 0 }], { session });
  }
  const startIndex = cursor.nextIndex % rule.rotating.length;
  const chosenRotating = [];
  const chosenIndexes = [];

  for (let step = 0; step < rule.rotating.length && chosenRotating.length < 3 - rule.mandatory.length; step += 1) {
    const index = (startIndex + step) % rule.rotating.length;
    const provider = byNumber.get(rule.rotating[index]);
    if (!provider || !provider.isActive || provider.monthlyUsage >= provider.quotaLimit) continue;
    chosenRotating.push(provider);
    chosenIndexes.push(index);
  }

  const requiredRotatingCount = 3 - rule.mandatory.length;
  if (chosenRotating.length !== requiredRotatingCount) {
    return pending(lead, `Not enough active providers with available quota. Required ${requiredRotatingCount} rotating provider(s), found ${chosenRotating.length}.`, session);
  }

  const selected = [
    ...rule.mandatory.map((number) => byNumber.get(number)),
    ...chosenRotating
  ].sort((a, b) => a.providerNumber - b.providerNumber);

  // Each quota reservation is conditional and part of the same transaction as assignments.
  // If any reservation loses a race, abort and retry the complete transaction.
  for (const provider of selected) {
    const reserved = await Provider.findOneAndUpdate(
      {
        _id: provider._id,
        isActive: true,
        quotaMonth: month,
        $expr: { $lt: ['$monthlyUsage', '$quotaLimit'] }
      },
      { $inc: { monthlyUsage: 1 } },
      { new: true, session }
    );
    if (!reserved) throw new AllocationRaceError();
  }

  const lastChosenIndex = chosenIndexes[chosenIndexes.length - 1];
  cursor.nextIndex = (lastChosenIndex + 1) % rule.rotating.length;
  await cursor.save({ session });

  const assignmentDocs = selected.map((provider) => ({ lead: lead._id, provider: provider._id }));
  const assignments = await LeadAssignment.insertMany(assignmentDocs, { session, ordered: true });
  const notificationDocs = assignments.map((assignment, index) => ({
    lead: lead._id,
    assignment: assignment._id,
    provider: selected[index]._id,
    recipient: selected[index].email,
    status: 'pending'
  }));
  await Notification.insertMany(notificationDocs, { session, ordered: true });

  lead.allocationStatus = 'allocated';
  lead.allocationReason = null;
  await lead.save({ session });
  return lead;
}

async function runAllocationTransaction(work) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const session = await mongoose.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      }, {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary'
      });
      return result;
    } catch (error) {
      if (error.code === 11000) throw error;
      if (error.code === 'ALLOCATION_RACE' && attempt < 4) continue;
      throw error;
    } finally {
      await session.endSession();
    }
  }
  throw new Error('Could not allocate lead after multiple concurrent retries.');
}

export async function createLeadAndAllocate(input, { isTestLead = false, simulateNotificationFailure = false } = {}) {
  const service = await Service.findOne({ code: input.serviceCode });
  if (!service) {
    const error = new Error('Please select a valid service.');
    error.status = 400;
    throw error;
  }

  const lead = await runAllocationTransaction(async (session) => {
    const [created] = await Lead.create([{
      customerName: input.customerName,
      mobileNumber: input.mobileNumber,
      city: input.city,
      service: service._id,
      description: input.description,
      isTestLead
    }], { session });
    return allocateLeadInTransaction(created, session);
  });

  if (lead.allocationStatus === 'allocated') {
    const notificationResults = await deliverNotificationsForLead(lead._id, {
      forceFailure: simulateNotificationFailure
    });
    return { lead, notificationResults };
  }
  return { lead, notificationResults: [] };
}

export async function retryPendingLeadAllocation(leadId) {
  const lead = await runAllocationTransaction(async (session) => {
    const existing = await Lead.findById(leadId).session(session);
    if (!existing) {
      const error = new Error('Lead not found.');
      error.status = 404;
      throw error;
    }
    if (existing.allocationStatus !== 'pending') return existing;
    existing.allocationStatus = 'allocating';
    await existing.save({ session });
    return allocateLeadInTransaction(existing, session);
  });

  if (lead.allocationStatus === 'allocated') {
    await deliverNotificationsForLead(lead._id);
  }
  return lead;
}

export async function getAllocationRules() {
  return RULES;
}
