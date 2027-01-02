import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Leaderboard } from './Statistics';
import { clubStats, playerKey, recentActivity } from './club';
import { MemberDirectory } from './MemberDirectory';
import { SessionEditor } from './SessionEditor';
import { SessionRoster } from './SessionRoster';
import { mockViewportWidth } from '../test/matchMedia';
import type { Session } from './schedule';

const session: Session = {
  startsAt: '2026-11-29T15:00',
  duration: '2hrs',
  venue: 'Frescati',
  courts: '2',
  players: 'Ada, Bo',
  capacity: 3,
  cancelled: false,
  notes: '',
  revision: 4,
};
const stats = clubStats(
  { game: session },
  {
    [playerKey('Charlie')]: { name: 'Charlie', tier: 'L3' },
  },
);
const base = {
  id: 'game',
  session,
  directory: stats.directory,
  members: {},
  statuses: {},
  fee: 10000,
};
afterEach(cleanup);

describe('weekly session controls', () => {
  it('shows current directory levels on roster and waitlist rows, including unassigned players', () => {
    const members = {
      [playerKey('ADA')]: { name: 'ADA', tier: 'L3' },
      [playerKey('Charlie')]: {
        name: 'Charlie',
        tier: 'L8+',
        removed: true as const,
      },
    };
    const game = { ...session, waitlist: 'Charlie' };
    const props = { ...base, members, session: game };
    const { rerender } = render(<SessionRoster {...props} />);
    const row = (name: string) => within(screen.getByText(name).closest('li')!);
    expect(row('Ada').getByText('L3').title).toBe('Rally Masters');
    expect(row('Bo').getByText('Unassigned')).toBeTruthy();
    expect(row('Charlie').getByText('L8+')).toBeTruthy();
    rerender(
      <SessionRoster
        {...props}
        members={{
          ...members,
          [playerKey('Ada')]: { name: 'Ada', tier: 'L6' },
        }}
      />,
    );
    expect(row('Ada').getByText('L6').title).toBe('Shuttle Strikers');
  });

  it('opens unpaid on phones and lets the owner inspect paid players and the waitlist independently', async () => {
    const restore = mockViewportWidth(402);
    try {
      const save = vi.fn().mockResolvedValue(undefined);
      const payment = vi.fn();
      const remove = vi.fn().mockResolvedValue(undefined);
      render(
        <SessionRoster
          {...base}
          session={{ ...session, waitlist: 'Charlie' }}
          statuses={{ game: { [playerKey('Bo')]: 'paid' } }}
          removalPayments={{
            [playerKey('Bo')]: {
              name: 'Bo',
              status: 'paid',
              method: 'external',
              amount: 10000,
            },
          }}
          onRemovePlayer={remove}
          onSave={save}
          onConfirmPayment={payment}
        />,
      );
      const groups = screen.getByRole('group', { name: 'Roster groups' });
      expect(
        within(groups)
          .getByRole('button', { name: 'Unpaid 1' })
          .getAttribute('aria-pressed'),
      ).toBe('true');
      expect(
        screen.queryByRole('button', { name: 'Cancel booking for Bo' }),
      ).toBeNull();
      fireEvent.click(within(groups).getByRole('button', { name: 'Paid 1' }));
      fireEvent.click(
        screen.getByRole('button', { name: 'Cancel booking for Bo' }),
      );
      const dialog = screen.getByRole('dialog', {
        name: 'Cancel Bo’s booking?',
      });
      expect(remove).not.toHaveBeenCalled();
      fireEvent.click(
        within(dialog).getByRole('button', { name: 'Keep booking' }),
      );
      expect(save).not.toHaveBeenCalled();
      fireEvent.click(
        screen.getByRole('button', { name: 'Cancel booking for Bo' }),
      );
      fireEvent.click(screen.getByLabelText('User cancellation'));
      fireEvent.click(screen.getByRole('button', { name: 'Add to prepaid' }));
      await screen.findByText(/Bo removed.*added to prepaid/);
      expect(remove).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Bo', refundAmount: 10000 }),
        'prepaid',
      );
      expect(save).not.toHaveBeenCalled();
      expect(payment).not.toHaveBeenCalled();
      fireEvent.click(
        within(groups).getByRole('button', { name: 'Waitlist 1' }),
      );
      expect(screen.getByRole('button', { name: 'Promote' })).toBeTruthy();
    } finally {
      restore();
    }
  });
  it('shows the ranking window, dated venue list and player signup fractions', () => {
    const activity = recentActivity(
      { a: session, b: { ...session, venue: 'Sollentuna', players: 'Ada' } },
      {},
      Date.parse('2026-11-30T08:00Z'),
    );
    render(<Leaderboard activity={activity} />);
    expect(screen.getByText(/2 of 20 completed sessions/)).toBeTruthy();
    expect(screen.getByText('Sollentuna')).toBeTruthy();
    expect(
      within(screen.getByText('Ada').closest('li')!).getByText('2 / 2'),
    ).toBeTruthy();
    expect(
      within(screen.getByText('Bo').closest('li')!).getByText('1 / 2'),
    ).toBeTruthy();
  });
  it('renders complete independently scrollable roster and ranking lists', () => {
    const players = Array.from(
      { length: 12 },
      (_, i) => 'Player ' + String(i + 1).padStart(2, '0'),
    ).join(', ');
    const full = { ...session, courts: '6,7,8,9', capacity: 19, players };
    const activity = recentActivity(
      { game: full },
      {},
      Date.parse('2026-11-30T09:00Z'),
    );
    render(
      <>
        <SessionRoster {...base} session={full} />
        <Leaderboard activity={activity} />
      </>,
    );
    expect(screen.getByText(/12 of 20 places taken · 8 spots left/)).toBeTruthy();
    const group = screen.getByRole('heading', {
      name: /Unpaid/,
    }).parentElement!;
    const roster = within(group).getByRole('list', { name: /Unpaid/i });
    const ranking = screen.getByRole('list', { name: 'ranked players' });
    for (const list of [roster, ranking]) {
      expect(within(list).getAllByRole('listitem')).toHaveLength(12);
      expect(list.tabIndex).toBe(0);
    }
  });
  it('adds a typed new name directly to an imported Friday roster, retaining the name after a failed save', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(Error('Save interrupted'))
      .mockResolvedValue(undefined);
    render(
      <SessionRoster
        {...base}
        id="sheet-4"
        session={{ ...session, startsAt: '2026-11-27T18:00', capacity: 19 }}
        onSave={save}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    const field = screen.getByRole('textbox', {
      name: 'Find or create a player',
    });
    fireEvent.change(field, { target: { value: ' RK ' } });
    const submit = screen.getByRole('button', { name: 'Add RK to roster' });
    fireEvent.click(submit);
    await screen.findByText('Save interrupted');
    expect((field as HTMLInputElement).value.trim()).toBe('RK');
    fireEvent.click(submit);
    await screen.findByText('1 player added to the roster.');
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0]).toMatchObject({
      players: 'Ada, Bo, RK',
      revision: 5,
    });
    expect(Object.values(save.mock.calls[1][0].signups)).toEqual([
      { name: 'RK', at: expect.any(Number) },
    ]);
  });
  it('guards duplicate and partial search text and preserves the spelling of a known player', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(<SessionRoster {...base} onSave={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    const field = screen.getByRole('textbox', {
      name: 'Find or create a player',
    });
    fireEvent.change(field, { target: { value: ' ADA ' } });
    expect(
      screen.getByText('Already on this session’s roster or waitlist.'),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('button', { name: 'Add to roster' })
        .hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.change(field, { target: { value: 'Ch' } });
    expect(
      screen
        .getByRole('button', { name: 'Add to roster' })
        .hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.change(field, { target: { value: 'cHarLie' } });
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Charlie to roster' }),
    );
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0].players).toBe('Ada, Bo, Charlie');
  });
  it('suggests frequent available players and searches beyond the quick picks on a full roster', () => {
    const directory = [
      'Ada',
      'Bo',
      'C',
      'D',
      'E',
      'F',
      'G',
      'H',
      'I',
      'J',
      'K',
    ].map((name, sessions) => ({ name, tier: '', sessions }));
    render(
      <SessionRoster
        {...base}
        session={{
          ...session,
          courts: '1',
          players: 'Ada, Bo, C, D, K',
          waitlist: 'J',
        }}
        directory={directory}
        onSave={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    const form = within(screen.getByRole('form', { name: 'Add players' }));
    const matches = () =>
      within(form.getByRole('group', { name: 'Matching players' }));
    expect(form.getByText('Roster full')).toBeTruthy();
    expect(
      form
        .getByRole('button', { name: 'Waitlist' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(
      matches()
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['I', 'H', 'G', 'F']);
    fireEvent.change(form.getByRole('textbox'), { target: { value: 'E' } });
    expect(matches().getByRole('button', { name: 'E' })).toBeTruthy();
    fireEvent.click(form.getByRole('button', { name: 'Clear player search' }));
    fireEvent.click(form.getByRole('button', { name: 'Browse players' }));
    expect(matches().getAllByRole('button')).toHaveLength(5);
  });
  it('keeps a pressed suggestion attached across a search update and submits the chosen full name', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const directory = ['Alex', 'Alexander'].map((name) => ({
      name,
      tier: '',
      sessions: 1,
    }));
    render(<SessionRoster {...base} directory={directory} onSave={save} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    const input = screen.getByRole('textbox', {
      name: 'Find or create a player',
    });
    fireEvent.change(input, { target: { value: 'Ale' } });
    const longerName = screen.getByRole('button', {
      name: 'Alexander',
    });
    fireEvent.pointerDown(longerName, { button: 0 });
    fireEvent.change(input, { target: { value: 'Alex' } });
    expect(screen.getByRole('button', { name: 'Alexander' })).toBe(longerName);
    fireEvent.pointerUp(longerName);
    fireEvent.click(longerName);
    expect(
      within(screen.getByRole('group', { name: 'Selected players' })).getByRole(
        'button',
        { name: 'Deselect Alexander' },
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole('group', { name: 'Matching players' }),
    ).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Browse players' }));
    expect(
      within(screen.getByRole('group', { name: 'Matching players' })).getByRole(
        'button',
        { name: 'Alex' },
      ),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: 'Add Alexander to roster' }),
    );
    await screen.findByText('1 player added to the roster.');
    expect(save.mock.calls[0][0].players).toBe('Ada, Bo, Alexander');
  });
  it('batches known and new players in one waitlist revision when the roster is too small', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <SessionRoster
        {...base}
        session={{ ...session, courts: '1', players: 'Ada, Bo, C, D' }}
        onSave={save}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    fireEvent.click(screen.getByRole('button', { name: 'Charlie' }));
    const search = screen.getByRole('textbox', {
      name: 'Find or create a player',
    });
    fireEvent.change(search, { target: { value: 'Devi' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    const submit = screen.getByRole('button', {
      name: 'Add 2 players to roster',
    });
    fireEvent.click(submit);
    const popup = screen.getByRole('dialog', { name: 'Exceed court capacity?' });
    expect(popup.textContent).toContain('6 players · 1 over the usual 5');
    expect(popup.textContent).toContain('Charlie, Devi');
    fireEvent.click(within(popup).getByRole('button', { name: 'Go back' }));
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Waitlist' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Add 2 players to waitlist' }),
    );
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save.mock.calls[0][0]).toMatchObject({
      waitlist: 'Charlie, Devi',
      players: 'Ada, Bo, C, D',
      revision: 5,
    });
  });
  it('requires confirmation for two extras and keeps the booked capacity', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    render(
      <SessionRoster {...base} session={{ ...session, players: 'A, B, C, D, E' }} onSave={save} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    const form = within(screen.getByRole('form', { name: 'Add players' }));
    fireEvent.click(form.getByRole('button', { name: 'Unpaid roster' }));
    fireEvent.click(form.getByRole('button', { name: 'Charlie' }));
    fireEvent.change(form.getByRole('textbox'), { target: { value: 'Devi' } });
    fireEvent.click(form.getByRole('button', { name: 'Add 2 players to roster' }));
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').textContent).toContain('7 players · 2 over the usual 5');
    fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));
    await screen.findByText('2 players added to the roster.');
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0]).toMatchObject({
      capacity: 5, players: 'A, B, C, D, E, Charlie, Devi', revision: 5,
    });
    expect(Object.keys(save.mock.calls[0][0].signups)).toHaveLength(2);
  });

  it('reviews a changed roster before promoting, then blocks a third extra', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const full = { ...session, players: 'A, B, C, D, E', waitlist: 'Charlie, Devi' };
    const view = (game: Session) => <SessionRoster {...base} session={game} onSave={save} />;
    const { rerender } = render(view(full));
    const promote = () => fireEvent.click(screen.getAllByRole('button', { name: 'Promote' })[0]);
    promote();
    const changed = { ...full, players: full.players + ', F', revision: 5 };
    rerender(view(changed));
    expect(screen.getByRole('button', { name: 'Add anyway' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Review roster' }));
    expect(save).not.toHaveBeenCalled();
    promote();
    fireEvent.click(screen.getByRole('button', { name: 'Add anyway' }));
    await screen.findByText('Charlie moved to the roster. Let them know they have a spot.');
    const updated = save.mock.calls[0][0];
    expect(updated).toMatchObject({ players: changed.players + ', Charlie', waitlist: 'Devi', revision: 6 });
    rerender(view(updated));
    expect(screen.getByRole('button', { name: 'Promote' })).toHaveProperty('disabled', true);
    expect(screen.getByText(/Both extra places are taken/)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add players' }));
    const form = within(screen.getByRole('form', { name: 'Add players' }));
    fireEvent.change(form.getByRole('textbox'), { target: { value: 'New' } });
    fireEvent.click(form.getByRole('button', { name: 'Unpaid roster' }));
    expect(form.getByRole('button', { name: 'Add New to roster' })).toHaveProperty('disabled', true);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('confirms only the dragged player or the player whose payment button was pressed', async () => {
    const confirm = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <SessionRoster {...base} onSave={vi.fn()} onConfirmPayment={confirm} />,
    );
    const store = new Map<string, string>();
    const transfer = {
      setData: (k: string, v: string) => store.set(k, v),
      getData: (k: string) => store.get(k),
    };
    const source = screen.getByText('Ada').closest('li')!;
    const target = container.querySelector('.wk-roster-col.paid')!;
    fireEvent.dragStart(source, { dataTransfer: transfer });
    fireEvent.dragOver(target, { dataTransfer: transfer });
    fireEvent.drop(target, { dataTransfer: transfer });
    await screen.findByText(/Ada confirmed as paid/);
    fireEvent.click(screen.getByRole('button', { name: 'Pay for Bo' }));
    await screen.findByText(/Bo confirmed as paid/);
    expect(confirm.mock.calls).toEqual([['Ada'], ['Bo']]);
  });
  it('offers one cancellation action and settles a manual refund without a current session fee', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    const change = vi.fn();
    const recorded = {
      name: 'Ada',
      status: 'paid',
      method: 'external',
      amount: 10000,
    } as const;
    render(
      <SessionRoster
        {...base}
        fee={undefined}
        onSave={vi.fn()}
        onConfirmPayment={change}
        onRemovePlayer={remove}
        removalPayments={{ [playerKey('Ada')]: recorded }}
        statuses={{ game: { [playerKey('Ada')]: 'paid' } }}
      />,
    );
    const row = within(screen.getByText('Ada').closest('li')!);
    expect(row.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(
      row.getByRole('button', { name: 'Cancel booking for Ada' }),
    );
    expect(remove).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('button', { name: 'Refund' })).toHaveProperty('disabled', true);
    fireEvent.click(dialog.getByLabelText('Admin cancellation'));
    fireEvent.click(dialog.getByRole('button', { name: 'Refund' }));
    await screen.findByText(/Ada removed.*Manual Swish refund recorded/);
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Ada',
        payment: recorded,
        cancellation: { reason: 'admin' },
        refundAmount: 10000,
      }),
      'swish',
    );
    expect(change).not.toHaveBeenCalled();
    expect(
      screen
        .getByRole('button', { name: 'Pay for Bo' })
        .hasAttribute('disabled'),
    ).toBe(true);
  });
  it('keeps Pay and confirms unpaid cancellations without settling any money', async () => {
    const remove = vi.fn().mockResolvedValue(undefined);
    render(
      <SessionRoster
        {...base}
        removalPayments={{}}
        onSave={vi.fn()}
        onRemovePlayer={remove}
        onConfirmPayment={vi.fn()}
      />,
    );
    const row = within(screen.getByText('Ada').closest('li')!);
    expect(row.getByRole('button', { name: 'Pay for Ada' })).toBeTruthy();
    const cancel = row.getByRole('button', { name: 'Cancel booking for Ada' });
    expect(cancel.textContent).toBe('Cancel');
    fireEvent.click(cancel);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByRole('button', { name: /Refund|prepaid/ })).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Keep booking' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(cancel);
    fireEvent.click(screen.getByLabelText('User cancellation'));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Cancel booking',
      }),
    );
    await screen.findByText('Ada removed.');
    expect(remove).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Ada', waiting: false }),
      'unpaid',
    );
  });
  it('shows the group status without payment and signup controls', () => {
    const { container } = render(
      <SessionRoster
        {...base}
        statuses={{ game: { [playerKey('Ada')]: 'paid' } }}
      />,
    );
    expect(
      within(container.querySelector('.paid') as HTMLElement).getByText('Ada'),
    ).toBeTruthy();
    expect(
      screen.queryByRole('button', {
        name: /Add players|Pay for|Cancel booking for|Remove/,
      }),
    ).toBeNull();
    expect(container.querySelector('[draggable="true"]')).toBeNull();
  });
  it('offers the venues for new sessions and keeps older venues editable', () => {
    const { unmount } = render(
      <SessionEditor onSave={vi.fn()} onClose={vi.fn()} />,
    );
    expect(
      screen
        .getAllByRole('radio')
        .map((input) => (input as HTMLInputElement).value),
    ).toEqual(['Frescati', 'Sollentuna', 'Sundbyberg']);
    unmount();
    render(
      <SessionEditor
        initial={{ ...session, venue: 'Old venue' }}
        onSave={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('radio', { name: 'Old venue', checked: true }),
    ).toBeTruthy();
  });
  it('filters the grouped directory from the chart and includes zero-signup players', () => {
    render(<MemberDirectory showStatistics stats={stats} members={{}} />);
    const chip = screen.getByRole('button', { name: /Rally Masters/ });
    fireEvent.click(chip);
    expect(screen.getByText('Charlie')).toBeTruthy();
    expect(screen.queryByText('Ada')).toBeNull();
    expect(screen.getByText('No recorded signup', { selector: 'small' })).toBeTruthy();
    fireEvent.click(chip);
    expect(screen.getByText('Ada')).toBeTruthy();
  });
});
