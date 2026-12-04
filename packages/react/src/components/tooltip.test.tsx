import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Tooltip } from './tooltip';

describe('Tooltip', () => {
  it('shows on keyboard focus, describes the trigger, and Esc hides it', async () => {
    render(
      <Tooltip text="說明文字">
        <button type="button">觸發</button>
      </Tooltip>,
    );
    const trigger = screen.getByRole('button', { name: '觸發' });
    expect(screen.queryByRole('tooltip')).toBeNull();
    await act(async () => trigger.focus());
    const tip = await screen.findByRole('tooltip');
    expect(tip.textContent).toBe('說明文字');
    expect(trigger.getAttribute('aria-describedby')).toBeTruthy();
    await act(async () => {
      fireEvent.keyDown(trigger, { key: 'Escape' });
    });
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('shows on hover', async () => {
    render(
      <Tooltip text="說明">
        <button type="button">觸發</button>
      </Tooltip>,
    );
    await act(async () => {
      fireEvent.pointerMove(screen.getByRole('button'), { pointerType: 'mouse' });
    });
    expect((await screen.findByRole('tooltip')).textContent).toBe('說明');
  });

  it('renders text only, never markup', async () => {
    render(
      <Tooltip text="<b>x</b>">
        <button type="button">觸發</button>
      </Tooltip>,
    );
    await act(async () => screen.getByRole('button').focus());
    expect((await screen.findByRole('tooltip')).textContent).toBe('<b>x</b>');
    expect(document.querySelector('b')).toBeNull();
  });
});
