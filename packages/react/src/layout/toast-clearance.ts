/**
 * The toaster reads one variable on <html>, so every bar stuck to the bottom (a form's footer, the
 * batch actions) reports its own clearance here and the largest wins: one that unmounts (a modal
 * form closing over a page form, or the old page of a transition) never clears or overwrites the
 * value another still needs.
 */
const clearances = new Map<object, number>();

function sync() {
  const style = document.documentElement.style;
  if (clearances.size === 0) style.removeProperty('--br-toast-clearance');
  else style.setProperty('--br-toast-clearance', `${Math.max(...clearances.values())}px`);
}

/** Keeps toasts `px` above the bottom edge until the returned function is called. */
export function reserveToastClearance(px: number): () => void {
  const key = {};
  clearances.set(key, px);
  sync();
  return () => {
    clearances.delete(key);
    sync();
  };
}
