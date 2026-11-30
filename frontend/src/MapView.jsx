import React, { useEffect, useMemo } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  useMap
} from 'react-leaflet';

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const college = [12.8698, 80.2206];

// College marker
const collegeIcon = L.divIcon({
  className: '',
  html: `
    <div style="
      width:38px;
      height:38px;
      background:#b7f34a;
      border:3px solid #172018;
      border-radius:50%;
      display:flex;
      align-items:center;
      justify-content:center;
      font-size:21px;
      box-shadow:0 3px 12px #0008;
    ">🏫</div>
  `,
  iconSize: [38, 38],
  iconAnchor: [19, 19]
});

// Bus marker
const busIcon = L.divIcon({
  className: '',
  html: `
    <div style="
      width:38px;
      height:38px;
      background:#172018;
      border:3px solid #b7f34a;
      border-radius:50%;
      display:flex;
      align-items:center;
      justify-content:center;
      font-size:21px;
      box-shadow:0 3px 12px #0008;
    ">🚌</div>
  `,
  iconSize: [38, 38],
  iconAnchor: [19, 19]
});

// Automatically show all buses when their locations first appear.
// Does not keep zooming whenever GPS updates.
function FitBuses({ buses }) {
  const map = useMap();

  const trackedIds = useMemo(
    () => buses
      .filter(b =>
        Number.isFinite(Number(b.location?.latitude)) &&
        Number.isFinite(Number(b.location?.longitude))
      )
      .map(b => b._id)
      .sort()
      .join(','),
    [buses]
  );

  useEffect(() => {
    const points = [
      college,
      ...buses
        .filter(b =>
          Number.isFinite(Number(b.location?.latitude)) &&
          Number.isFinite(Number(b.location?.longitude))
        )
        .map(b => [
          Number(b.location.latitude),
          Number(b.location.longitude)
        ])
    ];

    if (points.length > 1) {
      map.fitBounds(points, {
        padding: [40, 40],
        maxZoom: 14
      });
    }
  }, [trackedIds, map]);

  return null;
}

export default function MapView({ buses = [] }) {

  const tracked = buses.filter(bus =>
    Number.isFinite(Number(bus.location?.latitude)) &&
    Number.isFinite(Number(bus.location?.longitude))
  );

  return (
    <div className="map-frame">

      <MapContainer
        center={college}
        zoom={12}
        scrollWheelZoom={true}
        className="live-map"
      >

        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {/* College destination */}
        <Marker position={college} icon={collegeIcon}>
          <Popup>
            <b>Sathyabama University</b>
            <br />
            College destination
          </Popup>
        </Marker>

        {/* Live buses */}
        {tracked.map(bus => {

          const position = [
            Number(bus.location.latitude),
            Number(bus.location.longitude)
          ];

          const route = (bus.routePath || []).filter(
            point =>
              Array.isArray(point) &&
              point.length === 2 &&
              point.every(value => Number.isFinite(Number(value)))
          );

          return (
            <React.Fragment key={bus._id}>

              {/* Route line, if route coordinates exist */}
              {route.length > 1 && (
                <Polyline
                  positions={route}
                  pathOptions={{
                    color: '#b7f34a',
                    weight: 4,
                    opacity: 0.8
                  }}
                />
              )}

              {/* Bus location */}
              <Marker
                position={position}
                icon={busIcon}
              >
                <Popup>
                  <b>Bus {bus.busNumber}</b>
                  <br />
                  Route: {bus.route}
                  <br />
                  Driver: {bus.assignedDriver?.name || 'Not assigned'}
                  <br />
                  Status: {bus.status || 'Offline'}
                  <br />
                  ETA: {bus.estimatedArrivalMinutes ?? 'Calculating'} min
                  <br />
                  Last update: {
                    bus.lastGpsAt
                      ? new Date(bus.lastGpsAt).toLocaleTimeString()
                      : 'Not available'
                  }
                </Popup>
              </Marker>

            </React.Fragment>
          );
        })}

        <FitBuses buses={buses} />

      </MapContainer>

      {/* Map legend */}
      <div className="map-legend">
        <span>
          <i className="legend-bus" />
          Live bus
        </span>

        <span>🏫 College</span>

        <span>
          {tracked.length} bus location
          {tracked.length === 1 ? '' : 's'} reporting
        </span>
      </div>

    </div>
  );
}