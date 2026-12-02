import mongoose from 'mongoose';

const activityLogSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  actorName: { type: String, default: 'System' },
  action: { type: String, required: true },
  description: { type: String, required: true },
  entityType: { type: String, enum: ['Bus', 'Driver', 'Trip', 'User', 'System'], default: 'System' },
  entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

activityLogSchema.index({ createdAt: -1 });
export default mongoose.models.ActivityLog || mongoose.model('ActivityLog', activityLogSchema);
