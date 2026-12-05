import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterPointerPress, resetPointerPressForTests, watchPointerPresses } from './pointer-press';

/** A pointer event with the fields the tracker reads (jsdom has no PointerEvent constructor). */
function pointer(
  type: string,
  target: EventTarget,
  init: { button?: number; buttons?: number; pointerId?: number; isPrimary?: boolean } = {},
) {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    button: init.button ?? 0,
    buttons: init.buttons ?? (type === 'pointerdown' ? 1 : 0),
  });
  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  Object.defineProperty(event, 'isPrimary', { value: init.isPrimary ?? true });
  target.dispatchEvent(event);
}

describe('pointer press tracking', () => {
  let select: HTMLSelectElement;
  beforeEach(() => {
    watchPointerPresses();
    select = document.createElement('select');
    document.body.append(select);
  });
  afterEach(() => {
    select.remove();
    vi.useRealTimers();
  });

  it('defers work during a press and runs it after the release', async () => {
    const fn = vi.fn();
    pointer('pointerdown', select);
    afterPointerPress(fn);
    expect(fn).not.toHaveBeenCalled();
    pointer('pointerup', select);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fn).toHaveBeenCalledOnce();
  });

  it('a press on a native select that never sends pointerup: the next key press ends it, so a Tab blur validates at once', () => {
    pointer('pointerdown', select);
    // The select's own popup swallows the release: no pointerup reaches the document.
    select.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    const fn = vi.fn();
    afterPointerPress(fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('a press whose release was swallowed ends at the next pointer move without buttons', () => {
    pointer('pointerdown', select);
    pointer('pointermove', document.body, { buttons: 0 });
    const fn = vi.fn();
    afterPointerPress(fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it('a right-button press (and its context menu) never holds blur validation', () => {
    pointer('pointerdown', select, { button: 2, buttons: 2 });
    let fn = vi.fn();
    afterPointerPress(fn);
    expect(fn).toHaveBeenCalledOnce();
    // Even when a press was in progress, the context menu ends it.
    pointer('pointerdown', select);
    select.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    fn = vi.fn();
    afterPointerPress(fn);
    expect(fn).toHaveBeenCalledOnce();
  });

  it("a second finger's pointerup does not release the first finger's press", async () => {
    const fn = vi.fn();
    pointer('pointerdown', select, { pointerId: 7 });
    pointer('pointerdown', select, { pointerId: 8, isPrimary: false });
    afterPointerPress(fn);
    pointer('pointerup', select, { pointerId: 8, isPrimary: false });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fn).not.toHaveBeenCalled();
    pointer('pointerup', select, { pointerId: 7 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fn).toHaveBeenCalledOnce();
  });

  it('the test reset forgets a press left open by an earlier test', () => {
    pointer('pointerdown', select);
    resetPointerPressForTests();
    const fn = vi.fn();
    afterPointerPress(fn);
    expect(fn).toHaveBeenCalledOnce();
  });
});
