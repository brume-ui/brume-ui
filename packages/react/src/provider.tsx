import { createContext, type ReactNode, useContext, useMemo } from 'react';
import type { BrumeAdapter } from './adapter';
import { REQUEST_TIMEOUT_MS } from './http';
import { createTranslator, type Locale, type MessageKey, type Messages } from './i18n';

interface BrumeContextValue {
  adapter: BrumeAdapter;
  locale: Locale;
  /** See `REQUEST_TIMEOUT_MS`. */
  requestTimeoutMs: number;
  t(key: MessageKey, vars?: Record<string, string | number>): string;
}

const BrumeContext = createContext<BrumeContextValue | null>(null);

export function BrumeProvider(props: {
  adapter: BrumeAdapter;
  locale?: Locale;
  messages?: Partial<Messages>;
  /**
   * How long a lazy fragment or a dialog form may take to load before it shows the timeout error
   * with retry. Defaults to `REQUEST_TIMEOUT_MS` (30 s).
   */
  requestTimeoutMs?: number;
  children: ReactNode;
}) {
  const { adapter, locale = 'zh-TW', messages, requestTimeoutMs, children } = props;
  const timeout = requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
  const value = useMemo<BrumeContextValue>(
    () => ({
      adapter,
      locale,
      requestTimeoutMs: timeout,
      t: createTranslator(locale, messages),
    }),
    [adapter, locale, messages, timeout],
  );
  return <BrumeContext.Provider value={value}>{children}</BrumeContext.Provider>;
}

export function useBrume(): BrumeContextValue {
  const ctx = useContext(BrumeContext);
  if (!ctx) throw new Error('useBrume must be used inside <BrumeProvider>.');
  return ctx;
}

/** Internal: Field also works standalone, using the default locale without a provider. */
export function useFieldRequiredText(): string {
  return (
    useContext(BrumeContext)?.t('field.required') ?? createTranslator('zh-TW')('field.required')
  );
}
