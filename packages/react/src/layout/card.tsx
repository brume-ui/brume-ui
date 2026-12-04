import type { Tone } from '@brume-ui/brume-schema';
import { ChevronDown } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { cn } from '../cn';
import { FOCUS_RING } from '../components/focus';
import { TONE_BORDER } from '../components/tone-styles';
import { useBrume } from '../provider';

export interface CardProps {
  title?: string;
  description?: string;
  children: ReactNode;
  padding?: 'md' | 'none';
  /** No inner padding (for a table); same as `padding="none"`. */
  flush?: boolean;
  /** A bar of the tone along the top edge. */
  tone?: Tone;
  /** A toggle in the title bar; needs a `title`. Children mount on first expand, then stay mounted. */
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  /** Right of the title: buttons, a dropdown, a modal trigger. */
  tools?: ReactNode;
}

const TITLE = 'br:text-[15px] br:leading-6 br:font-semibold br:text-text';

function CollapseToggle({
  title,
  expanded,
  controls,
  onToggle,
}: {
  title?: string;
  expanded: boolean;
  controls: string;
  onToggle(): void;
}) {
  const { t } = useBrume();
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      aria-label={title ? undefined : t('card.toggle')}
      onClick={onToggle}
      className={cn(
        'br:inline-flex br:min-w-0 br:items-center br:gap-2 br:rounded-input br:text-start',
        TITLE,
        FOCUS_RING,
      )}
    >
      <ChevronDown
        aria-hidden="true"
        className={cn(
          'br:size-4 br:shrink-0 br:text-text-muted br:transition-transform br:duration-fast br:motion-reduce:transition-none',
          !expanded && 'br:-rotate-90',
        )}
      />
      {title ? <span className="br:min-w-0 br:wrap-anywhere">{title}</span> : null}
    </button>
  );
}

export function Card({
  title,
  description,
  children,
  padding = 'md',
  flush = false,
  tone,
  collapsible = false,
  defaultCollapsed = false,
  tools,
}: CardProps) {
  const bodyId = useId();
  const [collapsed, setCollapsed] = useState(collapsible && defaultCollapsed);
  // Not mounted until first shown (a collapsed card may hold a heavy table), then kept.
  const [shown, setShown] = useState(!(collapsible && defaultCollapsed));
  const pad = flush ? 'none' : padding;
  const hasHeader = Boolean(title || description || tools || collapsible);
  const plain = !description && !tools && !collapsible;

  function toggle() {
    if (collapsed) setShown(true);
    setCollapsed(!collapsed);
  }

  return (
    <section
      data-tone={tone}
      className={cn(
        'br:overflow-hidden br:rounded-card br:bg-surface br:[--br-table-header-bg:var(--br-surface)] br:shadow-flat br:transition-shadow br:duration-base br:ease-out br:hover:shadow-row',
        tone && cn('br:border-t-[3px]', TONE_BORDER[tone]),
      )}
    >
      {hasHeader && plain ? (
        <h2 className={cn(TITLE, pad === 'md' ? 'br:px-5 br:pt-5' : 'br:px-5 br:py-4')}>{title}</h2>
      ) : hasHeader ? (
        <div
          className={cn(
            'br:flex br:flex-wrap br:items-start br:justify-between br:gap-x-3 br:gap-y-2',
            pad === 'md' ? 'br:px-5 br:pt-5' : 'br:px-5 br:py-4',
          )}
        >
          <div className="br:min-w-0 br:flex-1">
            {collapsible ? (
              <h2>
                <CollapseToggle
                  title={title}
                  expanded={!collapsed}
                  controls={bodyId}
                  onToggle={toggle}
                />
              </h2>
            ) : title ? (
              <h2 className={TITLE}>{title}</h2>
            ) : null}
            {description ? (
              <p className="br:mt-0.5 br:text-sm br:text-text-muted">{description}</p>
            ) : null}
          </div>
          {tools ? (
            <div className="br:flex br:flex-wrap br:items-center br:gap-2">{tools}</div>
          ) : null}
        </div>
      ) : null}
      <div
        id={bodyId}
        hidden={collapsed}
        className={cn(pad === 'md' && 'br:p-5', hasHeader && pad === 'md' && 'br:pt-3')}
      >
        {shown ? children : null}
      </div>
    </section>
  );
}
