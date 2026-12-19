import { useEffect, useState } from 'react';
import { Plus, BadgeCheck, Wallet, Hourglass, AlertCircle, Handshake, Truck, CalendarClock, Ban } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, PageHeader, Progress, Stats, Tabs } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';
import { adminApi } from '../lib/api.js';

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
  const { openForm, openReview } = useApp();
  const [customers, setCustomers] = useState([]);

  useEffect(() => {
    adminApi.customers().then((d) => {
      if (Array.isArray(d)) setCustomers(d);
    }).catch(() => {});
  }, []);

  const rows = customers.map((c) => {
    const limit = Number(c.creditLimitInr || 0);
    const usedAmt = Number(c.utilizedCreditInr || 0);
    const usedPct = limit > 0 ? Math.min(100, Math.round((usedAmt / limit) * 100)) : 0;
    return {
      name: c.legalName,
      gstin: c.gstin || c.phone || '—',
      status: c.status || 'ACTIVE',
      tone: c.status === 'VERIFIED' || c.status === 'ACTIVE' ? 'green' : 'amber',
      limit: `₹${limit.toLocaleString('en-IN')}`,
      used: usedPct,
      terms: c.paymentTerms || 'Prepaid',
      outstanding: `₹${usedAmt.toLocaleString('en-IN')}`,
    };
  });

  return (
    <>
      <PageHeader eyebrow="Accounts / Shippers" title="Customers & credit"
        description="Live customer accounts registered in Zoopp Customer App.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('customer')}>Add customer</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Total customers', value: String(rows.length), icon: BadgeCheck, tone: 'green' },
        { label: 'Verified', value: String(rows.filter((r) => r.tone === 'green').length), icon: Wallet, tone: 'blue' },
        { label: 'Pending review', value: String(rows.filter((r) => r.tone !== 'green').length), icon: Hourglass, tone: 'amber' },
        { label: 'Overdue accounts', value: '0', icon: AlertCircle, tone: 'red' },
      ]} />
      <DataTable title="Customer accounts" rowKey="name" rows={rows} search="Search customer" exportName="customers.csv"
        columns={[
          { key: 'name', label: 'Customer', render: (r) => <b>{r.name}</b> },
          { key: 'gstin', label: 'GSTIN / Phone', className: 'id' },
          statusCol('status', 'Verification'),
          { key: 'limit', label: 'Credit limit', className: 'id' },
          {
            key: 'used', label: 'Utilised', csv: (r) => `${r.used}%`,
            render: (r) => (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 130 }}>
                <div style={{ flex: 1 }}><Progress value={r.used} tone={r.used > 80 ? 'warn' : 'accent'} /></div>
                <span className="mono small">{r.used}%</span>
              </div>
            ),
          },
          { key: 'terms', label: 'Terms' },
          { key: 'outstanding', label: 'Outstanding', className: 'id' },
          { label: 'Action', noExport: true, render: (r) => <Button size="sm" onClick={() => openReview(`${r.name} account`)}>Manage</Button> },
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
  const { openForm, openReview } = useApp();
  const [partners, setPartners] = useState([]);

  useEffect(() => {
    adminApi.partners().then((d) => {
      if (Array.isArray(d)) setPartners(d);
    }).catch(() => {});
  }, []);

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
  }));

  return (
    <>
      <PageHeader eyebrow="Supply / Carrier network" title="Partners & fleet"
        description="Live drivers, owner-cum-drivers and vehicles registered in Zoopp Driver App.">
        <Button variant="primary" icon={Plus} onClick={() => openForm('partner')}>Add partner</Button>
      </PageHeader>
      <Stats items={[
        { label: 'Total partners', value: String(rows.length), icon: Handshake, tone: 'green' },
        { label: 'Online / available', value: String(rows.filter((r) => r.avail === 'Available').length), icon: Truck, tone: 'blue' },
        { label: 'In transit', value: String(rows.filter((r) => r.avail === 'In transit').length), icon: CalendarClock, tone: 'amber' },
        { label: 'Pending KYC', value: String(rows.filter((r) => r.cTone !== 'green').length), icon: Ban, tone: 'red' },
      ]} />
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
          { label: 'Action', noExport: true, render: (r) => <Button size="sm" onClick={() => openReview(r.id)}>Manage</Button> },
        ]} />
    </>
  );
}
