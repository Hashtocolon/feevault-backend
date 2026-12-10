const db = require('../db');
const { writeAudit } = require('../middleware/auth');

// -----------------------------------------------------------------------------
// SECTION 4: ALL PARENTS MANAGEMENT (LIVE USERS + STUDENTS + LEDGER + FOLDERS)
// -----------------------------------------------------------------------------
async function listParents(req, res) {
  try {
    const isSuper = req.isSuper;

    const usersRes = await db.query(`
      SELECT u.id, u.full_name, u.username, u.phone, u.email, u.status,
             u.pan_number, u.is_bank_verified, u.dpdp_consent_recorded,
             u.subscription_status, u.referral_coins, u.support_call_logs,
             u.folder_data, u.created_at
      FROM users u
      ORDER BY u.created_at DESC;
    `);

    const studentsRes = await db.query(`
      SELECT s.id, s.parent_id, s.name, s.class_name, s.school_name,
             sch.school_code, sch.name AS master_school_name,
             c.standard, COALESCE(c.annual_fee_paise, 12000000) AS annual_fee_paise,
             COALESCE((
               SELECT SUM(CASE WHEN le.entry_type = 'CREDIT' THEN le.amount_paise ELSE -le.amount_paise END)
               FROM ledger_accounts la
               JOIN ledger_entries le ON la.id = le.account_id
               WHERE la.account_type = 'STUDENT_VAULT' AND la.owner_id = s.id
             ), 0) AS saved_paise
      FROM students s
      LEFT JOIN schools sch ON s.school_id = sch.id
      LEFT JOIN classes c ON s.class_id = c.id
      ORDER BY s.created_at ASC;
    `);

    const paymentsRes = await db.query(`
      SELECT id, parent_id, amount_paise, status, upi_transaction_ref, created_at
      FROM payments
      WHERE status = 'SUCCESS'
      ORDER BY created_at DESC;
    `);

    const docsRes = await db.query(`
      SELECT d.student_id, s.parent_id, d.document_type, d.title, d.file_path
      FROM documents d
      JOIN students s ON d.student_id = s.id
      WHERE d.is_active = TRUE;
    `);

    const studentsByParent = {};
    for (const st of studentsRes.rows) {
      if (!studentsByParent[st.parent_id]) studentsByParent[st.parent_id] = [];
      studentsByParent[st.parent_id].push(st);
    }

    const paymentsByParent = {};
    for (const p of paymentsRes.rows) {
      if (!paymentsByParent[p.parent_id]) paymentsByParent[p.parent_id] = [];
      paymentsByParent[p.parent_id].push(p);
    }

    const docsByParent = {};
    for (const d of docsRes.rows) {
      if (!docsByParent[d.parent_id]) docsByParent[d.parent_id] = [];
      docsByParent[d.parent_id].push(d);
    }

    const parents = usersRes.rows.map((u, idx) => {
      const pKids = studentsByParent[u.id] || [];
      const pPays = paymentsByParent[u.id] || [];
      const pDocs = docsByParent[u.id] || [];

      const kidsFormatted = pKids.map(k => {
        const feeRupees = Math.round(Number(k.annual_fee_paise || 12000000) / 100);
        const savedRupees = Math.round(Number(k.saved_paise || 0) / 100);
        return {
          id: k.id,
          name: k.name,
          cls: k.standard || k.class_name || 'Class 4',
          school: k.school_code || 'PENDING',
          schoolName: k.master_school_name || k.school_name || 'Verification Pending',
          fee: isSuper ? feeRupees : null,
          saved: isSuper ? savedRupees : null,
        };
      });

      const totalFromKids = pKids.reduce((acc, k) => acc + Math.round(Number(k.saved_paise || 0) / 100), 0);
      const totalFromPayments = pPays.reduce((acc, p) => acc + Math.round(Number(p.amount_paise || 0) / 100), 0);
      const totalSaved = Math.max(totalFromKids, totalFromPayments);

      const ledger = pPays.map(p => ({
        id: `LED-${p.id.slice(0, 6).toUpperCase()}`,
        type: 'VAULT_DEPOSIT',
        amt: isSuper ? Math.round(Number(p.amount_paise) / 100) : null,
        date: new Date(p.created_at).toISOString().slice(0, 10),
        ref: p.upi_transaction_ref || 'UPI/VERIFIED',
      }));

      const idCardDoc = pDocs.find(d => d.document_type === 'STUDENT_ID_CARD');
      const consents = [];
      if (u.dpdp_consent_recorded) consents.push('DPDP_2023_Privacy_Consent_Recorded.pdf', 'Parental_Escrow_Lock_Mandate.pdf');
      if (u.is_bank_verified) consents.push('Refund_Bank_PennyDrop_Verified.pdf');

      const shortCode = `PAR-${String(idx + 1).padStart(3, '0')}`;
      const kycStatus = u.is_bank_verified || u.pan_number ? 'VERIFIED' : 'PENDING';

      return {
        dbId: u.id,
        id: shortCode,
        name: u.full_name || u.username || `Parent ${idx + 1}`,
        mobile: u.phone,
        email: u.email || '—',
        kyc: kycStatus,
        blocked: String(u.status || 'ACTIVE').toUpperCase() === 'BLOCKED',
        totalSaved: isSuper ? totalSaved : null,
        joined: u.created_at ? new Date(u.created_at).toISOString().slice(0, 10) : '2026-11-01',
        sub: u.subscription_status || 'ACTIVE',
        coins: Number(u.referral_coins || 0),
        kids: kidsFormatted,
        ledger,
        folder: {
          prev: u.folder_data?.prev || [],
          curr: totalSaved > 0 ? [`FY26-27_Locked_Vault_${shortCode}.pdf`] : [],
          schoolId: idCardDoc ? (idCardDoc.title || 'Student_ID_Card.jpg') : (pKids.length > 0 ? `${pKids[0].name.replace(/\s+/g, '_')}_School_ID.jpg` : '—'),
          consents,
          gst: (u.subscription_status || 'ACTIVE') === 'ACTIVE' ? [`GST_INV_2612_${String(idx + 101)}.pdf`] : [],
        },
        calls: Array.isArray(u.support_call_logs) ? u.support_call_logs : [],
      };
    });

    return res.json({ success: true, parents });
  } catch (err) {
    console.error('listParents error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load parents directory.' });
  }
}

async function addParentCallLog(req, res) {
  try {
    const { id } = req.params; // UUID dbId
    const { note } = req.body;
    if (!note || !note.trim()) return res.status(400).json({ success: false, message: 'Call summary is required.' });

    const entry = {
      by: req.admin.full_name,
      at: new Date().toISOString().slice(0, 16).replace('T', ' '),
      note: note.trim(),
    };

    const upd = await db.query(
      `UPDATE users
       SET support_call_logs = $1::jsonb || COALESCE(support_call_logs, '[]'::jsonb), updated_at = NOW()
       WHERE id = $2
       RETURNING id, full_name, support_call_logs;`,
      [JSON.stringify([entry]), id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'Parent not found.' });

    await writeAudit(req, 'PARENT_SUPPORT_CALL_LOGGED', 'users', upd.rows[0].full_name || id);
    return res.json({ success: true, calls: upd.rows[0].support_call_logs });
  } catch (err) {
    console.error('addParentCallLog error:', err);
    return res.status(500).json({ success: false, message: 'Failed to log parent support call.' });
  }
}

async function toggleBlockParent(req, res) {
  try {
    const { id } = req.params;
    const cur = await db.query('SELECT id, full_name, status FROM users WHERE id = $1;', [id]);
    if (cur.rows.length === 0) return res.status(404).json({ success: false, message: 'Parent not found.' });

    const wasBlocked = String(cur.rows[0].status || 'ACTIVE').toUpperCase() === 'BLOCKED';
    const next = wasBlocked ? 'ACTIVE' : 'BLOCKED';
    await db.query('UPDATE users SET status = $1, updated_at = NOW() WHERE id = $2;', [next, id]);

    await writeAudit(req, wasBlocked ? 'PARENT_UNBLOCKED' : 'PARENT_BLOCKED', 'users', cur.rows[0].full_name || id);
    return res.json({ success: true, blocked: !wasBlocked });
  } catch (err) {
    console.error('toggleBlockParent error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update parent block status.' });
  }
}

module.exports = {
  listParents,
  addParentCallLog,
  toggleBlockParent,
};
