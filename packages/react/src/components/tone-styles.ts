import type { Tone } from '@brume-ui/brume-schema';

/** The accent colour of each tone, as a `border-*` class (a card's top bar, a callout's side bar). */
export const TONE_BORDER: Record<Tone, string> = {
  neutral: 'br:border-border-strong',
  accent: 'br:border-accent',
  success: 'br:border-success',
  warning: 'br:border-warning',
  danger: 'br:border-danger',
  info: 'br:border-info',
};
