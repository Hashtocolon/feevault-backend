import {useCallback, useSyncExternalStore} from 'react';

/**
 * In-memory form values, keyed by the API field name from the design.
 * Nothing is written to disk, and clearForm() runs on sign out.
 */
let values: Record<string, unknown> = {};
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearForm() {
  values = {};
  notify();
}

export function useField<T>(name: string, initial: T) {
  const stored = useSyncExternalStore(subscribe, () => values[name]);
  const setValue = useCallback(
    (next: T) => {
      values = {...values, [name]: next};
      notify();
    },
    [name],
  );
  return [stored === undefined ? initial : (stored as T), setValue] as const;
}

/** Reads a value outside React, for building API requests. */
export function getField<T>(name: string): T | undefined {
  return values[name] as T | undefined;
}

/** Writes a value outside React, for example from an API response. */
export function setField(name: string, next: unknown) {
  values = {...values, [name]: next};
  notify();
}
