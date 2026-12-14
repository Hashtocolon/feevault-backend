import type {PickedFile} from '../components/fields/FileField';
import {getField} from '../state/formStore';

/** A missing or wrong value the driver must fix before the request is sent. */
export class FormError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FormError';
  }
}

/** Stops the submit with a message when the condition is false. */
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new FormError(message);
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Mobile number in the +91XXXXXXXXXX form the API expects. */
export function withCountryCode(mobile: string) {
  const digits = mobile.replace(/\D/g, '').slice(-10);
  return digits ? `+91${digits}` : '';
}

/** Reads the in-memory form values in the shapes the API expects. */
export const field = {
  text(name: string) {
    const value = getField<unknown>(name);
    return typeof value === 'string' ? value.trim() : '';
  },
  /** Text as a number, or undefined when it is empty or not a number. */
  number(name: string) {
    const raw = getField<unknown>(name);
    if (typeof raw === 'number') {
      return Number.isFinite(raw) ? raw : undefined;
    }
    const text = field.text(name).replace(',', '.');
    if (!text) {
      return undefined;
    }
    const value = Number(text);
    return Number.isFinite(value) ? value : undefined;
  },
  bool(name: string) {
    return getField<boolean>(name) === true;
  },
  /** A date field as YYYY-MM-DD in local time. */
  date(name: string) {
    const value = getField<Date | null>(name);
    return value instanceof Date
      ? `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(
          value.getDate(),
        )}`
      : undefined;
  },
  /** A date-time field as an ISO 8601 timestamp. */
  iso(name: string) {
    const value = getField<Date | null>(name);
    return value instanceof Date ? value.toISOString() : undefined;
  },
  files(name: string) {
    return getField<PickedFile[]>(name) ?? [];
  },
  file(name: string): PickedFile | undefined {
    return field.files(name)[0];
  },
};

/** Time as HH:MM, for the expense API. */
export function clockTime(date: Date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
