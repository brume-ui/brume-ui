import { render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CompositeField, FormBackLink, FormPageContent, FormSection } from './form-structure';

it('names section cards and associates their description', () => {
  render(
    <FormSection id="basic" title="Basic" description="Details">
      Fields
    </FormSection>,
  );
  const region = screen.getByRole('region', { name: 'Basic' });
  expect(region.getAttribute('aria-describedby')).toBe('basic-description');
  expect(screen.getByText('Details').id).toBe('basic-description');
});
it('keeps page actions inside the bounded content column with reserved clearance', () => {
  const { container, unmount } = render(
    <FormPageContent actions={<button type="button">Save</button>}>Last field</FormPageContent>,
  );
  expect(container.querySelector('[data-form-action-clearance]')).not.toBeNull();
  expect(
    (container.querySelector('[data-form-content]') as HTMLElement).style.getPropertyValue(
      '--br-form-footer-clearance',
    ),
  ).toBe('120px');
  expect(
    screen.getByRole('button', { name: 'Save' }).closest('[data-form-content]'),
  ).not.toBeNull();
  const style = document.documentElement.style;
  expect(style.getPropertyValue('--br-toast-clearance')).toBe('120px');
  unmount();
  expect(style.getPropertyValue('--br-toast-clearance')).toBe('');
});
afterEach(() => vi.restoreAllMocks());

it('keeps the toast clear of every mounted form footer, whatever the unmount order', () => {
  // jsdom measures nothing: each footer reports the height its action declares.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const height = Number(this.querySelector<HTMLElement>('[data-h]')?.dataset.h ?? 0);
    return { height } as DOMRect;
  });
  const clearance = () => document.documentElement.style.getPropertyValue('--br-toast-clearance');
  const form = (height: number) => (
    <FormPageContent actions={<button type="button" data-h={height} />}>Fields</FormPageContent>
  );
  const page = render(form(60));
  expect(clearance()).toBe('84px');
  const modal = render(form(140));
  expect(clearance()).toBe('164px');
  // Closing the taller (later) form goes back to the page form's own clearance.
  modal.unmount();
  expect(clearance()).toBe('84px');
  const second = render(form(40));
  expect(clearance()).toBe('84px');
  // The first form leaving must not take the clearance of the one that stays.
  page.unmount();
  expect(clearance()).toBe('64px');
  second.unmount();
  expect(clearance()).toBe('');
});

it('keeps the back action a real link', () => {
  render(<FormBackLink href="/items">Back</FormBackLink>);
  expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/items');
});

it('names a composite group and preserves child error descriptions', () => {
  render(
    <CompositeField
      label="Address"
      id="address"
      description="Delivery"
      error="Check address"
      compact={<input aria-label="Zip" />}
      middle={<input aria-label="County" />}
      trailing={<input aria-label="District" />}
    >
      <input aria-label="Street" />
    </CompositeField>,
  );
  const group = screen.getByRole('group', { name: 'Address' });
  expect(group.getAttribute('aria-describedby')).toContain('address-help');
  expect(group.getAttribute('aria-describedby')).toContain('address-error');
  expect(screen.getByRole('textbox', { name: 'Street' })).toBeTruthy();
});
