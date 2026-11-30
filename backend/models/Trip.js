import mongoose from 'mongoose';
const tripSchema = new mongoose.Schema({
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus', required: true },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  startedAt: { type: Date, default: Date.now }, endedAt: { type: Date, default: null },
  startLocation: { latitude: Number, longitude: Number }, endLocation: { latitude: Number, longitude: Number },
  status: { type: String, enum: ['Active','Completed','Cancelled'], default: 'Active' }, distanceKm: { type: Number, default: 0 }
}, { timestamps: true });
export default mongoose.models.Trip || mongoose.model('Trip', tripSchema);
