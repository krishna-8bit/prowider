import mongoose from 'mongoose';

const leadAssignmentSchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  provider: { type: mongoose.Schema.Types.ObjectId, ref: 'Provider', required: true },
  assignedAt: { type: Date, default: Date.now }
}, { timestamps: true });

leadAssignmentSchema.index({ lead: 1, provider: 1 }, { unique: true, name: 'unique_lead_provider_assignment' });
leadAssignmentSchema.index({ provider: 1, assignedAt: -1 });

export default mongoose.model('LeadAssignment', leadAssignmentSchema);
