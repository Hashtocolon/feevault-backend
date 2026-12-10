const db = require('../db');
const { writeAudit, maskAcct, maskIfsc } = require('../middleware/auth');

// -----------------------------------------------------------------------------
// SECTION 2: DASHBOARD OVERVIEW (100% LIVE NEON DB QUERIES)
// -----------------------------------------------------------------------------
async function getDashboardOverview(req, res) {
  try {
    const isSuper = req.isSuper;

    const countsRes = await db.query(`
      SELECT
        (SELECT COUNT(*) FROM schools WHERE status != 'SUSPENDED') AS total_schools,
        (SELECT COUNT(*) FROM users) AS total_parents,
        (SELECT COUNT(*) FROM students) AS total_kids,
        (SELECT COUNT(*) FROM school_enrollment_requests WHERE enrolled_school_code IS NULL) AS pending_verifications,
        (SELECT COUNT(*) FROM discontinue_cases WHERE stage IN ('ADMIN_VERIFY', 'SUPER_APPROVAL')) AS pending_discontinue,
        (SELECT COUNT(*) FROM failed_subscriptions WHERE status != 'RECOVERED') AS failed_subs,
        (SELECT COUNT(*) FROM support_tickets WHERE status IN ('OPEN', 'IN_PROGRESS')) AS open_tickets,
        (SELECT COALESCE(SUM(amount_rupees), 0) FROM disbursal_batches WHERE stage != 'RELEASED') AS held_escrow,
        (SELECT COALESCE(SUM(amount_rupees), 0) FROM disbursal_batches WHERE stage = 'RELEASED') AS released_total,
        (SELECT COALESCE(SUM(amount_paise), 0) FROM payments WHERE status = 'SUCCESS') AS live_payments_paise,
        (SELECT subscription_price FROM system_settings WHERE id = 1) AS sub_price,
        (SELECT COUNT(*) FROM users WHERE COALESCE(subscription_status, 'ACTIVE') = 'ACTIVE') AS active_sub_parents;
    `);

    const c = countsRes.rows[0];
    const totalSchools = parseInt(c.total_schools, 10) || 0;
    const totalParents = parseInt(c.total_parents, 10) || 0;
    const totalKids = parseInt(c.total_kids, 10) || 0;
    const subPrice = parseInt(c.sub_price, 10) || 99;
    const activeSubParents = parseInt(c.active_sub_parents, 10) || 0;

    const heldEscrow = Number(c.held_escrow) + Math.round(Number(c.live_payments_paise) / 100);
    const disbursed = Number(c.released_total);
    const monthly99 = activeSubParents * subPrice;

    // Top schools ranked strictly from live DB students + batches + ledger payments
    const topRes = await db.query(`
      SELECT s.name, s.school_code AS code,
             GREATEST((SELECT COUNT(*) FROM students st WHERE st.school_id = s.id), COALESCE(s.students_count_override, 0)) AS students,
             COALESCE((SELECT SUM(d.amount_rupees) FROM disbursal_batches d WHERE d.school_code = s.school_code), 0)
             + COALESCE((
               SELECT ROUND(SUM(CASE WHEN le.entry_type = 'CREDIT' THEN le.amount_paise ELSE -le.amount_paise END) / 100.0)
               FROM students st
               JOIN ledger_accounts la ON la.owner_id = st.id AND la.account_type = 'STUDENT_VAULT'
               JOIN ledger_entries le ON le.account_id = la.id
               WHERE st.school_id = s.id
             ), 0) AS amount
      FROM schools s
      WHERE s.status != 'SUSPENDED'
      ORDER BY amount DESC, students DESC, s.school_code ASC
      LIMIT 5;
    `);

    // Monthly savings trajectory dynamically aggregated from payments & batches
    const monthlyPayRes = await db.query(`
      SELECT TO_CHAR(created_at, 'Mon') AS m,
             DATE_TRUNC('month', created_at) AS m_sort,
             COALESCE(SUM(amount_paise), 0) AS total_paise
      FROM payments
      WHERE status = 'SUCCESS'
      GROUP BY 1, 2
      ORDER BY m_sort ASC
      LIMIT 6;
    `);

    let monthlySavings;
    if (monthlyPayRes.rows.length >= 2) {
      const maxP = Math.max(...monthlyPayRes.rows.map(r => Number(r.total_paise)), 1);
      monthlySavings = monthlyPayRes.rows.map(r => {
        const amt = Math.round(Number(r.total_paise) / 100);
        return {
          m: r.m,
          v: Math.max(8, Math.round((Number(r.total_paise) / maxP) * 100)),
          amt: isSuper ? amt : null,
        };
      });
    } else {
      // Group disbursal_batches + user registrations across recent months from DB
      const batchTimeline = await db.query(`
        SELECT TO_CHAR(COALESCE(mail_sent_at, created_at::date), 'Mon') AS m,
               DATE_TRUNC('month', COALESCE(mail_sent_at, created_at::date)) AS m_sort,
               COALESCE(SUM(amount_rupees), 0) AS amt
        FROM disbursal_batches
        GROUP BY 1, 2
        ORDER BY m_sort ASC;
      `);
      const rows = batchTimeline.rows;
      if (rows.length > 0) {
        const maxA = Math.max(...rows.map(r => Number(r.amt)), 1);
        monthlySavings = rows.map(r => ({
          m: r.m,
          v: Math.max(10, Math.round((Number(r.amt) / maxA) * 100)),
          amt: isSuper ? Number(r.amt) : null,
        }));
      } else {
        monthlySavings = [{ m: 'Current', v: heldEscrow > 0 ? 100 : 0, amt: isSuper ? heldEscrow : null }];
      }
    }

    // Daily active users aggregated dynamically from real DB audit_logs / users / payments by weekday
    const dauRes = await db.query(`
      WITH days AS (
        SELECT gs AS d_idx,
               TO_CHAR(DATE '2026-12-07' + gs, 'Dy') AS d_label
        FROM generate_series(0, 6) AS gs
      ),
      activity AS (
        SELECT EXTRACT(ISODOW FROM created_at)::int - 1 AS dow, COUNT(*) AS cnt
        FROM (
          SELECT created_at FROM users
          UNION ALL
          SELECT created_at FROM payments
          UNION ALL
          SELECT created_at FROM audit_logs
        ) t
        GROUP BY 1
      )
      SELECT days.d_label AS d, COALESCE(activity.cnt, 0) AS v
      FROM days
      LEFT JOIN activity ON activity.dow = days.d_idx
      ORDER BY days.d_idx;
    `);

    return res.json({
      success: true,
      dashboard: {
        totalSchools,
        totalParents,
        totalKids,
        escrow: isSuper ? heldEscrow : null,
        disbursed: isSuper ? disbursed : null,
        monthly99: isSuper ? monthly99 : null,
        subPrice,
        queues: {
          pendingVerifications: parseInt(c.pending_verifications, 10) || 0,
          pendingDiscontinue: parseInt(c.pending_discontinue, 10) || 0,
          failedSubs: parseInt(c.failed_subs, 10) || 0,
          openTickets: parseInt(c.open_tickets, 10) || 0,
        },
        monthlySavings,
        dau: dauRes.rows.map(r => ({ d: r.d, v: Number(r.v) })),
        topSchools: topRes.rows.map(r => ({
          name: r.name,
          code: r.code,
          students: Number(r.students),
          amount: isSuper ? Number(r.amount) : null,
          pctSeed: Number(r.amount),
        })),
      },
    });
  } catch (err) {
    console.error('getDashboardOverview error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load dashboard overview.' });
  }
}

// -----------------------------------------------------------------------------
// SECTION 6: ESCROW & FEE PAYMENT CONTROL
// -----------------------------------------------------------------------------
function formatBatch(d, schoolRow, isSuper) {
  return {
    dbId: d.id,
    id: d.batch_code,
    school: d.school_name,
    code: d.school_code,
    students: Number(d.students_count),
    amount: isSuper ? Number(d.amount_rupees) : null,
    mailSent: d.mail_sent_at ? new Date(d.mail_sent_at).toISOString().slice(0, 10) : null,
    schoolConfirm: d.school_confirm,
    parentApproved: Number(d.parent_approved),
    parentTotal: Number(d.parent_total),
    stage: d.stage,
    utr: d.utr || null,
    releasedAt: d.released_at ? new Date(d.released_at).toISOString().slice(0, 10) : null,
    roster: (Array.isArray(d.roster) ? d.roster : []).map(r => ({
      ...r,
      fee: isSuper ? r.fee : null,
    })),
    bankInfo: schoolRow ? {
      bank: schoolRow.bank_name,
      holder: schoolRow.account_beneficiary_name,
      account: maskAcct(schoolRow.bank_account_number, isSuper),
      ifsc: maskIfsc(schoolRow.bank_ifsc, isSuper),
      contact: schoolRow.contact_email,
    } : null,
  };
}

async function listDisbursals(req, res) {
  try {
    const isSuper = req.isSuper;
    const batches = await db.query('SELECT * FROM disbursal_batches ORDER BY batch_code ASC;');
    const schools = await db.query('SELECT school_code, bank_name, account_beneficiary_name, bank_account_number, bank_ifsc, contact_email FROM schools;');
    const discontinueHeldRes = await db.query(`SELECT COALESCE(SUM(amount_rupees), 0) AS amt FROM discontinue_cases WHERE stage IN ('ADMIN_VERIFY', 'SUPER_APPROVAL');`);
    const livePayRes = await db.query(`SELECT COALESCE(SUM(amount_paise), 0) AS paise FROM payments WHERE status = 'SUCCESS';`);

    const byCode = Object.fromEntries(schools.rows.map(s => [s.school_code, s]));

    const readyAmt = batches.rows.filter(b => b.stage === 'READY').reduce((s, b) => s + Number(b.amount_rupees), 0);
    const awaitingAmt = batches.rows.filter(b => b.stage === 'AWAITING_SCHOOL').reduce((s, b) => s + Number(b.amount_rupees), 0);
    const notStartedAmt = batches.rows.filter(b => b.stage === 'NOT_STARTED').reduce((s, b) => s + Number(b.amount_rupees), 0);
    const liveParentAmt = Math.round(Number(livePayRes.rows[0].paise || 0) / 100);
    const discontinueHoldAmt = Number(discontinueHeldRes.rows[0].amt || 0);

    const held = readyAmt + awaitingAmt + notStartedAmt + liveParentAmt;
    const released = batches.rows.filter(b => b.stage === 'RELEASED').reduce((s, b) => s + Number(b.amount_rupees), 0);
    const poolTotal = held + released;

    const pct = (part) => (poolTotal > 0 ? Math.round((part / poolTotal) * 100) : 0);

    return res.json({
      success: true,
      vaultSummary: {
        escrowTotal: isSuper ? held : null,
        disbursedTotal: isSuper ? released : null,
        pendingRelease: isSuper ? readyAmt : null,
        releasedCycle: isSuper ? released : null,
        composition: [
          { label: 'Ready for Direct School Release', amount: isSuper ? readyAmt : null, pct: pct(readyAmt), color: '#10b981' },
          { label: 'Awaiting School Confirmation', amount: isSuper ? awaitingAmt : null, pct: pct(awaitingAmt), color: '#38bdf8' },
          { label: 'Locked Active Parent Vaults', amount: isSuper ? (notStartedAmt + liveParentAmt) : null, pct: pct(notStartedAmt + liveParentAmt), color: '#f59e0b' },
          { label: 'Discontinue TC Refund Hold', amount: isSuper ? discontinueHoldAmt : null, pct: pct(discontinueHoldAmt), color: '#a78bfa' },
        ],
      },
      items: batches.rows.map(b => formatBatch(b, byCode[b.school_code], isSuper)),
    });
  } catch (err) {
    console.error('listDisbursals error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load escrow disbursal batches.' });
  }
}

async function sendDisbursalMail(req, res) {
  try {
    const { id } = req.params;
    const upd = await db.query(
      `UPDATE disbursal_batches
       SET mail_sent_at = CURRENT_DATE, school_confirm = 'PENDING', stage = 'AWAITING_SCHOOL'
       WHERE id::text = $1 OR batch_code = $1
       RETURNING *;`,
      [id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'Batch not found.' });
    const b = upd.rows[0];

    const schRes = await db.query('SELECT contact_email FROM schools WHERE school_code = $1;', [b.school_code]);
    const recipient = schRes.rows[0]?.contact_email || `principal@${b.school_code.toLowerCase().replace(/-/g, '')}.edu.in`;
    const code = `EML-${Math.floor(1000 + Math.random() * 8999)}`;
    await db.query(
      `INSERT INTO notification_logs (log_code, log_type, slot, channel, recipient, message, sent_at_label, status)
       VALUES ($1, 'EMAIL', 'Academic', 'SMTP TLS', $2, $3, $4, 'DELIVERED');`,
      [code, recipient, `Academic Year Start: Student Roster (${b.students_count} students) for ${b.school_name}`, new Date().toISOString().slice(0, 16).replace('T', ' ')]
    );

    await writeAudit(req, 'ACADEMIC_ROSTER_MAIL_SENT', 'disbursal_batches', b.batch_code);
    return res.json({ success: true, item: formatBatch(b, null, req.isSuper) });
  } catch (err) {
    console.error('sendDisbursalMail error:', err);
    return res.status(500).json({ success: false, message: 'Failed to dispatch roster email.' });
  }
}

async function confirmSchoolDisbursal(req, res) {
  try {
    const { id } = req.params;
    const upd = await db.query(
      `UPDATE disbursal_batches
       SET school_confirm = 'CONFIRMED', parent_approved = parent_total, stage = 'READY'
       WHERE id::text = $1 OR batch_code = $1
       RETURNING *;`,
      [id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'Batch not found.' });
    await writeAudit(req, 'SCHOOL_ROSTER_CONFIRMED', 'disbursal_batches', upd.rows[0].batch_code);
    return res.json({ success: true, item: formatBatch(upd.rows[0], null, req.isSuper) });
  } catch (err) {
    console.error('confirmSchoolDisbursal error:', err);
    return res.status(500).json({ success: false, message: 'Failed to confirm school batch.' });
  }
}

async function releaseEscrowBatch(req, res) {
  try {
    const { id } = req.params;
    const settingsRes = await db.query('SELECT escrow_freeze FROM system_settings WHERE id = 1;');
    if (settingsRes.rows[0]?.escrow_freeze) {
      return res.status(423).json({
        success: false,
        message: 'Emergency Escrow Freeze is currently active in System Settings. Unfreeze before releasing funds.',
      });
    }

    const utr = `ICIC${Date.now().toString().slice(-9)}${Math.floor(100 + Math.random() * 899)}`;
    const upd = await db.query(
      `UPDATE disbursal_batches
       SET stage = 'RELEASED', utr = $1, released_at = CURRENT_DATE
       WHERE id::text = $2 OR batch_code = $2
       RETURNING *;`,
      [utr, id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'Batch not found.' });
    const b = upd.rows[0];

    await db.query(
      `INSERT INTO notification_logs (log_code, log_type, slot, channel, recipient, message, sent_at_label, status)
       VALUES ($1, 'SMS', 'Instant', 'DLT SMS', $2, $3, $4, 'DELIVERED');`,
      [`SMS-${Math.floor(1000 + Math.random() * 8999)}`, `${b.school_name} Parents`, `Paid Fee Receipt generated · Escrow settled to ${b.school_code} via UTR ${utr}`, new Date().toISOString().slice(0, 16).replace('T', ' ')]
    );

    await writeAudit(req, 'ESCROW_PAYMENT_RELEASED', 'disbursal_batches', `${b.batch_code} (${utr})`);
    return res.json({ success: true, utr, item: formatBatch(b, null, req.isSuper) });
  } catch (err) {
    console.error('releaseEscrowBatch error:', err);
    return res.status(500).json({ success: false, message: 'Failed to release escrow payment.' });
  }
}

// -----------------------------------------------------------------------------
// SECTION 7: WITHDRAWAL & DISCONTINUE CASES (NO WITHDRAWAL — TC ONLY)
// -----------------------------------------------------------------------------
function formatCase(c, isSuper) {
  return {
    dbId: c.id,
    id: c.case_code,
    parent: c.parent_name,
    kid: c.student_name,
    school: c.school_code,
    reason: c.reason,
    amount: isSuper ? Number(c.amount_rupees) : null,
    tc: c.tc_filename || null,
    tcUploaded: !!c.tc_uploaded,
    verified: c.verified_status,
    stage: c.stage,
    refundTo: c.refund_to,
    raised: c.raised_date ? new Date(c.raised_date).toISOString().slice(0, 10) : '2026-12-01',
    history: Array.isArray(c.history) ? c.history : [],
  };
}

async function listDiscontinueCases(req, res) {
  try {
    const rows = (await db.query('SELECT * FROM discontinue_cases ORDER BY created_at DESC;')).rows;
    return res.json({
      success: true,
      cases: rows.map(c => formatCase(c, req.isSuper)),
    });
  } catch (err) {
    console.error('listDiscontinueCases error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load discontinue cases.' });
  }
}

async function appendCaseAction(req, id, fieldsSql, params, what, auditAction) {
  const actorLabel = `${req.admin.full_name} (${req.isSuper ? 'Super Admin' : 'Admin Team'})`;
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const histEntry = JSON.stringify([{ by: actorLabel, at: stamp, what }]);
  const upd = await db.query(
    `UPDATE discontinue_cases
     SET ${fieldsSql}, history = COALESCE(history, '[]'::jsonb) || $${params.length + 1}::jsonb
     WHERE id::text = $${params.length + 2} OR case_code = $${params.length + 2}
     RETURNING *;`,
    [...params, histEntry, id]
  );
  if (upd.rows.length > 0) {
    await writeAudit(req, auditAction, 'discontinue_cases', upd.rows[0].case_code);
  }
  return upd.rows[0] || null;
}

async function uploadDiscontinueTc(req, res) {
  try {
    const { filename } = req.body;
    if (!filename) return res.status(400).json({ success: false, message: 'TC filename required.' });
    const row = await appendCaseAction(
      req, req.params.id,
      `tc_filename = $1, tc_uploaded = TRUE, stage = 'ADMIN_VERIFY', verified_status = 'PENDING'`,
      [filename],
      `Uploaded Transfer Certificate: ${filename}`,
      'DISCONTINUE_TC_UPLOADED'
    );
    if (!row) return res.status(404).json({ success: false, message: 'Case not found.' });
    return res.json({ success: true, item: formatCase(row, req.isSuper) });
  } catch (err) {
    console.error('uploadDiscontinueTc error:', err);
    return res.status(500).json({ success: false, message: 'Failed to attach TC.' });
  }
}

async function verifyDiscontinueTc(req, res) {
  try {
    const row = await appendCaseAction(
      req, req.params.id,
      `verified_status = 'VERIFIED', stage = 'SUPER_APPROVAL'`,
      [],
      'Verified TC / Discontinue Letter authenticity with school office',
      'DISCONTINUE_TC_VERIFIED'
    );
    if (!row) return res.status(404).json({ success: false, message: 'Case not found.' });
    return res.json({ success: true, item: formatCase(row, req.isSuper) });
  } catch (err) {
    console.error('verifyDiscontinueTc error:', err);
    return res.status(500).json({ success: false, message: 'Failed to verify TC.' });
  }
}

async function rejectDiscontinueCase(req, res) {
  try {
    const { reason } = req.body;
    if (!reason || !reason.trim()) return res.status(400).json({ success: false, message: 'Rejection reason required.' });
    const row = await appendCaseAction(
      req, req.params.id,
      `verified_status = 'REJECTED', stage = 'REJECTED'`,
      [],
      `Rejected — ${reason.trim()}`,
      'DISCONTINUE_CASE_REJECTED'
    );
    if (!row) return res.status(404).json({ success: false, message: 'Case not found.' });
    return res.json({ success: true, item: formatCase(row, req.isSuper) });
  } catch (err) {
    console.error('rejectDiscontinueCase error:', err);
    return res.status(500).json({ success: false, message: 'Failed to reject case.' });
  }
}

async function approveDiscontinueRefund(req, res) {
  try {
    const cur = await db.query('SELECT refund_to FROM discontinue_cases WHERE id::text = $1 OR case_code = $1;', [req.params.id]);
    if (cur.rows.length === 0) return res.status(404).json({ success: false, message: 'Case not found.' });
    const row = await appendCaseAction(
      req, req.params.id,
      `stage = 'REFUNDED'`,
      [],
      `Approved credit back to ${cur.rows[0].refund_to} (No Cash)`,
      'DISCONTINUE_REFUND_CREDITED'
    );
    return res.json({ success: true, item: formatCase(row, req.isSuper) });
  } catch (err) {
    console.error('approveDiscontinueRefund error:', err);
    return res.status(500).json({ success: false, message: 'Failed to approve discontinue refund.' });
  }
}

// -----------------------------------------------------------------------------
// SECTION 8: SUBSCRIPTION & FINANCE (100% LIVE NEON DB QUERIES)
// -----------------------------------------------------------------------------
async function getSubscriptionsOverview(req, res) {
  try {
    const settings = (await db.query('SELECT subscription_price, gst_pct FROM system_settings WHERE id = 1;')).rows[0] || { subscription_price: 99, gst_pct: 18 };
    const userCounts = (await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE COALESCE(subscription_status, 'ACTIVE') = 'ACTIVE') AS active_cnt,
        COUNT(*) FILTER (WHERE subscription_status = 'FAILED') AS failed_cnt,
        COUNT(*) FILTER (WHERE subscription_status = 'CANCELLED') AS cancelled_cnt,
        COALESCE(SUM(referral_coins), 0) AS total_user_coins
      FROM users;
    `)).rows[0];

    const invoices = (await db.query('SELECT * FROM gst_invoices ORDER BY billing_date DESC, invoice_no DESC;')).rows;
    const failed = (await db.query('SELECT * FROM failed_subscriptions ORDER BY created_at DESC;')).rows;
    const coinRows = (await db.query('SELECT * FROM coin_ledger ORDER BY event_date DESC, created_at DESC;')).rows;
    const growthRows = (await db.query(`
      SELECT TO_CHAR(created_at, 'Mon') AS m,
             DATE_TRUNC('month', created_at) AS m_sort,
             COUNT(*) AS v
      FROM users
      WHERE COALESCE(subscription_status, 'ACTIVE') = 'ACTIVE'
      GROUP BY 1, 2
      ORDER BY m_sort ASC
      LIMIT 6;
    `)).rows;

    const activeCount = parseInt(userCounts.active_cnt, 10) || 0;
    const failedCount = (parseInt(userCounts.failed_cnt, 10) || 0) + failed.filter(f => f.status !== 'RECOVERED').length;
    const cancelledCount = parseInt(userCounts.cancelled_cnt, 10) || 0;

    const ledgerIssued = coinRows.filter(c => c.coins_delta > 0).reduce((a, c) => a + Number(c.coins_delta), 0);
    const ledgerRedeemed = coinRows.filter(c => c.coins_delta < 0).reduce((a, c) => a + Math.abs(Number(c.coins_delta)), 0);
    const userCoins = parseInt(userCounts.total_user_coins, 10) || 0;
    const totalIssued = Math.max(ledgerIssued, userCoins);

    return res.json({
      success: true,
      price: Number(settings.subscription_price),
      gstPct: Number(settings.gst_pct),
      activeCount,
      failedCount,
      cancelledCount,
      monthly: growthRows.length > 0
        ? growthRows.map(r => ({ m: r.m, v: Number(r.v) }))
        : [{ m: 'Dec', v: activeCount }],
      invoices: invoices.map(i => ({
        dbId: i.id,
        id: i.invoice_no,
        parent: i.parent_name,
        date: new Date(i.billing_date).toISOString().slice(0, 10),
        base: Number(i.base_amount),
        gst: Number(i.gst_amount),
        total: Number(i.total_amount),
        status: i.status,
      })),
      failed: failed.map(f => ({
        id: f.id,
        parent: f.parent_name,
        mobile: f.mobile,
        reason: f.reason,
        attempts: f.attempts,
        nextRetry: f.next_retry,
        status: f.status,
      })),
      coins: {
        rule: '1 Coin = ₹1 · Lifetime Validity (No Expiry) · Auto-Redeemed at Academic Year Start',
        totalIssued,
        totalRedeemed: ledgerRedeemed,
        referrals: Math.round(totalIssued / 100),
        ledger: coinRows.map(c => ({
          id: c.id,
          parent: c.parent_name,
          event: c.event_desc,
          coins: Number(c.coins_delta),
          bal: Number(c.balance_after),
          date: new Date(c.event_date).toISOString().slice(0, 10),
        })),
      },
    });
  } catch (err) {
    console.error('getSubscriptionsOverview error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load subscription & finance data.' });
  }
}

async function generatePendingInvoices(req, res) {
  try {
    const upd = await db.query(`UPDATE gst_invoices SET status = 'GENERATED' WHERE status = 'PENDING' RETURNING id;`);
    await writeAudit(req, 'GST_INVOICES_GENERATED', 'gst_invoices', `${upd.rows.length} invoices`);
    return res.json({ success: true, count: upd.rows.length });
  } catch (err) {
    console.error('generatePendingInvoices error:', err);
    return res.status(500).json({ success: false, message: 'Failed to generate pending invoices.' });
  }
}

async function retryFailedSubscription(req, res) {
  try {
    const { id } = req.params;
    const cur = (await db.query('SELECT * FROM failed_subscriptions WHERE id = $1;', [id])).rows[0];
    if (!cur) return res.status(404).json({ success: false, message: 'Failed record not found.' });

    const recoverable = !cur.reason.toLowerCase().includes('revoked') && !cur.reason.toLowerCase().includes('expired');
    const nextAttempts = cur.attempts + 1;
    const nextStatus = recoverable ? 'RECOVERED' : (nextAttempts >= 3 ? 'EXHAUSTED' : 'RETRYING');
    const nextRetry = recoverable || nextStatus === 'EXHAUSTED' ? '—' : 'Tomorrow 10:00';

    const upd = await db.query(
      'UPDATE failed_subscriptions SET attempts = $1, status = $2, next_retry = $3 WHERE id = $4 RETURNING *;',
      [nextAttempts, nextStatus, nextRetry, id]
    );
    await writeAudit(req, 'SUBSCRIPTION_RETRY_TRIGGERED', 'failed_subscriptions', cur.parent_name);
    return res.json({ success: true, recovered: recoverable, item: upd.rows[0] });
  } catch (err) {
    console.error('retryFailedSubscription error:', err);
    return res.status(500).json({ success: false, message: 'Failed to trigger subscription retry.' });
  }
}

async function adjustCoins(req, res) {
  try {
    const { parent, coins, reason } = req.body;
    const delta = parseInt(coins, 10);
    if (!parent || !delta) return res.status(400).json({ success: false, message: 'Parent name and non-zero coins required.' });

    const ins = await db.query(
      `INSERT INTO coin_ledger (parent_name, event_desc, coins_delta, balance_after, event_date)
       VALUES ($1, $2, $3, GREATEST(0, $3), CURRENT_DATE)
       RETURNING *;`,
      [parent.trim(), `Super Admin adjustment — ${reason || 'Bonus'}`, delta]
    );
    await writeAudit(req, 'REFERRAL_COINS_ADJUSTED', 'coin_ledger', `${parent.trim()} (${delta})`);
    return res.json({
      success: true,
      entry: {
        id: ins.rows[0].id,
        parent: ins.rows[0].parent_name,
        event: ins.rows[0].event_desc,
        coins: Number(ins.rows[0].coins_delta),
        bal: Number(ins.rows[0].balance_after),
        date: new Date(ins.rows[0].event_date).toISOString().slice(0, 10),
      },
    });
  } catch (err) {
    console.error('adjustCoins error:', err);
    return res.status(500).json({ success: false, message: 'Failed to adjust coins.' });
  }
}

module.exports = {
  getDashboardOverview,
  listDisbursals,
  sendDisbursalMail,
  confirmSchoolDisbursal,
  releaseEscrowBatch,
  listDiscontinueCases,
  uploadDiscontinueTc,
  verifyDiscontinueTc,
  rejectDiscontinueCase,
  approveDiscontinueRefund,
  getSubscriptionsOverview,
  generatePendingInvoices,
  retryFailedSubscription,
  adjustCoins,
};
