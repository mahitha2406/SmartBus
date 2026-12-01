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
import { protect, allow } from './middleware/auth.js';

const app = express();
const server = http.createServer(app);
const origins = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(x => x.trim());
app.use(cors({ origin: (origin, cb) => !origin || origins.includes(origin) || /^http:\/\/192\.168\./.test(origin) || /^http:\/\/10\./.test(origin) ? cb(null, true) : cb(null, true), credentials: true }));
app.use(express.json({ limit: '1mb' }));
const io = new Server(server, { cors: { origin: true, methods: ['GET','POST','PUT','DELETE'] } });
app.get('/', (_req,res) => res.send('SmartBus API is running'));
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
const tokenFor = user => jwt.sign({ id: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
const safeUser = user => ({ id: user._id, name: user.name, email: user.email, role: user.role, phone: user.phone, assignedBus: user.assignedBus });
const publishNotice = async ({ user = null, bus = null, title, message, type = 'info' }) => {
  const note = await Notification.create({ user, bus, title, message, type });
  io.emit('notification', note);
  return note;
};
const haversine = (a,b) => { const R=6371, rad=x=>x*Math.PI/180; const dLat=rad(b[0]-a[0]), dLon=rad(b[1]-a[1]); const x=Math.sin(dLat/2)**2+Math.cos(rad(a[0]))*Math.cos(rad(b[0]))*Math.sin(dLon/2)**2; return 2*R*Math.atan2(Math.sqrt(x),Math.sqrt(1-x)); };

app.post('/api/auth/register', asyncRoute(async (req,res) => {
  const { name,email,password,phone }=req.body;
  if (!name || !email || !password || password.length < 6) return res.status(400).json({ message:'Enter your name, a valid email and a password of at least 6 characters.' });
  if (await User.findOne({ email: email.toLowerCase() })) return res.status(409).json({ message:'An account with this email already exists.' });
  const user=await User.create({ name,email,password:await bcrypt.hash(password,12),phone,role:'student' });
  res.status(201).json({ token:tokenFor(user), user:safeUser(user) });
}));
app.post('/api/auth/login', asyncRoute(async (req,res) => {
  const user=await User.findOne({ email:String(req.body.email||'').toLowerCase() });
  if (!user || !user.active || !(await bcrypt.compare(req.body.password||'',user.password))) return res.status(401).json({ message:'Incorrect email or password.' });
  res.json({ token:tokenFor(user), user:safeUser(user) });
}));
app.get('/api/auth/me',protect,(req,res)=>res.json({user:safeUser(req.user)}));

app.get('/api/buses',protect,asyncRoute(async (_req,res)=>{
  const buses=await Bus.find().populate('assignedDriver','name phone email').sort({busNumber:1});
  res.json(buses);
}));
app.get('/api/buses/:id',protect,asyncRoute(async(req,res)=>{
  const bus=await Bus.findById(req.params.id).populate('assignedDriver','name phone email');
  if(!bus)return res.status(404).json({message:'Bus not found.'}); res.json(bus);
}));
app.get('/api/notifications',protect,asyncRoute(async(req,res)=>{
  const filter=req.user.role==='admin'?{}:{$or:[{user:req.user._id},{user:null}]};
  res.json(await Notification.find(filter).sort({createdAt:-1}).limit(30));
}));
app.patch('/api/notifications/:id/read',protect,asyncRoute(async(req,res)=>{
  const n=await Notification.findByIdAndUpdate(req.params.id,{read:true},{new:true}); res.json(n);
}));

// Find the bus connected to the driver's active trip first.
// If there is no active trip, find the driver's assigned bus.
async function getDriverBus(driverId) {
  const activeTrip = await Trip.findOne({
    driver: driverId,
    status: 'Active'
  }).sort({ startedAt: -1 });

  if (activeTrip) {
    const activeBus = await Bus.findById(activeTrip.bus)
      .populate('assignedDriver', 'name phone');

    if (activeBus) return activeBus;
  }

  return await Bus.findOne({
    assignedDriver: driverId
  }).populate('assignedDriver', 'name phone');
}


// DRIVER: GET MY BUS
app.get('/api/driver/my-bus', protect, allow('driver'), asyncRoute(async (req, res) => {
  const bus = await getDriverBus(req.user._id);
  res.json(bus);
}));


// DRIVER: START TRIP
app.post('/api/driver/trip/start', protect, allow('driver'), asyncRoute(async (req, res) => {

  const existingTrip = await Trip.findOne({
    driver: req.user._id,
    status: 'Active'
  });

  if (existingTrip) {
    return res.status(409).json({
      message: 'You already have an active trip.'
    });
  }

  const bus = await Bus.findOne({
    assignedDriver: req.user._id
  });

  if (!bus) {
    return res.status(404).json({
      message: 'No bus is assigned to your account.'
    });
  }

  const activeBusTrip = await Trip.findOne({
    bus: bus._id,
    status: 'Active'
  });

  if (activeBusTrip) {
    return res.status(409).json({
      message: 'A trip is already active for this bus.'
    });
  }

  const trip = await Trip.create({
    bus: bus._id,
    driver: req.user._id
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

  io.emit('tripUpdate', {
    busId: String(bus._id),
    tripActive: true,
    status: bus.status
  });

  res.status(201).json({ trip, bus });
}));


// DRIVER: SHARE GPS LOCATION
app.post('/api/driver/location', protect, allow('driver'), asyncRoute(async (req, res) => {

  const { latitude, longitude, accuracy } = req.body;

  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return res.status(400).json({
      message: 'Valid GPS coordinates are required.'
    });
  }

  const activeTrip = await Trip.findOne({
    driver: req.user._id,
    status: 'Active'
  }).sort({ startedAt: -1 });

  let bus;

  if (activeTrip) {
    bus = await Bus.findById(activeTrip.bus);
  } else {
    bus = await Bus.findOne({
      assignedDriver: req.user._id
    });
  }

  if (!bus) {
    return res.status(404).json({
      message: 'No bus is assigned to you.'
    });
  }

  if (!bus.tripActive) {
    return res.status(400).json({
      message: 'Start your trip before sharing GPS.'
    });
  }

  bus.location = {
    latitude,
    longitude,
    accuracy
  };

  bus.lastGpsAt = new Date();

  const collegeLocation = [12.8698, 80.2206];

  const stops = (bus.routeStops || []).filter(
    s =>
      Number.isFinite(s.latitude) &&
      Number.isFinite(s.longitude)
  );

  let nearest = null;
  let nearestDistance = Infinity;

  for (const stop of stops) {
    const distance = haversine(
      [latitude, longitude],
      [stop.latitude, stop.longitude]
    );

    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = stop;
    }
  }

  if (
    nearest &&
    nearestDistance <= 0.15 &&
    bus.lastReachedStop !== nearest.name
  ) {
    bus.lastReachedStop = nearest.name;

    await publishNotice({
      bus: bus._id,
      title: 'Bus reached a stop',
      message: `${bus.busNumber} has reached ${nearest.name}.`,
      type: 'success'
    });
  }

  const currentLocation = [latitude, longitude];

  const distanceToCollege = haversine(
    currentLocation,
    collegeLocation
  );

  const estimatedSpeed = 25;

  bus.estimatedArrivalMinutes = Math.max(
    1,
    Math.round((distanceToCollege / estimatedSpeed) * 60)
  );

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

  res.json({
    message: 'GPS location updated.',
    bus
  });
}));


// DRIVER: END ACTIVE TRIP
app.post('/api/driver/trip/end', protect, allow('driver'), asyncRoute(async (req, res) => {

  const trip = await Trip.findOne({
    driver: req.user._id,
    status: 'Active'
  }).sort({ startedAt: -1 });

  if (!trip) {
    return res.status(400).json({
      message: 'There is no active trip to end.'
    });
  }

  const bus = await Bus.findById(trip.bus);

  if (!bus) {
    return res.status(404).json({
      message: 'The bus connected to this trip was not found.'
    });
  }

  trip.status = 'Completed';
  trip.endedAt = new Date();

  if (bus.location?.latitude != null) {
    trip.endLocation = bus.location;
  }

  await trip.save();

  bus.tripActive = false;
  bus.status = 'Completed';

  await bus.save();

  await publishNotice({
    bus: bus._id,
    title: `${bus.busNumber} trip completed`,
    message: `${bus.busNumber} has completed its trip.`,
    type: 'info'
  });

  io.emit('tripUpdate', {
    busId: String(bus._id),
    tripActive: false,
    status: bus.status
  });

  res.json({
    message: 'Trip ended successfully.',
    trip,
    bus
  });
}));

app.get('/api/admin/data',protect,allow('admin'),asyncRoute(async(_req,res)=>{
  const [buses,drivers,students,activeTrips,trips]=await Promise.all([Bus.find().populate('assignedDriver','name email phone'),User.find({role:'driver'}).select('-password').populate('assignedBus','busNumber'),User.find({role:'student'}).select('-password'),Trip.countDocuments({status:'Active'}),Trip.find().populate('bus','busNumber route').populate('driver','name').sort({createdAt:-1}).limit(100)]);
  res.json({buses,drivers,students,activeTrips,trips,stats:{busCount:buses.length,driverCount:drivers.length,studentCount:students.length,activeTrips}});
}));
app.post('/api/admin/buses',protect,allow('admin'),asyncRoute(async(req,res)=>{
  const {busNumber,route,startPoint,destination,capacity,routeStops}=req.body;
  if(!busNumber||!route)return res.status(400).json({message:'Bus number and route are required.'});
  const bus=await Bus.create({busNumber,route,startPoint,destination,capacity:Number(capacity)||50,availableSeats:Number(capacity)||50,routeStops:Array.isArray(routeStops)?routeStops:[]});res.status(201).json(bus);
}));
app.put('/api/admin/buses/:id',protect,allow('admin'),asyncRoute(async(req,res)=>{
  const allowed=['busNumber','route','startPoint','destination','capacity','availableSeats','routeStops','routePath','status','delayMinutes'];const update={};for(const k of allowed)if(req.body[k]!==undefined)update[k]=req.body[k];
  const bus=await Bus.findByIdAndUpdate(req.params.id,update,{new:true,runValidators:true}).populate('assignedDriver','name email phone');if(!bus)return res.status(404).json({message:'Bus not found.'});res.json(bus);
}));
app.delete('/api/admin/buses/:id',protect,allow('admin'),asyncRoute(async(req,res)=>{
  const active=await Trip.findOne({bus:req.params.id,status:'Active'});if(active)return res.status(409).json({message:'End the active trip before deleting this bus.'});
  await User.updateMany({assignedBus:req.params.id},{$set:{assignedBus:null}});await Bus.findByIdAndDelete(req.params.id);res.json({message:'Bus deleted.'});
}));
app.post('/api/admin/drivers',protect,allow('admin'),asyncRoute(async(req,res)=>{
  const {name,email,password,phone}=req.body;if(!name||!email||!password||password.length<6)return res.status(400).json({message:'Name, email and password (minimum 6 characters) are required.'});
  if(await User.findOne({email:email.toLowerCase()}))return res.status(409).json({message:'Email is already registered.'});
  const driver=await User.create({name,email,password:await bcrypt.hash(password,12),phone,role:'driver'});res.status(201).json(safeUser(driver));
}));
app.put('/api/admin/drivers/:id',protect,allow('admin'),asyncRoute(async(req,res)=>{
  const driver=await User.findOneAndUpdate({_id:req.params.id,role:'driver'},{$set:{name:req.body.name,phone:req.body.phone,active:req.body.active!==false}},{new:true}).select('-password');if(!driver)return res.status(404).json({message:'Driver not found.'});res.json(driver);
}));
app.post('/api/admin/buses/:id/assign', protect, allow('admin'), asyncRoute(async (req, res) => {
  const { driverId } = req.body;

  const bus = await Bus.findById(req.params.id);
  if (!bus) {
    return res.status(404).json({ message: 'Bus not found.' });
  }

  const activeTrip = await Trip.findOne({
    bus: bus._id,
    status: 'Active'
  });

  // An active trip can only be assigned back to its original driver.
  if (activeTrip) {
    if (!driverId || String(activeTrip.driver) !== String(driverId)) {
      return res.status(409).json({
        message: 'This bus has an active trip. Only its original driver can be restored.'
      });
    }
  }

  const driver = driverId
    ? await User.findOne({ _id: driverId, role: 'driver' })
    : null;

  if (driverId && !driver) {
    return res.status(404).json({ message: 'Driver not found.' });
  }

  if (driver) {
    // Do not move a driver who has an active trip on another bus.
    const driverActiveTrip = await Trip.findOne({
      driver: driver._id,
      status: 'Active'
    });

    if (
      driverActiveTrip &&
      String(driverActiveTrip.bus) !== String(bus._id)
    ) {
      return res.status(409).json({
        message: 'This driver has an active trip on another bus.'
      });
    }

    // Remove the driver's previous bus assignment.
    if (driver.assignedBus && String(driver.assignedBus) !== String(bus._id)) {
      await Bus.findByIdAndUpdate(
        driver.assignedBus,
        { $set: { assignedDriver: null } }
      );
    }

    driver.assignedBus = bus._id;
    await driver.save();
  }

  // Clear the previous driver relationship if necessary.
  if (
    bus.assignedDriver &&
    String(bus.assignedDriver) !== String(driver?._id)
  ) {
    await User.findByIdAndUpdate(
      bus.assignedDriver,
      { $set: { assignedBus: null } }
    );
  }

  bus.assignedDriver = driver ? driver._id : null;

  // Preserve the active trip's status.
  if (activeTrip) {
    bus.tripActive = true;
    bus.status = 'On Route';
  }

  await bus.save();

  res.json(
    await bus.populate('assignedDriver', 'name email phone')
  );
}));

app.get('/api/admin/trips',protect,allow('admin'),asyncRoute(async(_req,res)=>res.json(await Trip.find().populate('bus','busNumber route').populate('driver','name email').sort({createdAt:-1}).limit(200))));
app.get('/api/admin/students',protect,allow('admin'),asyncRoute(async(_req,res)=>res.json(await User.find({role:'student'}).select('-password').sort({createdAt:-1}))));
app.get('/api/health',(_req,res)=>res.json({ok:true,database:mongoose.connection.readyState===1?'connected':'disconnected'}));

app.use((err,_req,res,_next)=>{console.error(err);if(err.code===11000)return res.status(409).json({message:'That bus number or email already exists.'});res.status(500).json({message:err.message||'Server error.'});});
const PORT = Number(process.env.PORT) || 10000;

// Start listening immediately
server.listen(PORT, '0.0.0.0', async () => {
  console.log(`SmartBus server listening on port ${PORT}`);

  try {
    if (!process.env.MONGO_URI || !process.env.JWT_SECRET) {
      throw new Error('MONGO_URI and JWT_SECRET must be set.');
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log('MongoDB Connected Successfully!');

    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      let admin = await User.findOne({
        email: process.env.ADMIN_EMAIL.toLowerCase()
      });

      if (!admin) {
        admin = await User.create({
          name: process.env.ADMIN_NAME || 'SmartBus Admin',
          email: process.env.ADMIN_EMAIL,
          password: await bcrypt.hash(process.env.ADMIN_PASSWORD, 12),
          role: 'admin'
        });

        console.log('Admin account created.');
      } else if (admin.role !== 'admin') {
        console.warn('ADMIN_EMAIL belongs to a non-admin account.');
      }
    }

  } catch (err) {
    console.error('Startup failed:', err);
  }
});