import { beforeEach, describe, expect, it } from 'vitest';
import type { TournamentTemplate } from '../../types';
import { useTemplateStore } from '../templateStore';

function template(overrides: Partial<TournamentTemplate>): TournamentTemplate {
  return {
    id: overrides.id || 'custom-template',
    name: overrides.name || 'Custom Template',
    description: overrides.description || 'Custom setup',
    isBuiltIn: overrides.isBuiltIn ?? false,
    icon: overrides.icon || 'T',
    settings: overrides.settings || {
      pointsPerSet: 21,
      numberOfSets: 3,
      deuceRule: 'standard',
      pairsAdvancingPerGroup: 2,
      thirdPlacePlayoff: true,
      numberOfGroups: 2,
      knockoutFormat: 'bracket',
    },
    numberOfCourts: overrides.numberOfCourts || 2,
    createdAt: overrides.createdAt || '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('templateStore normalized reads', () => {
  beforeEach(() => {
    useTemplateStore.setState({ templates: {}, _initialized: false });
  });

  it('returns built-in templates without mutating persisted template state', () => {
    const templatesBefore = useTemplateStore.getState().templates;

    const templates = useTemplateStore.getState().getTemplates();

    expect(templates.map((t) => t.id)).toContain('builtin-shuttle-smashers');
    expect(useTemplateStore.getState().templates).toBe(templatesBefore);
    expect(useTemplateStore.getState()._initialized).toBe(false);
  });

  it('hides legacy built-ins while preserving custom templates', () => {
    useTemplateStore.setState({
      templates: {
        'builtin-casual-8': template({ id: 'builtin-casual-8', name: 'Old Built In', isBuiltIn: true }),
        custom: template({ id: 'custom', name: 'Local Custom' }),
      },
      _initialized: false,
    });

    const templates = useTemplateStore.getState().getTemplates();

    expect(templates.map((t) => t.id)).not.toContain('builtin-casual-8');
    expect(templates.map((t) => t.id)).toContain('custom');
  });

  it('can read current built-ins by id even when storage has not been initialized', () => {
    expect(useTemplateStore.getState().getTemplate('builtin-shuttle-smashers')?.name).toBe('Shuttle Smashers 🏸');
  });
});
