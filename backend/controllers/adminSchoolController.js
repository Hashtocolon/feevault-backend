const db = require('../db');
const { writeAudit, maskAcct, maskIfsc } = require('../middleware/auth');

function normalizeSchoolStatus(st, isBankVerified) {
  const u = String(st || 'ACTIVE').toUpperCase();
  if (u === 'VERIFIED') return 'VERIFIED';
  if (u === 'PENDING' || u === 'PENDING_VERIFICATION') return 'PENDING';
  if (u === 'INACTIVE' || u === 'SUSPENDED') return 'INACTIVE';
  return isBankVerified ? 'VERIFIED' : 'ACTIVE';
}

function formatSchool(row, isSuper) {
  return {
    id: row.id,
    code: row.school_code,
    name: row.name,
    status: normalizeSchoolStatus(row.status, row.is_bank_verified),
    city: row.city || '—',
    state: row.state || 'Karnataka',
    address: row.address || `${row.city || ''}`,
    phone: row.contact_phone || '—',
    contact: row.contact_email || '—',
    principal: row.contact_person || 'Principal',
    students: Number(row.live_students || 0) > 0 ? Number(row.live_students) : Number(row.students_count_override || 0),
    bank: row.bank_name || 'Bank',
    account: maskAcct(row.bank_account_number, isSuper),
    ifsc: maskIfsc(row.bank_ifsc, isSuper),
    holder: row.account_beneficiary_name || row.name,
    docs: Array.isArray(row.verification_docs) ? row.verification_docs : [],
    callLog: Array.isArray(row.call_logs) ? row.call_logs : [],
    autoFetch: row.auto_fetch_enabled !== false,
    onboarded: row.created_at ? new Date(row.created_at).toISOString().slice(0, 10) : '2026-06-15',
  };
}

// -----------------------------------------------------------------------------
// SECTION 3: ALL SCHOOLS MANAGEMENT
// -----------------------------------------------------------------------------
async function listSchools(req, res) {
  try {
    const result = await db.query(`
      SELECT s.*,
             (SELECT COUNT(*) FROM students st WHERE st.school_id = s.id) AS live_students
      FROM schools s
      ORDER BY s.created_at DESC, s.school_code ASC;
    `);
    return res.json({
      success: true,
      schools: result.rows.map(r => formatSchool(r, req.isSuper)),
    });
  } catch (err) {
    console.error('listSchools error:', err);
    return res.status(500).json({ success: false, message: 'Failed to list schools.' });
  }
}

async function createSchool(req, res) {
  try {
    const {
      name, code, city, state, address, principal, phone, contact,
      students, bank, holder, account, ifsc,
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'School name is required.' });
    }

    const cityTag = (city || 'IND').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
    const countRes = await db.query('SELECT COUNT(*) FROM schools;');
    const seq = String(parseInt(countRes.rows[0].count, 10) + 1).padStart(3, '0');
    const schoolCode = (code && code.trim()) ? code.trim().toUpperCase() : `SCH-${cityTag}-${seq}`;

    const ins = await db.query(
      `INSERT INTO schools
        (school_code, name, city, state, address, contact_person, contact_phone, contact_email,
         bank_name, account_beneficiary_name, bank_account_number, bank_ifsc, status, is_bank_verified, students_count_override)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'VERIFIED',TRUE,$13)
       RETURNING *;`,
      [
        schoolCode, name.trim(), city || 'Bengaluru', state || 'Karnataka',
        address || city || '', principal || 'Principal', phone || '', contact || '',
        bank || 'ICICI Bank', holder || `${name.trim()} Trust`,
        account || '00040500123456', (ifsc || 'ICIC0000101').toUpperCase(),
        Number(students) || 0,
      ]
    );

    await writeAudit(req, 'SCHOOL_ENROLLED', 'schools', schoolCode);
    return res.status(201).json({
      success: true,
      school: formatSchool(ins.rows[0], req.isSuper),
    });
  } catch (err) {
    console.error('createSchool error:', err);
    return res.status(500).json({ success: false, message: err.detail || 'Failed to enroll school.' });
  }
}

async function updateSchool(req, res) {
  try {
    const { id } = req.params;
    const { name, city, state, address, principal, phone, contact, students, bank, holder, account, ifsc } = req.body;

    const existing = await db.query('SELECT * FROM schools WHERE id = $1;', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'School not found.' });
    }
    const cur = existing.rows[0];

    const nextAcct = (req.isSuper && account && !String(account).includes('XXXX')) ? account : cur.bank_account_number;
    const nextIfsc = (req.isSuper && ifsc && !String(ifsc).includes('•')) ? ifsc.toUpperCase() : cur.bank_ifsc;

    const upd = await db.query(
      `UPDATE schools
       SET name = $1, city = $2, state = $3, address = $4, contact_person = $5,
           contact_phone = $6, contact_email = $7, students_count_override = $8,
           bank_name = $9, account_beneficiary_name = $10,
           bank_account_number = $11, bank_ifsc = $12, updated_at = NOW()
       WHERE id = $13
       RETURNING *;`,
      [
        name || cur.name, city ?? cur.city, state ?? cur.state, address ?? cur.address,
        principal ?? cur.contact_person, phone ?? cur.contact_phone, contact ?? cur.contact_email,
        Number(students ?? cur.students_count_override) || 0,
        bank ?? cur.bank_name, holder ?? cur.account_beneficiary_name,
        nextAcct, nextIfsc, id,
      ]
    );

    await writeAudit(req, 'SCHOOL_UPDATED', 'schools', cur.school_code);
    return res.json({ success: true, school: formatSchool(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('updateSchool error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update school.' });
  }
}

async function approveSchool(req, res) {
  try {
    const { id } = req.params;
    const upd = await db.query(
      `UPDATE schools SET status = 'VERIFIED', is_bank_verified = TRUE, updated_at = NOW()
       WHERE id = $1 RETURNING *;`,
      [id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'School not found.' });
    await writeAudit(req, 'SCHOOL_APPROVED', 'schools', upd.rows[0].school_code);
    return res.json({ success: true, school: formatSchool(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('approveSchool error:', err);
    return res.status(500).json({ success: false, message: 'Failed to approve school.' });
  }
}

async function toggleSchoolStatus(req, res) {
  try {
    const { id } = req.params;
    const cur = await db.query('SELECT status, school_code FROM schools WHERE id = $1;', [id]);
    if (cur.rows.length === 0) return res.status(404).json({ success: false, message: 'School not found.' });
    const isInactive = ['INACTIVE', 'SUSPENDED'].includes(String(cur.rows[0].status).toUpperCase());
    const next = isInactive ? 'ACTIVE' : 'SUSPENDED';
    const upd = await db.query('UPDATE schools SET status = $1, updated_at = NOW() WHERE id = $2 RETURNING *;', [next, id]);
    await writeAudit(req, isInactive ? 'SCHOOL_ACTIVATED' : 'SCHOOL_DEACTIVATED', 'schools', cur.rows[0].school_code);
    return res.json({ success: true, school: formatSchool(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('toggleSchoolStatus error:', err);
    return res.status(500).json({ success: false, message: 'Failed to toggle school status.' });
  }
}

async function addSchoolCallLog(req, res) {
  try {
    const { id } = req.params;
    const { note } = req.body;
    if (!note || !note.trim()) return res.status(400).json({ success: false, message: 'Call note is required.' });
    const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const entry = `${stamp} · [${req.admin.full_name}] ${note.trim()}`;
    const upd = await db.query(
      `UPDATE schools
       SET call_logs = COALESCE(call_logs, '[]'::jsonb) || $1::jsonb, updated_at = NOW()
       WHERE id = $2 RETURNING *;`,
      [JSON.stringify([entry]), id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'School not found.' });
    await writeAudit(req, 'SCHOOL_CALL_LOGGED', 'schools', upd.rows[0].school_code);
    return res.json({ success: true, school: formatSchool(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('addSchoolCallLog error:', err);
    return res.status(500).json({ success: false, message: 'Failed to log call.' });
  }
}

async function addSchoolDocs(req, res) {
  try {
    const { id } = req.params;
    const { files } = req.body; // array of filenames
    const names = Array.isArray(files) ? files.filter(Boolean) : [];
    if (!names.length) return res.status(400).json({ success: false, message: 'No document names provided.' });
    const upd = await db.query(
      `UPDATE schools
       SET verification_docs = COALESCE(verification_docs, '[]'::jsonb) || $1::jsonb, updated_at = NOW()
       WHERE id = $2 RETURNING *;`,
      [JSON.stringify(names), id]
    );
    if (upd.rows.length === 0) return res.status(404).json({ success: false, message: 'School not found.' });
    await writeAudit(req, 'SCHOOL_DOCS_UPLOADED', 'schools', upd.rows[0].school_code);
    return res.json({ success: true, school: formatSchool(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('addSchoolDocs error:', err);
    return res.status(500).json({ success: false, message: 'Failed to attach verification docs.' });
  }
}

// -----------------------------------------------------------------------------
// SECTION 5: SCHOOL VERIFICATION QUEUE (LINKED TO PARENT APP REQUESTS)
// -----------------------------------------------------------------------------
function computeReqStage(r) {
  if (r.enrolled_school_code) return 'ENROLLED';
  if (r.parent_call_done && r.school_call_done && r.details_collected) return 'READY';
  if (r.parent_call_done || r.school_call_done || r.details_collected) return 'IN_PROGRESS';
  return 'NEW';
}

function formatQueueRow(r, isSuper) {
  return {
    dbId: r.id,
    id: r.request_code,
    school: r.school_name,
    city: r.city || 'Karnataka',
    requestedBy: r.parent_full_name || r.parent_name_snapshot || 'Registered Parent',
    parentMobile: r.parent_phone || r.parent_mobile_snapshot || '+91-98765-00000',
    studentName: r.student_name || r.linked_student || 'Enrolled Child',
    requestedAt: r.created_at ? new Date(r.created_at).toISOString().slice(0, 10) : '2026-12-01',
    stage: computeReqStage(r),
    parentCall: !!r.parent_call_done,
    schoolCall: !!r.school_call_done,
    details: !!r.details_collected,
    contact: r.contact_info || '',
    principal: r.principal_name || '',
    bank: r.bank_name || '',
    account: r.bank_account ? maskAcct(r.bank_account, isSuper) : '',
    rawAccountSet: !!r.bank_account,
    ifsc: r.bank_ifsc ? maskIfsc(r.bank_ifsc, isSuper) : '',
    code: r.enrolled_school_code || null,
    autoFetch: r.auto_fetch !== false,
    note: r.notes || 'Submitted from Parent App during Add Child flow.',
  };
}

async function listVerificationQueue(req, res) {
  try {
    const result = await db.query(`
      SELECT r.*,
             u.full_name AS parent_full_name,
             u.phone AS parent_phone,
             (SELECT st.name FROM students st WHERE st.parent_id = r.parent_id ORDER BY st.created_at DESC LIMIT 1) AS linked_student
      FROM school_enrollment_requests r
      LEFT JOIN users u ON r.parent_id = u.id
      ORDER BY r.created_at DESC;
    `);
    return res.json({
      success: true,
      items: result.rows.map(r => formatQueueRow(r, req.isSuper)),
    });
  } catch (err) {
    console.error('listVerificationQueue error:', err);
    return res.status(500).json({ success: false, message: 'Failed to load school verification queue.' });
  }
}

async function updateVerificationItem(req, res) {
  try {
    const { id } = req.params; // request_code or UUID
    const { parentCall, schoolCall, details, contact, principal, bank, account, ifsc, note } = req.body;

    const curRes = await db.query(
      'SELECT * FROM school_enrollment_requests WHERE id::text = $1 OR request_code = $1;',
      [id]
    );
    if (curRes.rows.length === 0) return res.status(404).json({ success: false, message: 'Request not found.' });
    const cur = curRes.rows[0];

    const nextAccount = (account && !String(account).includes('XXXX')) ? account : cur.bank_account;
    const nextIfsc = (ifsc && !String(ifsc).includes('•')) ? ifsc.toUpperCase() : cur.bank_ifsc;

    const upd = await db.query(
      `UPDATE school_enrollment_requests
       SET parent_call_done = $1,
           school_call_done = $2,
           details_collected = $3,
           contact_info = $4,
           principal_name = $5,
           bank_name = $6,
           bank_account = $7,
           bank_ifsc = $8,
           notes = $9
       WHERE id = $10
       RETURNING *;`,
      [
        parentCall !== undefined ? !!parentCall : cur.parent_call_done,
        schoolCall !== undefined ? !!schoolCall : cur.school_call_done,
        details !== undefined ? !!details : cur.details_collected,
        contact !== undefined ? contact : cur.contact_info,
        principal !== undefined ? principal : cur.principal_name,
        bank !== undefined ? bank : cur.bank_name,
        nextAccount,
        nextIfsc,
        note !== undefined ? note : cur.notes,
        cur.id,
      ]
    );

    await writeAudit(req, 'SCHOOL_QUEUE_VERIFIED', 'school_enrollment_requests', cur.request_code);
    return res.json({ success: true, item: formatQueueRow(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('updateVerificationItem error:', err);
    return res.status(500).json({ success: false, message: 'Failed to update verification request.' });
  }
}

async function enrollVerifiedSchool(req, res) {
  try {
    const { id } = req.params;
    const { customCode } = req.body;

    const curRes = await db.query(
      'SELECT * FROM school_enrollment_requests WHERE id::text = $1 OR request_code = $1;',
      [id]
    );
    if (curRes.rows.length === 0) return res.status(404).json({ success: false, message: 'Request not found.' });
    const r = curRes.rows[0];

    const cityTag = (r.city || 'BLR').split(',')[0].replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase().padEnd(3, 'X');
    const schCount = parseInt((await db.query('SELECT COUNT(*) FROM schools;')).rows[0].count, 10) + 1;
    const finalCode = (customCode && customCode.trim()) ? customCode.trim().toUpperCase() : `SCH-${cityTag}-${String(schCount).padStart(3, '0')}`;

    // Insert into master schools table so Parent App auto-fetches immediately!
    const schoolIns = await db.query(
      `INSERT INTO schools
        (school_code, name, city, state, address, contact_person, contact_phone,
         bank_name, account_beneficiary_name, bank_account_number, bank_ifsc,
         is_bank_verified, status, auto_fetch_enabled)
       VALUES ($1,$2,$3,'Karnataka',$4,$5,$6,$7,$8,$9,$10,TRUE,'VERIFIED',TRUE)
       ON CONFLICT (school_code) DO UPDATE SET status = 'VERIFIED', auto_fetch_enabled = TRUE
       RETURNING id, school_code;`,
      [
        finalCode,
        r.school_name,
        r.city || 'Bengaluru',
        r.city || 'Bengaluru',
        r.principal_name || 'Principal',
        r.contact_info || '+91-80-0000000',
        r.bank_name || 'ICICI Bank',
        `${r.school_name} Trust`,
        r.bank_account || '00040500998877',
        (r.bank_ifsc || 'ICIC0000101').toUpperCase(),
      ]
    );

    // Link any pending students of that school name automatically
    await db.query(
      `UPDATE students SET school_id = $1, status = 'VERIFIED'
       WHERE school_id IS NULL AND LOWER(TRIM(school_name)) = LOWER(TRIM($2));`,
      [schoolIns.rows[0].id, r.school_name]
    );

    const upd = await db.query(
      `UPDATE school_enrollment_requests
       SET enrolled_school_code = $1, status = 'APPROVED', auto_fetch = TRUE,
           notes = 'Enrolled & enabled for auto-fetch across all future parents.'
       WHERE id = $2
       RETURNING *;`,
      [finalCode, r.id]
    );

    await writeAudit(req, 'UNIQUE_CODE_CREATED', 'schools', finalCode);
    return res.json({ success: true, item: formatQueueRow(upd.rows[0], req.isSuper), code: finalCode });
  } catch (err) {
    console.error('enrollVerifiedSchool error:', err);
    return res.status(500).json({ success: false, message: 'Failed to enroll verified school.' });
  }
}

async function toggleAutoFetch(req, res) {
  try {
    const { id } = req.params;
    const curRes = await db.query(
      'SELECT * FROM school_enrollment_requests WHERE id::text = $1 OR request_code = $1;',
      [id]
    );
    if (curRes.rows.length === 0) return res.status(404).json({ success: false, message: 'Request not found.' });
    const r = curRes.rows[0];
    const next = !(r.auto_fetch !== false);

    const upd = await db.query(
      'UPDATE school_enrollment_requests SET auto_fetch = $1 WHERE id = $2 RETURNING *;',
      [next, r.id]
    );
    if (r.enrolled_school_code) {
      await db.query('UPDATE schools SET auto_fetch_enabled = $1 WHERE school_code = $2;', [next, r.enrolled_school_code]);
    }
    await writeAudit(req, next ? 'AUTOFETCH_ENABLED' : 'AUTOFETCH_DISABLED', 'schools', r.enrolled_school_code || r.request_code);
    return res.json({ success: true, item: formatQueueRow(upd.rows[0], req.isSuper) });
  } catch (err) {
    console.error('toggleAutoFetch error:', err);
    return res.status(500).json({ success: false, message: 'Failed to toggle auto-fetch.' });
  }
}

module.exports = {
  listSchools,
  createSchool,
  updateSchool,
  approveSchool,
  toggleSchoolStatus,
  addSchoolCallLog,
  addSchoolDocs,
  listVerificationQueue,
  updateVerificationItem,
  enrollVerifiedSchool,
  toggleAutoFetch,
};
