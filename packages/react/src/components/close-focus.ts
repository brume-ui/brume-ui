/**
 * Whether focus has to be handed back when a dialog's close auto-focus runs (Radix runs it a tick
 * after the content unmounted, often after a closing animation). Focus is lost when it is on the
 * body or a removed element, inside the dialog that is closing (`closing`: the event's own
 * container), or inside another dialog that is itself closing (Radix marks it
 * `data-state="closed"` while it fades out): a confirm answered from inside this dialog still holds
 * focus as this dialog finishes closing, and that focus is about to vanish with it. Focus inside a
 * dialog that is open (one that replaced this one, or the next queued confirm) is not lost.
 */
export function focusIsLost(closing: EventTarget | null): boolean {
  const now = document.activeElement;
  if (!now || now === document.body || !now.isConnected) return true;
  if (closing instanceof Node && closing.contains(now)) return true;
  return (
    now.closest(
      '[role="dialog"][data-state="closed"], [role="alertdialog"][data-state="closed"]',
    ) !== null
  );
}
