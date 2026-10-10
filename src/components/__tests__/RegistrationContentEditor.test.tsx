import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RegistrationContentEditor } from '../RegistrationContentEditor';
import { useTournamentStore } from '../../stores/tournamentStore';
import { DEFAULT_RULES_SECTIONS, rulesToText } from '../../utils/eventBriefing';
import { buildPublicTournamentSnapshot } from '../../utils/publicTournamentSnapshot';
import type { Tournament } from '../../types';

const base = {
  id: 't1', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
  settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
  createdAt: '', updatedAt: '',
} as unknown as Tournament;

describe('RegistrationContentEditor', () => {
  beforeEach(() => useTournamentStore.setState({ tournaments: { t1: base } }));
  afterEach(() => { cleanup(); useTournamentStore.setState({ tournaments: {} }); });

  it('saves registrationInfo and mirrors it into the public snapshot', () => {
    render(<RegistrationContentEditor tournamentId="t1" />);
    fireEvent.change(screen.getByLabelText('Welcome title'), { target: { value: 'My Cup' } });
    fireEvent.change(screen.getByLabelText(/Entry fee per team/), { target: { value: '400' } });
    fireEvent.change(screen.getByLabelText('How to pay'), { target: { value: 'Swish 123' } });
    fireEvent.change(screen.getByLabelText(/Additional notes/), { target: { value: '- Be kind\n\nHave fun' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save content' }));
    const saved = useTournamentStore.getState().tournaments.t1.registrationInfo;
    expect(saved).toEqual({ title: 'My Cup', entryFeePerTeam: 400, howToPay: 'Swish 123', extraRules: ['Be kind', 'Have fun'] });
    const snap = buildPublicTournamentSnapshot('t1', useTournamentStore.getState().tournaments, {}, {}, {}, {}, {});
    expect(snap?.tournaments.t1.registrationInfo?.howToPay).toBe('Swish 123');
  });

  it('rejects an invalid fee and keeps defaults when untouched', () => {
    render(<RegistrationContentEditor tournamentId="t1" />);
    fireEvent.change(screen.getByLabelText(/Entry fee per team/), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save content' }));
    expect(screen.getByRole('alert').textContent).toMatch(/Entry fee/);
    expect(useTournamentStore.getState().tournaments.t1.registrationInfo).toBeUndefined();
    fireEvent.change(screen.getByLabelText(/Entry fee per team/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save content' }));
    expect(useTournamentStore.getState().tournaments.t1.registrationInfo).toEqual({});
  });

  it('shows the default rules, previews edits, saves them as structured sections and resets to default', () => {
    render(<RegistrationContentEditor tournamentId="t1" />);
    const box = screen.getByLabelText('Format and rules') as HTMLTextAreaElement;
    expect(box.value).toBe(rulesToText(DEFAULT_RULES_SECTIONS));
    expect(screen.getByTestId('rules-preview').textContent).toContain('Top Tier Knockout:');
    fireEvent.change(box, { target: { value: '# Mine\nHello: world\n* one\n* two' } });
    const preview = screen.getByTestId('rules-preview');
    expect(preview.textContent).toContain('Mine');
    expect(preview.querySelectorAll('li')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Save content' }));
    expect(useTournamentStore.getState().tournaments.t1.registrationInfo).toEqual({
      rulesSections: [{ heading: 'Mine', blocks: [{ type: 'p', text: 'Hello: world' }, { type: 'ul', items: ['one', 'two'] }] }],
    });
    fireEvent.click(screen.getByRole('button', { name: /Reset to default/ }));
    expect(box.value).toBe(rulesToText(DEFAULT_RULES_SECTIONS));
    fireEvent.click(screen.getByRole('button', { name: 'Save content' }));
    expect(useTournamentStore.getState().tournaments.t1.registrationInfo).toEqual({});
  });

  it('does not store the default text when left untouched', () => {
    render(<RegistrationContentEditor tournamentId="t1" />);
    fireEvent.change(screen.getByLabelText('How to pay'), { target: { value: 'Swish' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save content' }));
    expect(useTournamentStore.getState().tournaments.t1.registrationInfo).toEqual({ howToPay: 'Swish' });
  });
});
