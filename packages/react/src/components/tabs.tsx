import * as RadixTabs from '@radix-ui/react-tabs';
import { Fragment, type ReactNode, useRef } from 'react';
import { cn } from '../cn';
import { isSafeHref } from '../http';
import { isPlainClick } from '../layout/menu-utils';
import { useActiveIndicator } from '../motion/indicator';
import { useBrume } from '../provider';
import { Badge } from './badge';
import { FOCUS_RING } from './focus';
import { isCrossOrigin } from './link';
import { Tooltip } from './tooltip';

export interface TabItem {
  key: string;
  label: string;
  /** 'error': a danger dot, announced as 「（有錯誤）」 in the tab's name. A number: a count pill. */
  badge?: 'error' | number;
  /** Plain-text hint on hover and focus. */
  tooltip?: string;
  /**
   * A link item: an `<a>` that navigates, marked `aria-current="page"` while it is the `value`.
   * It never calls `onValueChange` and has no panel. A URL that fails `isSafeHref` is shown as
   * plain text.
   */
  href?: string;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onValueChange(key: string): void;
  /**
   * The panel of a tab. Every panel stays mounted (the others `hidden`), so fields in other tabs
   * keep their DOM and state, and each tab's `aria-controls` names a panel that exists.
   */
  children(key: string): ReactNode;
  /** Accessible name of the tab list. */
  label: string;
}

const TAB =
  'br:relative br:inline-flex br:h-10 br:shrink-0 br:items-center br:gap-1.5 br:border-b-2 br:border-transparent br:px-3 br:text-sm br:font-semibold br:whitespace-nowrap br:text-text-muted br:transition-colors br:duration-fast br:ease-out br:hover:text-text br:data-[state=active]:text-text br:aria-[current=page]:text-text';

function TabLabel({ item }: { item: TabItem }) {
  const { t } = useBrume();
  return (
    <>
      {item.label}
      {item.badge === 'error' ? (
        <>
          <span aria-hidden="true" className="br:size-1.5 br:rounded-full br:bg-danger" />
          <span className="br:sr-only">{t('common.hasError')}</span>
        </>
      ) : typeof item.badge === 'number' ? (
        <Badge count>{item.badge}</Badge>
      ) : null}
    </>
  );
}

function withTooltip(item: TabItem, node: ReactNode) {
  return item.tooltip ? <Tooltip text={item.tooltip}>{node as never}</Tooltip> : node;
}

/** A link item. Plain left clicks visit through the adapter; modified clicks stay native. */
function TabLink({ item, current }: { item: TabItem; current: boolean }) {
  const { adapter } = useBrume();
  const href = item.href ?? '';
  const className = cn(
    TAB,
    current && 'br:border-accent',
    FOCUS_RING,
    'br:focus-visible:-outline-offset-2',
  );
  if (!isSafeHref(href)) {
    return withTooltip(
      item,
      <span tabIndex={item.tooltip ? 0 : undefined} className={className}>
        <TabLabel item={item} />
      </span>,
    );
  }
  return withTooltip(
    item,
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={(event) => {
        if (isCrossOrigin(href) || !isPlainClick(event)) return;
        event.preventDefault();
        adapter.visit(href);
      }}
      className={className}
    >
      <TabLabel item={item} />
    </a>,
  );
}

/**
 * WAI-ARIA tabs with manual activation: arrow keys, Home and End move focus along the tabs,
 * Enter or Space selects (a panel can be a heavy form section, so focus alone does not switch).
 * An underline slides to the selected tab. Items with an `href` are links that navigate instead;
 * the caller decides which one is current through `value`, and which panels stay mounted.
 */
export function Tabs({ items, value, onValueChange, children, label }: TabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const underline = useActiveIndicator(listRef, '[role="tab"][data-state="active"]', value);
  const panels = items.filter((item) => item.href === undefined);

  return (
    <RadixTabs.Root value={value} onValueChange={onValueChange} activationMode="manual">
      <RadixTabs.List
        ref={listRef}
        aria-label={label}
        className="br:relative br:flex br:overflow-x-auto br:border-b br:border-border"
      >
        <span
          aria-hidden="true"
          style={underline.style}
          className="br:pointer-events-none br:absolute br:top-0 br:left-0 br:border-b-2 br:border-accent br:transition-[transform,width,opacity] br:duration-base br:ease-emphasized br:motion-reduce:transition-none"
        />
        {items.map((item) => (
          <Fragment key={item.key}>
            {item.href !== undefined ? (
              <TabLink item={item} current={item.key === value} />
            ) : (
              withTooltip(
                item,
                <RadixTabs.Trigger
                  value={item.key}
                  className={cn(
                    TAB,
                    // Before the underline is measured, the selected tab draws its own.
                    !underline.ready && 'br:data-[state=active]:border-accent',
                    // Drawn inside: the list scrolls horizontally and would clip an outer ring.
                    FOCUS_RING,
                    'br:focus-visible:-outline-offset-2',
                  )}
                >
                  <TabLabel item={item} />
                </RadixTabs.Trigger>,
              )
            )}
          </Fragment>
        ))}
      </RadixTabs.List>
      {panels.map((item) => (
        <RadixTabs.Content
          key={item.key}
          value={item.key}
          forceMount
          // Radix leaves force-mounted panels visible; inactive ones are hidden here.
          hidden={item.key !== value}
          className={cn('br:rounded-input br:pt-4', FOCUS_RING)}
        >
          {children(item.key)}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
