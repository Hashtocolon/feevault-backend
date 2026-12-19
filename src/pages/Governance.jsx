import { useState } from 'react';
import {
  Plus, Save, Send, RefreshCw, Cpu, Wifi, WifiOff, Radio, CalendarClock, Download,
  ArrowRight, Users, ShieldCheck, Hourglass, Scale, TrendingUp, Clock, Thermometer, Repeat,
  Check, X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, Card, FormField, PageHeader, Stats, Tabs, Note } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';

/* ───────────────────────── Master configuration ───────────────────────── */

const SEG = [
  { id: '1', a: 'Vegetarian', b: 'Non-vegetarian', rule: 'Separate compartment', tone: 'amber', cond: 'Validated bulkhead', subject: 'Segregation rule' },
  { id: '2', a: 'Jain', b: 'Non-veg / odorous', rule: 'Never share', tone: 'red', cond: 'Dedicated vehicle', subject: 'Jain cargo rule' },
  { id: '3', a: 'Frozen seafood', b: 'Bakery / dry goods', rule: 'Separate compartment', tone: 'amber', cond: 'Odour isolation', subject: 'Seafood cargo rule' },
  { id: '4', a: 'Chilled dairy', b: 'Chilled produce', rule: 'Compatible', tone: 'green', cond: 'Same temperature band', subject: 'Dairy cargo rule' },
];
const TEMP_RULES = [
  { id: 'Frozen meat / seafood', band: '−18°C to −22°C', warn: '5 min', crit: '10 min', door: '3 min' },
  { id: 'Ice cream', band: '−25°C', warn: '3 min', crit: '8 min', door: '2 min' },
  { id: 'Dairy / chilled', band: '+2°C to +8°C', warn: '10 min', crit: '20 min', door: '5 min' },
  { id: 'Controlled ambient', band: '+15°C to +25°C', warn: '15 min', crit: '30 min', door: '5 min' },
];
const VEHICLE_CLASSES = [
  { id: '14 ft reefer', payload: '3,500', vol: '18', temp: '−25°C to +8°C', comp: '1–2' },
  { id: '17 ft reefer', payload: '5,000', vol: '24', temp: '−25°C to +8°C', comp: '1–3' },
  { id: '20 ft reefer', payload: '7,500', vol: '32', temp: '−25°C to +25°C', comp: '1–3' },
];

const fieldsWithDefaults = (list) => (
  <div className="form-grid">
    {list.map(([field, def]) => <FormField key={field.label} field={field} defaultValue={def} />)}
  </div>
);

export function Config() {
  const { openForm, openReview, toast } = useApp();
  return (
    <>
      <PageHeader eyebrow="Platform / Rules engine" title="Master configuration"
        description="Cargo compatibility, thresholds, pricing, serviceability, vehicle classes and policy.">
        <Button icon={Save} onClick={() => toast('Configuration saved as draft')}>Save draft</Button>
        <Button variant="primary" icon={Send} onClick={() => toast('Submitted for maker-checker approval')}>Submit for approval</Button>
      </PageHeader>

      <Tabs items={[
        { id: 'seg', label: 'Segregation' },
        { id: 'temp', label: 'Temperature & door' },
        { id: 'pricing', label: 'Rate cards' },
        { id: 'service', label: 'Serviceability' },
        { id: 'vehicles', label: 'Vehicle classes' },
        { id: 'policy', label: 'Cancellation & retention' },
      ]}>
        {(tab) => (
          <>
            {tab === 'seg' && (
              <DataTable title="Cargo segregation matrix" rows={SEG}
                headerExtra={<Button size="sm" variant="primary" icon={Plus} onClick={() => openForm('seg')}>Add rule</Button>}
                columns={[
                  { key: 'a', label: 'Cargo A', render: (r) => <b>{r.a}</b> },
                  { key: 'b', label: 'Cargo B', render: (r) => <b>{r.b}</b> },
                  { key: 'rule', label: 'Rule', render: (r) => <Badge tone={r.tone}>{r.rule}</Badge> },
                  { key: 'cond', label: 'Condition' },
                  { label: 'Action', noExport: true, render: (r) => <Button size="sm" onClick={() => openReview(r.subject)}>Edit</Button> },
                ]} />
            )}
            {tab === 'temp' && (
              <DataTable title="Temperature excursion & door-open rules" rows={TEMP_RULES}
                columns={[
                  { key: 'id', label: 'Cargo', render: (r) => <b>{r.id}</b> },
                  { key: 'band', label: 'Target band', className: 'id' },
                  { key: 'warn', label: 'Warning', render: (r) => <Badge tone="amber" plain>{r.warn}</Badge> },
                  { key: 'crit', label: 'Critical', render: (r) => <Badge tone="red" plain>{r.crit}</Badge> },
                  { key: 'door', label: 'Door grace', className: 'id' },
                  { label: 'Defrost', render: () => <span className="muted">Configured schedule</span> },
                ]} />
            )}
            {tab === 'pricing' && (
              <Card title="Pricing rate card editor" subtitle="FTL Standard South · draft"
                actions={<Button size="sm" variant="primary" icon={Save} onClick={() => toast('Rate card saved as draft')}>Save rate card</Button>}>
                {fieldsWithDefaults([
                  [{ label: 'Rate card name', type: 'text' }, 'FTL Standard South'],
                  [{ label: 'Vehicle class', type: 'select', options: ['14 ft reefer', '17 ft reefer', '20 ft reefer'] }],
                  [{ label: 'Base fare ₹', type: 'number' }, 4500],
                  [{ label: 'Per km ₹', type: 'number' }, 32],
                  [{ label: 'Reefer surcharge %', type: 'number' }, 12],
                  [{ label: 'Waiting free time (min)', type: 'number' }, 60],
                  [{ label: 'Waiting charge / hour ₹', type: 'number' }, 350],
                  [{ label: 'Night surcharge %', type: 'number' }, 8],
                  [{ label: 'GST %', type: 'number' }, 5],
                ])}
              </Card>
            )}
            {tab === 'service' && (
              <Card title="Serviceability & corridors"
                actions={<Button size="sm" variant="primary" icon={Plus} onClick={() => toast('Serviceability rule saved')}>Add service area</Button>}>
                {fieldsWithDefaults([
                  [{ label: 'City / cluster', type: 'text', placeholder: 'Bengaluru' }],
                  [{ label: 'PIN code', type: 'text', placeholder: '560001' }],
                  [{ label: 'Origin corridor', type: 'text', placeholder: 'Bengaluru' }],
                  [{ label: 'Destination corridor', type: 'text', placeholder: 'Chennai' }],
                ])}
                <div style={{ marginTop: 16 }}>
                  <label className="check"><input type="checkbox" defaultChecked /> FTL enabled</label>
                  <label className="check"><input type="checkbox" defaultChecked /> Reefer vehicle required</label>
                </div>
              </Card>
            )}
            {tab === 'vehicles' && (
              <DataTable title="Vehicle class catalogue" rows={VEHICLE_CLASSES}
                headerExtra={<Button size="sm" icon={Plus} onClick={() => openForm('vehicle')}>Add vehicle class</Button>}
                columns={[
                  { key: 'id', label: 'Class', render: (r) => <b>{r.id}</b> },
                  { key: 'payload', label: 'Payload kg', className: 'id' },
                  { key: 'vol', label: 'Volume m³', className: 'id' },
                  { key: 'temp', label: 'Temp capability', className: 'id' },
                  { key: 'comp', label: 'Compartments', className: 'id' },
                  { label: 'Enabled', render: () => <Badge tone="green">Yes</Badge> },
                ]} />
            )}
            {tab === 'policy' && (
              <Card title="Cancellation, refund & retention policy"
                actions={<Button size="sm" variant="primary" icon={Send} onClick={() => toast('Policy submitted for maker-checker')}>Submit policy</Button>}>
                {fieldsWithDefaults([
                  [{ label: 'Before vehicle assignment', type: 'text' }, 'Free cancellation · full refund'],
                  [{ label: 'After assignment / before arrival', type: 'text' }, 'Fee per configured policy'],
                  [{ label: 'After driver reaches pickup', type: 'text' }, 'Detention + cancellation charges'],
                  [{ label: 'Raw telemetry retention', type: 'select', options: ['90 days (reference flow)', '180 days', '365 days'] }],
                  [{ label: 'Trip summary / certificate retention', type: 'text', placeholder: 'Set after legal approval' }],
                  [{ label: 'Claim window (days)', type: 'number', placeholder: 'Set by policy' }],
                ])}
                <Note>Certificate retention period and claim window remain client / legal decisions in the source workflow.</Note>
              </Card>
            )}
          </>
        )}
      </Tabs>
      <p className="muted small" style={{ marginTop: 14 }}>
        Illustrative starter values only. Final thresholds require Quality approval; distinguish defrost cycle, sensor disconnect, and air vs product probes.
      </p>
    </>
  );
}

/* ───────────────────────── Devices ───────────────────────── */

const DEVICES = [
  { id: 'GT-88321', vendor: 'GeoTracker', vehicle: 'KA-03-MN-4821', sensor: 'Air + product probe', beat: '30 sec ago', battery: '86%', status: 'Online', tone: 'green' },
  { id: 'GT-88298', vendor: 'GeoTracker', vehicle: 'KA-19-XY-7721', sensor: 'Air probe', beat: '12 min ago', battery: '42%', status: 'Disconnected', tone: 'red' },
  { id: 'MAN-0012', vendor: 'Manual fallback', vehicle: 'KA-05-GH-3310', sensor: 'Driver readings', beat: '2 hr ago', battery: '—', status: 'Manual only', tone: 'amber' },
];

export function Devices() {
  const { openForm, openReview, toast } = useApp();
  return (
    <>
      <PageHeader eyebrow="IoT / Device operations" title="Telematics device manager"
        description="GeoTracker integration, device health, mapping, sensor disconnect and manual fallback.">
        <Button icon={RefreshCw} onClick={() => toast('Device sync requested')}>Sync devices</Button>
        <Button variant="primary" icon={Plus} onClick={() => openForm('device')}>Register device</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Registered devices', value: '118', icon: Cpu, tone: 'blue' },
        { label: 'Online', value: '111', icon: Wifi, tone: 'green' },
        { label: 'Offline / stale', value: '7', icon: WifiOff, tone: 'red' },
        { label: 'Integrated vendor', value: 'GeoTracker', icon: Radio, tone: 'violet' },
      ]} />
      <DataTable title="Device registry" rows={DEVICES} search="Search device / vehicle" exportName="devices.csv"
        filter={{ key: 'status', label: 'All statuses', options: ['Online', 'Disconnected', 'Manual only'] }}
        columns={[
          { key: 'id', label: 'Device ID', className: 'id' },
          { key: 'vendor', label: 'Vendor' },
          { key: 'vehicle', label: 'Vehicle', className: 'id' },
          { key: 'sensor', label: 'Sensor type' },
          { key: 'beat', label: 'Last heartbeat' },
          { key: 'battery', label: 'Battery', className: 'id' },
          { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
          {
            label: 'Action', noExport: true,
            render: (r) =>
              r.tone === 'red' ? <Button size="sm" variant="warning" onClick={() => toast('Hardware support ticket created')}>Create ticket</Button>
              : r.tone === 'amber' ? <Button size="sm" onClick={() => toast('Manual reading log opened')}>View log</Button>
              : <Button size="sm" onClick={() => openReview(r.id)}>Manage</Button>,
          },
        ]} />
    </>
  );
}

/* ───────────────────────── Reports ───────────────────────── */

const VOLUME = [
  { m: 'Jun', v: 40 }, { m: 'Jul', v: 55 }, { m: 'Aug', v: 49 },
  { m: 'Sep', v: 70 }, { m: 'Oct', v: 63 }, { m: 'Nov', v: 88 },
];
const REPORTS = ['Booking funnel', 'Fleet utilisation', 'Corridor profitability', 'Claims & excursions', 'Partner performance'];

export function Reports() {
  const { toast } = useApp();
  return (
    <>
      <PageHeader eyebrow="Insights / Performance" title="Reports & analytics"
        description="Phase 1 operational, quality, financial and partner performance reporting.">
        <Button icon={CalendarClock} onClick={() => toast('Report scheduled · demo')}>Schedule report</Button>
        <Button variant="primary" icon={Download} onClick={() => toast('Report exported · demo')}>Export report</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Booking conversion', value: '68.4%', trend: '4.2%', icon: TrendingUp, tone: 'green' },
        { label: 'On-time delivery', value: '94.8%', progress: 95, icon: Clock, tone: 'blue' },
        { label: 'Temperature compliance', value: '98.1%', progress: 98, icon: Thermometer, tone: 'violet' },
        { label: 'Repeat customers', value: '72%', icon: Repeat, tone: 'amber' },
      ]} />
      <div className="grid two-col">
        <Card title="Monthly shipment volume" subtitle="Index · Nov highlighted">
          <div className="bars">
            {VOLUME.map((b, i) => (
              <div key={b.m} className={`bar-col ${i === VOLUME.length - 1 ? 'cur' : ''}`}>
                <span className="val">{b.v}</span>
                <div className="bar" style={{ height: `${b.v}%` }} />
                <span className="lbl">{b.m}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card title="Report catalogue" pad={false}>
          <div className="card-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
            {REPORTS.map((r) => (
              <div className="kv" key={r}>
                <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{r}</span>
                <Button size="sm" variant="ghost" onClick={() => toast(`${r} report opened`)}>Open <ArrowRight size={13} /></Button>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </>
  );
}

/* ───────────────────────── Audit, roles & security ───────────────────────── */

const ROLES = [
  { id: 'Super Admin', access: 'All modules / security', users: '2' },
  { id: 'Operations', access: 'Dispatch, trips, incidents', users: '6' },
  { id: 'Verification', access: 'Partner / customer KYC', users: '3' },
  { id: 'Quality', access: 'Alerts, claims, thresholds', users: '3' },
  { id: 'Finance', access: 'Invoices, refunds, payouts', users: '2' },
  { id: 'Support Agent', access: 'Tickets, masked calls', users: '2' },
];
const AUDIT = [
  { id: '1', ts: '18 Nov · 10:12:04', actor: 'admin.ops@reefer', role: 'Operations', action: 'Manual allocation', entity: 'RF-240825', session: '8F21', result: 'Success', tone: 'green' },
  { id: '2', ts: '18 Nov · 09:42:18', actor: 'quality@reefer', role: 'Quality', action: 'Alert acknowledged', entity: 'AL-8831', session: '7A02', result: 'Success', tone: 'green' },
  { id: '3', ts: '18 Nov · 09:15:33', actor: 'finance@reefer', role: 'Finance', action: 'Refund initiated', entity: 'RFND-1021', session: '5C91', result: 'Pending gateway', tone: 'blue' },
];
const DPDP = [
  { id: 'DP-021', subject: 'Customer · C-1021', type: 'Data deletion', received: '17 Nov', owner: 'Grievance officer', status: 'Identity check', tone: 'amber', title: 'DPDP deletion DP-021' },
  { id: 'DP-020', subject: 'Driver · D-332', type: 'Consent withdrawal', received: '16 Nov', owner: 'Grievance officer', status: 'In progress', tone: 'blue', title: 'DPDP consent DP-020' },
];
const MAKER_CHECKER = [
  { id: 'rate', title: 'Rate card update', by: 'Requested by Operations · Awaiting Finance' },
  { id: 'susp', title: 'Partner suspension', by: 'Requested by Quality · Awaiting Super Admin' },
];

export function Audit() {
  const { openForm, openReview, toast } = useApp();
  const [decided, setDecided] = useState({});
  const decide = (id, d) => {
    setDecided((s) => ({ ...s, [id]: d }));
    toast('Maker-checker decision recorded');
  };

  return (
    <>
      <PageHeader eyebrow="Governance / Security" title="Audit, roles & security"
        description="RBAC, MFA, maker-checker controls, immutable audit history and DPDP requests.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('role')}>Add admin user</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Active admin users', value: '18', icon: Users, tone: 'blue' },
        { label: 'MFA enabled', value: '100%', progress: 100, icon: ShieldCheck, tone: 'green' },
        { label: 'Pending approvals', value: '4', icon: Hourglass, tone: 'amber' },
        { label: 'DPDP requests', value: '2', icon: Scale, tone: 'violet' },
      ]} />

      <div className="grid two-col">
        <DataTable title="Role-based access control" rows={ROLES}
          columns={[
            { key: 'id', label: 'Role', render: (r) => <b>{r.id}</b> },
            { key: 'access', label: 'Core access' },
            { label: 'MFA', render: () => <Badge tone="green">Required</Badge> },
            { key: 'users', label: 'Users', className: 'id' },
          ]} />
        <Card title="Maker-checker approval queue" subtitle="High-risk changes need a second approver">
          {MAKER_CHECKER.map((m) => (
            <div className="queue-item" key={m.id}>
              <span className="queue-icon amber"><Hourglass size={16} /></span>
              <div className="queue-body">
                <b>{m.title}</b>
                <p>{m.by}</p>
                {decided[m.id]
                  ? <Badge tone={decided[m.id] === 'Approved' ? 'green' : 'red'}>{decided[m.id]}</Badge>
                  : (
                    <div className="row-actions">
                      <Button size="sm" variant="success" icon={Check} onClick={() => decide(m.id, 'Approved')}>Approve</Button>
                      <Button size="sm" variant="danger" icon={X} onClick={() => decide(m.id, 'Rejected')}>Reject</Button>
                    </div>
                  )}
              </div>
            </div>
          ))}
        </Card>
      </div>

      <div className="mt">
        <DataTable title="Immutable audit trail" rows={AUDIT} search="Search actor / action" exportName="audit-trail.csv"
          columns={[
            { key: 'ts', label: 'Timestamp', className: 'id' },
            { key: 'actor', label: 'Actor', className: 'id' },
            { key: 'role', label: 'Role' },
            { key: 'action', label: 'Action', render: (r) => <b>{r.action}</b> },
            { key: 'entity', label: 'Entity', className: 'id' },
            { key: 'session', label: 'Session', className: 'id' },
            { key: 'result', label: 'Result', render: (r) => <Badge tone={r.tone}>{r.result}</Badge> },
          ]} />
      </div>

      <div className="mt">
        <DataTable title="DPDP data rights & privacy queue" rows={DPDP}
          columns={[
            { key: 'id', label: 'Request', className: 'id' },
            { key: 'subject', label: 'Subject' },
            { key: 'type', label: 'Type', render: (r) => <b>{r.type}</b> },
            { key: 'received', label: 'Received' },
            { key: 'owner', label: 'Owner' },
            { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
            { label: 'Action', noExport: true, render: (r) => <Button size="sm" onClick={() => openReview(r.title)}>Process</Button> },
          ]} />
      </div>
    </>
  );
}
