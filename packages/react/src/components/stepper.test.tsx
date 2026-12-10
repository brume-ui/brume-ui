import { fireEvent, render, screen } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryAdapter } from '../memory-adapter';
import { BrumeProvider } from '../provider';
import { Stepper, type StepperStep } from './stepper';

const STEPS: StepperStep[] = [
  { key: 'type', title: '帳號類型', state: 'done', reachable: true },
  { key: 'company', title: '公司資料', state: 'current', reachable: true },
  { key: 'contact', title: '聯絡方式', state: 'error', reachable: true },
  { key: 'confirm', title: '確認', state: 'upcoming', reachable: false },
];

function setup(steps = STEPS, onSelect = vi.fn()) {
  const view = render(
    <BrumeProvider adapter={createMemoryAdapter()}>
      <Stepper steps={steps} onSelect={onSelect} />
    </BrumeProvider>,
  );
  return { ...view, onSelect };
}

/** The wide list: the one that is always rendered (the compact list is closed). */
function wide() {
  return screen.getAllByRole('list')[0] as HTMLElement;
}

describe('Stepper', () => {
  it('renders every state', () => {
    setup();
    const items = wide().querySelectorAll('li');
    expect(items).toHaveLength(4);
    expect(items[0]?.getAttribute('data-state')).toBe('done');
    expect(items[1]?.getAttribute('data-state')).toBe('current');
    expect(items[2]?.getAttribute('data-state')).toBe('error');
    expect(items[3]?.getAttribute('data-state')).toBe('upcoming');
  });

  it('marks the current step with aria-current="step"', () => {
    setup();
    const current = wide().querySelectorAll('[aria-current="step"]');
    expect(current).toHaveLength(1);
    expect(current[0]?.textContent).toContain('公司資料');
  });

  it('marks an errored step with an icon and screen-reader text', () => {
    setup();
    const error = wide().querySelectorAll('li')[2] as HTMLElement;
    expect(error.querySelector('svg')).toBeTruthy();
    expect(error.textContent).toContain('（有錯誤）');
    expect(error.querySelector('.br\\:sr-only')).toBeTruthy();
  });

  it('does not make an unreachable step clickable', () => {
    const { onSelect } = setup();
    const item = (wide().querySelectorAll('li')[3] as HTMLElement).firstElementChild as HTMLElement;
    expect(item.tagName).not.toBe('BUTTON');
    expect(item.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(item);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('selects a reachable step on click and on the keyboard', () => {
    const { onSelect } = setup();
    const buttons = wide().querySelectorAll('button');
    expect(buttons).toHaveLength(3);
    fireEvent.click(buttons[0] as HTMLElement);
    expect(onSelect).toHaveBeenLastCalledWith('type');
    // A native button turns Enter and Space into a click; confirm it is focusable and typed.
    const third = buttons[2] as HTMLButtonElement;
    third.focus();
    expect(document.activeElement).toBe(third);
    expect(third.type).toBe('button');
    fireEvent.click(third);
    expect(onSelect).toHaveBeenLastCalledWith('contact');
  });

  it('shows the compact line under zh-TW', () => {
    setup();
    expect(screen.getByText('第 2／4 步：公司資料')).toBeTruthy();
  });

  it('shows the compact line in English', () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()} locale="en">
        <Stepper steps={STEPS} onSelect={() => {}} />
      </BrumeProvider>,
    );
    expect(screen.getByText('Step 2 of 4: 公司資料')).toBeTruthy();
  });

  it('discloses every step in the compact layout, with the same behaviour', () => {
    const { onSelect } = setup();
    const toggle = screen.getByRole('button', { name: /第 2／4 步：公司資料/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getAllByRole('list')).toHaveLength(1);
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    const lists = screen.getAllByRole('list');
    expect(lists).toHaveLength(2);
    const compact = lists[1] as HTMLElement;
    expect(compact.id).toBe(toggle.getAttribute('aria-controls'));
    expect(compact.querySelectorAll('li')).toHaveLength(4);
    expect(compact.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
    expect(compact.querySelectorAll('[aria-disabled="true"]')).toHaveLength(1);
    fireEvent.click(compact.querySelectorAll('button')[0] as HTMLElement);
    expect(onSelect).toHaveBeenLastCalledWith('type');
    // Choosing a step closes the disclosure.
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('marks a step that is both current and errored', () => {
    setup([
      { key: 'type', title: '帳號類型', state: 'current', reachable: true, error: true },
      { key: 'company', title: '公司資料', state: 'upcoming', reachable: false },
    ]);
    const item = wide().querySelectorAll('li')[0] as HTMLElement;
    expect(item.getAttribute('data-state')).toBe('current');
    expect(item.getAttribute('data-error')).toBe('true');
    expect(item.querySelector('[aria-current="step"]')).toBeTruthy();
    expect(item.querySelector('svg')).toBeTruthy();
    expect(item.textContent).toContain('（有錯誤）');
  });

  it('shows an error marker on the collapsed compact toggle when any step has an error', () => {
    setup([
      { key: 'type', title: '帳號類型', state: 'done', reachable: true, error: true },
      { key: 'company', title: '公司資料', state: 'current', reachable: true },
    ]);
    const toggle = screen.getByRole('button', { name: /第 2／2 步：公司資料/ });
    expect(toggle.textContent).toContain('（有錯誤）');
    expect(toggle.querySelector('[data-step-error]')).toBeTruthy();
    fireEvent.click(toggle);
    // Open, the list itself carries the marks.
    expect(toggle.querySelector('[data-step-error]')).toBeNull();
  });

  it('shows no error marker on the compact toggle without errors', () => {
    setup([
      { key: 'type', title: '帳號類型', state: 'done', reachable: true },
      { key: 'company', title: '公司資料', state: 'current', reachable: true },
    ]);
    const toggle = screen.getByRole('button', { name: /第 2／2 步：公司資料/ });
    expect(toggle.textContent).not.toContain('（有錯誤）');
    expect(toggle.querySelector('[data-step-error]')).toBeNull();
  });

  it('names both step lists 「表單步驟」', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /第 2／4 步/ }));
    expect(screen.getAllByRole('list', { name: '表單步驟' })).toHaveLength(2);
  });

  it('names the step lists in English', () => {
    render(
      <BrumeProvider adapter={createMemoryAdapter()} locale="en">
        <Stepper steps={STEPS} onSelect={() => {}} />
      </BrumeProvider>,
    );
    expect(screen.getByRole('list', { name: 'Form steps' })).toBeTruthy();
  });

  it('passes axe', async () => {
    const { container } = setup();
    fireEvent.click(screen.getByRole('button', { name: /第 2／4 步/ }));
    const results = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });
});
