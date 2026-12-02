import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema({
  // null means this is a general announcement visible to all students.
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus', default: null },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, enum: ['info', 'success', 'warning', 'error'], default: 'info' },
  read: { type: Boolean, default: false }
}, { timestamps: true });

notificationSchema.index({ user: 1, createdAt: -1 });
export default mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
