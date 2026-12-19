import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download, Plus, Package, Truck, Gauge, Clock, RefreshCw, AlertTriangle, Phone,
  UserCheck, FileWarning, Thermometer, WifiOff, BellRing, Settings2, Repeat, CheckCircle2,
  Send, Timer, Hand, ArrowRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, Card, KV, PageHeader, Stats, Temp } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';
import RouteMap from '../components/RouteMap.jsx';
import { downloadCSV } from '../lib/csv.js';
import { adminApi } from '../lib/api.js';
import { useAutoRefresh } from '../lib/useAutoRefresh.js';

function statusTone(status = '') {
  const s = String(status).toUpperCase();
  if (s === 'COMPLETED' || s === 'DELIVERED') return 'green';
  if (s === 'IN_TRANSIT' || s === 'LOADING' || s === 'AT_PICKUP' || s === 'AT_DELIVERY') return 'blue';
  if (s === 'CANCELLED' || s === 'FAILED_DELIVERY') return 'red';
  return 'amber';
}

/* ───────────────────────── Dashboard ───────────────────────── */

export function Dashboard() {
  const { go, openForm, openDetail, toast } = useApp();
  const weekday = new Date().toLocaleDateString('en-IN', { weekday: 'long' });
  const [kpis, setKpis] = useState(null);
  const [trips, setTrips] = useState([]);
  const [queue, setQueue] = useState([]);
  const [focusRef, setFocusRef] = useState(null);
  const mapCardRef = useRef(null);

  const loadAll = useCallback(async () => {
    try {
      const [k, t, n] = await Promise.all([
        adminApi.kpis().catch(() => null),
        adminApi.liveTrips().catch(() => []),
        adminApi.notifications().catch(() => ({ notifications: [] })),
      ]);
      if (k) setKpis(k);
      if (Array.isArray(t)) setTrips(t);
      if (Array.isArray(n?.notifications)) setQueue(n.notifications.slice(0, 5));
    } catch {
      // Ignore transient load error
    }
  }, []);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 10000);
    return () => clearInterval(timer);
  }, [loadAll]);

  const rows = trips.map((t) => ({
    id: t.tripReference,
    customer: t.customer || 'Customer',
    companyName: t.companyName || null,
    pickupAddress: t.pickupAddress || '—',
    dropAddress: t.dropAddress || '—',
    route: t.route,
    vehicle: t.vehicleNumber || t.vehicle,
    driver: t.driverName || t.driver,
    temp: t.currentTemp !== null && t.currentTemp !== undefined ? `${t.currentTemp}°C` : '—',
    tempState: t.tempStatus === 'BREACH' ? 'bad' : 'ok',
    eta: t.eta || '—',
    status: t.status || 'IN_TRANSIT',
    tone: t.tempStatus === 'BREACH' ? 'red' : statusTone(t.status),
    raw: t,
  }));

  const columns = [
    { key: 'id', label: 'Trip', className: 'id' },
    {
      key: 'customer',
      label: 'Customer',
      render: (r) => (
        <div>
          <b>{r.customer}</b>
          {r.companyName && <span className="sec">{r.companyName}</span>}
        </div>
      ),
      csv: (r) => (r.companyName ? `${r.customer} (${r.companyName})` : r.customer),
    },
    {
      key: 'route',
      label: 'Pickup & Drop Address',
      render: (r) => (
        <div style={{ minWidth: 230, maxWidth: 340, whiteSpace: 'normal', lineHeight: 1.35, fontSize: 12 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start', marginBottom: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#16a34a', marginTop: 5, flexShrink: 0 }} />
            <span><b>Pickup:</b> {r.pickupAddress}</span>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#2563eb', marginTop: 5, flexShrink: 0 }} />
            <span><b>Drop:</b> {r.dropAddress}</span>
          </div>
        </div>
      ),
      csv: (r) => `${r.pickupAddress} -> ${r.dropAddress}`,
    },
    { key: 'vehicle', label: 'Vehicle / driver', render: (r) => (<><span className="mono">{r.vehicle}</span><span className="sec">{r.driver}</span></>), csv: (r) => `${r.vehicle} · ${r.driver}` },
    { key: 'temp', label: 'Temperature', render: (r) => <Temp value={r.temp} state={r.tempState} /> },
    { key: 'eta', label: 'ETA', className: 'id' },
    { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
    {
      label: 'Action', noExport: true,
      render: (r) => r.tone === 'red'
        ? <Button size="sm" variant="danger" onClick={() => go('alerts')}>Resolve</Button>
        : (
          <div className="row-actions">
            <Button
              size="sm"
              variant={focusRef === r.id ? 'primary' : undefined}
              onClick={() => {
                setFocusRef(r.id);
                mapCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                toast(`Focused ${r.id} on map`);
              }}
            >
              Map
            </Button>
            <Button size="sm" onClick={() => openDetail(r.raw || r.id)}>View</Button>
          </div>
        ),
    },
  ];

  const healthyCount = trips.filter((t) => t.tempStatus !== 'BREACH').length;
  const breachCount = trips.filter((t) => t.tempStatus === 'BREACH').length;
  const activeFocus = trips.find((t) => t.tripReference === focusRef) || trips.find((t) => t.originLat != null && t.destLat != null) || trips[0] || null;

  return (
    <>
      <PageHeader eyebrow={`${weekday} · Control tower`} title="Operations overview"
        description="Live cold-chain network connected to Customer & Driver apps. Auto-refreshes every 10 s.">
        <Button icon={Download} onClick={() => { downloadCSV('live-trips.csv', columns, rows); toast('CSV downloaded'); }}>Export data</Button>
        <Button variant="primary" icon={Plus} onClick={() => openForm('booking')}>Create test booking</Button>
      </PageHeader>

      <Stats items={[
        { label: 'Active shipments', value: String(kpis?.activeShipments ?? trips.length), icon: Package, tone: 'blue' },
        { label: 'Trips on road', value: String(kpis?.tripsOnRoad ?? 0), sub: `${kpis?.completedTrips ?? 0} completed · ${kpis?.totalTrips ?? 0} total`, icon: Truck },
        { label: 'Pending KYC / Docs', value: String(kpis?.pendingVerifications ?? 0), icon: Gauge, tone: 'violet' },
        { label: 'SLA compliance', value: `${kpis?.slaCompliancePercent ?? 100}%`, icon: Clock, tone: 'green' },
      ]} />

      <div className="grid two-col">
        <div ref={mapCardRef}>
          <Card title="Live reefer network" subtitle="Driver GPS + route corridor · auto-syncs every 10 s" actions={<Badge tone="green">Live</Badge>}>
            <RouteMap
              height={340}
              trips={trips}
              selectedTrip={activeFocus}
              label={activeFocus ? `${activeFocus.tripReference} · ${activeFocus.vehicleNumber || 'Truck'} · ${activeFocus.status}` : 'Waiting for active trip'}
            />
            {activeFocus && (
              <div style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'var(--tint, #f8fafc)',
                border: '1px solid var(--line, #e2e8f0)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                flexWrap: 'wrap',
                fontSize: 12.5,
              }}>
                <div>
                  <b>{activeFocus.tripReference}</b> · {activeFocus.customer || 'Customer'}
                  {activeFocus.companyName ? ` (${activeFocus.companyName})` : ''}
                  <div className="muted" style={{ fontSize: 11.5, marginTop: 2 }}>
                    {activeFocus.driverName || 'Driver'} · {activeFocus.vehicleNumber || '—'} · Source: {activeFocus.source || 'Driver GPS'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Badge tone="green">{healthyCount} healthy</Badge>
                  <Badge tone={breachCount > 0 ? 'red' : 'blue'}>{breachCount} critical</Badge>
                </div>
              </div>
            )}
          </Card>
        </div>

        <Card title="Urgent action queue" subtitle={`${queue.length} live alerts`}
          actions={<Button size="sm" variant="ghost" onClick={() => go('alerts')}>View all <ArrowRight size={13} /></Button>}>
          {queue.length === 0 ? (
            <p className="muted" style={{ padding: '18px 0', margin: 0 }}>No urgent alerts right now.</p>
          ) : (
            queue.map((q) => (
              <div className="queue-item" key={q.id}>
                <span className={`queue-icon ${q.tone || 'blue'}`}>
                  {q.tone === 'red' ? <FileWarning size={16} /> : q.tone === 'amber' ? <Truck size={16} /> : <UserCheck size={16} />}
                </span>
                <div className="queue-body">
                  <b>{q.title}</b>
                  <p>{q.message}</p>
                  <Button size="sm" variant={q.tone === 'red' ? 'danger' : q.tone === 'amber' ? 'warning' : undefined} onClick={() => go(q.page || 'alerts')}>
                    Open
                  </Button>
                </div>
              </div>
            ))
          )}
        </Card>
      </div>

      <div className="mt">
        <DataTable title="Live & recent shipment activity" columns={columns} rows={rows}
          headerExtra={<Button size="sm" variant="ghost" onClick={() => go('live')}>Open trip monitor <ArrowRight size={13} /></Button>} />
      </div>
    </>
  );
}

/* ───────────────────────── Live trip monitor ───────────────────────── */

export function Live() {
  const { go, openForm, toast } = useApp();
  const [trips, setTrips] = useState([]);
  const [selectedRef, setSelectedRef] = useState(null);

  const loadTrips = useCallback(async () => {
    try {
      const data = await adminApi.liveTrips();
      if (Array.isArray(data)) {
        setTrips(data);
        setSelectedRef((prev) => prev || data[0]?.tripReference || null);
      }
    } catch {
      // Ignore transient poll error
    }
  }, []);

  useEffect(() => {
    loadTrips();
    const timer = setInterval(loadTrips, 8000);
    return () => clearInterval(timer);
  }, [loadTrips]);

  const selected = trips.find((t) => t.tripReference === selectedRef) || trips[0] || null;

  const rows = trips.map((t) => ({
    id: t.tripReference,
    vehicle: t.vehicleNumber || t.vehicle,
    customer: t.customer,
    setpoint: t.targetRange || (t.targetSetpoint !== null ? `${t.targetSetpoint}°C` : '—'),
    current: t.currentTemp !== null && t.currentTemp !== undefined ? `${t.currentTemp}°C` : '—',
    state: t.tempStatus === 'BREACH' ? 'bad' : 'ok',
    source: t.source || 'Driver GPS',
    updated: t.updatedAt ? new Date(t.updatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '—',
    gps: t.lat && t.lng ? `${t.lat.toFixed(3)}, ${t.lng.toFixed(3)}` : '—',
    health: t.tempStatus === 'BREACH' ? 'Critical' : t.status || 'Healthy',
    tone: t.tempStatus === 'BREACH' ? 'red' : statusTone(t.status),
  }));

  const columns = [
    { key: 'id', label: 'Trip', className: 'id' },
    { key: 'vehicle', label: 'Vehicle', className: 'id' },
    { key: 'customer', label: 'Customer' },
    { key: 'setpoint', label: 'Target', className: 'id' },
    { key: 'current', label: 'Current', render: (r) => <Temp value={r.current} state={r.state} /> },
    { key: 'source', label: 'Source' },
    { key: 'updated', label: 'Last ping' },
    { key: 'gps', label: 'Live GPS', className: 'id' },
    { key: 'health', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.health}</Badge> },
    {
      label: 'Action', noExport: true,
      render: (r) =>
        r.tone === 'red' ? <Button size="sm" variant="danger" onClick={() => go('alerts')}>Alert</Button>
        : <Button size="sm" onClick={() => setSelectedRef(r.id)}>Focus map</Button>,
    },
  ];

  const onRoadCount = trips.filter((t) => !['COMPLETED', 'CANCELLED', 'FAILED_DELIVERY'].includes(t.status)).length;
  const healthyCount = trips.filter((t) => t.tempStatus !== 'BREACH').length;
  const breachCount = trips.filter((t) => t.tempStatus === 'BREACH').length;

  return (
    <>
      <PageHeader eyebrow="Operations / Fleet visibility" title="Live trip monitor"
        description="Real-time GPS pings, reefer temperature logs, door events and bolt seal status.">
        <Button icon={RefreshCw} onClick={() => { loadTrips(); toast('Live telemetry refreshed'); }}>Refresh</Button>
        <Button variant="primary" icon={Plus} onClick={() => openForm('incident')}>Raise incident</Button>
      </PageHeader>

      <Stats items={[
        { label: 'Trips on road', value: String(onRoadCount), icon: Truck },
        { label: 'Temperature healthy', value: String(healthyCount), icon: Thermometer, tone: 'green' },
        { label: 'Total tracked', value: String(trips.length), icon: WifiOff, tone: 'amber' },
        { label: 'Temp alerts', value: String(breachCount), icon: BellRing, tone: 'red' },
      ]} />

      <div className="grid two-col">
        <Card title="Live GPS map" subtitle="Auto-refreshes every 8 s · click pin for details">
          <RouteMap
            height={360}
            trips={trips}
            selectedTrip={selected}
            label={selected ? `${selected.tripReference} · ${selected.route}` : 'No trips found'}
          />
        </Card>
        <Card
          title={selected ? `Selected: ${selected.tripReference}` : 'Selected trip'}
          subtitle={selected ? `${selected.customer} · ${selected.driver}` : 'Select a trip below'}
          actions={selected ? <Badge tone={statusTone(selected.status)}>{selected.status}</Badge> : null}
        >
          {selected ? (
            <>
              <KV label="Temperature / target">
                <Temp value={`${selected.currentTemp !== null ? `${selected.currentTemp}°C` : '—'} / ${selected.targetRange || '—'}`} state={selected.tempStatus === 'BREACH' ? 'bad' : 'ok'} />
              </KV>
              <KV label="Data source">{selected.source}</KV>
              <KV label="Door status"><Badge tone={selected.doorStatus === 'OPEN' ? 'red' : 'green'}>{selected.doorStatus || 'CLOSED'}</Badge></KV>
              <KV label="Bolt e-seal"><span className="mono">{selected.eSealNumber || '—'}</span></KV>
              <KV label="Live coordinates">
                <span className="mono">{selected.lat && selected.lng ? `${selected.lat.toFixed(5)}, ${selected.lng.toFixed(5)}` : 'Waiting for GPS'}</span>
              </KV>
              <KV label="ETA">{selected.eta || '—'}</KV>
              <div className="head-actions" style={{ marginTop: 14 }}>
                <Button size="sm" icon={Phone} onClick={() => toast(`Driver: ${selected.driver}`)}>Driver info</Button>
                <Button size="sm" variant="warning" onClick={() => openForm('decision')}>Customer decision</Button>
                <Button size="sm" variant="danger" icon={AlertTriangle} onClick={() => openForm('incident')}>Emergency</Button>
              </div>
            </>
          ) : (
            <p className="muted">No trips available yet.</p>
          )}
        </Card>
      </div>

      <div className="mt">
        <DataTable title="Active & recent trip telemetry" search="Search trip / vehicle" columns={columns} rows={rows} exportName="telemetry.csv" />
      </div>
    </>
  );
}

/* ───────────────────────── Dispatch ───────────────────────── */

export function Dispatch() {
  const { openForm } = useApp();
  const [queue, setQueue] = useState([]);

  useAutoRefresh(() => {
    adminApi.dispatchQueue().then((d) => {
      if (Array.isArray(d)) setQueue(d);
    }).catch(() => {});
  }, 10000);

  const rows = queue.map((q) => ({
    id: q.bookingRef,
    route: q.route || '—',
    cargo: q.cargo || 'Cold Chain',
    offer: `Wave ${q.currentWave || 1}`,
    tone: q.status === 'SEARCHING' ? 'amber' : 'blue',
    left: `${q.waveRemainingSeconds ?? 0}s`,
    status: q.status,
  }));

  const columns = [
    { key: 'id', label: 'Booking', className: 'id' },
    { key: 'route', label: 'Route' },
    { key: 'cargo', label: 'Cargo' },
    { key: 'offer', label: 'Offer status', render: (r) => <Badge tone={r.tone}>{r.offer}</Badge> },
    { key: 'left', label: 'Time left', className: 'id' },
    { label: 'Action', noExport: true, render: () => <Button size="sm" variant="accent" onClick={() => openForm('assign')}>Allocate</Button> },
  ];

  return (
    <>
      <PageHeader eyebrow="Operations / Allocation" title="Dispatch & allocation"
        description="Live unassigned customer bookings, wave timeouts and manual vehicle assignment.">
        <Button icon={Settings2} onClick={() => openForm('rules')}>Offer rules</Button>
        <Button variant="primary" icon={Plus} onClick={() => openForm('assign')}>Manual allocation</Button>
      </PageHeader>

      <Stats items={[
        { label: 'Awaiting allocation', value: String(rows.length), icon: Timer, tone: 'amber' },
        { label: 'Offers in progress', value: String(rows.filter((r) => r.status === 'SEARCHING').length), icon: Send, tone: 'blue' },
        { label: 'Auto-dispatch', value: 'Active', icon: CheckCircle2, tone: 'green' },
        { label: 'Manual queue', value: String(rows.length), icon: Hand, tone: 'red' },
      ]} />

      <DataTable title="Unassigned bookings" columns={columns} rows={rows}
        headerExtra={<Badge tone="amber">{rows.length} waiting</Badge>} />

      <div className="grid even-col mt">
        <Card title="Dispatch wave configuration" actions={<Button size="sm" onClick={() => openForm('rules')}>Edit rules</Button>}>
          <KV label="Wave 1 · nearby online vehicles">90 sec timeout</KV>
          <KV label="Matching criteria">Vehicle class · duty ONLINE · proximity</KV>
          <KV label="Fallback">Manual Ops allocation</KV>
        </Card>
        <Card title="Reassignment checklist" actions={<Button size="sm" variant="warning" icon={Repeat} onClick={() => openForm('reassign')}>Start reassignment</Button>}>
          <ul className="checklist">
            {['Re-match eligible vehicle and driver', 'Update e-way bill Part-B for new vehicle', 'Notify customer & driver via FCM push'].map((t) => (
              <li key={t}><CheckCircle2 size={16} />{t}</li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
