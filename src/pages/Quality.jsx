import { useEffect, useState } from 'react';
import {
  Plus, Settings2, Siren, AlertTriangle, ShieldAlert, Timer, FileText, IndianRupee,
  Hourglass, CheckCircle2, Inbox, Clock, MessageSquare, Star, LifeBuoy,
} from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, Card, KV, PageHeader, Stats } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';
import { adminApi } from '../lib/api.js';
import { useAutoRefresh } from '../lib/useAutoRefresh.js';

/* ───────────────────────── Alerts & incidents ───────────────────────── */

const ALERTS = [
  { id: 'AL-8831', type: 'Temperature excursion', trip: 'RF-240823 / KA-19-XY-7721', reading: '−12.1°C vs −18°C · 11 min', severity: 'Critical', owner: 'Quality desk', age: '11 min' },
  { id: 'AL-8830', type: 'GPS mismatch', trip: 'RF-240823', reading: '510 m device vs phone', severity: 'Warning', owner: 'Ops desk', age: '8 min' },
  { id: 'IN-104', type: 'Reefer failure', trip: 'RF-240819 / KA-05-GH-3310', reading: 'Cooling unit off', severity: 'Critical', owner: 'Duty manager', age: '16 min', rescue: true },
  { id: 'AL-8824', type: 'Door open', trip: 'RF-240821', reading: '7 min beyond grace', severity: 'Warning', owner: 'Ops desk', age: '22 min' },
];

export function Alerts() {
  const { openForm, toast } = useApp();
  const [acked, setAcked] = useState(() => new Set());
  const [incidents, setIncidents] = useState([]);

  useAutoRefresh(() => {
    adminApi.incidents().then((d) => {
      if (Array.isArray(d)) setIncidents(d);
    }).catch(() => {});
  }, 10000);

  const rows = incidents.map((i) => ({
    id: i.incidentId,
    type: i.type || 'SOS',
    trip: i.tripReference || '—',
    reading: i.assignedTo || (i.currentTemp !== null ? `${i.currentTemp}°C` : 'SOS Triggered'),
    severity: String(i.severity || 'HIGH').toUpperCase() === 'CRITICAL' || String(i.severity || '').toUpperCase() === 'HIGH' ? 'Critical' : 'Warning',
    owner: 'Ops desk',
    age: i.status || 'OPEN',
  }));

  const ack = (id) => {
    setAcked((s) => new Set(s).add(id));
    toast('Alert acknowledged · audit logged');
  };

  return (
    <>
      <PageHeader eyebrow="Quality / Response centre" title="Alerts & incident management"
        description="Live SOS incidents from Driver App, temperature excursions and rescue workflow.">
        <Button icon={Settings2} onClick={() => openForm('alertrules')}>Alert rules</Button>
        <Button variant="primary" icon={Plus} onClick={() => openForm('incident')}>Create incident</Button>
      </PageHeader>

      <Stats items={[
        { label: 'Critical alerts', value: String(rows.filter((r) => r.severity === 'Critical').length), icon: Siren, tone: 'red' },
        { label: 'Warning alerts', value: String(rows.filter((r) => r.severity !== 'Critical').length), icon: AlertTriangle, tone: 'amber' },
        { label: 'Total incidents', value: String(rows.length), icon: ShieldAlert, tone: 'violet' },
        { label: 'Response SLA', value: '< 5 min', icon: Timer, tone: 'blue' },
      ]} />

      <DataTable title="Active alerts & SOS incidents" rows={rows} search="Search alert / trip"
        filter={{ key: 'severity', label: 'All severity', options: ['Critical', 'Warning'] }}
        rowClass={(r) => (acked.has(r.id) ? 'dim' : '')}
        columns={[
          { key: 'id', label: 'Alert', className: 'id' },
          { key: 'type', label: 'Type', render: (r) => <b>{r.type}</b> },
          { key: 'trip', label: 'Trip / vehicle', className: 'id' },
          { key: 'reading', label: 'Details' },
          { key: 'severity', label: 'Severity', render: (r) => <Badge tone={r.severity === 'Critical' ? 'red' : 'amber'}>{r.severity}</Badge> },
          { key: 'owner', label: 'Owner' },
          { key: 'age', label: 'Status', className: 'id' },
          {
            label: 'Action', noExport: true,
            render: (r) =>
              acked.has(r.id) ? <Button size="sm" disabled>Acknowledged</Button>
              : <Button size="sm" variant={r.severity === 'Critical' ? 'danger' : undefined} onClick={() => ack(r.id)}>Acknowledge</Button>,
          },
        ]} />

      <div className="grid even-col mt">
        <Card title="Escalation matrix" actions={<Button size="sm" onClick={() => toast('Duty roster opened · demo')}>Duty roster</Button>}>
          <KV label="Level 1 · Ops desk">Immediate</KV>
          <KV label="Level 2 · Duty manager">5 min no response</KV>
          <KV label="Level 3 · Quality head">15 min / cargo risk</KV>
          <KV label="24/7 duty roster">On-call rotation</KV>
        </Card>
        <Card title="Reefer failure rescue protocol" actions={<Button size="sm" variant="danger" icon={LifeBuoy} onClick={() => openForm('rescue')}>Launch rescue</Button>}>
          <ol className="steps">
            <li>Locate nearest partner cold store within radius.</li>
            <li>Dispatch rescue reefer for transfer.</li>
            <li>Capture customer decision: continue / divert / reject.</li>
            <li>Update e-way bill Part-B for rescue vehicle.</li>
            <li>Record cost responsibility and create claim draft.</li>
          </ol>
        </Card>
      </div>
    </>
  );
}

/* ───────────────────────── Claims ───────────────────────── */

const CLAIMS = [
  { id: 'CL-1042', booking: 'RF-240812', customer: 'OceanCatch', cause: 'Temperature excursion', amount: '₹48,000', evidence: 'Complete', sla: '2h 14m', status: 'Under review', tone: 'amber', cta: 'Adjudicate', primary: true },
  { id: 'CL-1038', booking: 'RF-240799', customer: 'FreshKart', cause: 'Shortage', amount: '₹18,500', evidence: 'Photos missing', sla: 'Overdue', status: 'Evidence pending', tone: 'red', cta: 'Review' },
  { id: 'CL-1031', booking: 'RF-240770', customer: 'Blue Dairy', cause: 'Door exposure', amount: '₹32,000', evidence: 'Complete', sla: '1 day', status: 'Appeal', tone: 'violet', cta: 'Open appeal' },
];

export function Claims() {
  const { openForm, openClaim } = useApp();
  const [claims, setClaims] = useState([]);

  useAutoRefresh(() => {
    adminApi.claims().then((d) => {
      if (Array.isArray(d)) setClaims(d);
    }).catch(() => {});
  }, 10000);

  const rows = claims.map((c) => {
    const st = String(c.status || 'OPEN').toUpperCase();
    return {
      id: c.claimId,
      booking: c.bookingReference || '—',
      customer: c.customer || 'Customer',
      cause: c.reason || 'Cargo Claim',
      amount: `₹${Number(c.claimAmountInr || 0).toLocaleString('en-IN')}`,
      evidence: 'Submitted',
      sla: c.claimWindowEnd ? new Date(c.claimWindowEnd).toLocaleDateString('en-IN') : '—',
      status: st,
      tone: st === 'APPROVED' || st === 'SETTLED' ? 'green' : st === 'REJECTED' ? 'red' : 'amber',
      cta: 'Review',
      primary: st === 'OPEN' || st === 'UNDER_REVIEW',
    };
  });

  const totalRequested = claims.reduce((s, c) => s + Number(c.claimAmountInr || 0), 0);

  return (
    <>
      <PageHeader eyebrow="Quality / Financial exposure" title="Claims & disputes"
        description="Live cargo claims submitted from the Customer App.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('claim')}>Register claim</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Total claims', value: String(rows.length), icon: FileText, tone: 'blue' },
        { label: 'Amount requested', value: `₹${totalRequested.toLocaleString('en-IN')}`, icon: IndianRupee, tone: 'violet' },
        { label: 'Pending review', value: String(rows.filter((r) => r.primary).length), icon: Hourglass, tone: 'amber' },
        { label: 'Settled / closed', value: String(rows.filter((r) => !r.primary).length), icon: CheckCircle2, tone: 'green' },
      ]} />
      <DataTable title="Claims register" rows={rows} search="Search claim / customer" exportName="claims.csv"
        columns={[
          { key: 'id', label: 'Claim', className: 'id' },
          { key: 'booking', label: 'Booking', className: 'id' },
          { key: 'customer', label: 'Customer', render: (r) => <b>{r.customer}</b> },
          { key: 'cause', label: 'Cause' },
          { key: 'amount', label: 'Requested', className: 'id' },
          { key: 'evidence', label: 'Evidence' },
          { key: 'sla', label: 'Filed', className: 'id' },
          { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
          { label: 'Action', noExport: true, render: (r) => <Button size="sm" variant={r.primary ? 'primary' : undefined} onClick={() => openClaim(r.id)}>{r.cta}</Button> },
        ]} />
    </>
  );
}

/* ───────────────────────── Support ───────────────────────── */

const TICKETS = [
  { id: 'TK-2091', subject: 'Delivery ETA update', booking: 'RF-240825', customer: 'FreshKart', priority: 'High', assigned: 'Support A', sla: '18 min', status: 'In progress', tone: 'blue' },
  { id: 'TK-2088', subject: 'Invoice correction', booking: 'RF-240801', customer: 'Blue Dairy', priority: 'Normal', assigned: 'Finance desk', sla: '3h', status: 'Open', tone: 'amber' },
];

export function Support() {
  const { openForm, openReview } = useApp();
  return (
    <>
      <PageHeader eyebrow="Customer experience / Service" title="Support desk"
        description="Ticket ownership, SLA monitoring, masked calling and ratings moderation.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('ticket')}>Create ticket</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Open tickets', value: '27', icon: Inbox, tone: 'blue' },
        { label: 'SLA at risk', value: '5', icon: Clock, tone: 'red' },
        { label: 'Avg. first response', value: '4m 32s', icon: MessageSquare, tone: 'violet' },
        { label: 'Customer satisfaction', value: '4.7 / 5', icon: Star, tone: 'green' },
      ]} />
      <DataTable title="Ticket queue" rows={TICKETS} search="Search ticket"
        filter={{ key: 'status', label: 'All tickets', options: ['Open', 'In progress', 'Escalated'] }}
        columns={[
          { key: 'id', label: 'Ticket', className: 'id' },
          { key: 'subject', label: 'Subject', render: (r) => <b>{r.subject}</b> },
          { key: 'booking', label: 'Booking', className: 'id' },
          { key: 'customer', label: 'Customer' },
          { key: 'priority', label: 'Priority', render: (r) => <Badge tone={r.priority === 'High' ? 'amber' : undefined}>{r.priority}</Badge> },
          { key: 'assigned', label: 'Assigned' },
          { key: 'sla', label: 'SLA', className: 'id' },
          { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
          { label: 'Action', noExport: true, render: (r) => <Button size="sm" onClick={() => openReview(r.id)}>Open</Button> },
        ]} />
    </>
  );
}
