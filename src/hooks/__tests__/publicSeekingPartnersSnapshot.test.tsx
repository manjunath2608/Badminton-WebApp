import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import snapshot from './fixtures/publicSnapshotSoloMensDoubles.json';
import { applyPublicTournamentSnapshot } from '../useFirebaseSync';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useSeekingPartnersStore } from '../../stores/seekingPartnersStore';
import { getOpenRegistrationCategories } from '../../utils/registrationCategories';
import { SeekingPartnersScoreboardCard } from '../../components/SeekingPartnersScoreboardCard';

const PARENT = 'fd38b67b-6faf-4a29-a737-89b6e743daf5';
const MENS = '1698a4f4-9b1c-410c-87d3-08aa6fb06ba2';

describe('real public snapshot with a solo Men\'s Doubles player', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-12T16:30:00Z'));
    applyPublicTournamentSnapshot(snapshot);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the seeking partner in the store', () => {
    expect(Object.keys(useSeekingPartnersStore.getState().partners)).toHaveLength(1);
  });

  it('treats Men\'s Doubles as open', () => {
    const tournaments = useTournamentStore.getState().tournaments;
    const open = getOpenRegistrationCategories(tournaments[PARENT], tournaments, Date.now());
    expect(open.map((c) => c.id)).toContain(MENS);
  });

  it('renders the player on the scoreboard card', () => {
    const tournaments = useTournamentStore.getState().tournaments;
    render(<MemoryRouter><SeekingPartnersScoreboardCard tournament={tournaments[PARENT]} panel /></MemoryRouter>);
    expect(screen.getByText('Ravikumar')).toBeTruthy();
  });
});

describe('landing + join list with the real snapshot', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-12T16:30:00Z'));
    applyPublicTournamentSnapshot(snapshot);
  });
  afterEach(() => vi.useRealTimers());

  it('shows the partner count on the landing categories', async () => {
    const { RegistrationLanding } = await import('../../components/spectator/RegistrationLanding');
    const tournaments = useTournamentStore.getState().tournaments;
    render(
      <MemoryRouter>
        <RegistrationLanding tournament={tournaments[PARENT]} syncStatus="synced" updatedAt="10:00" onShare={vi.fn()}
          onRefresh={vi.fn()} refreshing={false} logoSrc="logo.png" clubName="Club" />
      </MemoryRouter>
    );
    expect(screen.getAllByText(/1 looking for a partner/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/No one is looking for a partner/)).toBeNull();
  });
});
