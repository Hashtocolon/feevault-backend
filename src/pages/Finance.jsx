import { useEffect, useState } from 'react';
import { Download, Plus, TrendingUp, Banknote, Percent, Undo2, FileSpreadsheet, Calculator, Check, X, CreditCard, RefreshCw } from 'lucide-react';
import { useApp } from '../context/AppContext.jsx';
import { Badge, Button, Card, PageHeader, Stats, Tabs } from '../components/ui.jsx';
import DataTable from '../components/DataTable.jsx';
import { adminApi } from '../lib/api.js';
import { useAutoRefresh } from '../lib/useAutoRefresh.js';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/* ───────────────────────── Finance & settlements ───────────────────────── */

export function Finance() {
  const { openForm, toast } = useApp();
  const [settlements, setSettlements] = useState([]);

  useAutoRefresh(() => {
    adminApi.settlements().then((data) => {
      if (Array.isArray(data)) setSettlements(data);
    }).catch(() => {});
  }, 10000);

  const totalGross = settlements.reduce((s, r) => s + Number(r.grossFreightInr || 0), 0);
  const totalNet = settlements.reduce((s, r) => s + Number(r.netPayableInr || 0), 0);
  const totalComm = settlements.reduce((s, r) => s + Number(r.platformCommissionInr || 0), 0);
  const totalTds = settlements.reduce((s, r) => s + Number(r.tdsInr || 0), 0);

  const ledgerRows = settlements.map((r) => ({
    id: r.tripReference,
    partner: r.partner,
    gross: inr(r.grossFreightInr),
    commission: inr(r.platformCommissionInr),
    tds: inr(r.tdsInr),
    deductions: inr(r.fuelAdvanceDeductionInr),
    net: inr(r.netPayableInr),
    utr: r.utrNumber || '—',
    status: r.payoutStatus || 'SCHEDULED',
    tone: r.payoutStatus === 'PAID' ? 'green' : 'amber',
  }));

  const handleLedgerPdf = async () => {
    try {
      await adminApi.downloadFinanceLedgerPdf();
      toast('Finance Ledger PDF downloaded');
    } catch (e) {
      toast(e.message || 'Could not download PDF');
    }
  };

  const handleRowPdf = async (tripId) => {
    try {
      await adminApi.downloadTripSettlementPdf(tripId);
      toast(`Settlement PDF downloaded (${tripId})`);
    } catch (e) {
      toast(e.message || 'Could not download PDF');
    }
  };

  return (
    <>
      <PageHeader eyebrow="Finance / Reconciliation" title="Finance & settlements"
        description="Live trip settlements from Driver & Customer apps, TDS (194C), commissions and PDF vouchers.">
        <Button icon={Download} onClick={handleLedgerPdf}>Download Ledger PDF</Button>
        <Button variant="primary" icon={Plus} onClick={() => openForm('payout')}>Create payout batch</Button>
      </PageHeader>

      <Stats items={[
        { label: 'Gross freight', value: inr(totalGross), icon: TrendingUp, tone: 'green' },
        { label: 'Net partner payouts', value: inr(totalNet), icon: Banknote, tone: 'blue' },
        { label: 'Platform commission', value: inr(totalComm), icon: Percent, tone: 'violet' },
        { label: 'Total TDS (194C)', value: inr(totalTds), icon: Undo2, tone: 'amber' },
      ]} />

      <Tabs items={[
        { id: 'settlements', label: 'Partner settlements', count: ledgerRows.length },
        { id: 'gst', label: 'GST & TDS' },
      ]}>
        {(tab) => (
          <>
            {tab === 'settlements' && (
              <DataTable title="Partner settlement ledger" rows={ledgerRows} exportName="settlements.csv"
                columns={[
                  { key: 'id', label: 'Trip ID', className: 'id' },
                  { key: 'partner', label: 'Partner', render: (r) => <b>{r.partner}</b> },
                  { key: 'gross', label: 'Gross', className: 'id' },
                  { key: 'commission', label: 'Commission', className: 'id' },
                  { key: 'tds', label: 'TDS', className: 'id' },
                  { key: 'net', label: 'Net payable', render: (r) => <b className="mono">{r.net}</b> },
                  { key: 'utr', label: 'UTR', className: 'id' },
                  { key: 'status', label: 'Status', render: (r) => <Badge tone={r.tone}>{r.status}</Badge> },
                  {
                    label: 'Voucher', noExport: true,
                    render: (r) => (
                      <Button size="sm" icon={Download} onClick={() => handleRowPdf(r.id)}>
                        PDF
                      </Button>
                    ),
                  },
                ]} />
            )}
            {tab === 'gst' && (
              <div className="grid even-col">
                <Card title="Settlement PDF Ledger" actions={<Button size="sm" variant="primary" icon={FileSpreadsheet} onClick={handleLedgerPdf}>Download PDF</Button>}>
                  <p className="muted" style={{ margin: 0 }}>Download a full PDF ledger of all settled trips, platform commission, and Section 194C TDS.</p>
                </Card>
                <Card title="TDS controls" actions={<Button size="sm" icon={Calculator} onClick={() => toast('Section 194C · 1% active')}>Active: 1% (194C)</Button>}>
                  <p className="muted" style={{ margin: 0 }}>TDS is calculated at 1% under Section 194C on gross freight for individual/owner-cum-driver trips.</p>
                </Card>
              </div>
            )}
          </>
        )}
      </Tabs>
    </>
  );
}

/* ───────────────────────── Expenses ───────────────────────── */

export function Expenses() {
  const { toast } = useApp();
  const [expenses, setExpenses] = useState([]);
  const [decisions, setDecisions] = useState({});

  useAutoRefresh(() => {
    adminApi.expenses().then((data) => {
      if (Array.isArray(data)) setExpenses(data);
    }).catch(() => {});
  }, 10000);

  const decide = async (id, d) => {
    setDecisions((s) => ({ ...s, [id]: d }));
    try {
      await adminApi.updateExpense(id, { decision: d === 'Approved' ? 'APPROVE' : 'REJECT' });
      toast(`Expense ${d.toLowerCase()} · saved`);
    } catch {
      toast(`Expense ${d.toLowerCase()}`);
    }
  };

  const rows = expenses.map((e) => ({
    id: e.expenseId || e.id,
    trip: e.tripReference || e.tripId || '—',
    driver: e.driver || e.driverName || 'Driver',
    type: e.expenseType || e.type || 'Expense',
    amount: inr(e.amountInr || e.amount || 0),
    receipt: e.receiptUrl ? 'Uploaded' : '—',
    submitted: e.submittedAt ? new Date(e.submittedAt).toLocaleDateString('en-IN') : '—',
    status: e.status,
  }));

  const pending = rows.filter((e) => !decisions[e.id] && e.status === 'PENDING').length;

  return (
    <>
      <PageHeader eyebrow="Finance / Partner costs" title="Expense approvals"
        description="Review toll, fuel, and cold-store receipts submitted by drivers.">
        <Button icon={Download} onClick={async () => { await adminApi.downloadFinanceLedgerPdf(); toast('PDF downloaded'); }}>Export PDF</Button>
      </PageHeader>
      <DataTable title="Submitted expense claims" rows={rows}
        headerExtra={<Badge tone={pending ? 'amber' : 'green'}>{pending ? `${pending} awaiting approval` : `${rows.length} total`}</Badge>}
        columns={[
          { key: 'id', label: 'Expense', className: 'id' },
          { key: 'trip', label: 'Trip', className: 'id' },
          { key: 'driver', label: 'Driver' },
          { key: 'type', label: 'Type', render: (r) => <b>{r.type}</b> },
          { key: 'amount', label: 'Amount', className: 'id' },
          { key: 'receipt', label: 'Receipt', render: (r) => <Badge tone="blue" plain>{r.receipt}</Badge> },
          { key: 'submitted', label: 'Submitted' },
          {
            label: 'Decision', noExport: true,
            render: (r) => {
              const dec = decisions[r.id] || (r.status && r.status !== 'PENDING' ? r.status : null);
              return dec
                ? <Badge tone={dec === 'Approved' || dec === 'APPROVED' ? 'green' : 'red'}>{dec}</Badge>
                : (
                  <div className="row-actions">
                    <Button size="sm" variant="success" icon={Check} onClick={() => decide(r.id, 'Approved')}>Approve</Button>
                    <Button size="sm" variant="danger" icon={X} onClick={() => decide(r.id, 'Rejected')}>Reject</Button>
                  </div>
                );
            },
          },
        ]} />
    </>
  );
}

/* ───────────────────────── Customer Payments ───────────────────────── */

const fmtDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return '—';
  }
};

export function CustomerPayments() {
  const { toast, openDetail } = useApp();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refundingId, setRefundingId] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const data = await adminApi.customerPayments();
      if (Array.isArray(data)) setPayments(data);
    } catch (e) {
      toast(e.message || 'Could not load customer payments');
    } finally {
      setLoading(false);
    }
  };

  useAutoRefresh(() => {
    adminApi.customerPayments().then((data) => {
      if (Array.isArray(data)) setPayments(data);
    }).catch(() => {}).finally(() => setLoading(false));
  }, 10000);

  const isRefundRow = (p) => {
    const ps = String(p.paymentStatus || '').toLowerCase();
    const bs = String(p.bookingStatus || '').toLowerCase();
    const rs = String(p.refundStatus || '').toLowerCase();
    return (
      ps === 'refunded' ||
      bs === 'cancelled' ||
      Number(p.refundAmountInr || 0) > 0 ||
      ['pending_approval', 'refunded', 'refund_initiated', 'refund_required', 'refund_failed'].includes(rs)
    );
  };

  const paidRows = payments.filter(
    (p) => String(p.paymentStatus).toLowerCase() === 'paid' && !isRefundRow(p),
  );
  const collectedRows = payments.filter(
    (p) => String(p.paymentStatus).toLowerCase() === 'paid',
  );
  const pendingRows = payments.filter(
    (p) => !['paid', 'refunded'].includes(String(p.paymentStatus).toLowerCase()) && !isRefundRow(p),
  );
  const refundedRows = payments.filter(isRefundRow);

  const totalCollected = collectedRows.reduce((s, r) => s + Number(r.totalPaidInr || 0), 0);
  const totalGst = collectedRows.reduce((s, r) => s + Number(r.gstInr || 0), 0);
  const totalPending = pendingRows.reduce((s, r) => s + Number(r.totalPaidInr || 0), 0);

  const handleApproveRefund = async (r) => {
    setRefundingId(r.id);
    try {
      await adminApi.approveCustomerRefund(r.id);
      toast(`Refund approved for ${r.bookingRef}`);
      await load();
    } catch (e) {
      toast(e?.message || 'Refund failed', 'error');
    } finally {
      setRefundingId(null);
    }
  };

  const mapRows = (list) => list.map((r) => {
    const ps = String(r.paymentStatus || 'pending').toLowerCase();
    const rs = String(r.refundStatus || '').toLowerCase();
    const bs = String(r.bookingStatus || '').toLowerCase();
    const isPendingApproval =
      ps !== 'refunded' &&
      rs !== 'refunded' &&
      (rs === 'pending_approval' || bs === 'cancelled');
    return {
      ...r,
      rowUid: r.id,
      id: r.id,
      customerCell: r.customerName,
      methodUpper: String(r.paymentMethod || '—').toUpperCase(),
      baseDisplay: inr(r.baseFreightInr),
      extrasDisplay: inr(Number(r.reeferSurchargeInr || 0) + Number(r.tollsInr || 0) + Number(r.otherChargesInr || 0)),
      gstDisplay: inr(r.gstInr),
      totalDisplay: inr(r.totalPaidInr),
      dateDisplay: fmtDate(r.createdAt),
      statusUpper: isPendingApproval ? 'REFUND PENDING' : ps.toUpperCase(),
      tone: ps === 'paid' && !isPendingApproval ? 'green' : ps === 'refunded' || rs === 'refunded' ? 'blue' : ps === 'failed' ? 'red' : 'amber',
      isPendingApproval,
    };
  });

  const columns = [
    { key: 'bookingRef', label: 'Booking Ref', className: 'id' },
    { key: 'invoiceNumber', label: 'Invoice #', className: 'id' },
    {
      key: 'customerName',
      label: 'Customer',
      render: (r) => (
        <div>
          <b>{r.customerName}</b>
          <div className="muted" style={{ fontSize: 11 }}>{String(r.customerType).toUpperCase()} · {r.customerPhone !== '—' ? r.customerPhone : r.customerEmail}</div>
        </div>
      ),
    },
    {
      key: 'vehicleClass',
      label: 'Vehicle / Model',
      render: (r) => {
        const hm = String(r.hiringModel || '').toLowerCase();
        const modelLabel =
          hm === 'on_call'
            ? 'Local Spot Hire'
            : hm === 'ad_hoc_3pl'
              ? 'Ad-Hoc / 3PL'
              : hm.includes('contract') || hm.includes('dedicated')
                ? 'Dedicated'
                : String(r.hiringModel || 'Spot Hire').toUpperCase();
        return (
          <div>
            <span>{r.vehicleClass}</span>
            <div className="muted" style={{ fontSize: 11 }}>{modelLabel} · {r.distanceKm} km</div>
          </div>
        );
      },
    },
    { key: 'methodUpper', label: 'Method', render: (r) => <Badge tone="blue" plain>{r.methodUpper}</Badge> },
    { key: 'baseDisplay', label: 'Base Freight', className: 'id' },
    { key: 'extrasDisplay', label: 'Reefer & Tolls', className: 'id' },
    { key: 'gstDisplay', label: 'GST (18%)', className: 'id' },
    { key: 'totalDisplay', label: 'Total Paid', render: (r) => <b className="mono">{r.totalDisplay}</b> },
    { key: 'statusUpper', label: 'Payment Status', render: (r) => <Badge tone={r.tone}>{r.statusUpper}</Badge> },
    { key: 'dateDisplay', label: 'Date' },
    {
      label: 'Action',
      noExport: true,
      render: (r) => (
        <div style={{ display: 'flex', gap: 6 }}>
          <Button size="sm" onClick={() => openDetail({ kind: 'payment', ...r })}>View</Button>
          {r.isPendingApproval && (
            <Button
              size="sm"
              variant="primary"
              disabled={refundingId === r.id}
              onClick={() => handleApproveRefund(r)}
            >
              {refundingId === r.id ? 'Refunding...' : 'Approve & Refund'}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Finance / Customer Billing"
        title="Customer payments"
        description="Complete record of customer booking payments, GST invoices, payment methods, and fare breakdowns."
      >
        <Button icon={RefreshCw} onClick={load}>{loading ? 'Refreshing...' : 'Refresh'}</Button>
      </PageHeader>

      <Stats items={[
        { label: 'Total collected', value: inr(totalCollected), icon: CreditCard, tone: 'green' },
        { label: 'Paid bookings', value: String(paidRows.length), icon: Check, tone: 'blue' },
        { label: 'GST collected (18%)', value: inr(totalGst), icon: Percent, tone: 'violet' },
        { label: 'Pending / unpaid', value: inr(totalPending), icon: Banknote, tone: 'amber' },
      ]} />

      <Tabs items={[
        { id: 'all', label: 'All payments', count: payments.length },
        { id: 'paid', label: 'Paid', count: paidRows.length },
        { id: 'pending', label: 'Pending / Unpaid', count: pendingRows.length },
        { id: 'refunded', label: 'Refunds', count: refundedRows.length },
      ]}>
        {(tab) => {
          const slice = tab === 'paid' ? paidRows : tab === 'pending' ? pendingRows : tab === 'refunded' ? refundedRows : payments;
          return (
            <DataTable
              title="Customer booking payments"
              rows={mapRows(slice)}
              exportName={`customer-payments-${tab}.csv`}
              columns={columns}
            />
          );
        }}
      </Tabs>
    </>
  );
}
