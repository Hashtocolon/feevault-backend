import { useEffect, useRef, useState } from 'react';

// Live interactive Leaflet map showing Pickup, Drop, real road route & moving Truck GPS.
export default function RouteMap({
  height = 330,
  label,
  trips = [],
  selectedTrip = null,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const lastFitKeyRef = useRef('');
  const routeCacheRef = useRef(new Map());
  const [roadCoords, setRoadCoords] = useState(null);

  const list = trips.length > 0 ? trips : selectedTrip ? [selectedTrip] : [];
  const activeFocus =
    selectedTrip ||
    list.find((t) => t.originLat != null && t.destLat != null) ||
    list[0] ||
    null;

  const hasOriginDest =
    activeFocus &&
    activeFocus.originLat != null &&
    activeFocus.originLng != null &&
    activeFocus.destLat != null &&
    activeFocus.destLng != null;

  const routeKey = hasOriginDest
    ? `${activeFocus.originLat},${activeFocus.originLng}->${activeFocus.destLat},${activeFocus.destLng}`
    : '';

  // Fetch real road-following route geometry from OSRM (cached per origin->dest)
  useEffect(() => {
    if (!routeKey) {
      setRoadCoords(null);
      return;
    }
    const cached = routeCacheRef.current.get(routeKey);
    if (cached) {
      setRoadCoords(cached);
      return;
    }

    let cancelled = false;
    const url = `https://router.project-osrm.org/route/v1/driving/${activeFocus.originLng},${activeFocus.originLat};${activeFocus.destLng},${activeFocus.destLat}?overview=full&geometries=geojson`;
    fetch(url)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        const coords = data?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length > 1) {
          const latLngs = coords.map(([lng, lat]) => [lat, lng]);
          routeCacheRef.current.set(routeKey, latLngs);
          setRoadCoords(latLngs);
        } else {
          setRoadCoords(null);
        }
      })
      .catch(() => {
        if (!cancelled) setRoadCoords(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routeKey, activeFocus?.originLat, activeFocus?.originLng, activeFocus?.destLat, activeFocus?.destLng]);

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
    const invTimer = setTimeout(() => map.invalidateSize(), 150);

    return () => {
      clearTimeout(invTimer);
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      lastFitKeyRef.current = '';
    };
  }, []);

  useEffect(() => {
    const L = window.L;
    const map = mapRef.current;
    const layer = layerGroupRef.current;
    if (!L || !map || !layer) return;

    layer.clearLayers();

    const bounds = [];

    if (hasOriginDest) {
      const origin = [activeFocus.originLat, activeFocus.originLng];
      const dest = [activeFocus.destLat, activeFocus.destLng];
      const path = Array.isArray(roadCoords) && roadCoords.length > 1 ? roadCoords : [origin, dest];
      bounds.push(origin, dest);
      if (activeFocus.lat != null && activeFocus.lng != null) {
        bounds.push([activeFocus.lat, activeFocus.lng]);
      }

      // Soft outer glow under road route
      L.polyline(path, {
        color: '#6F03A6',
        weight: 9,
        opacity: 0.18,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layer);

      // Crisp road-following route line (Zoopp Purple -> Royal Blue road corridor)
      L.polyline(path, {
        color: '#6F03A6',
        weight: 4.5,
        opacity: 0.92,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layer);

      const pickupIcon = L.divIcon({
        className: 'zoop-pin-pickup',
        html: `<div style="width:26px;height:26px;border-radius:50%;background:#16a34a;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;font-family:Manrope,sans-serif;">P</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker(origin, { icon: pickupIcon })
        .bindPopup(`<div style="font-family:Manrope,sans-serif;max-width:240px;"><b style="color:#16a34a;">Pickup Point</b><div style="font-size:12px;margin-top:3px;">${activeFocus.pickupAddress || 'Origin'}</div></div>`)
        .addTo(layer);

      const dropIcon = L.divIcon({
        className: 'zoop-pin-drop',
        html: `<div style="width:26px;height:26px;border-radius:50%;background:#2563eb;border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;color:#fff;font-size:11px;font-weight:900;font-family:Manrope,sans-serif;">D</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      L.marker(dest, { icon: dropIcon })
        .bindPopup(`<div style="font-family:Manrope,sans-serif;max-width:240px;"><b style="color:#2563eb;">Drop Point</b><div style="font-size:12px;margin-top:3px;">${activeFocus.dropAddress || 'Destination'}</div></div>`)
        .addTo(layer);
    }

    for (const t of list) {
      if (t.lat == null || t.lng == null) continue;
      const pos = [t.lat, t.lng];
      if (!hasOriginDest) bounds.push(pos);

      const isBreach = t.tempStatus === 'BREACH';
      const isLive = !['COMPLETED', 'CANCELLED', 'FAILED_DELIVERY'].includes(t.status);
      const color = isBreach ? '#dc2626' : isLive ? '#0e86a0' : '#475569';

      const icon = L.divIcon({
        className: 'zoop-truck-pin',
        html: `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;">
            ${isLive ? `<span style="position:absolute;width:34px;height:34px;border-radius:50%;background:${color};opacity:0.25;"></span>` : ''}
            <div style="width:28px;height:28px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.32);display:flex;align-items:center;justify-content:center;color:#fff;font-size:13px;font-weight:800;">
              🚛
            </div>
          </div>
        `,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });

      L.marker(pos, { icon, zIndexOffset: 400 })
        .bindPopup(`
          <div style="font-family:Manrope,sans-serif;min-width:190px;">
            <div style="font-weight:800;color:#0e86a0;margin-bottom:3px;">${t.tripReference}</div>
            <div style="font-size:12px;font-weight:700;">${t.vehicleNumber || t.vehicle}</div>
            <div style="font-size:11.5px;color:#475569;">${t.driverName || t.driver}</div>
            ${t.customer ? `<div style="font-size:11.5px;color:#0f172a;margin-top:2px;">Customer: <b>${t.customer}</b></div>` : ''}
            <div style="font-size:11.5px;margin-top:4px;">Temp: <b>${t.currentTemp !== null ? `${t.currentTemp}°C` : '—'}</b> · Door: <b>${t.doorStatus || 'CLOSED'}</b></div>
            <div style="font-size:11px;color:#64748b;">Status: ${t.status || 'IN_TRANSIT'}</div>
          </div>
        `)
        .addTo(layer);
    }

    const fitKey = `${activeFocus?.tripReference || ''}:${roadCoords ? 'road' : 'line'}:${list.map((t) => t.tripReference).join(',')}`;
    if (fitKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = fitKey;
      if (selectedTrip && selectedTrip.lat != null && selectedTrip.lng != null && selectedTrip.originLat == null) {
        map.setView([selectedTrip.lat, selectedTrip.lng], 12, { animate: true });
      } else if (bounds.length > 0) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
      }
    }
  }, [trips, selectedTrip, roadCoords, hasOriginDest, activeFocus]);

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
      <div
        style={{
          position: 'absolute',
          right: 12,
          top: 12,
          zIndex: 500,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '6px 12px',
          borderRadius: 999,
          background: 'rgba(15, 23, 42, 0.84)',
          color: '#fff',
          fontSize: 11,
          fontWeight: 700,
          backdropFilter: 'blur(6px)',
          boxShadow: '0 4px 12px rgba(15, 23, 42, 0.2)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a' }} /> Pickup
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 12, height: 3, borderRadius: 2, background: '#a855f7' }} /> Road Route
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span>🚛</span> Truck
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563eb' }} /> Drop
        </span>
      </div>
    </div>
  );
}
