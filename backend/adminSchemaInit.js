const bcrypt = require('bcrypt');

async function ensureAdminSchema(pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. ADMINS enhancements
    await client.query(`
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS actions_count INT DEFAULT 0;
      ALTER TABLE admins ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
    `);

    // Normalize any legacy roles to SUPER_ADMIN or ADMIN_TEAM
    await client.query(`
      UPDATE admins
      SET role = 'ADMIN_TEAM'
      WHERE role NOT IN ('SUPER_ADMIN', 'ADMIN_TEAM');
    `);

    // 2. SCHOOLS enhancements
    await client.query(`
      ALTER TABLE schools ADD COLUMN IF NOT EXISTS verification_docs JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE schools ADD COLUMN IF NOT EXISTS call_logs JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE schools ADD COLUMN IF NOT EXISTS auto_fetch_enabled BOOLEAN DEFAULT TRUE;
      ALTER TABLE schools ADD COLUMN IF NOT EXISTS students_count_override INT DEFAULT 0;
    `);

    // 3. USERS (Parents) enhancements
    await client.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_status VARCHAR(20) DEFAULT 'ACTIVE';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_coins INT DEFAULT 100;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS support_call_logs JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS folder_data JSONB DEFAULT '{}'::jsonb;
    `);

    // 4. SCHOOL ENROLLMENT REQUESTS (Verification Queue) enhancements
    await client.query(`
      CREATE TABLE IF NOT EXISTS school_enrollment_requests (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        request_code VARCHAR(30) UNIQUE NOT NULL,
        parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
        school_name VARCHAR(200) NOT NULL,
        city VARCHAR(120),
        contact_info VARCHAR(120),
        status VARCHAR(30) DEFAULT 'PENDING',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS student_name VARCHAR(120);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS parent_name_snapshot VARCHAR(120);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS parent_mobile_snapshot VARCHAR(30);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS parent_call_done BOOLEAN DEFAULT FALSE;
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS school_call_done BOOLEAN DEFAULT FALSE;
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS details_collected BOOLEAN DEFAULT FALSE;
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS principal_name VARCHAR(120);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS bank_name VARCHAR(120);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS bank_account VARCHAR(50);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS bank_ifsc VARCHAR(20);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS enrolled_school_code VARCHAR(30);
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS auto_fetch BOOLEAN DEFAULT TRUE;
      ALTER TABLE school_enrollment_requests ADD COLUMN IF NOT EXISTS notes TEXT;
    `);

    // 5. ESCROW & ACADEMIC YEAR DISBURSAL BATCHES
    await client.query(`
      CREATE TABLE IF NOT EXISTS disbursal_batches (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        batch_code VARCHAR(30) UNIQUE NOT NULL,
        school_id UUID REFERENCES schools(id) ON DELETE SET NULL,
        school_code VARCHAR(30) NOT NULL,
        school_name VARCHAR(200) NOT NULL,
        students_count INT DEFAULT 0,
        amount_rupees BIGINT NOT NULL DEFAULT 0,
        mail_sent_at DATE,
        school_confirm VARCHAR(30) DEFAULT 'NOT_SENT', -- NOT_SENT, PENDING, CONFIRMED
        parent_approved INT DEFAULT 0,
        parent_total INT DEFAULT 0,
        stage VARCHAR(30) DEFAULT 'NOT_STARTED', -- NOT_STARTED, AWAITING_SCHOOL, READY, RELEASED
        utr VARCHAR(60),
        released_at DATE,
        roster JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 6. DISCONTINUE CASES (Strict No-Withdrawal Policy — Discontinue with TC Only)
    await client.query(`
      CREATE TABLE IF NOT EXISTS discontinue_cases (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        case_code VARCHAR(30) UNIQUE NOT NULL,
        parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
        parent_name VARCHAR(120) NOT NULL,
        student_name VARCHAR(120) NOT NULL,
        school_code VARCHAR(30) NOT NULL,
        reason TEXT NOT NULL,
        amount_rupees BIGINT NOT NULL DEFAULT 0,
        tc_filename VARCHAR(200),
        tc_uploaded BOOLEAN DEFAULT FALSE,
        verified_status VARCHAR(30) DEFAULT 'PENDING', -- PENDING, VERIFIED, REJECTED
        stage VARCHAR(30) DEFAULT 'ADMIN_VERIFY', -- RAISED, ADMIN_VERIFY, SUPER_APPROVAL, REFUNDED, REJECTED
        refund_to VARCHAR(200) NOT NULL,
        raised_date DATE DEFAULT CURRENT_DATE,
        history JSONB DEFAULT '[]'::jsonb,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 7. SUBSCRIPTION & FINANCE (Rs.99 GST Invoices, Failed Payments, Refer & Earn Coins)
    await client.query(`
      CREATE TABLE IF NOT EXISTS gst_invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_no VARCHAR(40) UNIQUE NOT NULL,
        parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
        parent_name VARCHAR(120) NOT NULL,
        billing_date DATE DEFAULT CURRENT_DATE,
        base_amount NUMERIC(10,2) DEFAULT 83.90,
        gst_amount NUMERIC(10,2) DEFAULT 15.10,
        total_amount NUMERIC(10,2) DEFAULT 99.00,
        status VARCHAR(20) DEFAULT 'GENERATED', -- GENERATED, PENDING
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS failed_subscriptions (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
        parent_name VARCHAR(120) NOT NULL,
        mobile VARCHAR(25) NOT NULL,
        reason VARCHAR(200) NOT NULL,
        attempts INT DEFAULT 1,
        next_retry VARCHAR(40) DEFAULT 'Tomorrow 10:00',
        status VARCHAR(20) DEFAULT 'RETRYING', -- RETRYING, EXHAUSTED, RECOVERED
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS coin_ledger (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        parent_id UUID REFERENCES users(id) ON DELETE SET NULL,
        parent_name VARCHAR(120) NOT NULL,
        event_desc VARCHAR(255) NOT NULL,
        coins_delta INT NOT NULL,
        balance_after INT NOT NULL DEFAULT 0,
        event_date DATE DEFAULT CURRENT_DATE,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 8. SUPPORT TICKETS & 7-9 PM NUDGE / SMS / EMAIL LOGS
    await client.query(`
      ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS ticket_code VARCHAR(30);
      ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS parent_name VARCHAR(120);
      ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS priority VARCHAR(20) DEFAULT 'MEDIUM';
      ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS assignee_name VARCHAR(120) DEFAULT 'Unassigned';
      ALTER TABLE support_tickets ADD COLUMN IF NOT EXISTS messages JSONB DEFAULT '[]'::jsonb;

      CREATE TABLE IF NOT EXISTS notification_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        log_code VARCHAR(30) UNIQUE NOT NULL,
        log_type VARCHAR(20) NOT NULL, -- NUDGE, SMS, EMAIL
        slot VARCHAR(30) DEFAULT 'Instant',
        channel VARCHAR(30) NOT NULL,
        recipient VARCHAR(150) NOT NULL,
        message TEXT NOT NULL,
        sent_at_label VARCHAR(40) NOT NULL,
        status VARCHAR(20) DEFAULT 'DELIVERED',
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 9. AUDIT LOGS & SYSTEM SETTINGS enhancements
    await client.query(`
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS log_code VARCHAR(30);
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor_role VARCHAR(30) DEFAULT 'SUPER_ADMIN';
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS result VARCHAR(20) DEFAULT 'SUCCESS';

      CREATE TABLE IF NOT EXISTS system_settings (
        id INT PRIMARY KEY DEFAULT 1,
        subscription_price INT DEFAULT 99,
        gst_pct INT DEFAULT 18,
        auto_redeem_academic BOOLEAN DEFAULT TRUE,
        auto_credit_referral BOOLEAN DEFAULT TRUE,
        otp_login_required BOOLEAN DEFAULT FALSE,
        session_timeout_min INT DEFAULT 30,
        nudge_7pm BOOLEAN DEFAULT TRUE,
        nudge_8pm BOOLEAN DEFAULT TRUE,
        nudge_9pm BOOLEAN DEFAULT TRUE,
        escrow_freeze BOOLEAN DEFAULT FALSE,
        ip_whitelist JSONB DEFAULT '["103.45.12.88", "103.45.12.89", "103.45.12.90"]'::jsonb,
        updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      );

      INSERT INTO system_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
    `);

    // =========================================================================
    // SEED ADMINS: 2 Super Admins (of max 3) + 10 Admin Team Members (of max 10)
    // =========================================================================
    const adminCount = parseInt((await client.query('SELECT COUNT(*) FROM admins')).rows[0].count, 10);
    if (adminCount === 0) {
      const superHash = await bcrypt.hash('Admin@123', 10);
      const teamHash = await bcrypt.hash('Team@123', 10);
      const staffSeed = [
        ['Vikram Anand', 'admin@feevault.in', superHash, 'SUPER_ADMIN', 'ACTIVE', 482],
        ['Siddharth Menon', 'founder@feevault.in', superHash, 'SUPER_ADMIN', 'ACTIVE', 319],
        ['Priti Kapoor', 'team@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 310],
        ['Rajan Mehta', 'rajan@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 268],
        ['Deepa Nair', 'deepa@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 244],
        ['Arun Sinha', 'arun@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 391],
        ['Kavitha Iyer', 'kavitha@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 120],
        ['Sanjay Rao', 'sanjay@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 205],
        ['Neha Joshi', 'neha@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 177],
        ['Imran Khan', 'imran@feevault.in', teamHash, 'ADMIN_TEAM', 'INACTIVE', 90],
        ['Pooja Menon', 'pooja@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 150],
        ['Rohit Verma', 'rohit@feevault.in', teamHash, 'ADMIN_TEAM', 'ACTIVE', 133],
      ];
      for (const [name, email, hash, role, status, actions] of staffSeed) {
        await client.query(
          `INSERT INTO admins (full_name, email, password_hash, role, status, actions_count, last_login_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW() - (random() * interval '48 hours'))
           ON CONFLICT (email) DO NOTHING;`,
          [name, email, hash, role, status, actions]
        );
      }
    }

    // Enrich existing schools with realistic docs / call logs / student counts if empty
    await client.query(`
      UPDATE schools
      SET
        state = COALESCE(NULLIF(state, ''), 'Karnataka'),
        address = COALESCE(NULLIF(address, ''), city || ', India'),
        contact_person = COALESCE(NULLIF(contact_person, ''), 'Dr. Principal Officer'),
        contact_phone = COALESCE(NULLIF(contact_phone, ''), '+91-80-2345-6789'),
        contact_email = COALESCE(NULLIF(contact_email, ''), 'principal@' || LOWER(REPLACE(school_code, '-', '')) || '.edu.in'),
        bank_name = COALESCE(NULLIF(bank_name, ''), 'ICICI Bank'),
        account_beneficiary_name = COALESCE(NULLIF(account_beneficiary_name, ''), name || ' Educational Trust'),
        verification_docs = CASE WHEN jsonb_array_length(COALESCE(verification_docs, '[]'::jsonb)) = 0
          THEN '["Signed_MoU_FY26-27.pdf", "Cancelled_Cheque_Mandate.pdf", "Affiliation_Certificate.pdf"]'::jsonb
          ELSE verification_docs END,
        call_logs = CASE WHEN jsonb_array_length(COALESCE(call_logs, '[]'::jsonb)) = 0
          THEN '["2026-11-20 11:30 · Verified school trust bank account & IFSC over phone"]'::jsonb
          ELSE call_logs END,
        students_count_override = CASE WHEN COALESCE(students_count_override, 0) = 0 THEN 380 ELSE students_count_override END;
    `);

    // Seed Disbursal Batches if empty
    const dsbCount = parseInt((await client.query('SELECT COUNT(*) FROM disbursal_batches')).rows[0].count, 10);
    if (dsbCount === 0) {
      const schRows = (await client.query('SELECT id, school_code, name FROM schools ORDER BY school_code ASC LIMIT 4')).rows;
      const sampleBatches = [
        {
          code: 'DSB-2026-01', sch: schRows[0] || { id: null, school_code: 'SCH-BLR-001', name: 'Delhi Public School (DPS)' },
          students: 450, amount: 65250000, mail: '2026-12-02', confirm: 'CONFIRMED', approved: 450, total: 450, stage: 'READY', utr: null,
          roster: [
            { kid: 'Aarav Krishnan', parent: 'Ananya Krishnan', cls: 'Class 4', fee: 145000, approved: true },
            { kid: 'Arjun Nair', parent: 'Lakshmi Nair', cls: 'Class 5', fee: 130000, approved: true },
            { kid: 'Diya Nair', parent: 'Lakshmi Nair', cls: 'Class 2', fee: 115000, approved: true },
          ],
        },
        {
          code: 'DSB-2026-02', sch: schRows.find(s => s.school_code === 'SCH-KLR-001') || schRows[1] || { id: null, school_code: 'SCH-KLR-001', name: 'St. Joseph High School Kolar' },
          students: 390, amount: 34368000, mail: null, confirm: 'NOT_SENT', approved: 368, total: 390, stage: 'NOT_STARTED', utr: null,
          roster: [
            { kid: 'Kiran Pillai', parent: 'Meena Pillai', cls: 'Class 2', fee: 110000, approved: true },
            { kid: 'Harsha Gowda', parent: 'Naveen Gowda', cls: 'Class 6', fee: 98000, approved: true },
            { kid: 'Sahana Shetty', parent: 'Mahesh Shetty', cls: 'Class 4', fee: 105000, approved: false },
          ],
        },
        {
          code: 'DSB-2026-03', sch: schRows[2] || { id: null, school_code: 'SCH-BLR-002', name: 'National Public School (NPS)' },
          students: 280, amount: 44800000, mail: '2026-12-04', confirm: 'PENDING', approved: 280, total: 280, stage: 'AWAITING_SCHOOL', utr: null,
          roster: [
            { kid: 'Priya Sharma', parent: 'Rajesh Sharma', cls: 'Class 1', fee: 160000, approved: true },
          ],
        },
        {
          code: 'DSB-2026-04', sch: schRows[3] || { id: null, school_code: 'SCH-BLR-005', name: 'Ryan International School' },
          students: 620, amount: 74400000, mail: '2026-11-25', confirm: 'CONFIRMED', approved: 620, total: 620, stage: 'RELEASED', utr: 'ICIC202611298842109',
          roster: [
            { kid: 'Advait Reddy', parent: 'Srinivas Reddy', cls: 'Class 5', fee: 120000, approved: true },
          ],
        },
      ];
      for (const b of sampleBatches) {
        await client.query(
          `INSERT INTO disbursal_batches
            (batch_code, school_id, school_code, school_name, students_count, amount_rupees, mail_sent_at, school_confirm, parent_approved, parent_total, stage, utr, released_at, roster)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
           ON CONFLICT (batch_code) DO NOTHING;`,
          [b.code, b.sch.id, b.sch.school_code, b.sch.name, b.students, b.amount, b.mail, b.confirm, b.approved, b.total, b.stage, b.utr, b.stage === 'RELEASED' ? '2026-11-29' : null, JSON.stringify(b.roster)]
        );
      }
    }

    // Seed Discontinue Cases if empty
    const disCount = parseInt((await client.query('SELECT COUNT(*) FROM discontinue_cases')).rows[0].count, 10);
    if (disCount === 0) {
      const seeds = [
        ['DIS-301', 'Ananya Krishnan', 'Aarav Krishnan (Class 4)', 'SCH-BLR-001', 'Parent transferred to Mumbai branch; Transfer Certificate (TC) issued by school.', 124000, 'TC_Aarav_Krishnan_Signed.pdf', true, 'PENDING', 'ADMIN_VERIFY', 'HDFC Bank •••• 4821 (Same Parent Main Account)', '2026-12-08', JSON.stringify([{ by: 'Parent App', at: '2026-12-08 10:14', what: 'Discontinue request submitted with Transfer Certificate PDF' }])],
        ['DIS-300', 'Rajesh Sharma', 'Priya Sharma (Class 1)', 'SCH-BLR-002', 'Student discontinuing due to overseas relocation. Official school discontinue letter verified.', 95000, 'Discontinue_Letter_Priya.pdf', true, 'VERIFIED', 'SUPER_APPROVAL', 'SBI •••• 1190 (Same Parent Main Account)', '2026-12-05', JSON.stringify([{ by: 'Parent App', at: '2026-12-05 14:20', what: 'Discontinue request raised with school letter' }, { by: 'Priti Kapoor (Admin Team)', at: '2026-12-06 11:45', what: 'Called school Registrar & verified TC authenticity' }])],
        ['DIS-299', 'Lakshmi Nair', 'Diya Nair (Class 2)', 'SCH-KLR-001', 'Requested mid-year cash withdrawal without discontinuing school.', 85000, null, false, 'REJECTED', 'REJECTED', 'HDFC Bank •••• 9920 (Same Parent Main Account)', '2026-11-28', JSON.stringify([{ by: 'Arun Sinha (Admin Team)', at: '2026-11-29 09:30', what: 'Rejected — Strict NO WITHDRAWAL policy; student still enrolled' }])],
        ['DIS-298', 'Suresh Patel', 'Dev Patel (Class 3)', 'SCH-MNG-001', 'Admission cancelled prior to term start; official school cancellation letter verified.', 56000, 'Admission_Cancel_Letter.pdf', true, 'VERIFIED', 'REFUNDED', 'PNB •••• 7712 (Same Parent Main Account)', '2026-11-12', JSON.stringify([{ by: 'Deepa Nair (Admin Team)', at: '2026-11-13 12:10', what: 'Verified school cancellation letter' }, { by: 'Vikram Anand (Super Admin)', at: '2026-11-14 15:00', what: 'Approved credit back to parent main account PNB •••• 7712 (No Cash)' }])],
      ];
      for (const s of seeds) {
        await client.query(
          `INSERT INTO discontinue_cases
            (case_code, parent_name, student_name, school_code, reason, amount_rupees, tc_filename, tc_uploaded, verified_status, stage, refund_to, raised_date, history)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
           ON CONFLICT (case_code) DO NOTHING;`,
          s
        );
      }
    }

    // Seed GST Invoices, Failed Subscriptions & Coin Ledger if empty
    const invCount = parseInt((await client.query('SELECT COUNT(*) FROM gst_invoices')).rows[0].count, 10);
    if (invCount === 0) {
      const invs = [
        ['INV-2612-0098', 'Ananya Krishnan', '2026-12-05', 'GENERATED'],
        ['INV-2612-0112', 'Rajesh Sharma', '2026-12-05', 'GENERATED'],
        ['INV-2612-0201', 'Lakshmi Nair', '2026-12-05', 'GENERATED'],
        ['INV-2612-0305', 'Meena Pillai', '2026-12-05', 'PENDING'],
        ['INV-2612-0419', 'Naveen Gowda', '2026-12-05', 'PENDING'],
      ];
      for (const [no, name, dt, st] of invs) {
        await client.query(
          `INSERT INTO gst_invoices (invoice_no, parent_name, billing_date, status) VALUES ($1,$2,$3,$4) ON CONFLICT (invoice_no) DO NOTHING;`,
          [no, name, dt, st]
        );
      }
    }

    const failCount = parseInt((await client.query('SELECT COUNT(*) FROM failed_subscriptions')).rows[0].count, 10);
    if (failCount === 0) {
      const fails = [
        ['Meena Pillai', '+91-76543-21098', 'Card expired on mandate', 2, '2026-12-11 10:00', 'RETRYING'],
        ['Kiran Desai', '+91-99887-76655', 'Insufficient bank balance', 1, '2026-12-11 18:00', 'RETRYING'],
        ['Mahesh Shetty', '+91-98450-11223', 'UPI AutoPay technical timeout', 2, '2026-12-12 09:00', 'RETRYING'],
        ['Farah Sheikh', '+91-90123-45678', 'UPI mandate revoked by user', 3, '—', 'EXHAUSTED'],
      ];
      for (const f of fails) {
        await client.query(
          `INSERT INTO failed_subscriptions (parent_name, mobile, reason, attempts, next_retry, status) VALUES ($1,$2,$3,$4,$5,$6);`,
          f
        );
      }
    }

    const coinCount = parseInt((await client.query('SELECT COUNT(*) FROM coin_ledger')).rows[0].count, 10);
    if (coinCount === 0) {
      const coins = [
        ['Lakshmi Nair', 'Refer & Earn — Prakash Deshmukh enrolled', 100, 600, '2026-12-07'],
        ['Ananya Krishnan', 'Refer & Earn — Naveen Gowda enrolled', 100, 300, '2026-12-05'],
        ['Srinivas Reddy', 'Auto-Redeem at Academic Year Start (SCH-BLR-005)', -400, 0, '2026-11-29'],
        ['Rajesh Sharma', 'Refer & Earn — Vikrant Kapoor enrolled', 100, 200, '2026-11-24'],
      ];
      for (const c of coins) {
        await client.query(
          `INSERT INTO coin_ledger (parent_name, event_desc, coins_delta, balance_after, event_date) VALUES ($1,$2,$3,$4,$5);`,
          c
        );
      }
    }

    // Seed Support Tickets if empty
    const tktCount = parseInt((await client.query('SELECT COUNT(*) FROM support_tickets')).rows[0].count, 10);
    if (tktCount === 0) {
      const firstUser = (await client.query('SELECT id FROM users LIMIT 1')).rows[0]?.id || null;
      const tkts = [
        ['TKT-7701', 'Meena Pillai', 'Subscription', '₹99 AutoPay mandate renewal link requested', 'HIGH', 'OPEN', 'Arun Sinha', JSON.stringify([{ who: 'Parent', t: 'My previous debit card expired. Please share the UPI AutoPay re-authorization link.' }, { who: 'Arun Sinha', t: 'Triggered fresh UPI AutoPay mandate link to your registered app & SMS.' }])],
        ['TKT-7698', 'Rajesh Sharma', 'School Request', 'Adding second child in Little Flower School', 'MEDIUM', 'IN_PROGRESS', 'Priti Kapoor', JSON.stringify([{ who: 'Parent', t: 'Submitted new school request for Little Flower Kochi. When will it be active?' }, { who: 'Priti Kapoor', t: 'Parent verification done! Calling school office today to collect bank details.' }])],
        ['TKT-7690', 'Ananya Krishnan', 'Discontinue', 'Uploaded TC for Aarav — tracking refund timeline', 'HIGH', 'OPEN', 'Deepa Nair', JSON.stringify([{ who: 'Parent', t: 'Uploaded Transfer Certificate under DIS-301. Please confirm refund account.' }])],
        ['TKT-7650', 'Lakshmi Nair', 'Refer & Earn', 'Referral bonus coins for invited parents', 'LOW', 'RESOLVED', 'Neha Joshi', JSON.stringify([{ who: 'Parent', t: 'When will my 600 referral coins apply?' }, { who: 'Neha Joshi', t: 'Your 600 coins have zero expiry and auto-redeem at Academic Year Start!' }])],
      ];
      for (const [code, pname, cat, subj, prio, st, assignee, msgs] of tkts) {
        await client.query(
          `INSERT INTO support_tickets (user_id, ticket_code, parent_name, category, subject, description, priority, status, assignee_name, messages)
           VALUES ($1,$2,$3,$4,$5::varchar,$5::text,$6,$7,$8,$9::jsonb);`,
          [firstUser, code, pname, cat, subj, prio, st, assignee, msgs]
        );
      }
    }

    // Seed 7-9 PM Nudge, SMS & Email Notification Logs if empty
    const nlogCount = parseInt((await client.query('SELECT COUNT(*) FROM notification_logs')).rows[0].count, 10);
    if (nlogCount === 0) {
      const logs = [
        ['NDG-9921', 'NUDGE', '7:00 PM', 'APP PUSH', 'Ananya Krishnan', '7 PM Savings Nudge: Top up Aarav’s school fee vault in 1 tap via UPI.', '2026-12-09 19:00', 'DELIVERED'],
        ['NDG-9922', 'NUDGE', '8:00 PM', 'APP PUSH', 'Rajesh Sharma', '8 PM Goal Nudge: Priya’s vault is 59% complete — stay ahead of academic start!', '2026-12-09 20:00', 'DELIVERED'],
        ['NDG-9923', 'NUDGE', '9:00 PM', 'APP PUSH', 'Meena Pillai', '9 PM Evening Nudge: Re-authorize your ₹99 monthly AutoPay mandate.', '2026-12-09 21:00', 'FAILED'],
        ['SMS-9901', 'SMS', 'Instant', 'DLT SMS', '+91-98765-43210', 'FeeVault Alert: Vault deposit credited to locked escrow ledger.', '2026-12-09 14:22', 'DELIVERED'],
        ['SMS-9902', 'SMS', 'Instant', 'DLT SMS', '+91-98450-11223', 'FeeVault: Paid Fee Receipt generated for UTR ICIC202611298842109.', '2026-12-09 11:02', 'DELIVERED'],
        ['EML-9890', 'EMAIL', 'Academic', 'SMTP TLS', 'principal@schblr001.edu.in', 'FY 2026-27 Academic Start: Student Fee Roster (450 Students) for Confirmation', '2026-12-02 10:00', 'DELIVERED'],
        ['EML-9891', 'EMAIL', 'Billing', 'SMTP TLS', 'ananya.k@gmail.com', 'Tax Invoice INV-2612-0098 for FeeVault ₹99 Monthly Subscription (18% GST)', '2026-12-05 07:00', 'DELIVERED'],
      ];
      for (const l of logs) {
        await client.query(
          `INSERT INTO notification_logs (log_code, log_type, slot, channel, recipient, message, sent_at_label, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (log_code) DO NOTHING;`,
          l
        );
      }
    }

    // Seed initial Audit Logs if empty
    const audCount = parseInt((await client.query('SELECT COUNT(*) FROM audit_logs')).rows[0].count, 10);
    if (audCount === 0) {
      const auds = [
        ['AUD-5001', 'Vikram Anand', 'SUPER_ADMIN', 'ESCROW_PAYMENT_RELEASED', 'disbursal_batches', 'DSB-2026-04 (SCH-BLR-005)', '103.45.12.89', 'SUCCESS'],
        ['AUD-5000', 'Priti Kapoor', 'ADMIN_TEAM', 'DISCONTINUE_TC_VERIFIED', 'discontinue_cases', 'DIS-300 (Priya Sharma)', '103.45.12.90', 'SUCCESS'],
        ['AUD-4999', 'Arun Sinha', 'ADMIN_TEAM', 'ESCROW_RELEASE_ATTEMPT', 'disbursal_batches', 'DSB-2026-01 (SCH-BLR-001)', '103.45.12.92', 'DENIED'],
        ['AUD-4998', 'Vikram Anand', 'SUPER_ADMIN', 'UNIQUE_CODE_CREATED', 'schools', 'SCH-KLR-001', '103.45.12.89', 'SUCCESS'],
      ];
      for (const [code, actor, role, action, etype, eid, ip, res] of auds) {
        await client.query(
          `INSERT INTO audit_logs (log_code, actor_type, actor_name, actor_role, action, entity_type, entity_id, ip_address, result)
           VALUES ($1, 'ADMIN', $2, $3, $4, $5, $6, $7, $8);`,
          [code, actor, role, action, etype, eid, ip, res]
        );
      }
    }

    await client.query('COMMIT');
    console.log('✅ Admin Panel v2 PostgreSQL schema & seed data verified!');
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error in ensureAdminSchema:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { ensureAdminSchema };
