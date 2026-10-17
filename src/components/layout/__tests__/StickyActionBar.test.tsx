import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StickyActionBar } from '../StickyActionBar';
import { Button } from '../../common/Button';

afterEach(() => cleanup());

describe('StickyActionBar', () => {
  it('sits above the bottom nav on phones and becomes a sticky card from lg', () => {
    render(<StickyActionBar><Button>Save Settings</Button></StickyActionBar>);
    const bar = screen.getByTestId('sticky-action-bar');
    expect(bar.className).toContain('fixed');
    expect(bar.className).toContain('inset-x-0');
    expect(bar.className).toContain('z-40');
    expect(bar.className).toContain('border-t');
    expect(bar.className).toContain('bg-white');
    expect(bar.className).toContain('bottom-[calc(4rem+env(safe-area-inset-bottom,0px))]');
    expect(bar.className).toContain('lg:sticky');
    expect(bar.className).toContain('lg:bottom-4');
    expect(bar.className).toContain('lg:rounded-xl');
    expect(bar.className).toContain('lg:shadow-lg');
  });

  it('renders its own 80px phone spacer that is hidden from lg', () => {
    const { container } = render(<StickyActionBar><Button>Save</Button></StickyActionBar>);
    const spacer = container.querySelector('[aria-hidden="true"].h-20') as HTMLElement;
    expect(spacer).toBeTruthy();
    expect(spacer.className).toContain('lg:hidden');
  });

  it('puts children in an ActionRow and shows the optional note', () => {
    render(<StickyActionBar note="Unsaved changes"><Button>Save</Button><Button variant="secondary">Go to Registration</Button></StickyActionBar>);
    const row = screen.getByRole('button', { name: 'Save' }).parentElement as HTMLElement;
    expect(row.hasAttribute('data-action-row')).toBe(true);
    expect(screen.getByText('Unsaved changes')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Go to Registration' })).toBeTruthy();
  });

  it('renders nothing (bar and spacer) when visible is false', () => {
    const { container } = render(<StickyActionBar visible={false}><Button>Save</Button></StickyActionBar>);
    expect(container.firstChild).toBeNull();
  });
});
