import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { resetPointerPressForTests } from './src/form/pointer-press';

// jsdom lacks these; Radix Select and Popover call them.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  localStorage.clear();
  // A test that fires pointerdown without pointerup must not defer validation in the next one.
  resetPointerPressForTests();
});
