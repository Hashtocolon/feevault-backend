import type {Tone} from '../theme';

/** ₹ amount in Indian digit grouping, without paise when whole. */
export function inr(amount: number | null | undefined) {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return '—';
  }
  const sign = amount < 0 ? '−' : '';
  return `${sign}₹${Math.abs(amount).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
  })}`;
}

export function percent(value: number | null | undefined) {
  return value === null || value === undefined ? '—' : `${value}%`;
}

/** UNDER_REVIEW → "Under review". */
export function label(code: string | null | undefined) {
  if (!code) {
    return '—';
  }
  const words = code.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** 2026-11-30 or an ISO time → "30 Nov 2026". */
export function shortDate(value: string | null | undefined) {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
}

const okWords = [
  'VERIFIED',
  'VALID',
  'ACTIVATED',
  'PAID',
  'ONLINE',
  'IN_RANGE',
  'COMPLETED',
  'HEALTHY',
  'ACTIVE',
  'AVAILABLE',
];
const badWords = [
  'REJECTED',
  'EXPIRED',
  'FAILED',
  'ON_HOLD',
  'OUT_OF_RANGE',
  'OFFLINE',
  'ACTION_REQUIRED',
];

/** Pill colour for a backend status code. */
export function statusTone(status: string | null | undefined): Tone {
  if (!status) {
    return 'neutral';
  }
  if (okWords.includes(status)) {
    return 'ok';
  }
  if (badWords.includes(status)) {
    return 'bad';
  }
  return 'warn';
}
