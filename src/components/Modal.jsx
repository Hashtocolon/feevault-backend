import { useEffect } from 'react';
import { X, Download, Phone, ShieldCheck } from 'lucide-react';
import { Button, FormField, Note, Temp } from './ui.jsx';
import { FORMS, REVIEW_FIELDS, CLAIM_FIELDS } from '../data/forms.js';
import { useApp } from '../context/AppContext.jsx';
import { adminApi } from '../lib/api.js';

function Shell({ eyebrow, title, children, footer, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            <h2>{title}</h2>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

function FormBody({ fields, note, intro }) {
  return (
    <>
      {intro && <p className="muted small" style={{ marginTop: 0 }}>{intro}</p>}
      <div className="form-grid">
        {fields.map((f) => <FormField key={f.label} field={f} />)}
      </div>
      {note && <Note>{note}</Note>}
    </>
  );
}

export default function Modal({ modal }) {
  const { closeModal, toast } = useApp();
  if (!modal) return null;

  const submit = (msg) => (e) => {
    e.preventDefault();
    closeModal();
    toast(msg);
  };

  const footer = (label, msg) => (
    <>
      <Button onClick={closeModal}>Cancel</Button>
      <Button variant="primary" onClick={submit(msg)}>{label}</Button>
    </>
  );

  if (modal.type === 'form') {
    const def = FORMS[modal.kind];
    return (
      <Shell eyebrow="New record" title={def.title} onClose={closeModal}
        footer={footer('Save & submit', 'Saved · demo mode')}>
        <FormBody fields={def.fields} note={def.note} />
      </Shell>
    );
  }

  if (modal.type === 'review') {
    return (
      <Shell eyebrow="Reviewer decision" title={modal.subject} onClose={closeModal}
        footer={footer('Submit decision', 'Review decision saved · audit logged')}>
        <FormBody
          fields={REVIEW_FIELDS}
          intro="Inspect submitted information and record a reviewer decision. External API / OCR / DigiLocker checks are not connected in this prototype."
        />
      </Shell>
    );
  }

  if (modal.type === 'claim') {
    return (
      <Shell eyebrow="Claims adjudication" title={`Adjudicate ${modal.id}`} onClose={closeModal}
        footer={footer('Submit decision', 'Claim decision submitted · maker-checker applied')}>
        <FormBody
          fields={CLAIM_FIELDS}
          note="Partial approval and decisions above configured limit require maker-checker. Customer may appeal."
        />
      </Shell>
    );
  }

  if (modal.type === 'detail') {
    const obj = typeof modal.id === 'object' && modal.id !== null ? modal.id : null;
    if (obj?.kind === 'customer') {
      const isIndiv = String(obj.accountType || '').toUpperCase() === 'INDIVIDUAL';
      return (
        <Shell eyebrow="Customer Profile" title={obj.displayName || obj.companyName} onClose={closeModal}
          footer={<Button variant="primary" onClick={closeModal}>Close</Button>}>
          <dl className="detail-grid" style={{ margin: 0 }}>
            <div><dt>Account Type</dt><dd>{obj.accountType || 'BUSINESS'}</dd></div>
            {!isIndiv && <div><dt>Company / Brand</dt><dd>{obj.companyName || '—'}</dd></div>}
            <div><dt>Phone</dt><dd className="mono">{obj.phone || '—'}</dd></div>
            <div><dt>Email</dt><dd>{obj.email || '—'}</dd></div>
            <div><dt>PAN</dt><dd className="mono">{obj.pan || '—'}</dd></div>
            {!isIndiv && <div><dt>GSTIN</dt><dd className="mono">{obj.gstin || '—'}</dd></div>}
            {!isIndiv && <div><dt>FSSAI</dt><dd className="mono">{obj.fssai || '—'}</dd></div>}
            <div><dt>City / State</dt><dd>{[obj.city, obj.state].filter(v => v && v !== '—').join(', ') || '—'}</dd></div>
            <div><dt>Pincode</dt><dd className="mono">{obj.pincode || '—'}</dd></div>
            <div style={{ gridColumn: '1 / -1' }}><dt>Full Address</dt><dd>{obj.address || '—'}</dd></div>
          </dl>
        </Shell>
      );
    }

    if (obj?.kind === 'payment') {
      const fmtInr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
      const fmtDt = (iso) => {
        if (!iso) return '—';
        try {
          return new Date(iso).toLocaleString('en-IN', {
            day: '2-digit', month: 'short', year: 'numeric',
            hour: '2-digit', minute: '2-digit',
          });
        } catch { return '—'; }
      };
      return (
        <Shell eyebrow={`${obj.invoiceNumber || 'Invoice'} · ${obj.bookingRef}`} title={obj.customerName || 'Customer Payment'} onClose={closeModal}
          footer={<Button variant="primary" onClick={closeModal}>Close</Button>}>
          <dl className="detail-grid" style={{ margin: 0 }}>
            <div><dt>Booking Ref</dt><dd className="mono">{obj.bookingRef || '—'}</dd></div>
            <div><dt>Invoice Number</dt><dd className="mono">{obj.invoiceNumber || '—'}</dd></div>
            <div><dt>LR Number</dt><dd className="mono">{obj.lrNumber || '—'}</dd></div>
            <div><dt>Payment Status</dt><dd>{String(obj.paymentStatus || 'pending').toUpperCase()}</dd></div>
            <div><dt>Payment Method</dt><dd>{String(obj.paymentMethod || '—').toUpperCase()}</dd></div>
            <div><dt>Booking Status</dt><dd>{String(obj.bookingStatus || '—').toUpperCase()}</dd></div>
            <div><dt>Customer Contact</dt><dd className="mono">{obj.customerPhone !== '—' ? obj.customerPhone : obj.customerEmail || '—'}</dd></div>
            <div><dt>Assigned Driver</dt><dd>{obj.driverName || 'Unassigned'}</dd></div>
            <div><dt>Vehicle / Model</dt><dd>{`${obj.vehicleClass || '—'} · ${(() => { const hm = String(obj.hiringModel || '').toLowerCase(); return hm === 'on_call' ? 'Local Spot Hire' : hm === 'ad_hoc_3pl' ? 'Ad-Hoc / 3PL' : hm.includes('contract') || hm.includes('dedicated') ? 'Dedicated' : String(obj.hiringModel || 'FTL').toUpperCase(); })()} (${obj.distanceKm || 0} km)`}</dd></div>
            <div><dt>Paid / Created At</dt><dd>{fmtDt(obj.createdAt)}</dd></div>
            <div><dt>Base Freight</dt><dd className="mono">{fmtInr(obj.baseFreightInr)}</dd></div>
            <div><dt>Reefer Surcharge</dt><dd className="mono">{fmtInr(obj.reeferSurchargeInr)}</dd></div>
            <div><dt>Tolls & Other</dt><dd className="mono">{fmtInr(Number(obj.tollsInr || 0) + Number(obj.otherChargesInr || 0))}</dd></div>
            <div><dt>GST (18%)</dt><dd className="mono">{fmtInr(obj.gstInr)}</dd></div>
            <div style={{ gridColumn: '1 / -1' }}><dt>Total Paid</dt><dd className="mono" style={{ fontSize: 16, fontWeight: 700 }}>{fmtInr(obj.totalPaidInr)}</dd></div>
            {Array.isArray(obj.fareLines) && obj.fareLines.length > 0 && (
              <div style={{ gridColumn: '1 / -1' }}>
                <dt>Itemized Fare Breakup</dt>
                <dd style={{ marginTop: 6, display: 'grid', gap: 6 }}>
                  {obj.fareLines.map((ln, idx) => (
                    <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                      <span>{ln.label || ln.code}</span>
                      <b className="mono">{ln.formatted || fmtInr(Number(ln.amountMinor || 0) / 100)}</b>
                    </div>
                  ))}
                </dd>
              </div>
            )}
            {Number(obj.refundAmountInr || 0) > 0 && (
              <div style={{ gridColumn: '1 / -1' }}>
                <dt>Refund ({obj.refundStatus || 'processed'})</dt>
                <dd className="mono" style={{ color: '#dc2626' }}>{fmtInr(obj.refundAmountInr)}</dd>
              </div>
            )}
          </dl>
        </Shell>
      );
    }

    if (obj?.kind === 'partner_kyc') {
      const docEntries = Object.entries(obj.docs || {}).filter(([, url]) => Boolean(url));
      const secLabels = {
        personalKyc: 'Personal & Aadhaar KYC',
        vehicleKyc: 'Vehicle & RC KYC',
        hygieneReefer: 'Hygiene & Reefer Certs',
        bankPennyDrop: 'Bank Penny Drop',
        backgroundCheck: 'Background & Consent',
      };
      const isVerified = String(obj.status || '').toUpperCase() === 'VERIFIED';
      const handleDecide = async (decision) => {
        try {
          await adminApi.decideVerification(obj.id, {
            decision,
            reviewerNote: decision === 'APPROVED' ? 'Approved via Zoopp Control Tower' : 'Rejected via Zoopp Control Tower',
          });
          toast(`Partner ${decision === 'APPROVED' ? 'approved' : 'rejected'} (${obj.applicant})`);
          closeModal();
          obj.onUpdated?.();
        } catch (e) {
          toast(e.message || 'Could not update KYC status');
        }
      };

      return (
        <Shell
          eyebrow={`Partner KYC · ${obj.partnerRole || 'DRIVER'}`}
          title={obj.applicant || 'Driver Verification'}
          onClose={closeModal}
          footer={(
            <>
              <Button onClick={closeModal}>Close</Button>
              {!isVerified && (
                <Button variant="danger" onClick={() => handleDecide('REJECTED')}>Reject</Button>
              )}
              {!isVerified && (
                <Button variant="success" onClick={() => handleDecide('APPROVED')}>Approve Driver</Button>
              )}
            </>
          )}
        >
          <dl className="detail-grid" style={{ margin: 0 }}>
            <div><dt>Full Name</dt><dd>{obj.applicant || '—'}</dd></div>
            <div><dt>Phone</dt><dd className="mono">{obj.phone || '—'}</dd></div>
            <div><dt>PAN Number</dt><dd className="mono">{obj.panNumber || '—'}</dd></div>
            <div><dt>Driving Licence</dt><dd className="mono">{obj.dlNumber || '—'}</dd></div>
            <div><dt>Vehicle Number</dt><dd className="mono">{obj.vehicleNumber || '—'}</dd></div>
            <div><dt>Vehicle Class</dt><dd>{obj.vehicleClass || '—'}</dd></div>
            <div style={{ gridColumn: '1 / -1' }}>
              <dt>Onboarding KYC Sections</dt>
              <dd style={{ marginTop: 6, display: 'grid', gap: 6 }}>
                {(obj.sections || []).map((s) => (
                  <div key={s.section} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span>{secLabels[s.section] || s.section}</span>
                    <b style={{ color: s.status === 'VERIFIED' ? '#059669' : s.status === 'REJECTED' ? '#dc2626' : '#d97706' }}>
                      {s.status}
                    </b>
                  </div>
                ))}
              </dd>
            </div>
            {docEntries.length > 0 && (
              <div style={{ gridColumn: '1 / -1' }}>
                <dt>Uploaded Documents</dt>
                <dd style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {docEntries.map(([k, url]) => (
                    <a
                      key={k}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        padding: '5px 10px',
                        borderRadius: 8,
                        background: 'var(--tint, #f1f5f9)',
                        border: '1px solid var(--line, #cbd5e1)',
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--accent, #0284c7)',
                        textDecoration: 'none',
                      }}
                    >
                      {k} ↗
                    </a>
                  ))}
                </dd>
              </div>
            )}
          </dl>
        </Shell>
      );
    }

    const t = obj;
    const ref = t ? t.tripReference : modal.id;
    return (
      <Shell eyebrow="Live Trip" title={ref} onClose={closeModal}
        footer={
          <>
            <Button icon={Phone} onClick={() => toast(`Driver: ${t?.driver || 'Assigned Driver'}`)}>Driver contact</Button>
            <Button icon={ShieldCheck} onClick={closeModal}>Close</Button>
            <Button icon={Download} variant="primary" onClick={async () => {
              try {
                await adminApi.downloadTripSettlementPdf(ref);
                toast(`Settlement PDF downloaded (${ref})`);
              } catch (e) {
                toast(e.message || 'No settlement PDF yet for this trip');
              }
            }}>Settlement PDF</Button>
          </>
        }>
        <dl className="detail-grid" style={{ margin: 0 }}>
          <div><dt>Status</dt><dd>{t?.status || 'Active'}</dd></div>
          <div><dt>Vehicle</dt><dd className="mono">{t?.vehicle || '—'}</dd></div>
          <div><dt>Route</dt><dd>{t?.route || '—'}</dd></div>
          <div><dt>Driver</dt><dd>{t?.driver || '—'}</dd></div>
          <div><dt>Temperature</dt><dd><Temp value={t?.currentTemp !== null && t?.currentTemp !== undefined ? `${t.currentTemp}°C · ${t?.targetRange || ''}` : '—'} /></dd></div>
          <div><dt>Door & Seal</dt><dd className="mono">{`${t?.doorStatus || 'CLOSED'} · ${t?.eSealNumber || '—'}`}</dd></div>
        </dl>
      </Shell>
    );
  }

  return null;
}
