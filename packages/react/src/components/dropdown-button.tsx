import { ChevronDown, type LucideIcon } from 'lucide-react';
import type { Ref } from 'react';
import { isSafeHref } from '../http';
import { useBrume } from '../provider';
import { ActionMenu, type MenuAction } from './action-menu';
import { Button, type ButtonProps, type ButtonVariant } from './button';
import { isCrossOrigin } from './link';
import { Tooltip } from './tooltip';

export type DropdownButtonItem =
  | {
      type: 'link';
      label: string;
      /** The caller validates nothing: an unsafe URL (`isSafeHref`) makes the item inert. */
      href: string;
      newTab?: boolean;
      icon?: LucideIcon;
      disabled?: boolean;
    }
  | {
      /** A back-end action (or anything else) run by `onSelect`; a danger one goes last. */
      type: 'action';
      label: string;
      icon?: LucideIcon;
      tone?: 'default' | 'danger';
      disabled?: boolean;
      onSelect(): void;
    }
  | { type: 'divider' };

export interface DropdownButtonProps {
  label: string;
  icon?: LucideIcon;
  /** Default 'outline'. */
  variant?: ButtonVariant;
  /** Plain-text hint on the trigger (hover and focus). */
  tooltip?: string;
  items: DropdownButtonItem[];
}

/** Trigger that forwards the props Radix hands it (and its ref) to the Button, behind a tooltip. */
function Trigger({
  tooltip,
  ref,
  ...props
}: ButtonProps & { tooltip?: string; ref?: Ref<HTMLButtonElement> }) {
  const button = <Button {...props} ref={ref} />;
  return tooltip ? <Tooltip text={tooltip}>{button}</Tooltip> : button;
}

/**
 * A button that opens a menu of links and actions (each action item brings its own `onSelect`). Arrow keys move, Esc and an outside
 * click close it. Links to another origin, and `newTab` links, open natively (noopener).
 */
export function DropdownButton({
  label,
  icon,
  variant = 'outline',
  tooltip,
  items,
}: DropdownButtonProps) {
  const { adapter } = useBrume();

  function follow(href: string, newTab: boolean | undefined) {
    if (newTab) window.open(href, '_blank', 'noopener,noreferrer');
    else if (isCrossOrigin(href)) window.location.assign(href);
    else adapter.visit(href);
  }

  const actions: MenuAction[] = [];
  let divide = false;
  items.forEach((item, i) => {
    if (item.type === 'divider') {
      divide = actions.length > 0;
      return;
    }
    actions.push(
      item.type === 'action'
        ? {
            key: `item-${i}`,
            label: item.label,
            icon: item.icon,
            tone: item.tone,
            disabled: item.disabled,
            separatorBefore: divide,
            onSelect: item.onSelect,
          }
        : {
            key: `item-${i}`,
            label: item.label,
            icon: item.icon,
            disabled: item.disabled || !isSafeHref(item.href),
            separatorBefore: divide,
            onSelect: () => follow(item.href, item.newTab),
          },
    );
    divide = false;
  });

  return (
    <ActionMenu
      label={label}
      items={actions}
      trigger={
        <Trigger variant={variant} iconStart={icon} tooltip={tooltip}>
          {label}
          <ChevronDown aria-hidden="true" className="br:size-4 br:shrink-0" />
        </Trigger>
      }
    />
  );
}
