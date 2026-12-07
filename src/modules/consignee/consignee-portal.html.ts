function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderConsigneePortalHtml(data: any, token: string): string {
  const initialJson = JSON.stringify(data || {}).replace(/</g, '\\u003c');
  const safeToken = JSON.stringify(token || '').replace(/</g, '\\u003c');
  const bookingRef = escapeHtml(data?.bookingRef || 'COLDROUTE');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>Zoopp ColdRoute · Consignee e-POD (${bookingRef})</title>
  <script crossorigin src="https://unpkg.com/react@18/umd/react.production.min.js"></script>
  <script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.production.min.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Inter, sans-serif;
      background: #F1F5F9;
      color: #0F172A;
      min-height: 100vh;
      padding-bottom: 40px;
    }
    .topbar {
      background: linear-gradient(135deg, #2A0245 0%, #6F03A6 100%);
      color: #FFFFFF;
      padding: 20px 18px 26px;
      border-bottom-left-radius: 24px;
      border-bottom-right-radius: 24px;
      box-shadow: 0 8px 24px rgba(42, 2, 69, 0.25);
    }
    .brand-row { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; }
    .brand { font-size: 12px; font-weight: 800; letter-spacing: 1.2px; color: #FFD400; }
    .status-pill {
      background: rgba(16, 185, 129, 0.2); border: 1px solid rgba(52, 211, 153, 0.45);
      color: #6EE7B7; font-size: 10.5px; font-weight: 800; padding: 4px 10px; border-radius: 999px;
    }
    .title { font-size: 22px; font-weight: 900; letter-spacing: -0.3px; }
    .sub { font-size: 12.5px; color: rgba(255, 255, 255, 0.8); margin-top: 4px; }
    .container { max-width: 520px; margin: -12px auto 0; padding: 0 14px; }
    .card {
      background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 20px; padding: 16px;
      margin-bottom: 14px; box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    }
    .card-kicker {
      font-size: 10.5px; font-weight: 800; letter-spacing: 0.7px; color: #64748B;
      text-transform: uppercase; margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between;
    }
    .route-row { display: flex; flex-direction: column; gap: 10px; }
    .route-node { display: flex; gap: 10px; align-items: flex-start; }
    .dot-origin {
      width: 12px; height: 12px; border-radius: 6px; background: #6F03A6;
      margin-top: 4px; flex-shrink: 0; box-shadow: 0 0 0 4px rgba(111,3,166,0.14);
    }
    .dot-dest {
      width: 12px; height: 12px; border-radius: 6px; background: #D97706;
      margin-top: 4px; flex-shrink: 0; box-shadow: 0 0 0 4px rgba(255,212,0,0.28);
    }
    .node-label { font-size: 10.5px; font-weight: 700; color: #94A3B8; text-transform: uppercase; }
    .node-val { font-size: 13.5px; font-weight: 700; color: #0F172A; margin-top: 1px; }
    .driver-strip {
      margin-top: 12px; padding-top: 12px; border-top: 1px solid #F1F5F9;
      display: flex; justify-content: space-between; font-size: 12.5px; color: #475569;
    }
    .driver-strip strong { color: #0F172A; }
    .temp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
    .temp-box { background: #F0F7FF; border: 1px solid #BAE6FD; border-radius: 14px; padding: 12px; }
    .temp-box-label { font-size: 10px; font-weight: 800; color: #0284C7; }
    .temp-box-val { font-size: 20px; font-weight: 900; color: #0369A1; margin-top: 4px; }
    .sla-line { font-size: 11.5px; color: #475569; font-weight: 600; }
    .otp-input-row { display: flex; gap: 10px; margin-top: 8px; }
    .otp-input {
      flex: 1; height: 48px; border: 2px solid #CBD5E1; border-radius: 14px;
      font-size: 22px; font-weight: 900; letter-spacing: 8px; text-align: center; color: #0F172A; outline: none;
    }
    .otp-input:focus { border-color: #6F03A6; }
    .btn-primary {
      height: 48px; padding: 0 18px; border: none; border-radius: 14px;
      background: #6F03A6; color: #FFFFFF; font-size: 13.5px; font-weight: 800; cursor: pointer;
    }
    .btn-primary:disabled { background: #94A3B8; cursor: not-allowed; }
    .verified-banner {
      background: #ECFDF5; border: 1px solid #A7F3D0; color: #059669;
      padding: 12px 14px; border-radius: 14px; font-size: 13px; font-weight: 800; text-align: center;
    }
    .outcome-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
    .outcome-btn {
      padding: 12px 10px; border-radius: 14px; border: 1.5px solid #E2E8F0; background: #F8FAFC;
      font-size: 12.5px; font-weight: 800; color: #0F172A; cursor: pointer; text-align: center;
    }
    .outcome-btn.selected { border-color: #6F03A6; background: rgba(111, 3, 166, 0.08); color: #6F03A6; }
    .notes-input {
      width: 100%; margin-top: 10px; padding: 11px 12px; border: 1px solid #CBD5E1;
      border-radius: 12px; font-size: 13px; outline: none;
    }
    .submit-full {
      width: 100%; margin-top: 10px; height: 48px; border: none; border-radius: 14px;
      background: #059669; color: #FFFFFF; font-size: 14px; font-weight: 800; cursor: pointer;
    }
    .msg { margin-top: 10px; font-size: 12.5px; font-weight: 700; text-align: center; }
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
    (function () {
      var e = React.createElement;
      var INITIAL_DATA = ${initialJson};
      var TOKEN = ${safeToken};

      function fmtTemp(v) {
        if (v === null || v === undefined) return 'Pending IoT';
        var n = Number(v);
        return (n > 0 ? '+' : '') + n.toFixed(1) + '°C';
      }

      function ConsigneePortalApp() {
        var _useState = React.useState(INITIAL_DATA), portal = _useState[0];
        var _otp = React.useState(''), otp = _otp[0], setOtp = _otp[1];
        var _verified = React.useState(Boolean(portal && portal.otpVerified)), verified = _verified[0], setVerified = _verified[1];
        var _otpMsg = React.useState(null), otpMsg = _otpMsg[0], setOtpMsg = _otpMsg[1];
        var _verifying = React.useState(false), verifying = _verifying[0], setVerifying = _verifying[1];
        var _outcome = React.useState('full_acceptance'), outcome = _outcome[0], setOutcome = _outcome[1];
        var _note = React.useState(''), note = _note[0], setNote = _note[1];
        var _outMsg = React.useState(null), outMsg = _outMsg[0], setOutMsg = _outMsg[1];
        var _submitting = React.useState(false), submitting = _submitting[0], setSubmitting = _submitting[1];

        var audit = (portal && portal.handoverTempAudit) || {};
        var auditStyle = audit.status === 'in_spec'
          ? { label: 'IN SPEC ✓', bg: '#D1FAE5', color: '#059669' }
          : audit.status === 'excursion'
            ? { label: 'EXCURSION !', bg: '#FEE2E2', color: '#DC2626' }
            : { label: 'PENDING IOT', bg: '#E0F2FE', color: '#0284C7' };
        var slaText = (audit.slaMinC != null && audit.slaMaxC != null)
          ? audit.slaMinC + '°C to ' + audit.slaMaxC + '°C'
          : 'Controlled Cold-Chain SLA';

        async function handleVerifyOtp() {
          if (!otp.trim()) {
            setOtpMsg({ ok: false, text: 'Please enter the 4-digit Delivery OTP.' });
            return;
          }
          setVerifying(true);
          setOtpMsg(null);
          try {
            var res = await fetch('/api/v1/consignee/portal/verify-otp?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: TOKEN, otp: otp.trim() })
            });
            var json = await res.json();
            if (!res.ok) throw new Error(json.message || 'Invalid Delivery OTP');
            setVerified(true);
          } catch (err) {
            setOtpMsg({ ok: false, text: err.message || 'Verification failed' });
          } finally {
            setVerifying(false);
          }
        }

        async function handleSubmitOutcome() {
          setSubmitting(true);
          setOutMsg(null);
          try {
            var res = await fetch('/api/v1/consignee/portal/outcome?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: TOKEN, outcome: outcome, note: note.trim() })
            });
            var json = await res.json();
            if (!res.ok) throw new Error(json.message || 'Could not submit e-POD outcome');
            setOutMsg({ ok: true, text: 'e-POD Handover Recorded Successfully ✓' });
          } catch (err) {
            setOutMsg({ ok: false, text: err.message || 'Please verify Delivery OTP first.' });
          } finally {
            setSubmitting(false);
          }
        }

        var outcomes = [
          { code: 'full_acceptance', label: 'Full Acceptance' },
          { code: 'partial_acceptance', label: 'Partial Acceptance' },
          { code: 'excursion_claim', label: 'Excursion Claim' },
          { code: 'full_rejection', label: 'Full Rejection' }
        ];

        return e('div', null,
          e('div', { className: 'topbar' },
            e('div', { className: 'brand-row' },
              e('span', { className: 'brand' }, 'ZOOPP COLDROUTE · e-POD'),
              e('span', { className: 'status-pill' }, String((portal && portal.status) || 'active').replace(/_/g, ' ').toUpperCase())
            ),
            e('div', { className: 'title' }, 'Consignee Handover Portal'),
            e('div', { className: 'sub' }, 'Booking Ref: ', e('strong', null, (portal && portal.bookingRef) || 'COLDROUTE'))
          ),
          e('div', { className: 'container' },
            e('div', { className: 'card' },
              e('div', { className: 'card-kicker' }, 'Trip & Carrier Details'),
              e('div', { className: 'route-row' },
                e('div', { className: 'route-node' },
                  e('div', { className: 'dot-origin' }),
                  e('div', null,
                    e('div', { className: 'node-label' }, 'Pickup Origin'),
                    e('div', { className: 'node-val' }, (portal && portal.pickupAddress) || 'Origin Hub')
                  )
                ),
                e('div', { className: 'route-node' },
                  e('div', { className: 'dot-dest' }),
                  e('div', null,
                    e('div', { className: 'node-label' }, 'Delivery Dock'),
                    e('div', { className: 'node-val' }, (portal && (portal.destinationLabel || portal.dropAddress)) || 'Destination Dock')
                  )
                )
              ),
              e('div', { className: 'driver-strip' },
                e('span', null, 'Assigned Driver'),
                e('strong', null, (portal && portal.driverName) || 'Assigned Driver')
              )
            ),
            e('div', { className: 'card' },
              e('div', { className: 'card-kicker' },
                e('span', null, 'Handover Temperature Audit'),
                e('span', { style: { background: auditStyle.bg, color: auditStyle.color, padding: '3px 9px', borderRadius: 999, fontSize: 10 } }, auditStyle.label)
              ),
              e('div', { className: 'temp-grid' },
                e('div', { className: 'temp-box' },
                  e('div', { className: 'temp-box-label' }, 'CHAMBER SENSOR'),
                  e('div', { className: 'temp-box-val' }, fmtTemp(audit.chamberTempC))
                ),
                e('div', { className: 'temp-box' },
                  e('div', { className: 'temp-box-label' }, 'HANDOVER PROBE'),
                  e('div', { className: 'temp-box-val' }, fmtTemp(audit.probeTempC))
                )
              ),
              e('div', { className: 'sla-line' }, 'Required SLA Range: ', e('strong', null, slaText))
            ),
            e('div', { className: 'card' },
              e('div', { className: 'card-kicker' }, 'Step 1 · Verify 4-Digit Delivery OTP'),
              verified
                ? e('div', { className: 'verified-banner' }, 'Delivery OTP Verified ✓')
                : e('div', null,
                    e('p', { style: { fontSize: 12, color: '#64748B' } }, 'Enter the 4-digit delivery OTP to unlock e-POD handover.'),
                    e('div', { className: 'otp-input-row' },
                      e('input', {
                        className: 'otp-input', type: 'text', inputMode: 'numeric', maxLength: 6,
                        placeholder: '••••', value: otp, onChange: function (ev) { setOtp(ev.target.value); }
                      }),
                      e('button', { className: 'btn-primary', disabled: verifying, onClick: handleVerifyOtp }, verifying ? 'Verifying...' : 'Verify OTP')
                    ),
                    otpMsg ? e('div', { className: 'msg', style: { color: otpMsg.ok ? '#059669' : '#DC2626' } }, otpMsg.text) : null
                  )
            ),
            e('div', { className: 'card' },
              e('div', { className: 'card-kicker' }, 'Step 2 · Receiver Delivery Outcome'),
              e('div', { className: 'outcome-grid' },
                outcomes.map(function (o) {
                  return e('button', {
                    key: o.code,
                    className: 'outcome-btn' + (outcome === o.code ? ' selected' : ''),
                    onClick: function () { setOutcome(o.code); }
                  }, o.label);
                })
              ),
              e('input', {
                className: 'notes-input', type: 'text',
                placeholder: 'Optional dock notes / carton remarks...',
                value: note, onChange: function (ev) { setNote(ev.target.value); }
              }),
              e('button', { className: 'submit-full', disabled: submitting, onClick: handleSubmitOutcome }, submitting ? 'Submitting...' : 'Confirm & Sign e-POD'),
              outMsg ? e('div', { className: 'msg', style: { color: outMsg.ok ? '#059669' : '#DC2626' } }, outMsg.text) : null
            )
          )
        );
      }

      ReactDOM.createRoot(document.getElementById('root')).render(e(ConsigneePortalApp));
    })();
  </script>
</body>
</html>`;
}

export function renderConsigneeErrorHtml(message: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Zoopp ColdRoute · Portal Unavailable</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #F1F5F9; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .box { background: #FFF; border: 1px solid #E2E8F0; border-radius: 20px; padding: 28px 22px; max-width: 400px; text-align: center; box-shadow: 0 4px 16px rgba(15,23,42,0.06); }
    h2 { color: #0F172A; font-size: 18px; margin-bottom: 8px; }
    p { color: #64748B; font-size: 13.5px; line-height: 1.5; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Consignee Portal Unavailable</h2>
    <p>${escapeHtml(message)}</p>
  </div>
</body>
</html>`;
}
