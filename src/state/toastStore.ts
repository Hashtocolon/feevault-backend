import {useSyncExternalStore} from 'react';

let message: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function setMessage(next: string | null) {
  message = next;
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toast(text: string) {
  clearTimeout(timer);
  setMessage(text);
  timer = setTimeout(() => setMessage(null), 2600);
}

export function useToastMessage() {
  return useSyncExternalStore(subscribe, () => message);
}
