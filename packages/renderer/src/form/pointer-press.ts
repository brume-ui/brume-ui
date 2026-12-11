/**
 * Runs work that changes the layout (a field's blur validation) only once a pointer press is over.
 *
 * A press moves focus on pointer down, before the click: on a button (儲存, 取消, a toolbar
 * button) the field being left blurs then, its error and the error summary render, and the button
 * moves out from under the pointer before it is released, so the click is lost. Deferring the
 * blur's validation until the press has ended (after its click) keeps the layout still for the
 * whole press. A blur without a press (Tab, programmatic focus) runs at once.
 *
 * Only a primary-button press by the primary pointer counts, and only that pointer's release
 * ends it. A release the document never sees (a native select's popup, a context menu, the window
 * losing focus) must not keep validation waiting: a key press, a context menu, a pointer moving or
 * going down with no button held, and window blur also end the press.
 */

/** The pointerId of the press in progress, or null. */
let pressId: number | null = null;
let pending: Array<() => void> = [];
let installed = false;

function release() {
  if (pressId === null) return;
  pressId = null;
  // pointerup, mouseup and click of one press are dispatched in the same task: run after them.
  setTimeout(() => {
    if (pressId !== null) return;
    const run = pending;
    pending = [];
    for (const fn of run) fn();
  }, 0);
}

function onPointerDown(event: PointerEvent) {
  if (event.buttons === 0) release();
  // A new primary press replaces any earlier one whose release went unseen.
  if (event.isPrimary && event.button === 0) pressId = event.pointerId;
}

function onPointerEnd(event: PointerEvent) {
  if (event.pointerId === pressId) release();
}

function onPointerMove(event: PointerEvent) {
  if (event.buttons === 0) release();
}

/** Starts watching pointer presses (idempotent; a no-op without a document). */
export function watchPointerPresses(): void {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('pointerup', onPointerEnd, true);
  document.addEventListener('pointercancel', onPointerEnd, true);
  document.addEventListener('pointermove', onPointerMove, true);
  document.addEventListener('keydown', release, true);
  document.addEventListener('contextmenu', release, true);
  window.addEventListener('blur', release);
}

/** Whether a primary pointer press is in progress (between its pointer down and its release). */
export function pointerPressInProgress(): boolean {
  return pressId !== null;
}

/** Runs `fn` now, or after the current pointer press (and its click) when one is in progress. */
export function afterPointerPress(fn: () => void): void {
  if (pressId === null) {
    fn();
    return;
  }
  pending.push(fn);
}

/** Tests only: forget any press in progress and drop work waiting for it. */
export function resetPointerPressForTests(): void {
  pressId = null;
  pending = [];
}
