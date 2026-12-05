/**
 * Runs work that changes the layout (a field's blur validation) only once a pointer press is over.
 *
 * A press moves focus on pointer down, before the click: on a button (儲存, 取消, a toolbar
 * button) the field being left blurs then, its error and the error summary render, and the button
 * moves out from under the pointer before it is released, so the click is lost. Deferring the
 * blur's validation until the press has ended (after its click) keeps the layout still for the
 * whole press. A blur without a press (Tab, programmatic focus) runs at once.
 */

let pressed = false;
let pending: Array<() => void> = [];
let installed = false;

function release() {
  if (!pressed) return;
  pressed = false;
  // pointerup, mouseup and click of one press are dispatched in the same task: run after them.
  setTimeout(() => {
    if (pressed) return;
    const run = pending;
    pending = [];
    for (const fn of run) fn();
  }, 0);
}

/** Starts watching pointer presses (idempotent; a no-op without a document). */
export function watchPointerPresses(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (event.isPrimary) pressed = true;
    },
    true,
  );
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);
  // A press whose pointerup never reaches the document (window lost focus) must not hold work.
  window.addEventListener('blur', release);
}

/** Runs `fn` now, or after the current pointer press (and its click) when one is in progress. */
export function afterPointerPress(fn: () => void): void {
  if (!pressed) {
    fn();
    return;
  }
  pending.push(fn);
}
