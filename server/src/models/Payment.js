import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema({
  provider: { type: mongoose.Schema.Types.ObjectId, ref: 'Provider', required: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR' },
  status: { type: String, enum: ['pending', 'succeeded', 'failed'], default: 'pending' },
  description: { type: String, default: 'Monthly provider subscription' },
  processedAt: { type: Date, default: null }
}, { timestamps: true });

paymentSchema.index({ provider: 1, createdAt: -1 });

export default mongoose.model('Payment', paymentSchema);
