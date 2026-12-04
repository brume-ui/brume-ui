import { Button, resolveIcon, Tooltip } from '@brume-ui/brume-react';
import type { Trigger } from '@brume-ui/brume-schema';
import type { Ref } from 'react';

/** The button that opens a modal or dialog; disabled when what it would open is unusable. */
export function TriggerButton({
  trigger,
  disabled,
  onClick,
  ref,
}: {
  trigger: Trigger;
  disabled?: boolean;
  onClick(): void;
  ref?: Ref<HTMLButtonElement>;
}) {
  const button = (
    <Button
      ref={ref}
      variant={trigger.variant ?? 'secondary'}
      iconStart={trigger.icon ? resolveIcon(trigger.icon) : undefined}
      disabled={disabled}
      aria-haspopup="dialog"
      onClick={onClick}
    >
      {trigger.label}
    </Button>
  );
  return trigger.tooltip ? <Tooltip text={trigger.tooltip}>{button}</Tooltip> : button;
}
