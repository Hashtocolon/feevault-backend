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
      return (
        <Shell eyebrow="Customer Profile" title={obj.displayName || obj.companyName} onClose={closeModal}
          footer={<Button variant="primary" onClick={closeModal}>Close</Button>}>
          <dl className="detail-grid" style={{ margin: 0 }}>
            <div><dt>Account Type</dt><dd>{obj.accountType || 'BUSINESS'}</dd></div>
            <div><dt>Company / Brand</dt><dd>{obj.companyName || '—'}</dd></div>
            <div><dt>Phone</dt><dd className="mono">{obj.phone || '—'}</dd></div>
            <div><dt>Email</dt><dd>{obj.email || '—'}</dd></div>
            <div><dt>PAN</dt><dd className="mono">{obj.pan || '—'}</dd></div>
            <div><dt>GSTIN</dt><dd className="mono">{obj.gstin || '—'}</dd></div>
            <div><dt>FSSAI</dt><dd className="mono">{obj.fssai || '—'}</dd></div>
            <div><dt>City / State</dt><dd>{[obj.city, obj.state].filter(v => v && v !== '—').join(', ') || '—'}</dd></div>
            <div><dt>Pincode</dt><dd className="mono">{obj.pincode || '—'}</dd></div>
            <div style={{ gridColumn: '1 / -1' }}><dt>Full Address</dt><dd>{obj.address || '—'}</dd></div>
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
