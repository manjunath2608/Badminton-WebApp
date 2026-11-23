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
