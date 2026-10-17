import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Users } from 'lucide-react';
import { StatTile } from '../StatTile';

afterEach(() => cleanup());

describe('StatTile', () => {
  it('renders value, label and hint with the type tokens and the 72px minimum', () => {
    render(<StatTile data-testid="tile" label="Teams" value={8} hint="2 unchecked" />);
    const tile = screen.getByTestId('tile');
    expect(tile.tagName).toBe('DIV');
    expect(tile.className).toContain('min-h-[72px]');
    expect(tile.className).toContain('rounded-lg');
    expect(tile.className).toContain('border');
    expect(screen.getByText('8').className).toContain('type-stat');
    expect(screen.getByText('Teams').className).toContain('type-caption');
    expect(screen.getByText('2 unchecked')).toBeTruthy();
  });

  it.each([
    ['neutral', 'bg-white'],
    ['success', 'bg-emerald-50'],
    ['warning', 'bg-amber-50'],
    ['danger', 'bg-red-50'],
    ['info', 'bg-sky-50'],
  ] as const)('tone %s tints the tile', (tone, cls) => {
    render(<StatTile data-testid="t" label="L" value="1" tone={tone} />);
    expect(screen.getByTestId('t').className).toContain(cls);
  });

  it('renders as a router link with `to`', () => {
    render(<MemoryRouter><StatTile label="Teams" value={3} to="/tournament/t1/registration" icon={Users} /></MemoryRouter>);
    const link = screen.getByRole('link', { name: /Teams/ });
    expect(link.getAttribute('href')).toBe('/tournament/t1/registration');
  });

  it('renders as a button with onClick', () => {
    const onClick = vi.fn();
    render(<StatTile label="Unpaid" value={2} onClick={onClick} />);
    const button = screen.getByRole('button', { name: /Unpaid/ });
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is plain (non-interactive) otherwise', () => {
    render(<StatTile label="Courts" value="3" />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
