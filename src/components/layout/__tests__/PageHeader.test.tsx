import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Trophy, Users } from 'lucide-react';
import { HeaderChip, PageHeader } from '../../common/PageHeader';
import { Button } from '../../common/Button';
import { ActionRow } from '../../common/ActionRow';
import { Badge } from '../../common/Badge';

afterEach(() => cleanup());

const renderHeader = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('PageHeader', () => {
  it('renders exactly one h2 with the title and the page-title token', () => {
    const { container } = renderHeader(<PageHeader title="Autumn Open" />);
    expect(container.querySelectorAll('h2')).toHaveLength(1);
    const h2 = screen.getByRole('heading', { level: 2, name: 'Autumn Open' });
    expect(h2.className).toContain('type-page-title');
  });

  it('is flat: ignores the deprecated eyebrow and icon props', () => {
    const { container } = renderHeader(<PageHeader title="Teams" eyebrow="TOURNAMENT" icon={Users} />);
    expect(screen.queryByText('TOURNAMENT')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.innerHTML).not.toContain('accent-bar');
    expect(container.innerHTML).not.toContain('surface-glass');
    expect(container.innerHTML).not.toContain('icon-glass');
  });

  it('renders description (2-line clamp), status next to the title and meta chips', () => {
    renderHeader(
      <PageHeader
        title="Today"
        status={<Badge variant="info">Group stage</Badge>}
        description="Everything for game day"
        meta={<><HeaderChip>8 pairs</HeaderChip><HeaderChip>3 courts</HeaderChip></>}
      />,
    );
    expect(screen.getByText('Everything for game day').className).toContain('line-clamp-2');
    expect(screen.getByText('Group stage')).toBeTruthy();
    expect(screen.getByText('8 pairs').className).toContain('rounded-full');
    expect(screen.getByText('3 courts')).toBeTruthy();
  });

  it('wraps actions in an end-aligned ActionRow', () => {
    renderHeader(<PageHeader title="Teams" actions={<><Button>Add Pair</Button><Button variant="secondary">Check in all</Button></>} />);
    const row = screen.getByRole('button', { name: 'Add Pair' }).parentElement as HTMLElement;
    expect(row.hasAttribute('data-action-row')).toBe(true);
    expect(row.className).toContain('lg:justify-end');
  });

  it('does not double-wrap an ActionRow the page already built (source compatibility)', () => {
    renderHeader(<PageHeader title="Teams" actions={<ActionRow><Button>One</Button><Button>Two</Button></ActionRow>} />);
    expect(document.querySelectorAll('[data-action-row]')).toHaveLength(1);
  });

  it('renders the overflow menu beside the actions and hides it when empty', () => {
    renderHeader(
      <PageHeader
        title="Teams"
        actions={<Button>Add Pair</Button>}
        overflow={[{ key: 'contacts', label: 'Contacts & export', icon: Trophy, onSelect: () => {} }]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getByRole('button', { name: 'Contacts & export' })).toBeTruthy();
    cleanup();

    renderHeader(<PageHeader title="Teams" actions={<Button>Add Pair</Button>} overflow={[{ key: 'x', label: 'X', hidden: true }]} />);
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('renders no action area at all without actions or overflow', () => {
    const { container } = renderHeader(<PageHeader title="Plain" />);
    expect(container.querySelector('[data-action-row]')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('HeaderChip', () => {
  it('stays exported and renders a pill', () => {
    render(<HeaderChip>4 checked in</HeaderChip>);
    expect(screen.getByText('4 checked in').className).toContain('rounded-full');
  });
});
