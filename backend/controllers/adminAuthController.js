const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { ADMIN_JWT_SECRET, writeAudit } = require('../middleware/auth');

// -----------------------------------------------------------------------------
// 0. CHECK ADMIN SEAT COUNTS & SETUP STATUS
// -----------------------------------------------------------------------------
async function getSetupStatus(req, res) {
  try {
    const cntRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'SUPER_ADMIN') AS super_cnt,
        COUNT(*) FILTER (WHERE role != 'SUPER_ADMIN') AS team_cnt
      FROM admins;
    `);
    const superCount = parseInt(cntRes.rows[0].super_cnt, 10) || 0;
    const teamCount = parseInt(cntRes.rows[0].team_cnt, 10) || 0;
    return res.status(200).json({
      success: true,
      superAdminCount: superCount,
      teamCount,
      maxSuper: 3,
      maxTeam: 10,
      needsSetup: superCount === 0 && teamCount === 0,
    });
  } catch (err) {
    console.error('Error in getSetupStatus:', err);
    return res.status(500).json({ success: false, message: 'Failed to check admin setup status.' });
  }
}

// -----------------------------------------------------------------------------
// 0B. REGISTER ADMIN ACCOUNT (SUPER_ADMIN max 3 | ADMIN_TEAM max 10)
// -----------------------------------------------------------------------------
async function registerAdminAccount(req, res) {
  try {
    const { name, email, password, confirmPassword, role } = req.body;
    if (!name || !name.trim() || !email || !email.trim() || !password || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Full name, valid email, and password (min 6 characters) are required.',
      });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: 'Password and Confirm Password do not match.',
      });
    }

    const targetRole = role === 'ADMIN_TEAM' ? 'ADMIN_TEAM' : 'SUPER_ADMIN';
    const cleanEmail = email.trim().toLowerCase();

    const dup = await db.query('SELECT id FROM admins WHERE LOWER(email) = $1;', [cleanEmail]);
    if (dup.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An admin account with this email already exists.',
      });
    }

    const cntRes = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE role = 'SUPER_ADMIN') AS super_cnt,
        COUNT(*) FILTER (WHERE role != 'SUPER_ADMIN') AS team_cnt
      FROM admins;
    `);
    const superCount = parseInt(cntRes.rows[0].super_cnt, 10) || 0;
    const teamCount = parseInt(cntRes.rows[0].team_cnt, 10) || 0;

    if (targetRole === 'SUPER_ADMIN' && superCount >= 3) {
      return res.status(400).json({
        success: false,
        message: 'Seat limit reached: Maximum 3 Super Admin accounts allowed.',
      });
    }
    if (targetRole === 'ADMIN_TEAM' && teamCount >= 10) {
      return res.status(400).json({
        success: false,
        message: 'Seat limit reached: Maximum 10 Admin Team accounts allowed.',
      });
    }

    const hash = await bcrypt.hash(password, 10);

    const ins = await db.query(
      `INSERT INTO admins (full_name, email, password_hash, role, status, last_login_at, actions_count)
       VALUES ($1, $2, $3, $4, 'ACTIVE', NOW(), 1)
       RETURNING id, full_name, email, role;`,
      [name.trim(), cleanEmail, hash, targetRole]
    );

    const admin = ins.rows[0];
    const token = jwt.sign(
      { id: admin.id, email: admin.email, full_name: admin.full_name, role: targetRole },
      ADMIN_JWT_SECRET,
      { expiresIn: '24h' }
    );

    req.admin = { id: admin.id, full_name: admin.full_name, role: targetRole };
    await writeAudit(req, 'ADMIN_ACCOUNT_CREATED', 'admins', `${admin.email} (${targetRole})`, 'SUCCESS');

    return res.status(201).json({
      success: true,
      message: `${targetRole === 'SUPER_ADMIN' ? 'Super Admin' : 'Admin Team'} account created successfully.`,
      token,
      user: {
        id: admin.id,
        name: admin.full_name,
        email: admin.email,
        role: targetRole,
      },
    });
  } catch (err) {
    console.error('Error in registerAdminAccount:', err);
    return res.status(500).json({ success: false, message: err.detail || 'Failed to create admin account.' });
  }
}

// -----------------------------------------------------------------------------
// 1. ADMIN LOGIN — EMAIL + PASSWORD (NO OTP REQUIRED FOR PHASE 1)
// -----------------------------------------------------------------------------
async function adminLogin(req, res) {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Admin email and password are required.',
      });
    }

    const cleanEmail = email.trim().toLowerCase();

    const adminRes = await db.query(
      'SELECT id, full_name, email, password_hash, role, status FROM admins WHERE LOWER(email) = $1;',
      [cleanEmail]
    );

    if (adminRes.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid admin email or password.',
      });
    }

    const admin = adminRes.rows[0];

    if (admin.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        message: 'This admin account is currently inactive. Contact Super Admin.',
      });
    }

    let isMatch = false;
    if (admin.password_hash && (admin.password_hash.startsWith('$2b$') || admin.password_hash.startsWith('$2a$'))) {
      isMatch = await bcrypt.compare(password, admin.password_hash);
    } else {
      isMatch = password === admin.password_hash;
    }

    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid admin email or password.',
      });
    }

    const normalizedRole = admin.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN_TEAM';

    const token = jwt.sign(
      {
        id: admin.id,
        email: admin.email,
        full_name: admin.full_name,
        role: normalizedRole,
      },
      ADMIN_JWT_SECRET,
      { expiresIn: '24h' }
    );

    await db.query('UPDATE admins SET last_login_at = NOW() WHERE id = $1;', [admin.id]);
    req.admin = { id: admin.id, full_name: admin.full_name, role: normalizedRole };
    await writeAudit(req, 'ADMIN_LOGIN', 'admins', admin.email, 'SUCCESS');

    return res.status(200).json({
      success: true,
      message: 'Admin signed in successfully',
      token,
      user: {
        id: admin.id,
        name: admin.full_name,
        email: admin.email,
        role: normalizedRole,
      },
    });
  } catch (err) {
    console.error('Error in adminLogin:', err);
    return res.status(500).json({ success: false, message: 'Internal server error during admin sign-in.' });
  }
}

// -----------------------------------------------------------------------------
// 2. GET CURRENT ADMIN PROFILE
// -----------------------------------------------------------------------------
async function getAdminProfile(req, res) {
  try {
    const resAdmin = await db.query(
      'SELECT id, full_name, email, role, status, last_login_at, actions_count FROM admins WHERE id = $1;',
      [req.admin.id]
    );

    if (resAdmin.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Admin profile not found.' });
    }

    const a = resAdmin.rows[0];
    return res.status(200).json({
      success: true,
      user: {
        id: a.id,
        name: a.full_name,
        email: a.email,
        role: a.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'ADMIN_TEAM',
        status: a.status,
      },
    });
  } catch (err) {
    console.error('Error in getAdminProfile:', err);
    return res.status(500).json({ success: false, message: 'Internal server error fetching admin profile.' });
  }
}

module.exports = {
  getSetupStatus,
  registerAdminAccount,
  adminLogin,
  getAdminProfile,
};
