import mongoose from 'mongoose';

const locationSchema = new mongoose.Schema({
  latitude: Number,
  longitude: Number,
  accuracy: Number
}, { _id: false });

const tripSchema = new mongoose.Schema({
  bus: { type: mongoose.Schema.Types.ObjectId, ref: 'Bus', required: true },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  startedAt: { type: Date, default: Date.now },
  endedAt: { type: Date, default: null },
  startLocation: locationSchema,
  endLocation: locationSchema,
  status: { type: String, enum: ['Active', 'Completed', 'Cancelled'], default: 'Active' },
  distanceKm: { type: Number, default: 0 }
}, { timestamps: true });

tripSchema.index({ bus: 1, status: 1 });
tripSchema.index({ driver: 1, status: 1 });
export default mongoose.models.Trip || mongoose.model('Trip', tripSchema);
