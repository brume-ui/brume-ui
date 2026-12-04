import { useState } from 'react';

/**
 * How many times `open` has turned true. A dialog keys its lazy content by it, so every opening
 * mounts that content afresh (and fetches again) even when the closed content lingers for the
 * exit animation.
 */
export function useOpenings(open: boolean): number {
  const [seen, setSeen] = useState({ open, n: open ? 1 : 0 });
  if (seen.open !== open) {
    const next = { open, n: open ? seen.n + 1 : seen.n };
    setSeen(next);
    return next.n;
  }
  return seen.n;
}
