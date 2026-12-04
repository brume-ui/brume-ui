import type { Tone } from '@brume-ui/brume-schema';
import type { ReactNode } from 'react';
import { cn } from '../cn';
import { TONE_BORDER } from './tone-styles';

export interface CalloutProps {
  tone: Tone;
  title?: string;
  children?: ReactNode;
}

/** A lighter note than Alert: a coloured bar on the start side, no fill, no border. */
export function Callout({ tone, title, children }: CalloutProps) {
  return (
    <div
      role="note"
      data-tone={tone}
      className={cn(
        'br:grid br:gap-1 br:border-s-4 br:py-1 br:ps-4 br:text-sm br:text-text',
        TONE_BORDER[tone],
      )}
    >
      {title ? <p className="br:font-medium">{title}</p> : null}
      {children}
    </div>
  );
}
