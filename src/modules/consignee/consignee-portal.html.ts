function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderConsigneePortalHtml(data: any, token: string): string {
  const bookingRef = escapeHtml(data?.bookingRef || 'COLDROUTE');
  const status = escapeHtml(String(data?.status || 'active').replace(/_/g, ' ').toUpperCase());
  const driverName = escapeHtml(data?.driverName || 'Assigned Driver');
  const origin = escapeHtml(data?.pickupAddress || 'Origin Hub');
  const destination = escapeHtml(data?.destinationLabel || data?.dropAddress || 'Destination Dock');
  const otpVerified = Boolean(data?.otpVerified);

  const audit = data?.handoverTempAudit || {};
  const probeTemp =
    audit.probeTempC != null
      ? `${Number(audit.probeTempC) > 0 ? '+' : ''}${Number(audit.probeTempC).toFixed(1)}°C`
      : 'Pending IoT';
  const chamberTemp =
    audit.chamberTempC != null
      ? `${Number(audit.chamberTempC) > 0 ? '+' : ''}${Number(audit.chamberTempC).toFixed(1)}°C`
      : 'Pending IoT';
  const slaText =
    audit.slaMinC != null && audit.slaMaxC != null
      ? `${audit.slaMinC}°C to ${audit.slaMaxC}°C`
      : 'Controlled Cold-Chain SLA';
  const auditStatus =
    audit.status === 'in_spec'
      ? { label: 'IN SPEC ✓', bg: '#D1FAE5', color: '#059669' }
      : audit.status === 'excursion'
        ? { label: 'EXCURSION !', bg: '#FEE2E2', color: '#DC2626' }
        : { label: 'PENDING IOT', bg: '#E0F2FE', color: '#0284C7' };

  const safeToken = JSON.stringify(token || '').replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>Zoopp ColdRoute · Consignee e-POD (${bookingRef})</title>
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
  <div class="topbar">
    <div class="brand-row">
      <span class="brand">ZOOPP COLDROUTE · e-POD</span>
      <span class="status-pill">${status}</span>
    </div>
    <div class="title">Consignee Handover Portal</div>
    <div class="sub">Booking Ref: <strong>${bookingRef}</strong></div>
  </div>

  <div class="container">
    <div class="card">
      <div class="card-kicker">Trip &amp; Carrier Details</div>
      <div class="route-row">
        <div class="route-node">
          <div class="dot-origin"></div>
          <div>
            <div class="node-label">Pickup Origin</div>
            <div class="node-val">${origin}</div>
          </div>
        </div>
        <div class="route-node">
          <div class="dot-dest"></div>
          <div>
            <div class="node-label">Delivery Dock</div>
            <div class="node-val">${destination}</div>
          </div>
        </div>
      </div>
      <div class="driver-strip">
        <span>Assigned Driver</span>
        <strong>${driverName}</strong>
      </div>
    </div>

    <div class="card">
      <div class="card-kicker">
        <span>Handover Temperature Audit</span>
        <span style="background:${auditStatus.bg};color:${auditStatus.color};padding:3px 9px;border-radius:999px;font-size:10px;">
          ${auditStatus.label}
        </span>
      </div>
      <div class="temp-grid">
        <div class="temp-box">
          <div class="temp-box-label">CHAMBER SENSOR</div>
          <div class="temp-box-val">${chamberTemp}</div>
        </div>
        <div class="temp-box">
          <div class="temp-box-label">HANDOVER PROBE</div>
          <div class="temp-box-val">${probeTemp}</div>
        </div>
      </div>
      <div class="sla-line">Required SLA Range: <strong>${slaText}</strong></div>
    </div>

    <div class="card">
      <div class="card-kicker">Step 1 · Verify 4-Digit Delivery OTP</div>
      <div id="otpSection">
        ${
          otpVerified
            ? `<div class="verified-banner">Delivery OTP Verified ✓</div>`
            : `<p style="font-size:12px;color:#64748B;">Enter the 4-digit delivery OTP to unlock e-POD handover.</p>
               <div class="otp-input-row">
                 <input id="otpInput" class="otp-input" type="text" inputmode="numeric" maxlength="6" placeholder="••••" />
                 <button id="verifyBtn" type="button" class="btn-primary">Verify OTP</button>
               </div>
               <div id="otpMsg" class="msg"></div>`
        }
      </div>
    </div>

    <div class="card">
      <div class="card-kicker">Step 2 · Receiver Delivery Outcome</div>
      <div class="outcome-grid">
        <button type="button" class="outcome-btn selected" data-val="full_acceptance">Full Acceptance</button>
        <button type="button" class="outcome-btn" data-val="partial_acceptance">Partial Acceptance</button>
        <button type="button" class="outcome-btn" data-val="excursion_claim">Excursion Claim</button>
        <button type="button" class="outcome-btn" data-val="full_rejection">Full Rejection</button>
      </div>
      <input id="receiverNotes" class="notes-input" type="text" placeholder="Optional dock notes / carton remarks..." />
      <button id="submitOutcomeBtn" type="button" class="submit-full">Confirm &amp; Sign e-POD</button>
      <div id="outcomeMsg" class="msg"></div>
    </div>
  </div>

  <script>
    (function () {
      var TOKEN = ${safeToken};
      var selectedOutcome = 'full_acceptance';

      document.querySelectorAll('.outcome-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          document.querySelectorAll('.outcome-btn').forEach(function (b) { b.classList.remove('selected'); });
          btn.classList.add('selected');
          selectedOutcome = btn.getAttribute('data-val') || 'full_acceptance';
        });
      });

      var verifyBtn = document.getElementById('verifyBtn');
      if (verifyBtn) {
        verifyBtn.addEventListener('click', async function () {
          var otp = (document.getElementById('otpInput').value || '').trim();
          var msg = document.getElementById('otpMsg');
          if (!otp) {
            msg.style.color = '#DC2626';
            msg.textContent = 'Please enter the 4-digit Delivery OTP.';
            return;
          }
          verifyBtn.disabled = true;
          msg.style.color = '#64748B';
          msg.textContent = 'Verifying OTP...';
          try {
            var res = await fetch('/api/v1/consignee/portal/verify-otp?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: TOKEN, otp: otp })
            });
            var json = await res.json();
            if (!res.ok) throw new Error(json.message || 'Invalid Delivery OTP');
            document.getElementById('otpSection').innerHTML =
              '<div class="verified-banner">Delivery OTP Verified ✓</div>';
          } catch (err) {
            msg.style.color = '#DC2626';
            msg.textContent = err.message || 'Verification failed';
            verifyBtn.disabled = false;
          }
        });
      }

      var submitBtn = document.getElementById('submitOutcomeBtn');
      if (submitBtn) {
        submitBtn.addEventListener('click', async function () {
          var msg = document.getElementById('outcomeMsg');
          var note = (document.getElementById('receiverNotes').value || '').trim();
          submitBtn.disabled = true;
          msg.style.color = '#64748B';
          msg.textContent = 'Submitting e-POD outcome...';
          try {
            var res = await fetch('/api/v1/consignee/portal/outcome?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: TOKEN, outcome: selectedOutcome, note: note })
            });
            var json = await res.json();
            if (!res.ok) throw new Error(json.message || 'Could not submit outcome');
            msg.style.color = '#059669';
            msg.textContent = 'e-POD Handover Recorded Successfully ✓';
          } catch (err) {
            msg.style.color = '#DC2626';
            msg.textContent = err.message || 'Please verify Delivery OTP first.';
          } finally {
            submitBtn.disabled = false;
          }
        });
      }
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
