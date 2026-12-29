import { useEffect, useState } from 'react';
import { Plus, BadgeCheck, Wallet, Hourglass, AlertCircle, Handshake, Truck, CalendarClock, Ban, Check, X, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, PageHeader, Progress, Stats, Tabs } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';
import { adminApi } from '../lib/api.js';
import { useAutoRefresh } from '../lib/useAutoRefresh.js';

const reviewBtn = (openReview, label = 'Review', subjectKey = 'name') => ({
  label: 'Action', noExport: true,
  render: (r) => <Button size="sm" onClick={() => openReview(r.subject || r[subjectKey])}>{label}</Button>,
});
const statusCol = (key, label) => ({ key, label, render: (r) => <Badge tone={r.tone}>{r[key]}</Badge> });

/* ───────────────────────── Verification ───────────────────────── */

const PARTNER_Q = [
  { name: 'Ramesh Transport', type: 'Owner-driver', docs: 'DL, RC, fitness, permit', checks: 'OCR · Vahan passed', submitted: 'Today 09:20', status: 'Manual review', tone: 'amber' },
  { name: 'CoolFleet Logistics', type: 'Fleet owner', docs: 'RC × 4, insurance, bank', checks: 'Penny-drop passed', submitted: 'Yesterday', status: 'Docs incomplete', tone: 'blue' },
  { name: 'South Reefer Movers', type: 'Driver', docs: 'DL, police verification', checks: 'Background check pending', submitted: '18 Nov', status: 'Pending check', tone: 'amber' },
];
const CUSTOMER_Q = [
  { name: 'FreshKart Foods', gst: 'GST API verified', credit: '₹5,00,000', terms: 'Net 30', risk: 'Low risk', tone: 'green', subject: 'FreshKart credit' },
  { name: 'DailyBake Pvt Ltd', gst: 'PAN mismatch', credit: '₹2,00,000', terms: 'Net 15', risk: 'Hold', tone: 'red', subject: 'DailyBake credit' },
];
const PHARMA_Q = [
  { name: 'MedSupply India', licence: 'DL-29-2026-114', pack: 'Awaiting QA', gate: 'Blocked', tone: 'red', subject: 'MedSupply pharma licence' },
];

export function Verification() {
  const { openForm, openReview } = useApp();
  return (
    <>
      <PageHeader eyebrow="Compliance / Review workbench" title="Verification queues"
        description="Partner KYC, customer business checks, credit approvals and pharma licence validation.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('reviewitem')}>Add review item</Button>
      </PageHeader>

      <Tabs items={[
        { id: 'partner', label: 'Partner documents', count: 7 },
        { id: 'customer', label: 'Customer & credit', count: 4 },
        { id: 'pharma', label: 'Pharma licences', count: 3 },
      ]}>
        {(tab) => (
          <>
            {tab === 'partner' && (
              <DataTable title="Partner verification queue" rowKey="name" rows={PARTNER_Q} search="Search partner"
                headerExtra={<Badge tone="amber">7 pending</Badge>}
                columns={[
                  { key: 'name', label: 'Partner', render: (r) => <b>{r.name}</b> },
                  { key: 'type', label: 'Type' },
                  { key: 'docs', label: 'Documents' },
                  { key: 'checks', label: 'Automated checks' },
                  { key: 'submitted', label: 'Submitted' },
                  statusCol('status', 'Status'),
                  reviewBtn(openReview),
                ]} />
            )}
            {tab === 'customer' && (
              <DataTable title="Customer GSTIN / PAN and credit queue" rowKey="name" rows={CUSTOMER_Q}
                columns={[
                  { key: 'name', label: 'Business', render: (r) => <b>{r.name}</b> },
                  { key: 'gst', label: 'GSTIN / PAN' },
                  { key: 'credit', label: 'Requested credit', className: 'id' },
                  { key: 'terms', label: 'Terms' },
                  statusCol('risk', 'Risk'),
                  reviewBtn(openReview),
                ]} />
            )}
            {tab === 'pharma' && (
              <DataTable title="Pharma licence validation" rowKey="name" rows={PHARMA_Q}
                columns={[
                  { key: 'name', label: 'Customer', render: (r) => <b>{r.name}</b> },
                  { key: 'licence', label: 'Drug licence', className: 'id' },
                  { key: 'pack', label: 'Packaging validation' },
                  statusCol('gate', 'Booking gate'),
                  reviewBtn(openReview),
                ]} />
            )}
          </>
        )}
      </Tabs>
      <p className="muted small" style={{ marginTop: 14 }}>
        Partner activation and pharma booking remain blocked until mandatory reviews are approved. Decisions are audit logged.
      </p>
    </>
  );
}

/* ───────────────────────── Customers ───────────────────────── */

const CUSTOMERS = [
  { name: 'FreshKart Foods', gstin: '29AAACF1234A1Z5', status: 'Verified', tone: 'green', limit: '₹5,00,000', used: 64, terms: 'Net 30', outstanding: '₹1,80,000' },
  { name: 'Blue Dairy Co.', gstin: '29AABCB9988A1Z2', status: 'Verified', tone: 'green', limit: '₹3,00,000', used: 82, terms: 'Net 15', outstanding: '₹2,46,000' },
  { name: 'DailyBake Pvt Ltd', gstin: '29AAECD1122A1Z8', status: 'Review', tone: 'amber', limit: '₹2,00,000', used: 0, terms: 'Prepaid', outstanding: '₹0' },
];

export function Customers() {
  const { openForm, openDetail } = useApp();
  const [customers, setCustomers] = useState([]);

  useAutoRefresh(() => {
    adminApi.customers().then((d) => {
      if (Array.isArray(d)) setCustomers(d);
    }).catch(() => {});
  }, 10000);

  const rows = customers.map((c) => {
    const locParts = [c.city, c.state].filter((v) => v && v !== '—').join(', ');
    const location = c.pincode && c.pincode !== '—'
      ? `${locParts}${locParts ? ' - ' : ''}${c.pincode}`
      : locParts || '—';

    return {
      id: c.customerId,
      name: c.displayName || c.legalName || 'Customer',
      company: c.companyName && c.companyName !== '—' ? c.companyName : 'Individual',
      type: c.accountType || 'BUSINESS',
      typeTone: c.accountType === 'INDIVIDUAL' ? 'violet' : 'blue',
      phone: c.phone || '—',
      email: c.email || '—',
      location,
      pan: c.pan || '—',
      gstin: c.gstin || '—',
      bookings: c.totalBookings ?? 0,
      status: c.status || 'ACTIVE',
      tone: c.status === 'VERIFIED' || c.status === 'ACTIVE' ? 'green' : 'amber',
      raw: c,
    };
  });

  const businessCount = rows.filter((r) => r.type === 'BUSINESS').length;
  const individualCount = rows.filter((r) => r.type === 'INDIVIDUAL').length;
  const totalBookings = rows.reduce((s, r) => s + Number(r.bookings || 0), 0);

  return (
    <>
      <PageHeader eyebrow="Accounts / Shippers" title="Customers"
        description="Live customers registered in Zoopp Customer App." />
      <Stats items={[
        { label: 'Total customers', value: String(rows.length), icon: BadgeCheck, tone: 'blue' },
        { label: 'Business accounts', value: String(businessCount), icon: Wallet, tone: 'violet' },
        { label: 'Individual accounts', value: String(individualCount), icon: Hourglass, tone: 'amber' },
        { label: 'Total bookings', value: String(totalBookings), icon: AlertCircle, tone: 'green' },
      ]} />
      <DataTable title="Customer directory" rowKey="id" rows={rows} search="Search name / company / GSTIN / pincode" exportName="customers.csv"
        filter={{ key: 'type', label: 'All types', options: ['BUSINESS', 'INDIVIDUAL'] }}
        columns={[
          { key: 'name', label: 'Customer', render: (r) => (<><b>{r.name}</b><span className="sec">{r.company}</span></>), csv: (r) => `${r.name} (${r.company})` },
          { key: 'type', label: 'Type', render: (r) => <Badge tone={r.typeTone}>{r.type}</Badge> },
          { key: 'phone', label: 'Contact', render: (r) => (<><span className="mono">{r.phone}</span><span className="sec">{r.email}</span></>), csv: (r) => `${r.phone} · ${r.email}` },
          {
            key: 'gstin',
            label: 'PAN / GSTIN',
            render: (r) =>
              r.type === 'INDIVIDUAL' || !r.gstin || r.gstin === '—' ? (
                <span className="mono">{`PAN: ${r.pan}`}</span>
              ) : (
                <>
                  <span className="mono">{r.gstin}</span>
                  <span className="sec">{`PAN: ${r.pan}`}</span>
                </>
              ),
            csv: (r) =>
              r.type === 'INDIVIDUAL' || !r.gstin || r.gstin === '—'
                ? `PAN ${r.pan}`
                : `${r.gstin} · PAN ${r.pan}`,
          },
          { key: 'bookings', label: 'Bookings', className: 'id' },
          statusCol('status', 'Status'),
          { label: 'Action', noExport: true, render: (r) => <Button size="sm" onClick={() => openDetail({ kind: 'customer', ...r.raw })}>View</Button> },
        ]} />
    </>
  );
}

/* ───────────────────────── Partners & fleet ───────────────────────── */

const FLEET = [
  { id: 'KA-03-MN-4821', partner: 'Ramesh Transport', driver: 'Ramesh', cls: '14 ft', reefer: '−25°C to +8°C', hygiene: 'A Grade', hTone: 'green', compliance: 'Valid', cTone: 'green', avail: 'In transit', aTone: 'blue' },
  { id: 'KA-19-XY-7721', partner: 'Ocean Movers', driver: 'Suresh', cls: '17 ft', reefer: '−25°C', hygiene: 'B Grade', hTone: 'amber', compliance: 'Calibration due', cTone: 'amber', avail: 'Service', aTone: 'red' },
  { id: 'KA-09-AB-1102', partner: 'Blue Fleet', driver: 'Imran', cls: '20 ft', reefer: '2°C to +8°C', hygiene: 'A Grade', hTone: 'green', compliance: 'Valid', cTone: 'green', avail: 'Available', aTone: 'green' },
];

export function Partners() {
  const { openForm, openDetail, toast } = useApp();
  const [partners, setPartners] = useState([]);
  const [queue, setQueue] = useState([]);

  const loadPartners = () => {
    adminApi.partners().then((d) => {
      if (Array.isArray(d)) setPartners(d);
    }).catch(() => {});
    adminApi.verificationQueue().then((d) => {
      if (Array.isArray(d)) setQueue(d);
    }).catch(() => {});
  };

  useAutoRefresh(loadPartners, 10000);

  const decide = async (item, decision) => {
    try {
      await adminApi.decideVerification(item.id, {
        decision,
        reviewerNote: decision === 'APPROVED' ? 'Approved via Zoopp Control Tower' : 'Rejected via Zoopp Control Tower',
      });
      toast(`Driver ${decision === 'APPROVED' ? 'approved & verified' : 'rejected'} (${item.applicant})`);
      loadPartners();
    } catch (e) {
      toast(e.message || 'Could not update verification');
    }
  };

  const pendingQueue = queue.filter((q) => q.status === 'PENDING_REVIEW');

  const kycRows = queue.map((q) => {
    const verifiedCount = (q.sections || []).filter((s) => s.status === 'VERIFIED').length;
    return {
      id: q.id,
      applicant: q.applicant,
      phone: q.phone,
      role: q.partnerRole || 'OWNER_CUM_DRIVER',
      vehicle: q.vehicleNumber || '—',
      vehicleClass: q.vehicleClass || '—',
      panDl: `${q.panNumber || '—'} · DL ${q.dlNumber || '—'}`,
      progress: `${verifiedCount}/5 verified`,
      status: q.status,
      tone: q.status === 'VERIFIED' ? 'green' : q.status === 'REJECTED' ? 'red' : 'amber',
      raw: q,
    };
  });

  const rows = partners.map((p) => ({
    id: p.vehicleNumber || p.partnerId,
    partner: p.partnerName,
    driver: `${p.phone || '—'} · ${p.completedTrips || 0} trips`,
    cls: p.vehicleClass || '—',
    reefer: `${p.rating || 5.0} ★`,
    hygiene: p.partnerType || 'DRIVER',
    hTone: 'blue',
    compliance: p.complianceStatus || 'PENDING',
    cTone: p.complianceStatus === 'VERIFIED' ? 'green' : 'amber',
    avail: p.activeTrips > 0 ? 'In transit' : p.dutyStatus === 'ONLINE' ? 'Available' : 'Offline',
    aTone: p.activeTrips > 0 ? 'blue' : p.dutyStatus === 'ONLINE' ? 'green' : 'amber',
    raw: p,
  }));

  return (
    <>
      <PageHeader eyebrow="Supply / Carrier network" title="Partners & fleet"
        description="Live drivers, onboarding KYC approvals, and vehicles registered in Zoopp Driver App.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('partner')}>Add partner</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Total partners', value: String(rows.length), icon: Handshake, tone: 'green' },
        { label: 'Pending KYC approval', value: String(pendingQueue.length), icon: ShieldCheck, tone: pendingQueue.length > 0 ? 'amber' : 'green' },
        { label: 'Online / available', value: String(rows.filter((r) => r.avail === 'Available').length), icon: Truck, tone: 'blue' },
        { label: 'In transit', value: String(rows.filter((r) => r.avail === 'In transit').length), icon: CalendarClock, tone: 'violet' },
      ]} />

      <Tabs items={[
        { id: 'kyc', label: 'KYC verification queue', count: pendingQueue.length },
        { id: 'fleet', label: 'Fleet & partner register', count: rows.length },
      ]}>
        {(tab) => (
          <>
            {tab === 'kyc' && (
              <DataTable
                title="Driver & partner KYC approval queue"
                rows={kycRows}
                search="Search driver / phone / vehicle / PAN"
                exportName="partner-kyc-queue.csv"
                filter={{ key: 'status', label: 'All status', options: ['PENDING_REVIEW', 'VERIFIED', 'REJECTED'] }}
                columns={[
                  { key: 'applicant', label: 'Driver / Partner', render: (r) => (<><b>{r.applicant}</b><span className="sec mono">{r.phone}</span></>) },
                  { key: 'vehicle', label: 'Vehicle', render: (r) => (<><span className="mono">{r.vehicle}</span><span className="sec">{r.vehicleClass}</span></>) },
                  { key: 'panDl', label: 'PAN / DL', className: 'id' },
                  { key: 'progress', label: 'Sections', className: 'id' },
                  { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
                  {
                    label: 'Action',
                    noExport: true,
                    render: (r) => (
                      <div className="row-actions">
                        <Button size="sm" onClick={() => openDetail({ kind: 'partner_kyc', ...r.raw, onUpdated: loadPartners })}>
                          Inspect
                        </Button>
                        {r.status !== 'VERIFIED' && (
                          <Button size="sm" variant="success" icon={Check} onClick={() => decide(r.raw, 'APPROVED')}>
                            Approve
                          </Button>
                        )}
                        {r.status !== 'REJECTED' && r.status !== 'VERIFIED' && (
                          <Button size="sm" variant="danger" icon={X} onClick={() => decide(r.raw, 'REJECTED')}>
                            Reject
                          </Button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            )}

            {tab === 'fleet' && (
              <DataTable title="Fleet & partner register" rows={rows} search="Search vehicle / partner" exportName="fleet.csv"
                filter={{ key: 'avail', label: 'All availability', options: ['Available', 'In transit', 'Offline'] }}
                columns={[
                  { key: 'id', label: 'Vehicle', className: 'id' },
                  { key: 'partner', label: 'Partner / driver', render: (r) => (<><b>{r.partner}</b><span className="sec">{r.driver}</span></>) },
                  { key: 'cls', label: 'Class' },
                  { key: 'reefer', label: 'Rating', className: 'id' },
                  { key: 'hygiene', label: 'Role', render: (r) => <Badge tone={r.hTone}>{r.hygiene}</Badge> },
                  { key: 'compliance', label: 'KYC', render: (r) => <Badge tone={r.cTone}>{r.compliance}</Badge> },
                  { key: 'avail', label: 'Availability', render: (r) => <Badge tone={r.aTone}>{r.avail}</Badge> },
                  {
                    label: 'Action',
                    noExport: true,
                    render: (r) => {
                      const match = queue.find((q) => q.driverId === r.raw?.partnerId || q.phone === r.raw?.phone);
                      return (
                        <Button
                          size="sm"
                          onClick={() => openDetail(match ? { kind: 'partner_kyc', ...match, onUpdated: loadPartners } : { kind: 'partner_kyc', id: r.raw?.partnerId, applicant: r.partner, phone: r.raw?.phone, vehicleNumber: r.id, vehicleClass: r.cls, status: r.compliance, onUpdated: loadPartners })}
                        >
                          Inspect
                        </Button>
                      );
                    },
                  },
                ]}
              />
            )}
          </>
        )}
      </Tabs>
    </>
  );
}
