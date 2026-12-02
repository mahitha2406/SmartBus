import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

import { io } from 'socket.io-client';

import {
  Activity,
  Bus as BusIcon,
  Users,
  MapPin,
  Clock3,
  LogOut,
  Search,
  Navigation,
  Play,
  Square,
  Plus,
  Trash2,
  RefreshCw,
  Bell,
  Route,
  UserRound,
  Gauge,
  Wifi,
  Pencil,
  CheckCircle2,
  ShieldCheck
} from 'lucide-react';

import Auth from './Auth.jsx';
import MapView from './MapView.jsx';
import './App.css';

const API =
  import.meta.env.VITE_API_URL ||
  'http://localhost:5000/api';

const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  API.replace(/\/api$/, '');

const COLLEGE = 'Sathyabama University';

async function request(path, token, options = {}) {
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.message || 'Something went wrong.');
  }

  return data;
}

const fmtDate = value =>
  value ? new Date(value).toLocaleString() : 'Not yet';

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <BusIcon size={22} />
      </div>

      <div>
        <b>SmartBus</b>
        <small>Your Ride. Your Route. Your Time.</small>
      </div>
    </div>
  );
}

function Shell({ user, onLogout, children, active = 'Overview' }) {
  return (
    <div className="app-shell">

      <aside className="sidebar">
        <Brand />

        <div className="side-label">WORKSPACE</div>

        <div className="side-link selected">
          <Activity size={17} />
          {active}
        </div>

        <div className="side-bottom">

          <div className="user-mini">
            <div className="avatar">
              {user.name?.[0]?.toUpperCase()}
            </div>

            <div>
              <b>{user.name}</b>
              <small>{user.role}</small>
            </div>
          </div>

          <button className="logout-btn" onClick={onLogout}>
            <LogOut size={16} />
            Sign out
          </button>

        </div>
      </aside>

      <main className="main-area">

        <header className="topbar">
          <div>
            <span className="status-dot" />
            CAMPUS TRANSPORT NETWORK
          </div>

          <div className="top-user">
            <span>{user.name}</span>
            <span className="role-pill">{user.role}</span>
          </div>
        </header>

        {children}

      </main>
    </div>
  );
}

function Stat({ icon: Icon, label, value, sub }) {
  return (
    <div className="stat-card">
      <div className="stat-icon">
        <Icon size={19} />
      </div>

      <div>
        <small>{label}</small>
        <strong>{value}</strong>
        <span>{sub}</span>
      </div>
    </div>
  );
}

function BusCard({ bus, selected, onClick }) {
  return (
    <button
      className={`bus-card ${selected ? 'bus-selected' : ''}`}
      onClick={onClick}
    >
      <div className="bus-card-top">
        <span className="bus-number">{bus.busNumber}</span>

        <span
          className={`status-pill ${String(bus.status)
            .toLowerCase()
            .replaceAll(' ', '-')}`}
        >
          {bus.status || 'Offline'}
        </span>
      </div>

      <b>{bus.route}</b>

      <small>
        {bus.startPoint || 'Route start'} → {bus.destination || COLLEGE}
      </small>

      <div className="bus-card-bottom">
        <span>
          <UserRound size={14} />
          {bus.assignedDriver?.name || 'Driver not assigned'}
        </span>

        <span>
          <Clock3 size={14} />
          {bus.estimatedArrivalMinutes != null
            ? `${bus.estimatedArrivalMinutes} min ETA`
            : 'ETA pending'}
        </span>
      </div>
    </button>
  );
}

/* =========================
   STUDENT DASHBOARD
========================= */

function StudentDashboard({ token }) {
  const [buses, setBuses] = useState([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState([]);

  const load = useCallback(async () => {
    try {
      const [b, n] = await Promise.all([
        request('/buses', token),
        request('/notifications', token)
      ]);

      setBuses(b);
      setNotes(n);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();

    const t = setInterval(load, 8000);

    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    const socket = io(SOCKET_URL);

    socket.on('busLocation', p => {
      setBuses(old =>
        old.map(b =>
          String(b._id) === p.busId
            ? {
                ...b,
                location: p.location,
                lastGpsAt: p.lastGpsAt,
                estimatedArrivalMinutes: p.estimatedArrivalMinutes,
                status: p.status
              }
            : b
        )
      );
    });

    socket.on('tripUpdate', () => load());

    socket.on('notification', n => {
      setNotes(old => [n, ...old].slice(0, 20));
    });

    return () => socket.disconnect();
  }, [load]);

  const filtered = useMemo(
    () =>
      buses.filter(b =>
        `${b.busNumber} ${b.route} ${b.startPoint} ${b.destination}`
          .toLowerCase()
          .includes(query.toLowerCase())
      ),
    [buses, query]
  );

  const chosen =
    buses.find(b => b._id === selected) ||
    filtered[0] ||
    buses[0];

  useEffect(() => {
    if (chosen && !selected) {
      setSelected(chosen._id);
    }
  }, [chosen, selected]);

  const active = buses.filter(b => b.tripActive).length;

  return (
    <div className="content">

      <div className="page-heading">
        <div>
          <div className="eyebrow">STUDENT PORTAL</div>
          <h1>
            Good morning. <span>Track your ride.</span>
          </h1>
          <p>Know where your bus is before you leave.</p>
        </div>

        <button className="icon-btn" onClick={load} title="Refresh">
          <RefreshCw size={17} />
        </button>
      </div>

      {error && <div className="alert error">{error}</div>}

      <div className="stats-grid">
        <Stat
          icon={BusIcon}
          label="Registered buses"
          value={buses.length}
          sub="Across campus routes"
        />

        <Stat
          icon={Activity}
          label="Active trips"
          value={active}
          sub="Currently on the move"
        />

        <Stat
          icon={MapPin}
          label="Live GPS feeds"
          value={buses.filter(
            b => b.lastGpsAt &&
              Date.now() - new Date(b.lastGpsAt) < 60000
          ).length}
          sub="Updated in the last minute"
        />

        <Stat
          icon={Clock3}
          label="Your destination"
          value="Campus"
          sub={COLLEGE}
        />
      </div>

      <section className="panel map-panel">
        <div className="panel-heading">
          <div>
            <div className="eyebrow">LIVE FLEET VIEW</div>
            <h2>Bus locations</h2>
            <p>Live driver GPS updates appear here automatically.</p>
          </div>

          <span className="live-tag">
            <i /> LIVE
          </span>
        </div>

        <MapView buses={buses} />
      </section>

      <div className="student-columns">

        <section className="panel">
          <div className="panel-heading compact">
            <div>
              <h2>Available buses</h2>
              <p>Select a bus to view its details.</p>
            </div>

            <span className="count-tag">
              {filtered.length} buses
            </span>
          </div>

          <div className="search-box">
            <Search size={17} />

            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search bus number or route…"
            />
          </div>

          {loading ? (
            <div className="empty-state">Loading buses…</div>
          ) : filtered.length ? (
            <div className="bus-list">
              {filtered.map(b => (
                <BusCard
                  key={b._id}
                  bus={b}
                  selected={chosen?._id === b._id}
                  onClick={() => setSelected(b._id)}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              No buses match your search.
            </div>
          )}
        </section>

        <section className="panel detail-panel">
          <div className="eyebrow">SELECTED BUS</div>

          {chosen ? (
            <>
              <div className="detail-number">
                {chosen.busNumber}
              </div>

              <h2>{chosen.route}</h2>

              <span
                className={`status-pill ${String(chosen.status)
                  .toLowerCase()
                  .replaceAll(' ', '-')}`}
              >
                {chosen.status}
              </span>

              <div className="detail-list">

                <div>
                  <span>Driver</span>
                  <b>{chosen.assignedDriver?.name || 'Not assigned'}</b>
                </div>

                <div>
                  <span>Driver contact</span>
                  <b>{chosen.assignedDriver?.phone || 'Not available'}</b>
                </div>

                <div>
                  <span>From</span>
                  <b>{chosen.startPoint || 'Not specified'}</b>
                </div>

                <div>
                  <span>Destination</span>
                  <b>{chosen.destination || COLLEGE}</b>
                </div>

                <div>
                  <span>Estimated arrival</span>
                  <b>
                    {chosen.estimatedArrivalMinutes != null
                      ? `${chosen.estimatedArrivalMinutes} minutes`
                      : 'Waiting for GPS'}
                  </b>
                </div>

                <div>
                  <span>Capacity</span>
                  <b>
                    {chosen.availableSeats ?? chosen.capacity ?? '—'} /
                    {chosen.capacity ?? '—'} seats available
                  </b>
                </div>

                <div>
                  <span>Last GPS update</span>
                  <b>{fmtDate(chosen.lastGpsAt)}</b>
                </div>

              </div>

              <h3 className="stops-title">
                <Route size={16} /> Route stops
              </h3>

              {chosen.routeStops?.length ? (
                <ol className="stop-list">
                  {chosen.routeStops.map((s, i) => (
                    <li key={i}>{s.name}</li>
                  ))}
                </ol>
              ) : (
                <p className="muted small">
                  Route stops have not been added by the administrator.
                </p>
              )}
            </>
          ) : (
            <div className="empty-state">
              Choose a bus to see details.
            </div>
          )}
        </section>

      </div>

      <section className="panel notices-panel">
        <div className="panel-heading compact">
          <div>
            <h2><Bell size={17} /> Service updates</h2>
            <p>Trip starts, stop arrivals and service messages.</p>
          </div>
        </div>

        {notes.length ? (
          notes.slice(0, 15).map(n => (
            <div
              className="notice-row"
              key={n._id || `${n.title}-${n.createdAt}`}
            >
              <span className="notice-dot" />

              <div>
                <b>{n.title}</b>
                <p>{n.message}</p>
                <small>{fmtDate(n.createdAt)}</small>
              </div>
            </div>
          ))
        ) : (
          <p className="muted small">
            No updates yet. Important trip notifications will appear here.
          </p>
        )}
      </section>

    </div>
  );
}

/* =========================
   DRIVER DASHBOARD
========================= */

function DriverDashboard({ token }) {
  const [bus, setBus] = useState(null);
  const [error, setError] = useState('');
  const [gps, setGps] = useState('Not sharing');
  const [busy, setBusy] = useState(false);

  const watch = useRef(null);

  const load = useCallback(async () => {
    try {
      setBus(await request('/driver/my-bus', token));
    } catch (e) {
      setError(e.message);
    }
  }, [token]);

  useEffect(() => {
    load();

    return () => {
      if (watch.current !== null) {
        navigator.geolocation?.clearWatch(watch.current);
      }
    };
  }, [load]);

  const startGps = () => {
    if (!navigator.geolocation) {
      setError('This browser does not support GPS.');
      return;
    }

    if (
      !window.isSecureContext &&
      !['localhost', '127.0.0.1'].includes(location.hostname)
    ) {
      setError('Phone GPS requires HTTPS. Open the deployed HTTPS website, or test on localhost.');
      return;
    }

    if (watch.current !== null) return;

    setGps('Requesting permission…');

    watch.current = navigator.geolocation.watchPosition(
      async pos => {
        try {
          await request('/driver/location', token, {
            method: 'POST',
            body: JSON.stringify({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracy: pos.coords.accuracy
            })
          });

          setGps(`Sharing · ±${Math.round(pos.coords.accuracy)} m`);
        } catch (e) {
          setError(e.message);
        }
      },
      e => {
        setGps('GPS unavailable');
        setError(e.message);
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000
      }
    );
  };

  const start = async () => {
    setError('');
    setBusy(true);

    try {
      await request('/driver/trip/start', token, {
        method: 'POST',
        body: '{}'
      });

      await load();
      startGps();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (watch.current !== null) {
      navigator.geolocation.clearWatch(watch.current);
      watch.current = null;
    }

    setGps('Not sharing');
    setBusy(true);

    try {
      await request('/driver/trip/end', token, {
        method: 'POST',
        body: '{}'
      });

      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="content">

      <div className="page-heading">
        <div>
          <div className="eyebrow">DRIVER PORTAL</div>
          <h1>Your route. <span>Your responsibility.</span></h1>
          <p>Start your trip and keep your location updated for students.</p>
        </div>
      </div>

      {error && <div className="alert error">{error}</div>}

      {bus ? (
        <>
          <div className="driver-hero panel">

            <div>
              <div className="eyebrow">YOUR ASSIGNED BUS</div>

              <div className="detail-number">
                {bus.busNumber}
              </div>

              <h2>{bus.route}</h2>

              <p>
                {bus.startPoint || 'Start point'} →
                {bus.destination || COLLEGE}
              </p>

              <span
                className={`status-pill ${String(bus.status)
                  .toLowerCase()
                  .replaceAll(' ', '-')}`}
              >
                {bus.status}
              </span>
            </div>

            <div className="driver-actions">

              {!bus.tripActive ? (
                <button
                  className="primary-btn"
                  disabled={busy}
                  onClick={start}
                >
                  <Play size={17} /> Start trip & GPS
                </button>
              ) : (
                <>
                  <button className="primary-btn" onClick={startGps}>
                    <Navigation size={17} />
                    {gps === 'Not sharing' ? 'Resume GPS' : 'GPS active'}
                  </button>

                  <button
                    className="danger-btn"
                    disabled={busy}
                    onClick={stop}
                  >
                    <Square size={16} /> End trip
                  </button>
                </>
              )}

              <div className="gps-state">
                <span className="status-dot" />
                {gps}
              </div>

            </div>
          </div>

          <div className="stats-grid">

            <Stat
              icon={Route}
              label="Route"
              value={bus.route?.split('-')[0] || 'Assigned'}
              sub={bus.destination || COLLEGE}
            />

            <Stat
              icon={Wifi}
              label="GPS connection"
              value={gps === 'Not sharing' ? 'Standby' : 'Connected'}
              sub="Keep this page open during the trip"
            />

            <Stat
              icon={Clock3}
              label="Last GPS update"
              value={
                bus.lastGpsAt
                  ? new Date(bus.lastGpsAt).toLocaleTimeString()
                  : '—'
              }
              sub={fmtDate(bus.lastGpsAt)}
            />

            <Stat
              icon={Gauge}
              label="Trip status"
              value={bus.tripActive ? 'Active' : 'Not started'}
              sub="One active trip per bus"
            />

          </div>

          <section className="panel">
            <div className="panel-heading">
              <div>
                <h2>Trip checklist</h2>
                <p>Before you begin your route.</p>
              </div>
            </div>

            <div className="check-row">
              <CheckCircle2 /> Confirm your assigned bus and route.
            </div>

            <div className="check-row">
              <CheckCircle2 /> Allow location access when your browser asks.
            </div>

            <div className="check-row">
              <CheckCircle2 /> Keep your phone charged and mobile data enabled.
            </div>

            <div className="check-row">
              <CheckCircle2 /> End the trip when you reach the destination.
            </div>
          </section>

        </>
      ) : (
        <div className="panel empty-state">
          No bus has been assigned to your driver account.
          Contact the administrator.
        </div>
      )}

    </div>
  );
}

/* =========================
   ADMIN DASHBOARD
========================= */

function AdminDashboard({ token }) {
  const [data, setData] = useState({
    buses: [],
    drivers: [],
    students: [],
    trips: [],
    activeTripList: [],
    deletedBuses: [],
    activities: [],
    stats: {}
  });

  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [busForm, setBusForm] = useState({
    busNumber: '',
    route: '',
    startPoint: '',
    destination: COLLEGE,
    capacity: 50,
    stops: ''
  });

  const [driverForm, setDriverForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: ''
  });

  const [assign, setAssign] = useState({});

  const load = useCallback(async () => {
    try {
      setData(await request('/admin/data', token));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [token]);

  useEffect(() => {
    load();

    const t = setInterval(load, 10000);

    return () => clearInterval(t);
  }, [load]);

  const act = async (
    fn,
    success = 'Changes saved successfully.'
  ) => {
    setError('');
    setMessage('');

    try {
      await fn();
      setMessage(success);
      await load();

      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    } catch (e) {
      setError(e.message);

      window.scrollTo({
        top: 0,
        behavior: 'smooth'
      });
    }
  };

  const createBus = e => {
    e.preventDefault();

    act(
      () =>
        request('/admin/buses', token, {
          method: 'POST',
          body: JSON.stringify({
            ...busForm,
            capacity: Number(busForm.capacity),
            routeStops: busForm.stops
              .split(',')
              .map((name, i) => ({
                name: name.trim(),
                order: i + 1
              }))
              .filter(x => x.name)
          })
        }),
      'Bus added successfully.'
    ).then(() =>
      setBusForm({
        busNumber: '',
        route: '',
        startPoint: '',
        destination: COLLEGE,
        capacity: 50,
        stops: ''
      })
    );
  };

  const createDriver = e => {
    e.preventDefault();

    act(
      () =>
        request('/admin/drivers', token, {
          method: 'POST',
          body: JSON.stringify(driverForm)
        }).then(() =>
          setDriverForm({
            name: '',
            email: '',
            password: '',
            phone: ''
          })
        ),
      'Driver account created.'
    );
  };

  const assignDriver = id =>
    act(
      () =>
        request(`/admin/buses/${id}/assign`, token, {
          method: 'POST',
          body: JSON.stringify({
            driverId: assign[id] || null
          })
        }),
      'Driver assignment updated.'
    );

  const deleteBus = bus => {
    const reason = prompt(
      `Why are you deleting bus ${bus.busNumber}? Please enter the reason:`
    );

    if (reason === null) return;

    if (reason.trim().length < 5) {
      setError('Please enter a deletion reason with at least 5 characters.');
      return;
    }

    act(
      () =>
        request(`/admin/buses/${bus._id}`, token, {
          method: 'DELETE',
          body: JSON.stringify({ reason })
        }),
      'Bus deleted and moved to Deleted Buses.'
    );
  };

  const editBus = bus => {
    const route = prompt('Route name:', bus.route);
    if (route === null) return;

    const capacity = prompt('Bus capacity:', bus.capacity || 50);
    if (capacity === null) return;

    const startPoint = prompt('Start point:', bus.startPoint || '');
    if (startPoint === null) return;

    act(
      () =>
        request(`/admin/buses/${bus._id}`, token, {
          method: 'PUT',
          body: JSON.stringify({
            route,
            capacity: Number(capacity),
            startPoint
          })
        }),
      'Bus details updated.'
    );
  };

  const updateDriver = (driver, active) =>
    act(
      () =>
        request(`/admin/drivers/${driver._id}`, token, {
          method: 'PUT',
          body: JSON.stringify({
            name: driver.name,
            phone: driver.phone,
            active
          })
        }),
      active ? 'Driver activated.' : 'Driver deactivated.'
    );

  const restoreBus = id => {
  if (!confirm('Restore this bus to the active fleet?')) return;

  act(
    () =>
      request(`/admin/buses/${id}/restore`, token, {
        method: 'POST',
        body: JSON.stringify({})
      }),
    'Bus restored successfully.'
  );
};

  const exportHistory = () => {
  const activities = data.activities || data.activity || [];

  const rows = [
    ['Date', 'Actor', 'Action', 'Entity', 'Details'],
    ...activities.map(a => [
      fmtDate(a.createdAt),
      a.actor?.name || 'System',
      a.action || '',
      a.entityLabel || a.entityType || '',
      JSON.stringify(a.details || {})
    ])
  ];

  const csv = rows
    .map(row =>
      row.map(value =>
        `"${String(value ?? '').replace(/"/g, '""')}"`
      ).join(',')
    )
    .join('\r\n');

  const blob = new Blob(['\uFEFF' + csv], {
    type: 'text/csv;charset=utf-8;'
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'smartbus-activity-history.csv';

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

  return (
    <div className="content">

      <div className="page-heading">
        <div>
          <div className="eyebrow">ADMIN CONTROL CENTER</div>
          <h1>Fleet <span>overview.</span></h1>
          <p>
            Manage the fleet, drivers, active trips, archived buses
            and system activity.
          </p>
        </div>

        <button className="secondary-btn" onClick={load}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {error && <div className="alert error">{error}</div>}
      {message && <div className="alert success">{message}</div>}

      <div className="stats-grid">

        <Stat
          icon={BusIcon}
          label="Total buses"
          value={data.stats.busCount || 0}
          sub="Registered fleet"
        />

        <Stat
          icon={Users}
          label="Drivers"
          value={data.stats.driverCount || 0}
          sub="Driver accounts"
        />

        <Stat
          icon={Users}
          label="Students"
          value={data.stats.studentCount || 0}
          sub="Registered users"
        />

        <div
          className="stat-card clickable-stat"
          onClick={() =>
            document.getElementById('active-trips')
              ?.scrollIntoView({ behavior: 'smooth' })
          }
        >
          <div className="stat-icon">
            <Activity size={19} />
          </div>

          <div>
            <small>Active trips · click to view</small>
            <strong>{data.stats.activeTrips || 0}</strong>
            <span>Currently running</span>
          </div>
        </div>

      </div>

      <div className="admin-grid">

        <section className="panel">
          <div className="panel-heading compact">
            <div>
              <h2><Plus size={17} /> Register a bus</h2>
              <p>Add a vehicle to the fleet.</p>
            </div>
          </div>

          <form className="admin-form" onSubmit={createBus}>

            <label>
              Bus number
              <input
                required
                value={busForm.busNumber}
                onChange={e =>
                  setBusForm({
                    ...busForm,
                    busNumber: e.target.value
                  })
                }
                placeholder="e.g. 33C"
              />
            </label>

            <label>
              Route name
              <input
                required
                value={busForm.route}
                onChange={e =>
                  setBusForm({
                    ...busForm,
                    route: e.target.value
                  })
                }
                placeholder="Tambaram - Campus"
              />
            </label>

            <div className="form-row">
              <label>
                Start point
                <input
                  value={busForm.startPoint}
                  onChange={e =>
                    setBusForm({
                      ...busForm,
                      startPoint: e.target.value
                    })
                  }
                />
              </label>

              <label>
                Destination
                <input
                  value={busForm.destination}
                  onChange={e =>
                    setBusForm({
                      ...busForm,
                      destination: e.target.value
                    })
                  }
                />
              </label>
            </div>

            <label>
              Seating capacity
              <input
                type="number"
                min="1"
                value={busForm.capacity}
                onChange={e =>
                  setBusForm({
                    ...busForm,
                    capacity: e.target.value
                  })
                }
              />
            </label>

            <label>
              Route stops <small>(comma separated names)</small>
              <input
                value={busForm.stops}
                onChange={e =>
                  setBusForm({
                    ...busForm,
                    stops: e.target.value
                  })
                }
                placeholder="Tambaram, Medavakkam, Sholinganallur"
              />
            </label>

            <button className="primary-btn">
              <Plus size={16} /> Add bus
            </button>

          </form>
        </section>

        <section className="panel">
          <div className="panel-heading compact">
            <div>
              <h2><UserRound size={17} /> Create driver</h2>
              <p>Create a driver login account.</p>
            </div>
          </div>

          <form className="admin-form" onSubmit={createDriver}>

            <label>
              Driver name
              <input
                required
                value={driverForm.name}
                onChange={e =>
                  setDriverForm({
                    ...driverForm,
                    name: e.target.value
                  })
                }
              />
            </label>

            <label>
              Email
              <input
                required
                type="email"
                value={driverForm.email}
                onChange={e =>
                  setDriverForm({
                    ...driverForm,
                    email: e.target.value
                  })
                }
              />
            </label>

            <label>
              Temporary password
              <input
                required
                minLength="6"
                type="password"
                value={driverForm.password}
                onChange={e =>
                  setDriverForm({
                    ...driverForm,
                    password: e.target.value
                  })
                }
              />
            </label>

            <label>
              Phone
              <input
                value={driverForm.phone}
                onChange={e =>
                  setDriverForm({
                    ...driverForm,
                    phone: e.target.value
                  })
                }
              />
            </label>

            <button className="primary-btn">
              <Plus size={16} /> Create driver
            </button>

          </form>
        </section>

      </div>

      <section className="panel table-panel">

        <div className="panel-heading compact">
          <div>
            <h2>Fleet management</h2>
            <p>Assign drivers, update bus details or remove a vehicle.</p>
          </div>

          <span className="count-tag">
            {data.buses.length} active buses
          </span>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>BUS</th>
                <th>ROUTE</th>
                <th>DRIVER</th>
                <th>STATUS</th>
                <th>ASSIGN DRIVER</th>
                <th>ACTIONS</th>
              </tr>
            </thead>

            <tbody>
              {data.buses.map(b => (
                <tr key={b._id}>
                  <td><b>{b.busNumber}</b></td>
                  <td>{b.route}</td>
                  <td>{b.assignedDriver?.name || 'Unassigned'}</td>

                  <td>
                    <span
                      className={`status-pill ${String(b.status)
                        .toLowerCase()
                        .replaceAll(' ', '-')}`}
                    >
                      {b.status}
                    </span>
                  </td>

                  <td>
                    <div className="assign-cell">
                      <select
                        value={
                          assign[b._id] ??
                          b.assignedDriver?._id ??
                          ''
                        }
                        onChange={e =>
                          setAssign({
                            ...assign,
                            [b._id]: e.target.value
                          })
                        }
                      >
                        <option value="">Unassigned</option>

                        {data.drivers
                          .filter(d => d.active !== false)
                          .map(d => (
                            <option key={d._id} value={d._id}>
                              {d.name}
                            </option>
                          ))}
                      </select>

                      <button
                        className="tiny-btn"
                        onClick={() => assignDriver(b._id)}
                      >
                        Save
                      </button>
                    </div>
                  </td>

                  <td>
                    <button
                      className="tiny-icon"
                      onClick={() => editBus(b)}
                      title="Edit"
                    >
                      <Pencil size={15} />
                    </button>

                    <button
                      className="tiny-icon danger-text"
                      onClick={() => deleteBus(b)}
                      title="Delete"
                    >
                      <Trash2 size={15} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {!data.buses.length && (
            <div className="empty-state">
              No buses registered yet.
            </div>
          )}
        </div>

      </section>

      <section className="panel" id="active-trips">

        <div className="panel-heading compact">
          <div>
            <h2><Activity size={17} /> Active trips</h2>
            <p>
              Live trips are refreshed every 10 seconds.
            </p>
          </div>

          <span className="count-tag">
            {(data.activeTripList || data.activeTripDetails || []).length} running
</span>
</div>

{(data.activeTripList || data.activeTripDetails || []).length ? (
  (data.activeTripList || data.activeTripDetails || []).map(t => (
    <div className="trip-row" key={t._id}>
      <div>
        <b>
          {t.bus?.busNumber || 'Bus'} · {t.bus?.route || 'Route'}
        </b>

        <small>
          Driver: {t.driver?.name || 'Unknown'} ·
          Started: {fmtDate(t.startedAt)}
        </small>
      </div>
    </div>
  ))
) : (
  <p className="empty-state">No active trips currently.</p>
)}
      </section>

      <div className="admin-grid">

        <section className="panel">
          <div className="panel-heading compact">
            <div>
              <h2><Users size={17} /> Drivers list</h2>
              <p>Manage driver accounts and availability.</p>
            </div>

            <span className="count-tag">
              {data.drivers.length} drivers
            </span>
          </div>

          {data.drivers.map(d => (
            <div
              className="person-row driver-management-row"
              key={d._id}
            >
              <div className="avatar">
                {d.name?.[0]?.toUpperCase()}
              </div>

              <div className="driver-info">
                <b>{d.name}</b>
                <small>
                  {d.email} · {d.phone || 'No phone'} ·
                  {d.assignedBus?.busNumber || 'No bus assigned'}
                </small>
              </div>

              <button
                className="tiny-btn"
                onClick={() =>
                  updateDriver(d, d.active === false)
                }
              >
                {d.active === false ? 'Activate' : 'Deactivate'}
              </button>
            </div>
          ))}

          {!data.drivers.length && (
            <div className="empty-state">
              No drivers registered yet.
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading compact">
            <div>
              <h2><Users size={17} /> Registered students</h2>
              <p>{data.students.length} student accounts</p>
            </div>
          </div>

          {data.students.slice(0, 15).map(st => (
            <div className="person-row" key={st._id}>
              <div className="avatar">
                {st.name?.[0]}
              </div>

              <div>
                <b>{st.name}</b>
                <small>{st.email}</small>
              </div>
            </div>
          ))}
        </section>

      </div>

      <section className="panel">
        <div className="panel-heading compact">
          <div>
            <h2><Trash2 size={17} /> Deleted buses</h2>
            <p>
              Archived records are retained with the administrator's
              reason and can be restored.
            </p>
          </div>

          <span className="count-tag">
            {data.deletedBuses.length} archived
          </span>
        </div>

        {data.deletedBuses.length ? (
          data.deletedBuses.map(d => (
            <div className="archive-row" key={d._id}>
              <div>
                <b>{d.busNumber} · {d.route}</b>
                <p>Reason: {d.deletionReason || d.reason || 'No reason recorded'}</p>
                <small>
                  Deleted by {d.deletedBy?.name || 'Admin'} ·
                  {fmtDate(d.deletedAt)}
                </small>
              </div>

              <button
                className="secondary-btn"
                onClick={() => restoreBus(d._id)}
              >
                Restore bus
              </button>
            </div>
          ))
        ) : (
          <div className="empty-state">
            No buses have been deleted.
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading compact">
          <div>
            <h2>Trip history</h2>
            <p>Latest 100 recorded journeys.</p>
          </div>
        </div>

        {data.trips.slice(0, 12).map(t => (
          <div className="trip-row" key={t._id}>
            <div>
              <b>
                {t.bus?.busNumber || 'Bus'} ·
                {t.bus?.route || 'Route'}
              </b>

              <small>
                {t.driver?.name || 'Driver'} ·
                {fmtDate(t.startedAt)}
              </small>
            </div>

            <span className={`status-pill ${t.status.toLowerCase()}`}>
              {t.status}
            </span>
          </div>
        ))}

        {!data.trips.length && (
          <div className="empty-state">
            No trips recorded yet.
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading compact">
          <div>
            <h2><Activity size={17} /> Complete activity history</h2>
            <p>
              Bus additions, deletions, edits, driver changes,
              trip starts, completions and restores.
            </p>
          </div>

          <button className="secondary-btn" onClick={exportHistory}>
            Export CSV
          </button>
        </div>

        {(data.activities || data.activity || []).length ? (
  (data.activities || data.activity || []).map(a => (
            <div className="history-row" key={a._id}>
              <span className="history-mark" />

              <div>
                <b>
                  {(a.action || 'Activity').replaceAll('_', ' ')} ·
                  {a.entityLabel || a.entityType}
                </b>

                <p>
                  {a.actor?.name || 'System'}
                  {a.details?.reason
                    ? ` · Reason: ${a.details.reason}`
                    : ''}
                  {a.details?.driver
                    ? ` · Driver: ${a.details.driver}`
                    : ''}
                </p>

                <small>{fmtDate(a.createdAt)}</small>
              </div>
            </div>
          ))
        ) : (
          <div className="empty-state">
            No activity recorded yet.
          </div>
        )}
      </section>

    </div>
  );
}

/* =========================
   MAIN APP
========================= */

export default function App() {
  const [session, setSession] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('smartbusSession'));
    } catch {
      return null;
    }
  });

  const logout = () => {
    localStorage.removeItem('smartbusSession');
    setSession(null);
  };

  const login = data => {
    localStorage.setItem(
      'smartbusSession',
      JSON.stringify(data)
    );

    setSession(data);
  };

  if (!session?.token || !session?.user) {
    return <Auth onAuthSuccess={login} />;
  }

  const user = session.user;

  return (
    <Shell
      user={user}
      onLogout={logout}
      active={
        user.role === 'admin'
          ? 'Fleet management'
          : user.role === 'driver'
            ? 'My trip'
            : 'Bus tracking'
      }
    >
      {user.role === 'admin' ? (
        <AdminDashboard token={session.token} />
      ) : user.role === 'driver' ? (
        <DriverDashboard token={session.token} />
      ) : (
        <StudentDashboard token={session.token} />
      )}
    </Shell>
  );
}