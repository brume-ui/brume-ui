import { Check, Copy } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '../cn';
import { useBrume } from '../provider';
import { FOCUS_RING } from './focus';

export interface CodeBlockProps {
  code: string;
  /** A label only: the code is not highlighted. */
  language?: string;
  lineNumbers?: boolean;
}

type CopyState = 'idle' | 'copied' | 'failed';

/** A monospace block with a copy button; long lines scroll sideways inside the block. */
export function CodeBlock({ code, language, lineNumbers = false }: CodeBlockProps) {
  const { t } = useBrume();
  const [copy, setCopy] = useState<CopyState>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function copyCode() {
    let next: CopyState = 'copied';
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(code);
    } catch {
      next = 'failed';
    }
    setCopy(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopy('idle'), next === 'copied' ? 2000 : 5000);
  }

  // A final newline ends the last line; it does not start a new one (nor does the <pre> draw one).
  const lineCount = code.replace(/\n$/, '').split('\n').length;
  const gutter = Array.from({ length: lineCount }, (_, i) => i + 1).join('\n');

  return (
    <div className="br:overflow-hidden br:rounded-input br:border br:border-border br:bg-surface-canvas br:text-text">
      <div className="br:flex br:items-center br:justify-between br:gap-2 br:border-b br:border-border br:px-3 br:py-1">
        <span className="br:min-w-0 br:truncate br:font-mono br:text-xs br:text-text-muted">
          {language}
        </span>
        <div className="br:flex br:items-center br:gap-2">
          {/* Live region: always mounted so a screen reader hears the change. */}
          <span
            role="status"
            className={cn(
              'br:text-xs',
              copy === 'failed' ? 'br:text-danger' : 'br:text-text-muted',
            )}
          >
            {copy === 'copied' ? t('common.copied') : copy === 'failed' ? t('code.copyFailed') : ''}
          </span>
          <button
            type="button"
            onClick={copyCode}
            className={cn(
              'br:inline-flex br:h-7 br:items-center br:gap-1 br:rounded-input br:px-2 br:text-xs br:font-medium br:text-text-muted br:hover:bg-surface br:hover:text-text',
              FOCUS_RING,
            )}
          >
            {copy === 'copied' ? (
              <Check aria-hidden="true" className="br:size-3.5" />
            ) : (
              <Copy aria-hidden="true" className="br:size-3.5" />
            )}
            {t('code.copy')}
          </button>
        </div>
      </div>
      <div className="br:flex">
        {lineNumbers ? (
          <pre
            data-gutter
            aria-hidden="true"
            className="br:m-0 br:shrink-0 br:border-e br:border-border br:px-3 br:py-3 br:text-right br:font-mono br:text-[13px] br:leading-5 br:text-text-muted br:select-none"
          >
            {gutter}
          </pre>
        ) : null}
        {/* biome-ignore lint/a11y/useSemanticElements: a named, focusable scroll box (a group, not a landmark: pages hold many) */}
        <pre
          // A scroll box must be reachable by keyboard.
          role="group"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable region
          tabIndex={0}
          aria-label={t('code.label')}
          className={cn(
            'br:m-0 br:min-w-0 br:flex-1 br:overflow-x-auto br:px-3 br:py-3 br:font-mono br:text-[13px] br:leading-5',
            FOCUS_RING,
            'br:focus-visible:-outline-offset-2',
          )}
        >
          <code>{code}</code>
        </pre>
      </div>
    </div>
  );
}
