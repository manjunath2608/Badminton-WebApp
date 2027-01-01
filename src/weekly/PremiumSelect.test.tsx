import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PremiumSelect } from './PremiumSelect';

afterEach(cleanup);

const options = [
  { value: '', label: 'All venues', badge: '✦' },
  { value: 'Frescati', label: 'Frescati', badge: 'F', venue: 'frescati' },
  { value: 'Sundbyberg', label: 'Sundbyberg', badge: 'Su', venue: 'sundbyberg' },
];

it('opens a card menu with venue badges and a check on the selected option, then selects', () => {
  const onChange = vi.fn();
  render(
    <PremiumSelect label="Filter by venue" value="Frescati" options={options} onChange={onChange} />,
  );
  const button = screen.getByRole('button', { name: 'Filter by venue' });
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('listbox')).toBeNull();
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  const listbox = screen.getByRole('listbox', { name: 'Filter by venue' });
  expect(listbox).toBeTruthy();
  const frescati = screen.getByRole('option', { name: /Frescati/ });
  expect(frescati.getAttribute('aria-selected')).toBe('true');
  expect(frescati.querySelector('.wk-premium-check')).toBeTruthy();
  expect(frescati.querySelector('[data-venue="frescati"]')?.textContent).toBe('F');
  const sundbyberg = screen.getByRole('option', { name: /Sundbyberg/ });
  expect(sundbyberg.querySelector('[data-venue="sundbyberg"]')?.textContent).toBe('Su');
  fireEvent.click(sundbyberg);
  expect(onChange).toHaveBeenCalledWith('Sundbyberg');
  expect(screen.queryByRole('listbox')).toBeNull();
});

it('keyboard: arrows move, Enter selects, Esc closes without changing', () => {
  const onChange = vi.fn();
  render(
    <PremiumSelect label="Filter by venue" value="" options={options} onChange={onChange} />,
  );
  const button = screen.getByRole('button', { name: 'Filter by venue' });
  fireEvent.keyDown(button, { key: 'ArrowDown' });
  expect(screen.getByRole('listbox')).toBeTruthy();
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
  fireEvent.keyDown(document.activeElement!, { key: 'Enter' });
  expect(onChange).toHaveBeenCalledWith('Sundbyberg');
  expect(screen.queryByRole('listbox')).toBeNull();

  onChange.mockClear();
  fireEvent.click(button);
  fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
  expect(screen.queryByRole('listbox')).toBeNull();
  expect(onChange).not.toHaveBeenCalled();
});

it('closes on outside tap', () => {
  render(
    <div>
      <PremiumSelect label="Filter by venue" value="" options={options} onChange={() => {}} />
      <button type="button">Elsewhere</button>
    </div>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Filter by venue' }));
  expect(screen.getByRole('listbox')).toBeTruthy();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Elsewhere' }));
  expect(screen.queryByRole('listbox')).toBeNull();
});
