import { describe, expect, it } from 'vitest';
import * as layout from '../index';

describe('layout barrel', () => {
  it('exports every primitive', () => {
    [
      'BP', 'useScreenClass', 'PageContainer', 'OverflowMenu', 'SectionCard', 'AccordionSection', 'SegmentedTabs',
      'StickyActionBar', 'StatTile', 'SummaryStrip', 'ResponsiveTable', 'PageHeader', 'HeaderChip',
    ].forEach((name) => expect(layout, name).toHaveProperty(name));
  });
});
