import * as RadixTooltip from '@radix-ui/react-tooltip';
import { type ReactElement, useRef, useState } from 'react';
import { cn } from '../cn';
import { POPOVER_MOTION } from '../motion/classes';

export interface TooltipProps {
  /** Plain text. */
  text: string;
  /** The one focusable element that gets the tooltip; it must forward its props and ref. */
  children: ReactElement;
}

/**
 * A short hint on hover and keyboard focus; Esc hides it. The trigger gets `aria-describedby`
 * while it shows. Text only: never markup.
 *
 * Radix closes a tooltip when anything around its trigger scrolls. Tabbing to a trigger that is
 * off screen scrolls it into view just after the hint opens, which would hide the hint from the
 * very people who reach it by keyboard. So while the trigger holds focus, only Esc, a press on the
 * trigger or blur may close it.
 */
export function Tooltip({ text, children }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const focused = useRef(false);
  // Set by Esc or a press; cleared on blur, so the next focus starts fresh.
  const dismissed = useRef(false);
  return (
    <RadixTooltip.Provider delayDuration={400}>
      <RadixTooltip.Root
        open={open}
        onOpenChange={(next) => {
          if (!next && focused.current && !dismissed.current) return;
          setOpen(next);
        }}
      >
        <RadixTooltip.Trigger
          asChild
          onFocus={() => {
            focused.current = true;
          }}
          onBlur={() => {
            focused.current = false;
            dismissed.current = false;
          }}
          onPointerDown={() => {
            dismissed.current = true;
          }}
        >
          {children}
        </RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
            onEscapeKeyDown={() => {
              dismissed.current = true;
            }}
            sideOffset={6}
            collisionPadding={8}
            className={cn(
              'br:z-50 br:max-w-[min(20rem,calc(100vw-1rem))] br:rounded-input br:bg-text br:px-2.5 br:py-1.5 br:text-xs br:wrap-anywhere br:text-surface br:[--br-origin:var(--radix-tooltip-content-transform-origin)]',
              POPOVER_MOTION,
            )}
          >
            {text}
          </RadixTooltip.Content>
        </RadixTooltip.Portal>
      </RadixTooltip.Root>
    </RadixTooltip.Provider>
  );
}
