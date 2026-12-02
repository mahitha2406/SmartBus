import 'dotenv/config';
import express from 'express';
import http from 'http';
import cors from 'cors';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import User from './models/User.js';
import Bus from './models/Bus.js';
import Trip from './models/Trip.js';
import Notification from './models/Notification.js';
import ActivityLog from './models/ActivityLog.js';
import { protect, allow } from './middleware/auth.js';

const app = express();
const server = http.createServer(app);
const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
  .split(',').map(value => value.trim()).filter(Boolean);
const originAllowed = origin => !origin || origins.includes(origin) ||
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) ||
  /^http:\/\/(192\.168\.|10\.)/.test(origin);

app.use(cors({
  origin(origin, callback) {
    if (originAllowed(origin)) return callback(null, true);
    return callback(new Error('This origin is not allowed by SmartBus CORS.'));
  },
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));

const io = new Server(server, {
  cors: {
    origin(origin, callback) {
      if (originAllowed(origin)) return callback(null, true);
      return callback(new Error('This origin is not allowed by SmartBus Socket.IO CORS.'));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true
  }
});

const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const tokenFor = user => jwt.sign(
  { id: user._id, role: user.role },
  process.env.JWT_SECRET,
  { expiresIn: '7d' }
);
const safeUser = user => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  phone: user.phone,
  assignedBus: user.assignedBus,
  active: user.active
});
const validId = id => mongoose.isValidObjectId(id);
const cleanEmail = email => String(email || '').trim().toLowerCase();

async function logActivity(req, action, description, entityType = 'System', entityId = null, metadata = {}) {
  const entry = await ActivityLog.create({
    actor: req?.user?._id || null,
    actorName: req?.user?.name || 'System',
    action,
    description,
    entityType,
    entityId,
    metadata
  });
  io.emit('activityUpdate', entry);
  return entry;
}

async function publishNotice({ user = null, bus = null, title, message, type = 'info' }) {
  const note = await Notification.create({ user, bus, title, message, type });
  // The notification is stored in MongoDB. General announcements have user=null
  // and are returned to every authenticated student by GET /api/notifications.
  io.emit('notification', note);
  return note;
}

const haversine = (a, b) => {
  const R = 6371;
  const rad = value => value * Math.PI / 180;
  const dLat = rad(b[0] - a[0]);
  const dLon = rad(b[1] - a[1]);
  const x = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

app.get('/', (_req, res) => res.send('SmartBus API is running'));
app.get('/api/health', (_req, res) => res.json({
  ok: true,
  database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
}));

// ---------------- AUTHENTICATION ----------------
app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = cleanEmail(req.body.email);
  const password = String(req.body.password || '');
  const phone = String(req.body.phone || '').trim();

  if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
    return res.status(400).json({ message: 'Enter your name, a valid email and a password of at least 6 characters.' });
  }
  if (await User.findOne({ email })) {
    return res.status(409).json({ message: 'An account with this email already exists.' });
  }
  const user = await User.create({ name, email, password: await bcrypt.hash(password, 12), phone, role: 'student' });
  res.status(201).json({ token: tokenFor(user), user: safeUser(user) });
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = cleanEmail(req.body.email);
  const password = String(req.body.password || '');
  const user = await User.findOne({ email });
  if (!user || !user.active || !(await bcrypt.compare(password, user.password))) {
    return res.status(401).json({ message: 'Incorrect email or password.' });
  }
  res.json({ token: tokenFor(user), user: safeUser(user) });
}));

app.get('/api/auth/me', protect, (req, res) => res.json({ user: safeUser(req.user) }));

// ---------------- BUSES / NOTIFICATIONS ----------------
app.get('/api/buses', protect, asyncRoute(async (_req, res) => {
  const buses = await Bus.find({ archived: { $ne: true } })
    .populate('assignedDriver', 'name phone email')
    .sort({ busNumber: 1 });
  res.json(buses);
}));

app.get('/api/buses/:id', protect, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid bus ID.' });
  const bus = await Bus.findOne({ _id: req.params.id, archived: { $ne: true } })
    .populate('assignedDriver', 'name phone email');
  if (!bus) return res.status(404).json({ message: 'Bus not found.' });
  res.json(bus);
}));

app.get('/api/notifications', protect, asyncRoute(async (req, res) => {
  const filter = req.user.role === 'admin'
    ? {}
    : { $or: [{ user: req.user._id }, { user: null }] };
  res.json(await Notification.find(filter).sort({ createdAt: -1 }).limit(50));
}));

app.patch('/api/notifications/:id/read', protect, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid notification ID.' });
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') {
    filter.$or = [{ user: req.user._id }, { user: null }];
  }
  const note = await Notification.findOneAndUpdate(filter, { read: true }, { new: true });
  if (!note) return res.status(404).json({ message: 'Notification not found.' });
  res.json(note);
}));

// ---------------- DRIVER ----------------
async function getDriverBus(driverId) {
  const activeTrip = await Trip.findOne({ driver: driverId, status: 'Active' }).sort({ startedAt: -1 });
  if (activeTrip) {
    const activeBus = await Bus.findById(activeTrip.bus).populate('assignedDriver', 'name phone');
    if (activeBus && !activeBus.archived) return activeBus;
  }
  return Bus.findOne({ assignedDriver: driverId, archived: { $ne: true } })
    .populate('assignedDriver', 'name phone');
}

app.get('/api/driver/my-bus', protect, allow('driver'), asyncRoute(async (req, res) => {
  res.json(await getDriverBus(req.user._id));
}));

app.post('/api/driver/trip/start', protect, allow('driver'), asyncRoute(async (req, res) => {
  const existingTrip = await Trip.findOne({ driver: req.user._id, status: 'Active' });
  if (existingTrip) return res.status(409).json({ message: 'You already have an active trip.' });

  const bus = await Bus.findOne({ assignedDriver: req.user._id, archived: { $ne: true } });
  if (!bus) return res.status(404).json({ message: 'No bus is assigned to your account.' });
  const activeBusTrip = await Trip.findOne({ bus: bus._id, status: 'Active' });
  if (activeBusTrip) return res.status(409).json({ message: 'A trip is already active for this bus.' });

  const trip = await Trip.create({
    bus: bus._id,
    driver: req.user._id,
    startLocation: bus.location?.latitude != null ? bus.location : undefined
  });
  bus.tripActive = true;
  bus.status = 'On Route';
  await bus.save();

  await publishNotice({
    bus: bus._id,
    title: `${bus.busNumber} trip started`,
    message: `Your bus ${bus.busNumber} has started its trip.`,
    type: 'success'
  });
  io.emit('tripUpdate', { busId: String(bus._id), tripActive: true, status: bus.status, tripId: String(trip._id) });
  res.status(201).json({ trip, bus });
}));

app.post('/api/driver/location', protect, allow('driver'), asyncRoute(async (req, res) => {
  const latitude = Number(req.body.latitude);
  const longitude = Number(req.body.longitude);
  const accuracy = req.body.accuracy == null ? undefined : Number(req.body.accuracy);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
    return res.status(400).json({ message: 'Valid GPS coordinates are required.' });
  }

  const activeTrip = await Trip.findOne({ driver: req.user._id, status: 'Active' }).sort({ startedAt: -1 });
  const bus = activeTrip
    ? await Bus.findOne({ _id: activeTrip.bus, archived: { $ne: true } })
    : await Bus.findOne({ assignedDriver: req.user._id, archived: { $ne: true } });
  if (!bus) return res.status(404).json({ message: 'No bus is assigned to you.' });
  if (!bus.tripActive) return res.status(400).json({ message: 'Start your trip before sharing GPS.' });

  bus.location = { latitude, longitude, accuracy };
  bus.lastGpsAt = new Date();

  const stops = (bus.routeStops || []).filter(stop => Number.isFinite(stop.latitude) && Number.isFinite(stop.longitude));
  let nearest = null;
  let nearestDistance = Infinity;
  for (const stop of stops) {
    const distance = haversine([latitude, longitude], [stop.latitude, stop.longitude]);
    if (distance < nearestDistance) { nearestDistance = distance; nearest = stop; }
  }
  if (nearest && nearestDistance <= 0.15 && bus.lastReachedStop !== nearest.name) {
    bus.lastReachedStop = nearest.name;
    await publishNotice({ bus: bus._id, title: 'Bus reached a stop', message: `${bus.busNumber} has reached ${nearest.name}.`, type: 'success' });
  }

  // Existing project behaviour: ETA is calculated against the college coordinates.
  const collegeLocation = [12.8698, 80.2206];
  const distanceToCollege = haversine([latitude, longitude], collegeLocation);
  bus.estimatedArrivalMinutes = Math.max(1, Math.round((distanceToCollege / 25) * 60));
  await bus.save();

  const payload = {
    busId: String(bus._id),
    busNumber: bus.busNumber,
    location: bus.location,
    lastGpsAt: bus.lastGpsAt,
    estimatedArrivalMinutes: bus.estimatedArrivalMinutes,
    status: bus.status
  };
  io.emit('busLocation', payload);
  res.json({ message: 'GPS location updated.', bus });
}));

app.post('/api/driver/trip/end', protect, allow('driver'), asyncRoute(async (req, res) => {
  const trip = await Trip.findOne({ driver: req.user._id, status: 'Active' }).sort({ startedAt: -1 });
  if (!trip) return res.status(400).json({ message: 'There is no active trip to end.' });
  const bus = await Bus.findById(trip.bus);
  if (!bus) return res.status(404).json({ message: 'The bus connected to this trip was not found.' });

  trip.status = 'Completed';
  trip.endedAt = new Date();
  if (bus.location?.latitude != null) trip.endLocation = bus.location;
  await trip.save();

  bus.tripActive = false;
  bus.status = 'Completed';
  bus.lastReachedStop = '';
  await bus.save();

  await publishNotice({
    bus: bus._id,
    title: `${bus.busNumber} trip completed`,
    message: `${bus.busNumber} has completed its trip.`,
    type: 'info'
  });
  io.emit('tripUpdate', { busId: String(bus._id), tripActive: false, status: bus.status, tripId: String(trip._id) });
  res.json({ message: 'Trip ended successfully.', trip, bus });
}));

// ---------------- ADMIN DASHBOARD DATA ----------------
app.get('/api/admin/data', protect, allow('admin'), asyncRoute(async (_req, res) => {
  const [buses, drivers, students, activeTripDocs, trips, deletedBuses, activity] = await Promise.all([
    Bus.find({ archived: { $ne: true } }).populate('assignedDriver', 'name email phone').sort({ busNumber: 1 }),
    User.find({ role: 'driver' }).select('-password').populate('assignedBus', 'busNumber route').sort({ name: 1 }),
    User.find({ role: 'student' }).select('-password').sort({ createdAt: -1 }),
    Trip.find({ status: 'Active' }).populate('bus', 'busNumber route status').populate('driver', 'name email phone').sort({ startedAt: -1 }),
    Trip.find().populate('bus', 'busNumber route').populate('driver', 'name email').sort({ createdAt: -1 }).limit(100),
    Bus.find({ archived: true }).populate('assignedDriver', 'name email phone').populate('deletedBy', 'name').sort({ archivedAt: -1 }),
    ActivityLog.find().populate('actor', 'name email').sort({ createdAt: -1 }).limit(100)
  ]);
  res.json({
    buses,
    drivers,
    students,
    activeTrips: activeTripDocs.length,
    activeTripDetails: activeTripDocs,
    trips,
    deletedBuses,
    activity,
    stats: {
      busCount: buses.length,
      driverCount: drivers.length,
      studentCount: students.length,
      activeTrips: activeTripDocs.length
    }
  });
}));

// ---------------- ADMIN: BUS MANAGEMENT ----------------
app.post('/api/admin/buses', protect, allow('admin'), asyncRoute(async (req, res) => {
  const busNumber = String(req.body.busNumber || '').trim();
  const route = String(req.body.route || '').trim();
  const capacity = Number(req.body.capacity ?? 50);
  if (!busNumber || !route) return res.status(400).json({ message: 'Bus number and route are required.' });
  if (!Number.isInteger(capacity) || capacity < 1) return res.status(400).json({ message: 'Capacity must be a positive whole number.' });

  const bus = await Bus.create({
    busNumber,
    route,
    startPoint: req.body.startPoint || '',
    destination: req.body.destination || 'Sathyabama University',
    capacity,
    availableSeats: capacity,
    routeStops: Array.isArray(req.body.routeStops) ? req.body.routeStops : [],
    routePath: Array.isArray(req.body.routePath) ? req.body.routePath : []
  });
  await logActivity(req, 'BUS_ADDED', `Added bus ${bus.busNumber}.`, 'Bus', bus._id, { busNumber: bus.busNumber, route: bus.route });
  io.emit('busUpdate', { action: 'added', bus });
  res.status(201).json(bus);
}));

app.put('/api/admin/buses/:id', protect, allow('admin'), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid bus ID.' });
  const bus = await Bus.findOne({ _id: req.params.id, archived: { $ne: true } });
  if (!bus) return res.status(404).json({ message: 'Bus not found.' });

  const allowed = ['busNumber', 'route', 'startPoint', 'destination', 'capacity', 'availableSeats', 'routeStops', 'routePath', 'status', 'delayMinutes'];
  const changes = {};
  for (const key of allowed) if (req.body[key] !== undefined) changes[key] = req.body[key];
  if (changes.busNumber !== undefined) changes.busNumber = String(changes.busNumber).trim();
  if (changes.route !== undefined) changes.route = String(changes.route).trim();
  if (changes.capacity !== undefined && (!Number.isInteger(Number(changes.capacity)) || Number(changes.capacity) < 1)) {
    return res.status(400).json({ message: 'Capacity must be a positive whole number.' });
  }
  Object.assign(bus, changes);
  await bus.save();
  await logActivity(req, 'BUS_UPDATED', `Updated details for bus ${bus.busNumber}.`, 'Bus', bus._id, { changedFields: Object.keys(changes) });
  io.emit('busUpdate', { action: 'updated', bus });
  res.json(await bus.populate('assignedDriver', 'name email phone'));
}));

// Soft delete: bus is archived and retained with its deletion reason.
app.delete('/api/admin/buses/:id', protect, allow('admin'), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid bus ID.' });
  const reason = String(req.body?.reason || req.query.reason || '').trim();
  if (reason.length < 3) return res.status(400).json({ message: 'Please enter a reason for deleting this bus.' });
  const bus = await Bus.findOne({ _id: req.params.id, archived: { $ne: true } });
  if (!bus) return res.status(404).json({ message: 'Bus not found.' });
  const activeTrip = await Trip.findOne({ bus: bus._id, status: 'Active' });
  if (activeTrip) return res.status(409).json({ message: 'End the active trip before deleting this bus.' });

  const previousDriver = bus.assignedDriver;
  bus.archived = true;
  bus.archivedAt = new Date();
  bus.deletionReason = reason;
  bus.deletedBy = req.user._id;
  bus.assignedDriver = null;
  bus.tripActive = false;
  bus.status = 'Offline';
  await bus.save();
  if (previousDriver) await User.findByIdAndUpdate(previousDriver, { $set: { assignedBus: null } });

  await logActivity(req, 'BUS_DELETED', `Archived bus ${bus.busNumber}. Reason: ${reason}`, 'Bus', bus._id, { busNumber: bus.busNumber, reason });
  await publishNotice({
    bus: bus._id,
    title: `${bus.busNumber} service update`,
    message: `${bus.busNumber} has been removed from the active bus list. Please select another available bus.`,
    type: 'warning'
  });
  io.emit('busUpdate', { action: 'deleted', busId: String(bus._id), busNumber: bus.busNumber });
  res.json({ message: 'Bus moved to Deleted Buses.', bus });
}));

app.get('/api/admin/deleted-buses', protect, allow('admin'), asyncRoute(async (_req, res) => {
  const buses = await Bus.find({ archived: true })
    .populate('deletedBy', 'name email')
    .populate('assignedDriver', 'name email phone')
    .sort({ archivedAt: -1 });
  res.json(buses);
}));

app.post('/api/admin/buses/:id/restore', protect, allow('admin'), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid bus ID.' });
  const bus = await Bus.findOne({ _id: req.params.id, archived: true });
  if (!bus) return res.status(404).json({ message: 'Archived bus not found.' });
  bus.archived = false;
  bus.archivedAt = null;
  bus.deletionReason = '';
  bus.deletedBy = null;
  bus.status = 'Not Started';
  bus.tripActive = false;
  await bus.save();
  await logActivity(req, 'BUS_RESTORED', `Restored bus ${bus.busNumber}.`, 'Bus', bus._id, { busNumber: bus.busNumber });
  io.emit('busUpdate', { action: 'restored', bus });
  res.json({ message: 'Bus restored successfully.', bus });
}));

// ---------------- ADMIN: DRIVER MANAGEMENT ----------------
app.post('/api/admin/drivers', protect, allow('admin'), asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = cleanEmail(req.body.email);
  const password = String(req.body.password || '');
  const phone = String(req.body.phone || '').trim();
  if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 6) {
    return res.status(400).json({ message: 'Name, valid email and password (minimum 6 characters) are required.' });
  }
  if (await User.findOne({ email })) return res.status(409).json({ message: 'Email is already registered.' });
  const driver = await User.create({ name, email, password: await bcrypt.hash(password, 12), phone, role: 'driver' });
  await logActivity(req, 'DRIVER_ADDED', `Added driver ${driver.name}.`, 'Driver', driver._id, { email: driver.email });
  res.status(201).json(safeUser(driver));
}));

app.put('/api/admin/drivers/:id', protect, allow('admin'), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid driver ID.' });
  const driver = await User.findOne({ _id: req.params.id, role: 'driver' });
  if (!driver) return res.status(404).json({ message: 'Driver not found.' });
  const changed = [];
  if (req.body.name !== undefined) { driver.name = String(req.body.name).trim(); changed.push('name'); }
  if (req.body.phone !== undefined) { driver.phone = String(req.body.phone).trim(); changed.push('phone'); }
  if (req.body.active !== undefined) {
    const wantsActive = Boolean(req.body.active);
    if (!wantsActive) {
      const activeTrip = await Trip.findOne({ driver: driver._id, status: 'Active' });
      if (activeTrip) return res.status(409).json({ message: 'End the driver’s active trip before deactivating this account.' });
    }
    driver.active = wantsActive;
    changed.push('active');
  }
  await driver.save();
  await logActivity(req, 'DRIVER_UPDATED', `Updated driver ${driver.name}.`, 'Driver', driver._id, { changedFields: changed });
  res.json(safeUser(driver));
}));

app.post('/api/admin/buses/:id/assign', protect, allow('admin'), asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ message: 'Invalid bus ID.' });
  const { driverId } = req.body;
  const bus = await Bus.findOne({ _id: req.params.id, archived: { $ne: true } });
  if (!bus) return res.status(404).json({ message: 'Bus not found.' });
  const activeTrip = await Trip.findOne({ bus: bus._id, status: 'Active' });
  if (activeTrip && (!driverId || String(activeTrip.driver) !== String(driverId))) {
    return res.status(409).json({ message: 'This bus has an active trip. Only its original driver can remain assigned.' });
  }

  const previousDriverId = bus.assignedDriver ? String(bus.assignedDriver) : null;
  const driver = driverId ? await User.findOne({ _id: driverId, role: 'driver', active: true }) : null;
  if (driverId && !driver) return res.status(404).json({ message: 'Active driver not found.' });

  if (driver) {
    const driverActiveTrip = await Trip.findOne({ driver: driver._id, status: 'Active' });
    if (driverActiveTrip && String(driverActiveTrip.bus) !== String(bus._id)) {
      return res.status(409).json({ message: 'This driver has an active trip on another bus.' });
    }
    if (driver.assignedBus && String(driver.assignedBus) !== String(bus._id)) {
      const previousBus = await Bus.findById(driver.assignedBus);
      if (previousBus) {
        if (previousBus.tripActive) return res.status(409).json({ message: 'This driver is assigned to a bus with an active trip.' });
        previousBus.assignedDriver = null;
        await previousBus.save();
      }
    }
    driver.assignedBus = bus._id;
    await driver.save();
  }

  if (bus.assignedDriver && String(bus.assignedDriver) !== String(driver?._id)) {
    await User.findByIdAndUpdate(bus.assignedDriver, { $set: { assignedBus: null } });
  }
  bus.assignedDriver = driver ? driver._id : null;
  if (activeTrip) { bus.tripActive = true; bus.status = 'On Route'; }
  await bus.save();

  const action = driver ? (previousDriverId && previousDriverId !== String(driver._id) ? 'DRIVER_REASSIGNED' : 'DRIVER_ASSIGNED') : 'DRIVER_UNASSIGNED';
  const description = driver ? `${driver.name} ${previousDriverId && previousDriverId !== String(driver._id) ? 'reassigned to' : 'assigned to'} bus ${bus.busNumber}.` : `Driver unassigned from bus ${bus.busNumber}.`;
  await logActivity(req, action, description, 'Bus', bus._id, { busNumber: bus.busNumber, previousDriverId, newDriverId: driver?._id || null });
  io.emit('busUpdate', { action: 'assigned', busId: String(bus._id), driverId: driver?._id || null });
  res.json(await bus.populate('assignedDriver', 'name email phone'));
}));

// ---------------- ADMIN: TRIPS / HISTORY ----------------
app.get('/api/admin/trips', protect, allow('admin'), asyncRoute(async (req, res) => {
  const filter = {};
  if (['Active', 'Completed', 'Cancelled'].includes(req.query.status)) filter.status = req.query.status;
  const trips = await Trip.find(filter)
    .populate('bus', 'busNumber route status')
    .populate('driver', 'name email phone')
    .sort({ createdAt: -1 }).limit(250);
  res.json(trips);
}));

app.get('/api/admin/activity', protect, allow('admin'), asyncRoute(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);
  res.json(await ActivityLog.find().populate('actor', 'name email').sort({ createdAt: -1 }).limit(limit));
}));

app.get('/api/admin/students', protect, allow('admin'), asyncRoute(async (_req, res) => {
  res.json(await User.find({ role: 'student' }).select('-password').sort({ createdAt: -1 }));
}));

// ---------------- ERROR HANDLING / STARTUP ----------------
app.use((err, _req, res, _next) => {
  console.error('SmartBus API error:', err);
  if (err.code === 11000) return res.status(409).json({ message: 'That bus number or email already exists.' });
  if (err.name === 'ValidationError') return res.status(400).json({ message: err.message });
  if (err.name === 'CastError') return res.status(400).json({ message: 'Invalid ID or data format.' });
  if (err.message?.includes('CORS')) return res.status(403).json({ message: 'Origin is not allowed.' });
  res.status(500).json({ message: 'Server error. Please try again.' });
});

const PORT = Number(process.env.PORT) || 10000;
server.listen(PORT, '0.0.0.0', async () => {
  console.log(`SmartBus server listening on port ${PORT}`);
  try {
    if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
      throw new Error('MONGO_URI and JWT_SECRET must be set.');
    }
    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB Connected Successfully!');

    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      const email = cleanEmail(process.env.ADMIN_EMAIL);
      let admin = await User.findOne({ email });
      if (!admin) {
        admin = await User.create({
          name: process.env.ADMIN_NAME || 'SmartBus Admin',
          email,
          password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
          role: 'admin'
        });
        console.log('Admin account created.');
      } else if (admin.role !== 'admin') {
        console.warn('ADMIN_EMAIL belongs to a non-admin account.');
      }
    }
  } catch (error) {
    console.error('Startup failed:', error.message);
  }
});
