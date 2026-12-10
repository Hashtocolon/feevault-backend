const jwt = require('jsonwebtoken');
const db = require('../db');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'feevault_super_secret_jwt_key_2026';
const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET || 'feevault_admin_super_secret_key_2026';

// Helper to write immutable audit log & increment operator action count
async function writeAudit(req, action, entityType, entityId, result = 'SUCCESS') {
  try {
    const actor = req.admin || {};
    const code = `AUD-${Math.floor(10000 + Math.random() * 89999)}`;
    await db.query(
      `INSERT INTO audit_logs (log_code, actor_id, actor_type, actor_name, actor_role, action, entity_type, entity_id, ip_address, result)
       VALUES ($1, $2, 'ADMIN', $3, $4, $5, $6, $7, $8, $9);`,
      [
        code,
        actor.id || null,
        actor.full_name || actor.name || 'Admin',
        actor.role || 'ADMIN_TEAM',
        action,
        entityType,
        String(entityId || '—'),
        (req.headers['x-forwarded-for'] || req.ip || '127.0.0.1').toString().split(',')[0].trim(),
        result,
      ]
    );
    if (actor.id && result === 'SUCCESS') {
      await db.query('UPDATE admins SET actions_count = COALESCE(actions_count, 0) + 1 WHERE id = $1;', [actor.id]);
    }
  } catch (err) {
    console.error('Non-blocking audit log error:', err.message);
  }
}

// Mask helpers for ADMIN_TEAM responses
function maskAcct(v, isSuper) {
  if (!v) return '—';
  if (isSuper) return String(v);
  const digits = String(v).replace(/\D/g, '');
  return `XXXX ${digits.slice(-4) || '0000'}`;
}

function maskIfsc(v, isSuper) {
  if (!v) return '—';
  if (isSuper) return String(v);
  return `${String(v).slice(0, 4)}•••••••`;
}

// India Standard Time (IST, UTC+05:30) formatting helpers
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function formatIstDateTime(val = new Date()) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return `${new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ')} IST`;
}

function formatIstDate(val = new Date()) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// Middleware for Parent App APIs
function authenticateParent(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Access denied. Missing or invalid Authorization header.',
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired token. Please log in again.',
    });
  }
}

// Middleware for Admin Dashboard APIs
function authenticateAdmin(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Admin access denied. Missing or invalid Authorization header.',
    });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, ADMIN_JWT_SECRET);
    req.admin = decoded; // { id, email, role, full_name }
    req.isSuper = decoded.role === 'SUPER_ADMIN';
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Invalid or expired admin session. Please log in again.',
    });
  }
}

// Strict Super Admin enforcement (logs DENIED attempt in audit trail)
function requireSuperAdmin(actionName = 'RESTRICTED_ACTION') {
  return async (req, res, next) => {
    if (!req.admin) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (req.admin.role === 'SUPER_ADMIN') {
      return next();
    }
    await writeAudit(req, actionName, req.baseUrl || 'admin', req.params?.id || 'restricted', 'DENIED');
    return res.status(403).json({
      success: false,
      message: 'Permission denied. Only Super Admin (2–3 authorized members) can perform this action.',
    });
  };
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.admin) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }
    if (req.admin.role === 'SUPER_ADMIN' || allowedRoles.includes(req.admin.role)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      message: `Permission denied for role ${req.admin.role}.`,
    });
  };
}

module.exports = {
  authenticateParent,
  authenticateAdmin,
  requireSuperAdmin,
  requireRole,
  writeAudit,
  maskAcct,
  maskIfsc,
  formatIstDateTime,
  formatIstDate,
  JWT_SECRET,
  ADMIN_JWT_SECRET,
};
