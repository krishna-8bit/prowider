import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  assignment: { type: mongoose.Schema.Types.ObjectId, ref: 'LeadAssignment', required: true, unique: true },
  provider: { type: mongoose.Schema.Types.ObjectId, ref: 'Provider', required: true },
  recipient: { type: String, required: true },
  status: { type: String, enum: ['pending', 'sent', 'failed'], default: 'pending' },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: null },
  sentAt: { type: Date, default: null }
}, { timestamps: true });

notificationSchema.index({ status: 1, updatedAt: 1 });

export default mongoose.model('Notification', notificationSchema);
