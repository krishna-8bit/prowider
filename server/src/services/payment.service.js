import crypto from 'node:crypto';
import mongoose from 'mongoose';
import Provider from '../models/Provider.js';
import Payment from '../models/Payment.js';
import PaymentEvent from '../models/PaymentEvent.js';
import { currentQuotaMonth } from '../utils/month.js';

export async function createSubscriptionPayment(providerId) {
  const session = await mongoose.startSession();
  try {
    let payment;
    await session.withTransaction(async () => {
      const provider = await Provider.findById(providerId).session(session);
      if (!provider) {
        const error = new Error('Provider not found.');
        error.status = 404;
        throw error;
      }
      provider.subscriptionStatus = 'pending';
      await provider.save({ session });
      [payment] = await Payment.create([{ provider: provider._id, amount: 499, currency: 'INR' }], { session });
    });
    return payment;
  } finally {
    await session.endSession();
  }
}

export function createWebhookSignature(rawBody) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) throw new Error('PAYMENT_WEBHOOK_SECRET is not configured.');
  return `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
}

function isValidSignature(rawBody, signature) {
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = Buffer.from(createWebhookSignature(rawBody));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

async function recordRejectedWebhook(event, message) {
  // Rejected requests must not reserve a caller-supplied eventId; otherwise an invalid
  // signature could poison a later legitimate event using the same id.
  const eventId = event?.eventId || `rejected_${crypto.randomUUID()}`;
  try {
    await PaymentEvent.create({
      eventId,
      idempotencyKey: `rejected_${crypto.randomUUID()}`,
      payment: null,
      eventType: event?.type || 'unknown',
      signatureValid: false,
      processingStatus: 'rejected',
      payload: event || {},
      message
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

export async function processPaymentWebhook(rawBody, signature) {
  let event;
  try {
    event = JSON.parse(rawBody.toString('utf8'));
  } catch {
    await recordRejectedWebhook(null, 'Webhook body is not valid JSON.');
    return { accepted: false, status: 400, message: 'Invalid JSON payload.' };
  }

  if (!isValidSignature(rawBody, signature)) {
    await recordRejectedWebhook(event, 'Webhook signature validation failed.');
    return { accepted: false, status: 401, message: 'Invalid webhook signature.' };
  }

  if (!event.eventId || !mongoose.Types.ObjectId.isValid(event.paymentId) || !['payment.succeeded', 'payment.failed'].includes(event.type)) {
    await recordRejectedWebhook(event, 'Missing or invalid event fields.');
    return { accepted: false, status: 400, message: 'Invalid webhook event.' };
  }

  const session = await mongoose.startSession();
  try {
    let outcome;
    await session.withTransaction(async () => {
      const existingEvent = await PaymentEvent.findOne({ idempotencyKey: event.eventId }).session(session);
      if (existingEvent) {
        await PaymentEvent.create([{
          eventId: event.eventId,
          idempotencyKey: `duplicate_${crypto.randomUUID()}`,
          payment: existingEvent.payment,
          eventType: event.type,
          signatureValid: true,
          processingStatus: 'duplicate',
          payload: event,
          message: 'Duplicate webhook delivery; no state changes were made.'
        }], { session });
        outcome = { accepted: true, duplicate: true, message: 'Webhook event was already processed. Duplicate delivery recorded.' };
        return;
      }

      const payment = await Payment.findById(event.paymentId).session(session);
      if (!payment) {
        await PaymentEvent.create([{
          eventId: event.eventId,
          idempotencyKey: event.eventId,
          payment: null,
          eventType: event.type,
          signatureValid: true,
          processingStatus: 'ignored',
          payload: event,
          message: 'Payment does not exist.'
        }], { session });
        outcome = { accepted: false, status: 404, message: 'Payment not found.' };
        return;
      }

      await PaymentEvent.create([{
        eventId: event.eventId,
        idempotencyKey: event.eventId,
        payment: payment._id,
        eventType: event.type,
        signatureValid: true,
        processingStatus: 'processed',
        payload: event
      }], { session });

      if (payment.status !== 'pending') {
        outcome = { accepted: true, duplicate: false, message: `Payment is already ${payment.status}; provider was not changed.` };
        return;
      }

      if (event.type === 'payment.succeeded') {
        payment.status = 'succeeded';
        payment.processedAt = new Date();
        await payment.save({ session });
        await Provider.updateOne(
          { _id: payment.provider },
          {
            $set: {
              subscriptionStatus: 'active',
              monthlyUsage: 0,
              quotaMonth: currentQuotaMonth(),
              subscriptionUpdatedAt: new Date()
            }
          },
          { session }
        );
        outcome = { accepted: true, duplicate: false, message: 'Payment verified. Subscription activated and monthly usage reset.' };
      } else {
        payment.status = 'failed';
        payment.processedAt = new Date();
        await payment.save({ session });
        await Provider.updateOne({ _id: payment.provider, subscriptionStatus: 'pending' }, { $set: { subscriptionStatus: 'inactive' } }, { session });
        outcome = { accepted: true, duplicate: false, message: 'Payment marked as failed. Subscription was not activated.' };
      }
    }, {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
      readPreference: 'primary'
    });
    return outcome;
  } catch (error) {
    if (error.code === 11000) {
      // A competing transaction committed the same event first. Record this delivery
      // separately without changing the payment or provider a second time.
      await PaymentEvent.create({
        eventId: event?.eventId || `duplicate_${crypto.randomUUID()}`,
        idempotencyKey: `duplicate_${crypto.randomUUID()}`,
        payment: null,
        eventType: event?.type || 'unknown',
        signatureValid: true,
        processingStatus: 'duplicate',
        payload: event || {},
        message: 'Concurrent duplicate webhook delivery.'
      });
      return { accepted: true, duplicate: true, message: 'Webhook event was already processed. Duplicate delivery recorded.' };
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function simulatePaymentWebhook({ paymentId, status = 'success', duplicate = false, invalidSignature = false }) {
  const eventId = `evt_${crypto.randomUUID()}`;
  const event = {
    eventId,
    paymentId,
    type: status === 'failed' ? 'payment.failed' : 'payment.succeeded'
  };
  const rawBody = Buffer.from(JSON.stringify(event));
  const signature = invalidSignature ? 'sha256=invalid-signature' : createWebhookSignature(rawBody);
  const first = await processPaymentWebhook(rawBody, signature);
  if (!duplicate) return { first };

  const duplicateRawBody = Buffer.from(JSON.stringify(event));
  const second = await processPaymentWebhook(duplicateRawBody, createWebhookSignature(duplicateRawBody));
  return { first, second };
}
