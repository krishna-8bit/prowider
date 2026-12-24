import mongoose from 'mongoose';

const leadSchema = new mongoose.Schema({
  customerName: { type: String, required: true, trim: true, maxlength: 100 },
  mobileNumber: { type: String, required: true, trim: true },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  allocationStatus: { type: String, enum: ['allocating', 'allocated', 'pending'], default: 'allocating' },
  allocationReason: { type: String, default: null },
  isTestLead: { type: Boolean, default: false }
}, { timestamps: true });

// This is the source-of-truth duplicate rule; it also protects concurrent requests.
leadSchema.index({ mobileNumber: 1, service: 1 }, { unique: true, name: 'unique_mobile_service' });
leadSchema.index({ service: 1, createdAt: -1 });

export default mongoose.model('Lead', leadSchema);
