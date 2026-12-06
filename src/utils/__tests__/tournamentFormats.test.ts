import { describe, expect, it } from 'vitest';
import { FORMAT_META, SELECTABLE_TOURNAMENT_FORMATS, isSelectableTournamentFormat } from '../../types';
import {
  formatUsesGroupQualifiers,
  formatUsesGroups,
  formatUsesKnockoutSettings,
  getDefaultKnockoutFormatForCourts,
  getMinimumTeamsForFormat,
  normalizeFormatForSetup,
  shouldUseRoundRobinKnockout,
} from '../tournamentFormats';

describe('tournament format helpers', () => {
  it('uses round-robin playoffs whenever that format is selected', () => {
    expect(shouldUseRoundRobinKnockout('pool_to_round_robin_playoff', 'bracket', 2, 4, 1)).toBe(true);
  });

  it('preserves the legacy 3-court group-winner round-robin playoff shortcut', () => {
    expect(shouldUseRoundRobinKnockout('pool_to_bracket', undefined, 3, 3, 1)).toBe(true);
    expect(shouldUseRoundRobinKnockout('pool_to_bracket', 'bracket', 3, 3, 1)).toBe(false);
  });

  it('uses bracket playoffs for regular bracket formats outside the shortcut', () => {
    expect(shouldUseRoundRobinKnockout('pool_to_bracket', 'bracket', 4, 4, 1)).toBe(false);
  });

  it('does not expose beta labels in current format metadata', () => {
    expect(Object.values(FORMAT_META).some((meta) => 'beta' in meta)).toBe(false);
  });

  it('marks formats without complete product flows as unavailable', () => {
    expect(FORMAT_META.double_elimination.available).toBe(false);
    expect(FORMAT_META.swiss_ladder.available).toBe(false);
    expect(FORMAT_META.custom.available).toBe(false);
    expect(FORMAT_META.pool_to_bracket.available).toBe(true);
    expect(FORMAT_META.round_robin.available).toBe(true);
    expect(FORMAT_META.pool_to_round_robin_playoff.available).toBe(true);
    expect(FORMAT_META.single_elimination.available).toBe(true);
  });

  it('only exposes event-ready top-level formats in product selectors', () => {
    expect(SELECTABLE_TOURNAMENT_FORMATS).toEqual([
      'pool_to_bracket',
      'round_robin',
      'single_elimination',
    ]);
    expect(SELECTABLE_TOURNAMENT_FORMATS.every((format) => FORMAT_META[format].available)).toBe(true);
    expect(isSelectableTournamentFormat('double_elimination')).toBe(false);
    expect(isSelectableTournamentFormat('swiss_ladder')).toBe(false);
    expect(isSelectableTournamentFormat('custom')).toBe(false);
    expect(isSelectableTournamentFormat('pool_to_round_robin_playoff')).toBe(false);
  });

  it('keeps single elimination out of group and qualifier setup', () => {
    expect(formatUsesGroups('single_elimination')).toBe(false);
    expect(formatUsesGroupQualifiers('single_elimination')).toBe(false);
    expect(formatUsesKnockoutSettings('single_elimination')).toBe(false);
  });

  it('keeps round robin out of knockout setup', () => {
    expect(formatUsesGroups('round_robin')).toBe(true);
    expect(formatUsesGroupQualifiers('round_robin')).toBe(false);
    expect(formatUsesKnockoutSettings('round_robin')).toBe(false);
  });

  it('sets event-day minimum team counts by playable format', () => {
    expect(getMinimumTeamsForFormat('single_elimination')).toBe(2);
    expect(getMinimumTeamsForFormat('round_robin')).toBe(2);
    expect(getMinimumTeamsForFormat('pool_to_bracket')).toBe(3);
  });

  it('defaults Shuttle Smashers finals by court parity', () => {
    expect(getDefaultKnockoutFormatForCourts('shuttle_smashers', 3)).toBe('round_robin_points');
    expect(getDefaultKnockoutFormatForCourts('shuttle_smashers', 5)).toBe('round_robin_points');
    expect(getDefaultKnockoutFormatForCourts('shuttle_smashers', 4)).toBe('bracket');
    expect(getDefaultKnockoutFormatForCourts('tourny_style', 3)).toBe('bracket');
  });

  it('normalizes legacy playoff format into the supported pool format with round-robin playoff selected', () => {
    expect(normalizeFormatForSetup('pool_to_round_robin_playoff', 'bracket')).toEqual({
      format: 'pool_to_bracket',
      knockoutFormat: 'round_robin_points',
    });
  });
});
