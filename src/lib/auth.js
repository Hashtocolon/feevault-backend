// =====================================================
// Zoop Admin Panel — Real Backend Auth
// API Base: https://zoopp-backend.onrender.com/api/v1
// =====================================================

const API = import.meta.env.VITE_API_BASE_URL || 'https://zoopp-backend.onrender.com/api/v1';

const SESSION_KEY = 'zoop_session';
const ACCESS_TOKEN_KEY = 'zoop_access_token';
const REFRESH_TOKEN_KEY = 'zoop_refresh_token';

// ── Session helpers ──────────────────────────────────

export function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
}

function setSession(admin, accessToken, refreshToken) {
  const session = { name: admin.name, email: admin.email, role: admin.role, id: admin.id };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  return session;
}

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

// Use this in all protected API calls:
// headers: { 'Authorization': `Bearer ${getAccessToken()}`, 'Content-Type': 'application/json' }

export async function getAuthStatus() {
  const res = await fetch(`${API}/admin/auth/status`);
  if (!res.ok) return { hasAdmin: true };
  return res.json();
}

// ── API 1: Admin Register ────────────────────────────
// POST /api/v1/admin/auth/register
// Body: { name, email, password, confirm }

export async function signUp({ name, email, password, confirm }) {
  const res = await fetch(`${API}/admin/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: name.trim(), email: email.trim().toLowerCase(), password, confirm }),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || 'Registration failed');
  }

  return setSession(data.admin, data.accessToken, data.refreshToken);
}

// ── API 2: Admin Login ───────────────────────────────
// POST /api/v1/admin/auth/login
// Body: { email, password }

export async function signIn({ email, password }) {
  const res = await fetch(`${API}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data.message || 'Invalid email or password');
  }

  return setSession(data.admin, data.accessToken, data.refreshToken);
}

// ── Logout ───────────────────────────────────────────

export function signOut() {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

// ── Helpers ──────────────────────────────────────────

export const initials = (name = '') =>
  name.split(' ').filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || 'ZA';

