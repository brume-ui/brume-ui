import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Callout } from './callout';

describe('Callout', () => {
  it('is a note with an optional title and body', () => {
    render(
      <Callout tone="warning" title="注意">
        請先備份。
      </Callout>,
    );
    const note = screen.getByRole('note');
    expect(note.getAttribute('data-tone')).toBe('warning');
    expect(note.textContent).toBe('注意請先備份。');
  });

  it('renders text, not markup', () => {
    render(<Callout tone="info">{'<img src=x onerror=alert(1)>'}</Callout>);
    expect(document.querySelector('img')).toBeNull();
  });
});
