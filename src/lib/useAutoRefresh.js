import { useEffect, useRef } from 'react';

export function useAutoRefresh(fn, intervalMs = 10000) {
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    const run = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fnRef.current();
    };
    run();
    const timer = setInterval(run, intervalMs);
    window.addEventListener('focus', run);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', run);
    };
  }, [intervalMs]);
}
