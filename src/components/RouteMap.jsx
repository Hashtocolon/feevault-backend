import { useEffect, useRef } from 'react';

// Live interactive Leaflet map showing real truck GPS positions, routes & status.
export default function RouteMap({
  height = 330,
  label,
  trips = [],
  selectedTrip = null,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const markersRef = useRef(new Map());

  useEffect(() => {
    const L = window.L;
    if (!L || !containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: false,
    }).setView([13.2, 76.2], 7);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markersRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!L || !map || !layer) return;

    layer.clearLayers();
    markersRef.current.clear();

    const list = trips.length > 0 ? trips : selectedTrip ? [selectedTrip] : [];
    const bounds = [];

    const activeFocus = selectedTrip || list[0];
    if (
      activeFocus &&
      activeFocus.originLat != null &&
      activeFocus.originLng != null &&
      activeFocus.destLat != null &&
      activeFocus.destLng != null
    ) {
      const origin = [activeFocus.originLat, activeFocus.originLng];
      const dest = [activeFocus.destLat, activeFocus.destLng];
      bounds.push(origin, dest);

      L.polyline([origin, dest], {
        color: '#0ea5e9',
        weight: 3.5,
        dashArray: '8 6',
        opacity: 0.9,
      }).addTo(layer);

      L.circleMarker(origin, {
        radius: 6,
        color: '#16a34a',
        fillColor: '#16a34a',
        fillOpacity: 1,
      })
        .bindPopup(`<b>Pickup</b><br/>${activeFocus.pickupAddress || 'Origin'}`)
        .addTo(layer);

      L.circleMarker(dest, {
        radius: 6,
        color: '#2563eb',
        fillColor: '#2563eb',
        fillOpacity: 1,
      })
        .bindPopup(`<b>Drop</b><br/>${activeFocus.dropAddress || 'Destination'}`)
        .addTo(layer);
    }

    for (const t of list) {
      if (t.lat == null || t.lng == null) continue;
      const pos = [t.lat, t.lng];
      bounds.push(pos);

      const isBreach = t.tempStatus === 'BREACH';
      const isLive = !['COMPLETED', 'CANCELLED', 'FAILED_DELIVERY'].includes(t.status);
      const color = isBreach ? '#dc2626' : isLive ? '#0e86a0' : '#475569';

      const icon = L.divIcon({
        className: 'zoop-truck-pin',
        html: `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;">
            ${isLive ? `<span style="position:absolute;width:30px;height:30px;border-radius:50%;background:${color};opacity:0.25;"></span>` : ''}
            <div style="width:26px;height:26px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-size:12px;font-weight:800;">
              🚛
            </div>
          </div>
        `,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });

      const marker = L.marker(pos, { icon }).addTo(layer);
      marker.bindPopup(`
        <div style="font-family:Manrope,sans-serif;min-width:170px;">
          <div style="font-weight:800;color:#0e86a0;margin-bottom:3px;">${t.tripReference}</div>
          <div style="font-size:12px;font-weight:700;">${t.vehicleNumber || t.vehicle}</div>
          <div style="font-size:11.5px;color:#475569;">${t.driverName || t.driver}</div>
          <div style="font-size:11.5px;margin-top:4px;">Temp: <b>${t.currentTemp !== null ? `${t.currentTemp}°C` : '—'}</b> · Door: <b>${t.doorStatus || 'CLOSED'}</b></div>
          <div style="font-size:11px;color:#64748b;">Status: ${t.status || 'IN_TRANSIT'}</div>
        </div>
      `);
      markersRef.current.set(t.tripReference, marker);
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [trips, selectedTrip]);

  return (
    <div className="map" style={{ height, position: 'relative' }}>
      <div
        ref={containerRef}
        style={{ width: '100%', height: '100%', borderRadius: 12 }}
      />
      {label && (
        <div className="map-tag" style={{ zIndex: 500 }}>
          {label}
        </div>
      )}
    </div>
  );
}
