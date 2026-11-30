import mongoose from 'mongoose';
const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus', default: null },
  title: String, message: String, type: { type: String, default: 'info' }, read: { type: Boolean, default: false }
}, { timestamps: true });
export default mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
