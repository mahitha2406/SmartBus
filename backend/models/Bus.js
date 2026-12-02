import mongoose from 'mongoose';

const pointSchema = new mongoose.Schema({
  name: String, latitude: Number, longitude: Number, order: Number
}, { _id: false });

const busSchema = new mongoose.Schema({
  busNumber: { type: String, required: true, unique: true, trim: true },
  route: { type: String, required: true, trim: true },
  startPoint: { type: String, default: '' },
  destination: { type: String, default: 'Sathyabama University' },
  assignedDriver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  capacity: { type: Number, default: 50, min: 1 },
  availableSeats: { type: Number, default: 50, min: 0 },
  routeStops: { type: [pointSchema], default: [] },
  routePath: { type: [[Number]], default: [] },
  location: {
    latitude: { type: Number, default: null },
    longitude: { type: Number, default: null },
    accuracy: Number
  },
  tripActive: { type: Boolean, default: false },
  status: { type: String, enum: ['Not Started', 'On Route', 'Delayed', 'Completed', 'Offline'], default: 'Not Started' },
  lastGpsAt: { type: Date, default: null },
  estimatedArrivalMinutes: { type: Number, default: null },
  delayMinutes: { type: Number, default: 0 },
  lastReachedStop: { type: String, default: '' },
  archived: { type: Boolean, default: false, index: true },
  archivedAt: { type: Date, default: null },
  deletionReason: { type: String, default: '' },
  deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
}, { timestamps: true });

export default mongoose.models.Bus || mongoose.model('Bus', busSchema);
