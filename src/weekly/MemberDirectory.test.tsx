import { useState } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemberDirectory } from './MemberDirectory';
import { clubStats, playerKey, type Member, type Members } from './club';
import { useToastStore } from '../stores/toastStore';

const sessions = {
  game: {
    players: 'Ada, Bo',
    startsAt: '2030-01-18T18:00',
    courts: '1',
    duration: '2hrs',
    venue: 'Frescati',
    cancelled: false,
    revision: 1,
    notes: '',
  },
};
afterEach(() => {
  cleanup();
  useToastStore.setState({ toasts: [] });
});
const edit = (name: string) =>
  fireEvent.click(
    screen.getByRole('button', { name: 'Change tier for ' + name }),
  );
const dialog = () => within(screen.getByRole('dialog'));

it('assigns a roster-only player, changes a saved member and keeps skill counts accurate', async () => {
  const initial = { [playerKey('Bo')]: { name: 'Bo', tier: 'L3' } };
  const save = vi.fn();
  function Board() {
    const [members, setMembers] = useState<Members>(initial);
    return (
      <MemberDirectory
        showStatistics
        stats={clubStats(sessions, members)}
        members={members}
        onSave={async (value, previous) => {
          save(value, previous);
          setMembers((m) => ({ ...m, [playerKey(value.name)]: value }));
        }}
      />
    );
  }
  render(<Board />);
  edit('Ada');
  fireEvent.click(dialog().getByRole('radio', { name: /L7/ }));
  fireEvent.blur(dialog().getByRole('radio', { name: /L7/ }));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(dialog().getByRole('button', { name: 'Save level' }));
  await screen.findByText('Ada moved to L7 · Court Commanders.');
  expect(save).toHaveBeenCalledWith({ name: 'Ada', tier: 'L7' }, undefined);
  const group = screen
    .getByRole('heading', { name: 'Court Commanders' })
    .closest('section')!;
  expect(within(group).getByText('Ada')).toBeTruthy();
  expect(within(group).getByText('1 session')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Unassigned\s*0/ })).toBeTruthy();
  edit('Bo');
  fireEvent.click(dialog().getByRole('radio', { name: 'Unassigned' }));
  fireEvent.click(dialog().getByRole('button', { name: 'Save level' }));
  await screen.findByText('Bo moved to Unassigned.');
  expect(save).toHaveBeenLastCalledWith(
    { name: 'Bo', tier: '' },
    initial[playerKey('Bo')],
  );
});

it('keeps the selected tier filter when a player is assigned a level', async () => {
  const initial = { [playerKey('Bo')]: { name: 'Bo', tier: 'L3' } };
  function Board() {
    const [members, setMembers] = useState<Members>(initial);
    return (
      <MemberDirectory
        stats={clubStats(sessions, members)}
        members={members}
        onSave={async (value) =>
          setMembers((m) => ({ ...m, [playerKey(value.name)]: value }))
        }
      />
    );
  }
  render(<Board />);
  const filter = screen.getByRole('button', { name: 'Filter by skill tier' });
  fireEvent.click(filter);
  fireEvent.click(screen.getByRole('option', { name: 'Unassigned' }));
  expect(filter.textContent).toContain('Unassigned');
  expect(screen.getByText('Ada')).toBeTruthy();
  edit('Ada');
  fireEvent.click(dialog().getByRole('radio', { name: /L7/ }));
  fireEvent.click(dialog().getByRole('button', { name: 'Save level' }));
  await screen.findByText('Ada moved to L7 · Court Commanders.');
  // Still on Unassigned: Ada leaves the list, the dropdown does not jump to L7.
  expect(filter.textContent).toContain('Unassigned');
  expect(screen.queryByText('Ada')).toBeNull();
  expect(screen.getByText(/No matching players\./)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Clear search' })).toBeTruthy();
  // Only an explicit user change moves the filter.
  fireEvent.click(filter);
  fireEvent.click(screen.getByRole('option', { name: /L7 · Court Commanders/ }));
  expect(filter.textContent).toContain('L7 · Court Commanders');
  expect(screen.getByText('Ada')).toBeTruthy();
});

it('retains the draft and original member for retry and leaves writes untouched on cancellation', async () => {
  const member: Member = { name: 'Ada', tier: 'L1' };
  const save = vi
    .fn()
    .mockRejectedValueOnce(Error('Could not save. Try again.'))
    .mockResolvedValue(undefined);
  const members = { [playerKey('Ada')]: member };
  const draw = (m: Members) => (
    <MemberDirectory stats={clubStats(sessions, m)} members={m} onSave={save} />
  );
  const { rerender } = render(draw(members));
  edit('Ada');
  fireEvent.click(dialog().getByRole('radio', { name: /L5/ }));
  fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
  expect(save).not.toHaveBeenCalled();
  edit('Ada');
  expect(
    dialog().getByRole('radio', { name: /L1/, checked: true }),
  ).toBeTruthy();
  fireEvent.click(dialog().getByRole('radio', { name: /L8/ }));
  rerender(draw({ [playerKey('Ada')]: { name: 'Ada', tier: 'L3' } }));
  fireEvent.click(dialog().getByRole('button', { name: 'Save level' }));
  expect((await dialog().findByRole('alert')).textContent).toContain(
    'Could not save',
  );
  expect(
    dialog().getByRole('radio', { name: /L8/, checked: true }),
  ).toBeTruthy();
  fireEvent.click(dialog().getByRole('button', { name: 'Save level' }));
  await screen.findByText('Ada moved to L8+ · Professional Tier.');
  expect(save).toHaveBeenLastCalledWith({ name: 'Ada', tier: 'L8+' }, member);
});

it.each([
  ['Ada', ''],
  ['Bo', 'L4'],
])(
  'removes and restores %s while keeping session history and level',
  async (name, tier) => {
    const initial = { [playerKey('Bo')]: { name: 'Bo', tier: 'L4' } };
    const save = vi.fn();
    function Board() {
      const [members, setMembers] = useState<Members>(initial);
      return (
        <MemberDirectory
          stats={clubStats(sessions, members)}
          members={members}
          onSave={async (value, previous) => {
            save(value, previous);
            setMembers((all) => ({ ...all, [playerKey(value.name)]: value }));
          }}
        />
      );
    }
    render(<Board />);
    const remove = () =>
      fireEvent.click(screen.getByRole('button', { name: 'Remove ' + name }));
    remove();
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(save).not.toHaveBeenCalled();
    remove();
    fireEvent.click(dialog().getByRole('button', { name: 'Remove player' }));
    await screen.findByText(name + ' removed from the directory.');
    const removed = { name, tier, removed: true } as const;
    expect(save).toHaveBeenLastCalledWith(removed, initial[playerKey(name)]);
    expect(
      screen.queryByRole('button', { name: 'Change tier for ' + name }),
    ).toBeNull();
    const stats = clubStats(sessions, {
      ...initial,
      [playerKey(name)]: removed,
    });
    expect(stats.directory.map((p) => p.name)).not.toContain(name);
    expect(stats.ranked.find((p) => p.name === name)?.sessions).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Filter by skill tier' }));
    fireEvent.click(screen.getByRole('option', { name: /Removed players/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore ' + name }));
    fireEvent.click(dialog().getByRole('button', { name: 'Restore player' }));
    await screen.findByText(name + ' restored to the directory.');
    expect(save).toHaveBeenLastCalledWith({ name, tier }, removed);
    fireEvent.click(screen.getByRole('button', { name: 'Filter by skill tier' }));
    fireEvent.click(screen.getByRole('option', { name: 'All skill tiers' }));
    expect(
      screen.getByRole('button', { name: 'Change tier for ' + name }),
    ).toBeTruthy();
  },
);

it('offers the new levels to organizers and keeps removed members out of the public directory', async () => {
  const members: Members = {
    [playerKey('Bo')]: { name: 'Bo', tier: 'L4', removed: true },
  };
  const stats = clubStats(sessions, members);
  const { rerender } = render(
    <MemberDirectory stats={stats} members={members} />,
  );
  expect(screen.queryByText('Bo')).toBeNull();
  expect(screen.queryByText('Session participation')).toBeNull();
  expect(screen.queryByText('1 session')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Remove Ada' })).toBeNull();
  expect(screen.queryByRole('option', { name: /Removed players/ })).toBeNull();
  const save = vi.fn();
  rerender(<MemberDirectory stats={stats} members={members} onSave={save} />);
  edit('Ada');
  expect(dialog().getByRole('radio', { name: /L4 · Net Ninjas/ })).toBeTruthy();
  fireEvent.click(
    dialog().getByRole('radio', { name: /L6 · Shuttle Strikers/ }),
  );
  fireEvent.click(dialog().getByRole('button', { name: 'Save level' }));
  await screen.findByText('Ada moved to L6 · Shuttle Strikers.');
  expect(save).toHaveBeenCalledWith({ name: 'Ada', tier: 'L6' }, undefined);
});

it('shows L codes, counts roster players once per session and separates directory-only records', () => {
  const members: Members = {
    [playerKey('Bo')]: { name: 'Bo', tier: 'L3' },
    [playerKey('Cara')]: { name: 'Cara', tier: 'L6' },
    [playerKey('Dee')]: { name: 'Dee', tier: 'L1', removed: true },
  };
  const history = {
    ...sessions,
    second: { ...sessions.game, players: 'Ada, ada, Eli, Dee', waitlist: 'Cara' },
    third: { ...sessions.game, players: 'Ada' },
    cancelled: { ...sessions.game, players: 'Cara', cancelled: true },
  };
  render(<MemberDirectory stats={clubStats(history, members)} members={members} showStatistics />);
  expect(screen.getByRole('button', { name: /L3 Rally Masters 1/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /L6 Shuttle Strikers 1/ })).toBeTruthy();
  expect(screen.queryByText('0 sessions')).toBeNull();
  const open = (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
    return dialog();
  };
  const close = () => fireEvent.click(dialog().getByRole('button', { name: 'Close dialog' }));
  let list = open('1 session, 3 players');
  expect(list.getByText('Bo')).toBeTruthy();
  expect(list.getByText('L3')).toBeTruthy();
  expect(list.getByText('Eli')).toBeTruthy();
  expect(list.getByText('Dee')).toBeTruthy();
  expect(list.queryByText('Cara')).toBeNull();
  close();
  list = open('3+ sessions, 1 player');
  expect(list.getByText('Ada')).toBeTruthy();
  expect(list.getByText('3 sessions')).toBeTruthy();
  close();
  list = open('No recorded signup, 1 player');
  expect(list.getByText('Cara')).toBeTruthy();
  expect(list.queryByText('Bo')).toBeNull();
  close();
  expect(screen.getByText('Cara')).toBeTruthy();
});
