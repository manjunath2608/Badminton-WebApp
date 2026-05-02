import { beforeEach, describe, expect, it } from 'vitest';
import { useCourtStore } from '../courtStore';

describe('courtStore', () => {
  beforeEach(() => {
    useCourtStore.setState({ courts: {} });
  });

  it('clears a stale court assignment without incrementing matches played', () => {
    useCourtStore.setState({
      courts: {
        c1: {
          id: 'c1',
          tournamentId: 't1',
          name: 'Court 1',
          status: 'in_use',
          currentMatchId: 'missing-match',
          matchesPlayed: 7,
        },
      },
    });

    useCourtStore.getState().clearStaleCourtAssignment('c1');

    expect(useCourtStore.getState().courts.c1.status).toBe('available');
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBeUndefined();
    expect(useCourtStore.getState().courts.c1.matchesPlayed).toBe(7);
  });

  it('leaves already available courts unchanged', () => {
    useCourtStore.setState({
      courts: {
        c1: {
          id: 'c1',
          tournamentId: 't1',
          name: 'Court 1',
          status: 'available',
          matchesPlayed: 1,
        },
      },
    });

    useCourtStore.getState().clearStaleCourtAssignment('c1');

    expect(useCourtStore.getState().courts.c1.status).toBe('available');
    expect(useCourtStore.getState().courts.c1.matchesPlayed).toBe(1);
  });
});
