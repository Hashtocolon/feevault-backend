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
  const destination = escapeHtml(data?.dropAddress || data?.destinationLabel || 'Destination Dock');
  const otpVerified = Boolean(data?.otpVerified);
  const rawOtp = String(data?.deliveryOtp || '').trim();
  const spacedOtp = rawOtp ? escapeHtml(rawOtp.split('').join(' ')) : '• • • •';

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
    .otp-hero {
      text-align: center;
      border: 2px solid #6F03A6;
      background: linear-gradient(180deg, #FAF5FF 0%, #FFFFFF 100%);
    }
    .otp-hint {
      font-size: 12.5px;
      color: #475569;
      line-height: 1.45;
      margin-bottom: 12px;
    }
    .otp-box {
      display: inline-block;
      background: #2A0245;
      color: #FFD400;
      font-size: 32px;
      font-weight: 900;
      letter-spacing: 8px;
      padding: 14px 26px;
      border-radius: 16px;
      box-shadow: 0 6px 18px rgba(42, 2, 69, 0.22);
      margin-bottom: 10px;
    }
    .otp-dock {
      font-size: 11.5px;
      font-weight: 700;
      color: #6F03A6;
    }
    .verified-banner {
      background: #ECFDF5; border: 1px solid #A7F3D0; color: #059669;
      padding: 12px 14px; border-radius: 14px; font-size: 13px; font-weight: 800; text-align: center;
      margin-top: 8px;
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
    .submit-full:disabled { background: #94A3B8; cursor: not-allowed; }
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
    <div class="card otp-hero">
      <div class="card-kicker" style="justify-content:center;">Delivery Confirmation OTP</div>
      <p class="otp-hint">
        Inspect the cargo and temperature below, then share this 4-digit OTP with Driver <strong>${driverName}</strong> to complete handover.
      </p>
      <div class="otp-box">${spacedOtp}</div>
      <div class="otp-dock">Valid for ${destination}</div>
      ${
        otpVerified
          ? `<div class="verified-banner">Delivery OTP Verified by Driver ✓</div>`
          : `<p style="font-size:11px;color:#64748B;margin-top:8px;">Once the driver enters this OTP at delivery, receiver delivery outcome options will unlock.</p>`
      }
    </div>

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

    ${
      otpVerified
        ? `<div class="card">
      <div class="card-kicker">Select Receiver Delivery Outcome</div>
      <div class="outcome-grid">
        <button type="button" class="outcome-btn selected" data-val="full_acceptance">Full Acceptance</button>
        <button type="button" class="outcome-btn" data-val="excursion_claim">Report Issue / Claim</button>
      </div>
      <button id="submitOutcomeBtn" type="button" class="submit-full" style="margin-top:12px;">Confirm &amp; Sign e-POD</button>
      <div id="outcomeMsg" class="msg"></div>
    </div>`
        : ''
    }

    <div id="ratingCard" class="card" style="display:none;border-color:#A7F3D0;background:#ECFDF5;">
      <div class="card-kicker" style="color:#065F46;">Step 3 · Rate Cold-Chain Delivery</div>
      <div id="starRow" style="display:flex;justify-content:center;gap:10px;margin:8px 0;">
        <button type="button" class="star-btn" data-s="1" style="font-size:32px;background:none;border:none;cursor:pointer;color:#CBD5E1;">★</button>
        <button type="button" class="star-btn" data-s="2" style="font-size:32px;background:none;border:none;cursor:pointer;color:#CBD5E1;">★</button>
        <button type="button" class="star-btn" data-s="3" style="font-size:32px;background:none;border:none;cursor:pointer;color:#CBD5E1;">★</button>
        <button type="button" class="star-btn" data-s="4" style="font-size:32px;background:none;border:none;cursor:pointer;color:#CBD5E1;">★</button>
        <button type="button" class="star-btn" data-s="5" style="font-size:32px;background:none;border:none;cursor:pointer;color:#CBD5E1;">★</button>
      </div>
      <div style="font-size:11px;font-weight:800;color:#065F46;margin:8px 0 6px;">REEFER HYGIENE OBSERVED</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
        <button type="button" class="grade-btn selected" data-g="grade_a" style="padding:8px;border-radius:10px;border:1.5px solid #059669;background:#D1FAE5;font-size:12px;font-weight:800;color:#059669;cursor:pointer;">Grade A</button>
        <button type="button" class="grade-btn" data-g="grade_b" style="padding:8px;border-radius:10px;border:1.5px solid #E2E8F0;background:#FFF;font-size:12px;font-weight:800;color:#0F172A;cursor:pointer;">Grade B</button>
        <button type="button" class="grade-btn" data-g="grade_c" style="padding:8px;border-radius:10px;border:1.5px solid #E2E8F0;background:#FFF;font-size:12px;font-weight:800;color:#0F172A;cursor:pointer;">Grade C</button>
      </div>
      <textarea id="ratingFeedback" class="notes-input" rows="2" placeholder="Remarks &amp; feedback (optional)..." style="background:#FFF;"></textarea>
      <button id="submitRatingBtn" type="button" class="submit-full" style="background:#059669;">Submit Trip Rating</button>
      <div id="ratingMsg" class="msg"></div>
    </div>

    <div id="claimCard" class="card" style="display:none;border-color:#FDE68A;background:#FFFBEB;">
      <div class="card-kicker" style="color:#92400E;">Step 3 · Raise Cold-Chain Claim</div>
      <select id="claimCat" class="notes-input" style="margin-top:0;background:#FFF;">
        <option value="temperature_excursion">Temperature Excursion (&gt;3°C)</option>
        <option value="cargo_damage">Cargo Thawing / Spoilage</option>
        <option value="physical_shortage">Partial Shortage at Dock</option>
        <option value="other">Seal / Other Issue</option>
      </select>
      <input id="claimAmt" class="notes-input" type="number" min="1" placeholder="Estimated Claim Amount (₹)" style="background:#FFF;" />
      <textarea id="claimDesc" class="notes-input" rows="3" placeholder="Describe temperature issue, damaged cartons..." style="background:#FFF;"></textarea>
      <div style="margin-top:10px;">
        <label style="font-size:11px;font-weight:800;color:#64748B;display:block;margin-bottom:4px;">EVIDENCE PHOTO (OPTIONAL IN WEB / JPG, PNG)</label>
        <input id="claimPhoto" type="file" accept="image/*" multiple style="font-size:12px;" />
      </div>
      <button id="submitClaimBtn" type="button" class="submit-full" style="background:#DC2626;">Submit Claim to Admin</button>
      <div id="claimMsg" class="msg"></div>
    </div>
  </div>

  <script>
    (function () {
      var TOKEN = ${safeToken};
      var selectedOutcome = 'full_acceptance';
      var outcomeLocked = false;
      var ratingStars = 0;
      var selectedGrade = 'grade_a';

      document.querySelectorAll('.outcome-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (outcomeLocked) return;
          document.querySelectorAll('.outcome-btn').forEach(function (b) { b.classList.remove('selected'); });
          btn.classList.add('selected');
          selectedOutcome = btn.getAttribute('data-val') || 'full_acceptance';
        });
      });

      document.querySelectorAll('.star-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          ratingStars = Number(btn.getAttribute('data-s'));
          document.querySelectorAll('.star-btn').forEach(function (s) {
            s.style.color = Number(s.getAttribute('data-s')) <= ratingStars ? '#EAB308' : '#CBD5E1';
          });
        });
      });

      document.querySelectorAll('.grade-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectedGrade = btn.getAttribute('data-g') || 'grade_a';
          document.querySelectorAll('.grade-btn').forEach(function (g) {
            var act = g === btn;
            g.style.borderColor = act ? '#059669' : '#E2E8F0';
            g.style.background = act ? '#D1FAE5' : '#FFF';
            g.style.color = act ? '#059669' : '#0F172A';
          });
        });
      });

      var submitBtn = document.getElementById('submitOutcomeBtn');
      if (submitBtn) {
        submitBtn.addEventListener('click', async function () {
          if (outcomeLocked) return;
          var msg = document.getElementById('outcomeMsg');
          submitBtn.disabled = true;
          msg.style.color = '#64748B';
          msg.textContent = 'Submitting e-POD outcome...';
          try {
            var res = await fetch('/api/v1/consignee/portal/outcome?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ token: TOKEN, outcome: selectedOutcome })
            });
            var json = await res.json();
            if (!res.ok) throw new Error(json.message || 'Driver must verify Delivery OTP first.');
            outcomeLocked = true;
            document.querySelectorAll('.outcome-btn').forEach(function (b) {
              b.disabled = true;
              b.style.opacity = b.classList.contains('selected') ? '1' : '0.45';
              b.style.cursor = 'not-allowed';
            });
            if (selectedOutcome === 'excursion_claim') {
              msg.style.color = '#D97706';
              msg.textContent = 'Issue noted. Fill the claim details below to submit to Admin:';
              var cc = document.getElementById('claimCard');
              if (cc) {
                cc.style.display = 'block';
                cc.scrollIntoView({ behavior: 'smooth' });
              }
            } else {
              msg.style.color = '#059669';
              msg.textContent = 'Full Acceptance Confirmed ✓ · Please rate your delivery below:';
              var rc = document.getElementById('ratingCard');
              if (rc) {
                rc.style.display = 'block';
                rc.scrollIntoView({ behavior: 'smooth' });
              }
            }
          } catch (err) {
            msg.style.color = '#DC2626';
            msg.textContent = err.message || 'Driver must verify Delivery OTP first.';
            submitBtn.disabled = false;
          }
        });
      }

      function showPortalClosed(title, subtitle) {
        var wrap = document.querySelector('.wrap');
        if (wrap) {
          wrap.innerHTML =
            '<div class="card" style="text-align:center;padding:32px 20px;margin-top:24px;">' +
            '<div style="width:56px;height:56px;border-radius:28px;background:#D1FAE5;color:#059669;font-size:28px;font-weight:900;line-height:56px;margin:0 auto 14px;">✓</div>' +
            '<h2 style="font-size:19px;font-weight:900;color:#0F172A;margin-bottom:8px;">' + title + '</h2>' +
            '<p style="font-size:13px;color:#64748B;line-height:1.5;margin-bottom:18px;">' + subtitle + '</p>' +
            '<button type="button" onclick="window.close()" class="submit-full" style="background:#6F03A6;">Close Window</button>' +
            '</div>';
        }
        setTimeout(function () {
          try { window.close(); } catch (e) {}
        }, 1200);
      }

      var submitRatingBtn = document.getElementById('submitRatingBtn');
      if (submitRatingBtn) {
        submitRatingBtn.addEventListener('click', async function () {
          var rMsg = document.getElementById('ratingMsg');
          if (ratingStars < 1) {
            rMsg.style.color = '#DC2626';
            rMsg.textContent = 'Please tap 1 to 5 stars above.';
            return;
          }
          var fb = (document.getElementById('ratingFeedback').value || '').trim();
          submitRatingBtn.disabled = true;
          rMsg.style.color = '#64748B';
          rMsg.textContent = 'Submitting rating...';
          try {
            var r = await fetch('/api/v1/consignee/portal/rating?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                token: TOKEN,
                ratingStars: ratingStars,
                hygieneGradeObserved: selectedGrade,
                feedback: fb
              })
            });
            var j = await r.json();
            if (!r.ok) throw new Error(j.message || 'Could not submit rating');
            showPortalClosed(
              'Rating Saved · Link Closed ✓',
              'Thank you for rating your delivery. This handover link is now closed and can no longer be used.'
            );
          } catch (e) {
            rMsg.style.color = '#DC2626';
            rMsg.textContent = e.message || 'Rating submission failed.';
            submitRatingBtn.disabled = false;
          }
        });
      }
      var submitClaimBtn = document.getElementById('submitClaimBtn');
      if (submitClaimBtn) {
        submitClaimBtn.addEventListener('click', async function () {
          var cMsg = document.getElementById('claimMsg');
          var cat = document.getElementById('claimCat').value;
          var amt = Number(document.getElementById('claimAmt').value);
          var desc = (document.getElementById('claimDesc').value || '').trim();
          var files = document.getElementById('claimPhoto').files;
          if (!amt || amt <= 0) {
            cMsg.style.color = '#DC2626';
            cMsg.textContent = 'Please enter a valid claim amount in ₹.';
            return;
          }
          if (!desc) {
            cMsg.style.color = '#DC2626';
            cMsg.textContent = 'Please enter issue description.';
            return;
          }
          submitClaimBtn.disabled = true;
          cMsg.style.color = '#64748B';
          cMsg.textContent = 'Submitting claim...';
          try {
            var fd = new FormData();
            fd.append('token', TOKEN);
            fd.append('claimCategory', cat);
            fd.append('claimValueMinor', String(Math.round(amt * 100)));
            fd.append('issueDescription', desc);
            for (var i = 0; i < files.length; i++) {
              fd.append('evidenceFiles', files[i]);
            }
            var r = await fetch('/api/v1/consignee/portal/claim?token=' + encodeURIComponent(TOKEN), {
              method: 'POST',
              body: fd
            });
            var j = await r.json();
            if (!r.ok) throw new Error(j.message || 'Could not submit claim');
            showPortalClosed(
              'Claim Submitted · Link Closed ✓',
              j.message || 'Your claim has been submitted for Operations review. This handover link is now closed.'
            );
          } catch (e) {
            cMsg.style.color = '#DC2626';
            cMsg.textContent = e.message || 'Claim submission failed.';
            submitClaimBtn.disabled = false;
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
