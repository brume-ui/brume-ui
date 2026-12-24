import type { LucideIcon } from 'lucide-react';
import {
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type MouseEvent,
  type ReactNode,
  useState,
} from 'react';
import { cn } from '../cn';
import { isPlainClick } from '../layout/menu-utils';
import { useBrume } from '../provider';
import { ButtonContent, type ButtonSize, type ButtonVariant, buttonClasses } from './button';
import { FOCUS_RING } from './focus';

export interface LinkProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href' | 'className' | 'target' | 'rel'> {
  href: string;
  /** 'text' (default): underlined inline text. 'button': a pill with a Button's look. */
  variant?: 'text' | 'button';
  /** The Button look for `variant="button"`. Default 'outline'. */
  buttonVariant?: ButtonVariant;
  /** Size for `variant="button"`. Default 'sm'. */
  size?: ButtonSize;
  /** Opens in a new tab (and says so to screen readers); never goes through the adapter. */
  external?: boolean;
  iconStart?: LucideIcon;
  children: ReactNode;
}

/** True when `href` leaves this origin (an adapter visit could not load it). */
export function isCrossOrigin(href: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URL(href, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

const TEXT =
  'br:inline-flex br:max-w-full br:items-center br:gap-1 br:rounded-[4px] br:text-text br:underline br:decoration-border-strong br:underline-offset-2 br:transition-colors br:duration-fast br:hover:decoration-text';

/** True when `href` is the page at `current` with another query: a filter, not a move. */
function staysOnPage(href: string, current: string): boolean {
  const from = new URL(current, window.location.href);
  const to = new URL(href, from);
  return to.pathname === from.pathname && to.hash === '';
}

/**
 * A real `<a href>`: a plain left click on an internal link visits through the adapter, while
 * modified and middle clicks (new tab, new window) stay with the browser. External, download and
 * other-origin links are always native. The button look spins while its visit loads,
 * and keeps the scroll position when it only changes the current page's query.
 */
export function Link({
  href,
  variant = 'text',
  buttonVariant = 'outline',
  size = 'sm',
  external = false,
  iconStart: Icon,
  onClick,
  children,
  ...rest
}: LinkProps) {
  const { adapter, t } = useBrume();
  const [loading, setLoading] = useState(false);
  const button = variant === 'button';
  const native = external || rest.download !== undefined || isCrossOrigin(href);

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (native || !isPlainClick(event)) return;
    event.preventDefault();
    if (loading) return;
    if (button) {
      adapter.visit(href, {
        preserveScroll: staysOnPage(href, adapter.currentUrl()),
        onStart: () => setLoading(true),
        onFinish: () => setLoading(false),
      });
    } else adapter.visit(href);
  }

  const icon = Icon ? <Icon aria-hidden="true" className="br:size-4 br:shrink-0" /> : null;

  return (
    <a
      {...rest}
      href={href}
      onClick={handleClick}
      aria-busy={loading || undefined}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className={cn(button ? buttonClasses(buttonVariant, size) : TEXT, FOCUS_RING)}
    >
      {button ? (
        <ButtonContent loading={loading}>
          {icon}
          {children}
        </ButtonContent>
      ) : (
        <>
          {icon}
          <span className="br:truncate">{children}</span>
        </>
      )}
      {external ? <span className="br:sr-only">{t('link.newTab')}</span> : null}
    </a>
  );
}

export interface LinkButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'children'> {
  children: ReactNode;
}

/**
 * A `<button>` that looks like a text Link, for an in-page action that has no URL of its own
 * (e.g. opening a row's edit dialog from its name).
 */
export function LinkButton({ type = 'button', children, ...rest }: LinkButtonProps) {
  return (
    <button {...rest} type={type} className={cn(TEXT, 'br:cursor-pointer', FOCUS_RING)}>
      <span className="br:truncate">{children}</span>
    </button>
  );
}
