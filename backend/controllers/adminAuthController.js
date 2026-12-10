const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { ADMIN_JWT_SECRET, writeAudit } = require('../middleware/auth');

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
  adminLogin,
  getAdminProfile,
};
