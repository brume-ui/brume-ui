import { failureMessage, isSafeHref, useBrume } from '@brume-ui/brume-react';
import {
  FORM_HEADER,
  type FormPage,
  type PageEnvelope,
  SCHEMA_VERSION,
} from '@brume-ui/brume-schema';
import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Last request wins, including clear/unmount. Adapters need not support abort to be safe. A load
 * that takes longer than the provider's `requestTimeoutMs` is aborted and becomes the timeout error.
 */
export function useFormLoader() {
  const { adapter, t, requestTimeoutMs } = useBrume();
  const [page, setPage] = useState<FormPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  const active = useRef<AbortController | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stop = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = undefined;
    active.current?.abort();
  }, []);
  useEffect(
    () => () => {
      generation.current++;
      stop();
    },
    [stop],
  );
  const clear = useCallback(() => {
    generation.current++;
    stop();
    active.current = null;
    setPage(null);
    setError(null);
  }, [stop]);
  const load = useCallback(
    async (url: string) => {
      const ticket = ++generation.current;
      stop();
      const controller = new AbortController();
      active.current = controller;
      setPage(null);
      setError(null);
      timer.current = setTimeout(() => {
        if (ticket !== generation.current) return;
        // The late answer, if any, belongs to an older ticket and is dropped.
        generation.current++;
        timer.current = undefined;
        controller.abort();
        setError(t('http.timeout'));
      }, requestTimeoutMs);
      try {
        if (!isSafeHref(url)) throw new Error('unsafe');
        const res = await adapter.request<PageEnvelope>({
          method: 'get',
          signal: controller.signal,
          url,
          headers: { [FORM_HEADER]: '1' },
        });
        if (ticket !== generation.current) return;
        if (res.status < 200 || res.status >= 300) {
          setError(failureMessage(res, t));
          return;
        }
        const data = res.data;
        if (
          !data ||
          typeof data.schemaVersion !== 'string' ||
          data.schemaVersion.split('.')[0] !== SCHEMA_VERSION.split('.')[0] ||
          data.page?.type !== 'form'
        ) {
          setError(t('http.networkError'));
          return;
        }
        setPage(data.page);
      } catch {
        if (ticket === generation.current) setError(t('http.networkError'));
      } finally {
        if (ticket === generation.current) {
          clearTimeout(timer.current);
          timer.current = undefined;
        }
      }
    },
    [adapter, t, requestTimeoutMs, stop],
  );
  return { page, error, load, clear };
}
