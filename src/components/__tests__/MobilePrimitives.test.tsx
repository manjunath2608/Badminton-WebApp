import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Button } from '../common/Button';
import { buttonClasses } from '../common/buttonStyles';
import { LinkButton } from '../common/LinkButton';
import { IconButton } from '../common/IconButton';
import { Modal } from '../common/Modal';
import { HorizontalScroller } from '../common/HorizontalScroller';
import { MAX_VISIBLE_TOASTS, ToastContainer } from '../common/Toast';
import { useToastStore } from '../../stores/toastStore';

afterEach(() => cleanup());

describe('touch-target scale', () => {
  it('Button and LinkButton share one geometry (44px md, 40px sm on phones)', () => {
    render(
      <>
        <Button>Save</Button>
        <LinkButton href="#/x">Open</LinkButton>
      </>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    const link = screen.getByRole('link', { name: 'Open' });
    expect(button.className).toContain('min-h-11');
    expect(link.className).toContain('min-h-11');
    expect(buttonClasses('secondary', 'sm')).toContain('min-h-10');
    // identical size classes for the same variant+size
    expect(link.className).toBe(buttonClasses('secondary', 'md'));
  });

  it('buttons may wrap on phones so a long label cannot widen the page', () => {
    render(<Button>Continue next live match</Button>);
    const cls = screen.getByRole('button').className;
    expect(cls).not.toMatch(/(^|\s)whitespace-nowrap/);
    expect(cls).toContain('sm:whitespace-nowrap');
  });

  it('LinkButton adds rel for new-tab links', () => {
    render(<LinkButton href="https://example.com" target="_blank">Ext</LinkButton>);
    expect(screen.getByRole('link', { name: 'Ext' }).getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('IconButton is a labelled, square 44px (or 40px dense) target', () => {
    const onClick = vi.fn();
    render(<><IconButton aria-label="Edit pair" onClick={onClick}>x</IconButton><IconButton aria-label="Remove" size="sm">x</IconButton></>);
    const edit = screen.getByRole('button', { name: 'Edit pair' });
    expect(edit.className).toContain('h-11');
    expect(edit.className).toContain('w-11');
    expect(screen.getByRole('button', { name: 'Remove' }).className).toContain('h-10');
    fireEvent.click(edit);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(edit.getAttribute('type')).toBe('button');
  });
});

describe('Modal', () => {
  it('renders a sticky footer outside the scrolling body and a labelled 44px close button', () => {
    const onClose = vi.fn();
    render(
      <Modal isOpen onClose={onClose} title="Enter Match Score" footer={<button type="button">Save Score</button>}>
        <p>body</p>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog');
    const save = screen.getByRole('button', { name: 'Save Score' });
    const body = screen.getByText('body').parentElement as HTMLElement;
    expect(dialog.contains(save)).toBe(true);
    expect(body.contains(save)).toBe(false);
    expect(body.className).toContain('overflow-y-auto');
    const close = screen.getByRole('button', { name: 'Close dialog' });
    expect(close.className).toContain('h-11');
    fireEvent.click(close);
    expect(onClose).toHaveBeenCalled();
  });

  it('locks background scroll while open and restores it on close', () => {
    const { rerender } = render(<Modal isOpen onClose={() => {}} title="t">x</Modal>);
    expect(document.body.style.overflow).toBe('hidden');
    rerender(<Modal isOpen={false} onClose={() => {}} title="t">x</Modal>);
    expect(document.body.style.overflow).toBe('');
  });
});

describe('HorizontalScroller', () => {
  const setLayout = (el: HTMLElement, layout: { scrollWidth: number; clientWidth: number; scrollLeft: number }) => {
    Object.defineProperty(el, 'scrollWidth', { configurable: true, value: layout.scrollWidth });
    Object.defineProperty(el, 'clientWidth', { configurable: true, value: layout.clientWidth });
    Object.defineProperty(el, 'scrollLeft', { configurable: true, writable: true, value: layout.scrollLeft });
  };

  it('shows a fade only on the edges that have more content', () => {
    render(<HorizontalScroller label="Tabs"><button type="button">A</button><button type="button">B</button></HorizontalScroller>);
    const strip = screen.getByRole('region', { name: 'Tabs' });
    setLayout(strip, { scrollWidth: 600, clientWidth: 300, scrollLeft: 0 });
    act(() => { fireEvent.scroll(strip); });
    expect(screen.queryByTestId('scroll-fade-left')).toBeNull();
    expect(screen.getByTestId('scroll-fade-right')).toBeTruthy();

    setLayout(strip, { scrollWidth: 600, clientWidth: 300, scrollLeft: 150 });
    act(() => { fireEvent.scroll(strip); });
    expect(screen.getByTestId('scroll-fade-left')).toBeTruthy();
    expect(screen.getByTestId('scroll-fade-right')).toBeTruthy();

    setLayout(strip, { scrollWidth: 600, clientWidth: 300, scrollLeft: 300 });
    act(() => { fireEvent.scroll(strip); });
    expect(screen.getByTestId('scroll-fade-left')).toBeTruthy();
    expect(screen.queryByTestId('scroll-fade-right')).toBeNull();
  });

  it('shows no fades when everything fits', () => {
    render(<HorizontalScroller label="Tabs"><button type="button">A</button></HorizontalScroller>);
    const strip = screen.getByRole('region', { name: 'Tabs' });
    setLayout(strip, { scrollWidth: 200, clientWidth: 300, scrollLeft: 0 });
    act(() => { fireEvent.scroll(strip); });
    expect(screen.queryByTestId('scroll-fade-left')).toBeNull();
    expect(screen.queryByTestId('scroll-fade-right')).toBeNull();
  });
});

describe('ToastContainer', () => {
  beforeEach(() => useToastStore.setState({ toasts: [] }));

  it('never stacks more than the cap and summarises the rest', () => {
    useToastStore.setState({
      toasts: Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, type: 'info' as const, message: `Toast ${i}`, duration: 0 })),
    });
    render(<ToastContainer />);
    expect(screen.getAllByRole('status').filter((el) => el.textContent?.startsWith('Toast'))).toHaveLength(MAX_VISIBLE_TOASTS);
    expect(screen.getByText(`+${6 - MAX_VISIBLE_TOASTS} more`)).toBeTruthy();
    // newest are kept
    expect(screen.getByText('Toast 5')).toBeTruthy();
    expect(screen.queryByText('Toast 0')).toBeNull();
  });

  it('dismiss buttons are labelled 44px targets', () => {
    useToastStore.setState({ toasts: [{ id: 'a', type: 'success', message: 'Saved', duration: 0 }] });
    render(<ToastContainer />);
    const dismiss = screen.getByRole('button', { name: 'Dismiss notification' });
    expect(dismiss.className).toContain('h-11');
    fireEvent.click(dismiss);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});

describe('ActionRow', () => {
  it('lays buttons out in equal phone columns, spans a trailing odd button and keeps equal columns on tablets (three or more actions)', async () => {
    const { ActionRow } = await import('../common/ActionRow');
    render(
      <ActionRow data-testid="row">
        <Button>One</Button>
        <Button>Two</Button>
        <Button>Three</Button>
      </ActionRow>,
    );
    const cls = screen.getByTestId('row').className;
    expect(cls).toContain('grid-cols-2');
    expect(cls).toContain('gap-2');
    expect(cls).toContain('[&>*:last-child:nth-child(odd)]:col-span-2');
    expect(cls).toContain('lg:w-[28rem]');
    expect(cls).toContain('[&>*]:min-w-0');
  });

  it('can stack full width and align to the end on large screens', async () => {
    const { ActionRow } = await import('../common/ActionRow');
    render(<ActionRow columns={1} align="end" data-testid="row"><Button>Only</Button></ActionRow>);
    const cls = screen.getByTestId('row').className;
    expect(cls).toContain('grid-cols-1');
    expect(cls).not.toContain('grid-cols-2');
    expect(cls).toContain('lg:justify-end');
    expect(cls).toContain('sm:flex');
  });

  it('counts through fragments so a pair of buttons keeps natural widths from sm up', async () => {
    const { ActionRow } = await import('../common/ActionRow');
    render(<ActionRow data-testid="few"><><Button>A</Button><Button>B</Button></></ActionRow>);
    expect(screen.getByTestId('few').className).toContain('sm:flex');
    cleanup();
    render(<ActionRow data-testid="many"><><Button>A</Button><Button>B</Button><Button>C</Button></></ActionRow>);
    expect(screen.getByTestId('many').className).not.toContain('sm:flex');
  });
});

describe('Modal focus handling', () => {
  it('keeps focus on an autofocused field instead of stealing it', () => {
    render(
      <Modal isOpen onClose={() => {}} title="Edit">
        <input aria-label="Name" autoFocus />
        <button type="button">Save</button>
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
  });
});
