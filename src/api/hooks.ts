import {useFocusEffect} from '@react-navigation/native';
import {useCallback, useRef, useState} from 'react';
import {toast} from '../state/toastStore';

export function errorMessage(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : 'Something went wrong. Please try again.';
}

/**
 * Runs one submit at a time. While it runs, busy is true; a failure shows
 * its message as a toast instead of throwing.
 */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const run = useCallback(async (task: () => Promise<unknown>) => {
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    try {
      await task();
    } catch (error) {
      toast(errorMessage(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, []);

  return {busy, run};
}

/**
 * Loads data each time the screen comes into focus. Pass null as the loader
 * to skip loading, for example when there is no active trip.
 */
export function useApiData<T>(load: (() => Promise<T>) | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;
  const enabled = load !== null;

  const reload = useCallback(async () => {
    const current = loadRef.current;
    if (!current) {
      return;
    }
    setLoading(true);
    try {
      setData(await current());
      setError(null);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (enabled) {
        reload();
      }
    }, [enabled, reload]),
  );

  return {data, error, loading, reload};
}
