import * as RadixTooltip from '@radix-ui/react-tooltip';
import type { ReactElement } from 'react';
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
 */
export function Tooltip({ text, children }: TooltipProps) {
  return (
    <RadixTooltip.Provider delayDuration={400}>
      <RadixTooltip.Root>
        <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
        <RadixTooltip.Portal>
          <RadixTooltip.Content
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
