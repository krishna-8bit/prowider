import mongoose from 'mongoose';

const providerSchema = new mongoose.Schema({
  providerNumber: { type: Number, required: true, unique: true, min: 1, max: 8 },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, trim: true, lowercase: true },
  services: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true }],
  quotaLimit: { type: Number, default: 10, min: 0 },
  monthlyUsage: { type: Number, default: 0, min: 0 },
  quotaMonth: { type: String, required: true },
  isActive: { type: Boolean, default: true },
  subscriptionStatus: { type: String, enum: ['inactive', 'pending', 'active'], default: 'inactive' },
  subscriptionUpdatedAt: { type: Date, default: null }
}, { timestamps: true });

providerSchema.index({ isActive: 1, providerNumber: 1 });

export default mongoose.model('Provider', providerSchema);
