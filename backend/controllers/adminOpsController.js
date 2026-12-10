const bcrypt = require('bcrypt');
const db = require('../db');
const { writeAudit } = require('../middleware/auth');

// -----------------------------------------------------------------------------
// SECTION 9A: SUPPORT TICKETS & 7-9 PM NUDGE / SMS / EMAIL LOGS (FULL ADMIN TEAM)
// -----------------------------------------------------------------------------
function formatTicket(t, idx = 0) {
  return {
    dbId: t.id,
    id: t.ticket_code || `TKT-${7700 + idx}`,
    parent: t.parent_name || t.user_full_name || 'Registered Parent',
    subject: t.subject,
    category: t.category,
    priority: t.priority || 'MEDIUM',
    status: t.status || 'OPEN',
    assignee: t.assignee_name || 'Unassigned',
    created: t.created_at ? new Date(t.created_at).toISOString().slice(0, 16).replace('T', ' ') : '2026-12-09 10:00',
    msgs: Array.isArray(t.messages) && t.messages.length > 0
      ? t.messages
      : [{ who: 'Parent', t: t.description || t.subject }],
  };
}

async function listSupportTickets(req, res) {
  try {
    const rows = (await db.query(`
      SELECT t.*, u.full_name AS user_full_name
      FROM support_tickets t
      LEFT JOIN users u ON t.user_id = u.id
      ORDER BY t.created_at DESC;
    `)).rows;
    return res.json({
      success: true,
      tickets: rows.map((t, i) => formatTicket(t, i)),
    });
  } catch (err) {
    console.error('listSupportTickets error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load support tickets.' });
  }
}

async function updateSupportTicket(req, res) {
  try {
    const { id } = req.params;
    const { assignee, status } = req.body;
    const cur = (await db.query('SELECT * FROM support_tickets WHERE id::text = $1 OR ticket_code = $1;', [id])).rows[0];
    if (!cur) return res.status(404).json({ success: false, message: 'Ticket not found.' });

    const upd = await db.query(
      `UPDATE support_tickets
       SET assignee_name = $1, status = $2, updated_at = NOW()
       WHERE id = $3 RETURNING *;`,
      [assignee ?? cur.assignee_name, status ?? cur.status, cur.id]
    );
    await writeAudit(req, 'TICKET_UPDATED', 'support_tickets', cur.ticket_code || cur.id);
    return res.json({ success: true, ticket: formatTicket(upd.rows[0]) });
  } catch (err) {
    console.error('updateSupportTicket error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update ticket.' });
  }
}

async function replySupportTicket(req, res) {
  try {
    const { id } = req.params;
    const { text } = req.body;
    if (!text || !text.trim()) return res.status(400).json({ success: false, message: 'Reply text is required.' });

    const cur = (await db.query('SELECT * FROM support_tickets WHERE id::text = $1 OR ticket_code = $1;', [id])).rows[0];
    if (!cur) return res.status(404).json({ success: false, message: 'Ticket not found.' });

    const newMsg = { who: req.admin.full_name, t: text.trim() };
    const nextStatus = cur.status === 'OPEN' ? 'IN_PROGRESS' : cur.status;
    const upd = await db.query(
      `UPDATE support_tickets
       SET messages = COALESCE(messages, '[]'::jsonb) || $1::jsonb,
           status = $2,
           updated_at = NOW()
       WHERE id = $3 RETURNING *;`,
      [JSON.stringify([newMsg]), nextStatus, cur.id]
    );
    await writeAudit(req, 'TICKET_REPLY_SENT', 'support_tickets', cur.ticket_code || cur.id);
    return res.json({ success: true, ticket: formatTicket(upd.rows[0]) });
  } catch (err) {
    console.error('replySupportTicket error:', err);
    return res.status(500).json({ success: false, message: 'Failed to send ticket reply.' });
  }
}

async function listNotificationLogs(req, res) {
  try {
    const rows = (await db.query('SELECT * FROM notification_logs ORDER BY created_at DESC;')).rows;
    return res.json({
      success: true,
      logs: rows.map(n => ({
        id: n.log_code,
        type: n.log_type,
        slot: n.slot,
        channel: n.channel,
        to: n.recipient,
        msg: n.message,
        at: n.sent_at_label,
        status: n.status,
      })),
    });
  } catch (err) {
    console.error('listNotificationLogs error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load notification logs.' });
  }
}

// -----------------------------------------------------------------------------
// SECTION 9B: FINANCIAL REPORTS EXPORT (SUPER ADMIN ONLY)
// -----------------------------------------------------------------------------
async function exportReportData(req, res) {
  try {
    const { key } = req.params;
    let head = [];
    let rows = [];

    if (key === 'school') {
      const r = await db.query(`
        SELECT s.school_code, s.name, s.city, s.status, s.bank_name, s.bank_ifsc,
               GREATEST((SELECT COUNT(*) FROM students st WHERE st.school_id = s.id), COALESCE(s.students_count_override, 0)) AS students,
               s.created_at
        FROM schools s ORDER BY s.school_code ASC;
      `);
      head = ['Unique Code', 'School Name', 'City', 'Status', 'Bank', 'IFSC', 'Students', 'Onboarded'];
      rows = r.rows.map(x => [x.school_code, x.name, x.city, x.status, x.bank_name, x.bank_ifsc, x.students, new Date(x.created_at).toISOString().slice(0, 10)]);
    } else if (key === 'parent') {
      const r = await db.query(`
        SELECT u.full_name, u.phone, u.email, u.status, u.subscription_status, u.referral_coins, u.created_at,
               (SELECT COUNT(*) FROM students s WHERE s.parent_id = u.id) AS kids_cnt
        FROM users u ORDER BY u.created_at DESC;
      `);
      head = ['Parent Name', 'Mobile', 'Email', 'Account Status', 'Rs99 Plan', 'Kids Count', 'Referral Coins', 'Joined'];
      rows = r.rows.map(x => [x.full_name || 'Parent', x.phone, x.email || '—', x.status, x.subscription_status || 'ACTIVE', x.kids_cnt, x.referral_coins || 0, new Date(x.created_at).toISOString().slice(0, 10)]);
    } else if (key === 'escrow') {
      const r = await db.query('SELECT batch_code, school_code, school_name, students_count, amount_rupees, stage, COALESCE(utr, \'PENDING\') AS utr FROM disbursal_batches ORDER BY batch_code ASC;');
      head = ['Batch Code', 'School Code', 'School Name', 'Students', 'Amount (INR)', 'Stage', 'Bank UTR'];
      rows = r.rows.map(x => [x.batch_code, x.school_code, x.school_name, x.students_count, x.amount_rupees, x.stage, x.utr]);
    } else {
      const inv = await db.query('SELECT invoice_no, parent_name, billing_date, base_amount, gst_amount, total_amount, status FROM gst_invoices ORDER BY billing_date DESC;');
      head = ['Invoice No', 'Parent', 'Date', 'Taxable Base (INR)', '18% GST (INR)', 'Total (INR)', 'Status'];
      rows = inv.rows.map(x => [x.invoice_no, x.parent_name, new Date(x.billing_date).toISOString().slice(0, 10), x.base_amount, x.gst_amount, x.total_amount, x.status]);
    }

    await writeAudit(req, 'FINANCIAL_REPORT_DOWNLOADED', 'reports', key.toUpperCase());
    return res.json({ success: true, head, rows });
  } catch (err) {
    console.error('exportReportData error:', err);
    return res.status(500).json({ success: false, message: 'Failed to generate report data.' });
  }
}

// -----------------------------------------------------------------------------
// AUDIT LOGS, TEAM RBAC (2-3 SUPER ADMINS / 10 ADMIN TEAM) & SYSTEM SETTINGS
// -----------------------------------------------------------------------------
async function listAuditLogs(req, res) {
  try {
    const rows = (await db.query('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200;')).rows;
    return res.json({
      success: true,
      logs: rows.map((l, idx) => ({
        id: l.log_code || `AUD-${5000 - idx}`,
        actor: l.actor_name || 'System',
        role: l.actor_role || (l.actor_type === 'ADMIN' ? 'SUPER_ADMIN' : l.actor_type),
        action: l.action,
        entity: l.entity_id || l.entity_type,
        ip: l.ip_address || '127.0.0.1',
        ts: l.created_at ? new Date(l.created_at).toISOString().slice(0, 16).replace('T', ' ') : '—',
        result: l.result || 'SUCCESS',
      })),
    });
  } catch (err) {
    console.error('listAuditLogs error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load audit logs.' });
  }
}

async function listTeam(req, res) {
  try {
    const rows = (await db.query('SELECT id, full_name, email, role, status, last_login_at, actions_count FROM admins ORDER BY role DESC, created_at ASC;')).rows;
    return res.json({
      success: true,
      staff: rows.map(a => ({
        id: a.id,
        name: a.full_name,
        email: a.email,
        role: a.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN_TEAM',
        status: a.status,
        lastLogin: a.last_login_at ? new Date(a.last_login_at).toISOString().slice(0, 16).replace('T', ' ') : 'Never',
        actions: Number(a.actions_count || 0),
      })),
    });
  } catch (err) {
    console.error('listTeam error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load staff directory.' });
  }
}

async function inviteTeamMember(req, res) {
  try {
    const { name, email, password, role } = req.body;
    if (!name || !email) return res.status(400).json({ success: false, message: 'Staff name and email are required.' });

    const targetRole = role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN_TEAM';
    const counts = (await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'SUPER_ADMIN') AS super_cnt,
        COUNT(*) FILTER (WHERE role != 'SUPER_ADMIN') AS team_cnt
      FROM admins;
    `)).rows[0];

    if (targetRole === 'SUPER_ADMIN' && parseInt(counts.super_cnt, 10) >= 3) {
      return res.status(400).json({ success: false, message: 'Seat limit reached: Maximum 3 Super Admin members allowed.' });
    }
    if (targetRole === 'ADMIN_TEAM' && parseInt(counts.team_cnt, 10) >= 10) {
      return res.status(400).json({ success: false, message: 'Seat limit reached: Maximum 10 Admin Team / Support members allowed.' });
    }

    const hash = await bcrypt.hash(password || (targetRole === 'SUPER_ADMIN' ? 'Admin@123' : 'Team@123'), 10);
    const ins = await db.query(
      `INSERT INTO admins (full_name, email, password_hash, role, status, actions_count)
       VALUES ($1, $2, $3, $4, 'ACTIVE', 0)
       RETURNING id, full_name, email, role, status, actions_count;`,
      [name.trim(), email.trim().toLowerCase(), hash, targetRole]
    );
    await writeAudit(req, 'ADMIN_STAFF_ADDED', 'admins', ins.rows[0].email);
    const a = ins.rows[0];
    return res.status(201).json({
      success: true,
      member: {
        id: a.id,
        name: a.full_name,
        email: a.email,
        role: a.role,
        status: a.status,
        lastLogin: 'Provisioned',
        actions: 0,
      },
    });
  } catch (err) {
    console.error('inviteTeamMember error:', err);
    return res.status(500).json({ success: false, message: err.detail || 'Failed to add team member.' });
  }
}

async function toggleTeamMember(req, res) {
  try {
    const { id } = req.params;
    const cur = (await db.query('SELECT id, full_name, email, role, status FROM admins WHERE id = $1;', [id])).rows[0];
    if (!cur) return res.status(404).json({ success: false, message: 'Staff member not found.' });
    if (cur.role === 'SUPER_ADMIN') {
      return res.status(400).json({ success: false, message: 'Super Admin accounts are protected.' });
    }
    const next = cur.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await db.query('UPDATE admins SET status = $1, updated_at = NOW() WHERE id = $2;', [next, id]);
    await writeAudit(req, next === 'ACTIVE' ? 'STAFF_ACTIVATED' : 'STAFF_DEACTIVATED', 'admins', cur.email);
    return res.json({ success: true, status: next });
  } catch (err) {
    console.error('toggleTeamMember error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update staff status.' });
  }
}

async function getSystemSettings(req, res) {
  try {
    const row = (await db.query('SELECT * FROM system_settings WHERE id = 1;')).rows[0];
    return res.json({
      success: true,
      settings: {
        price: row.subscription_price,
        gst: row.gst_pct,
        autoRedeemAcademic: row.auto_redeem_academic,
        autoCreditReferral: row.auto_credit_referral,
        otp: row.otp_login_required,
        timeout: row.session_timeout_min,
        n7: row.nudge_7pm,
        n8: row.nudge_8pm,
        n9: row.nudge_9pm,
        freeze: row.escrow_freeze,
        ips: Array.isArray(row.ip_whitelist) ? row.ip_whitelist : [],
      },
    });
  } catch (err) {
    console.error('getSystemSettings error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load system settings.' });
  }
}

async function updateSystemSettings(req, res) {
  try {
    const { price, gst, autoRedeemAcademic, autoCreditReferral, otp, timeout, n7, n8, n9, freeze, ips } = req.body;
    const upd = await db.query(
      `UPDATE system_settings
       SET subscription_price = COALESCE($1, subscription_price),
           gst_pct = COALESCE($2, gst_pct),
           auto_redeem_academic = COALESCE($3, auto_redeem_academic),
           auto_credit_referral = COALESCE($4, auto_credit_referral),
           otp_login_required = COALESCE($5, otp_login_required),
           session_timeout_min = COALESCE($6, session_timeout_min),
           nudge_7pm = COALESCE($7, nudge_7pm),
           nudge_8pm = COALESCE($8, nudge_8pm),
           nudge_9pm = COALESCE($9, nudge_9pm),
           escrow_freeze = COALESCE($10, escrow_freeze),
           ip_whitelist = COALESCE($11::jsonb, ip_whitelist),
           updated_at = NOW()
       WHERE id = 1
       RETURNING *;`,
      [
        price !== undefined ? Number(price) : null,
        gst !== undefined ? Number(gst) : null,
        autoRedeemAcademic ?? null,
        autoCreditReferral ?? null,
        otp ?? null,
        timeout !== undefined ? Number(timeout) : null,
        n7 ?? null,
        n8 ?? null,
        n9 ?? null,
        freeze ?? null,
        Array.isArray(ips) ? JSON.stringify(ips) : null,
      ]
    );
    await writeAudit(req, 'SYSTEM_SETTINGS_SAVED', 'system_settings', 'GLOBAL_CONFIG');
    const row = upd.rows[0];
    return res.json({
      success: true,
      settings: {
        price: row.subscription_price,
        gst: row.gst_pct,
        autoRedeemAcademic: row.auto_redeem_academic,
        autoCreditReferral: row.auto_credit_referral,
        otp: row.otp_login_required,
        timeout: row.session_timeout_min,
        n7: row.nudge_7pm,
        n8: row.nudge_8pm,
        n9: row.nudge_9pm,
        freeze: row.escrow_freeze,
        ips: row.ip_whitelist,
      },
    });
  } catch (err) {
    console.error('updateSystemSettings error:', err);
    return res.status(500).json({ success: false, message: 'Failed to save system settings.' });
  }
}

module.exports = {
  listSupportTickets,
  updateSupportTicket,
  replySupportTicket,
  listNotificationLogs,
  exportReportData,
  listAuditLogs,
  listTeam,
  inviteTeamMember,
  toggleTeamMember,
  getSystemSettings,
  updateSystemSettings,
};
