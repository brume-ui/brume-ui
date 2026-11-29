import { lazy, memo, Suspense, useMemo, useState } from 'react';
import { cn } from '../../cn';
import { useBrume } from '../../provider';
import { Button } from '../button';
import { ChunkBoundary } from '../rich-text/rich-text-editor';
import { Skeleton } from '../skeleton';

/**
 * The micromark chunk, loaded on first use. An object so tests can replace `load`; the literal
 * `import()` is what makes the bundler emit micromark as a separate chunk.
 */
export const markdownChunk = {
  load: (): Promise<{ renderMarkdown(source: string): string }> => import('./markdown-render'),
};

interface RenderedProps {
  value: string;
  className?: string;
}

/** Set by the lazy load below, before `RenderedMarkdown` first renders. */
let render: ((source: string) => string) | null = null;

/** Memoised on the source: a parent re-render with the same text must not run the parser again. */
const RenderedMarkdown = memo(function RenderedMarkdown({ value, className }: RenderedProps) {
  const html = useMemo(() => render?.(value) ?? '', [value]);
  return (
    <div
      className={cn('br-markdown', className)}
      // biome-ignore lint/security/noDangerouslySetInnerHtml: micromark output with raw HTML escaped and URLs allow-listed (see markdown-render.ts).
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

/**
 * Renders `value` through the lazy chunk. The parser's output is the only HTML (raw HTML in the
 * source is text, URLs are allow-listed), so no sanitiser or iframe is involved.
 */
export function MarkdownContent({ value, className }: RenderedProps) {
  const { t } = useBrume();
  const [attempt, setAttempt] = useState(0);
  // A new lazy component per attempt: React.lazy caches a rejected load.
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt is the retry trigger.
  const Rendered = useMemo(
    () =>
      lazy(async () => {
        render = (await markdownChunk.load()).renderMarkdown;
        return { default: RenderedMarkdown };
      }),
    [attempt],
  );
  return (
    <ChunkBoundary
      key={attempt}
      fallback={
        <div
          role="alert"
          className="br:flex br:flex-col br:items-start br:gap-2 br:text-sm br:text-text-muted"
        >
          <p>{t('markdown.previewFailed')}</p>
          <Button variant="outline" size="sm" onClick={() => setAttempt((n) => n + 1)}>
            {t('richText.retry')}
          </Button>
        </div>
      }
    >
      <Suspense
        fallback={
          <div role="status" aria-label={t('markdown.previewLoading')} className="br:grid br:gap-3">
            <Skeleton className="br:w-3/4" />
            <Skeleton className="br:w-full" />
            <Skeleton className="br:w-2/3" />
          </div>
        }
      >
        <Rendered value={value} className={className} />
      </Suspense>
    </ChunkBoundary>
  );
}

export interface MarkdownViewProps {
  /** The stored Markdown source; null or whitespace-only shows an em dash. */
  value: string | null;
  className?: string;
  id?: string;
  'aria-describedby'?: string;
}

/** Read-only Markdown: the same renderer as the editor's preview. */
export function MarkdownView({
  value,
  className,
  id,
  'aria-describedby': describedBy,
}: MarkdownViewProps) {
  const { t } = useBrume();
  if (value === null || value.trim() === '') {
    return (
      <p id={id} aria-describedby={describedBy} className="br:text-sm br:text-text-muted">
        <span aria-hidden="true">—</span>
        <span className="br:sr-only">{t('markdown.empty')}</span>
      </p>
    );
  }
  return (
    <div id={id} aria-describedby={describedBy}>
      <MarkdownContent value={value} className={className} />
    </div>
  );
}
