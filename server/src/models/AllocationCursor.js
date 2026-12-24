import mongoose from 'mongoose';

const allocationCursorSchema = new mongoose.Schema({
  service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true, unique: true },
  nextIndex: { type: Number, default: 0, min: 0 }
}, { timestamps: true });

export default mongoose.model('AllocationCursor', allocationCursorSchema);
