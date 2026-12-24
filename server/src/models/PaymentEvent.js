import mongoose from 'mongoose';

const paymentEventSchema = new mongoose.Schema({
  eventId: { type: String, required: true },
  // The first accepted delivery uses the provider's eventId as its idempotencyKey.
  // Duplicate/rejected delivery attempts receive their own audit key.
  idempotencyKey: { type: String, required: true, unique: true },
  payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
  eventType: { type: String, required: true },
  signatureValid: { type: Boolean, required: true },
  processingStatus: { type: String, enum: ['processed', 'duplicate', 'rejected', 'ignored'], required: true },
  payload: { type: mongoose.Schema.Types.Mixed, default: {} },
  message: { type: String, default: null }
}, { timestamps: true });

paymentEventSchema.index({ payment: 1, createdAt: -1 });
paymentEventSchema.index({ eventId: 1, createdAt: -1 });

export default mongoose.model('PaymentEvent', paymentEventSchema);
