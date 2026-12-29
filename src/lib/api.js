import { getAccessToken, signOut } from './auth.js';

const API = import.meta.env.VITE_API_BASE_URL || 'https://zoopp-backend.onrender.com/api/v1';

export async function adminFetch(path, options = {}) {
  const token = getAccessToken();
  const res = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    signOut();
    window.location.reload();
    throw new Error('Session expired. Please sign in again.');
  }

  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    throw new Error((data && data.message) || `Request failed (${res.status})`);
  }

  return data;
}

export async function downloadAdminPdf(path, filename = 'report.pdf') {
  const token = getAccessToken();
  const res = await fetch(`${API}${path}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    throw new Error(`PDF download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const adminApi = {
  kpis: () => adminFetch('/admin/dashboard/kpis'),
  liveTrips: () => adminFetch('/admin/trips/live'),
  dispatchQueue: () => adminFetch('/admin/dispatch/queue'),
  notifications: () => adminFetch('/admin/notifications'),
  customers: () => adminFetch('/admin/customers'),
  partners: () => adminFetch('/admin/partners'),
  verificationQueue: () => adminFetch('/admin/verification/queue'),
  decideVerification: (itemId, body) =>
    adminFetch(`/admin/verification/${encodeURIComponent(itemId)}/decision`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  incidents: () => adminFetch('/admin/incidents'),
  claims: () => adminFetch('/admin/claims'),
  customerPayments: () => adminFetch('/admin/finance/customer-payments'),
  settlements: () => adminFetch('/admin/finance/settlements'),
  expenses: () => adminFetch('/admin/finance/expenses'),
  updateExpense: (id, body) =>
    adminFetch(`/admin/finance/expenses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  createPayoutBatch: (body) =>
    adminFetch('/admin/finance/payout-batches', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  devices: () => adminFetch('/admin/devices'),
  auditLogs: () => adminFetch('/admin/governance/audit-logs'),
  downloadFinanceLedgerPdf: () =>
    downloadAdminPdf('/admin/finance/summary-pdf', 'zoopp-finance-ledger.pdf'),
  downloadTripSettlementPdf: (tripId) =>
    downloadAdminPdf(
      `/admin/finance/settlements/${encodeURIComponent(tripId)}/pdf`,
      `settlement-${tripId}.pdf`,
    ),
  dedicatedContracts: () => adminFetch('/admin/dedicated/contracts'),
  assignDedicatedContract: (contractId, body) =>
    adminFetch(`/admin/dedicated/contracts/${encodeURIComponent(contractId)}/assign`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  dedicatedMis: () => adminFetch('/admin/dedicated/mis'),
  generateDedicatedMis: (body) =>
    adminFetch('/dedicated/mis/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  approveCustomerRefund: (bookingId) =>
    adminFetch(`/admin/finance/customer-payments/${encodeURIComponent(bookingId)}/approve-refund`, {
      method: 'POST',
    }),
};
