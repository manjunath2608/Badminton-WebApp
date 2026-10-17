import type { ReactNode } from 'react';
import { ScrollableTable } from '../common/ScrollableTable';
import { BP, useIsAtLeast } from './breakpoints';

export interface ResponsiveColumn<R> {
  key: string;
  header: string;
  cell: (row: R) => ReactNode;
  className?: string;
  /** Hides the column below `sm` (the table itself only shows from `md`, so this matters for narrow tablets). */
  hideOnPhone?: boolean;
}

export interface ResponsiveTableProps<R> {
  rows: R[];
  columns: ResponsiveColumn<R>[];
  rowKey: (row: R) => string;
  renderCard: (row: R) => ReactNode;
  caption?: string;
  empty?: ReactNode;
}

/**
 * Wide data (more than 6 columns): below `md` a stack of cards via `renderCard`, from `md` a real
 * `<table>` inside `ScrollableTable`. Only one of the two is in the DOM (chosen with a media query;
 * jsdom without `matchMedia` gets the table). Short standings tables should stay plain tables.
 */
export function ResponsiveTable<R>({ rows, columns, rowKey, renderCard, caption, empty }: ResponsiveTableProps<R>) {
  const wide = useIsAtLeast(BP.md);

  if (rows.length === 0 && empty) return <>{empty}</>;

  if (!wide) {
    return (
      <ul className="space-y-2" aria-label={caption}>
        {rows.map((row) => <li key={rowKey(row)}>{renderCard(row)}</li>)}
      </ul>
    );
  }

  return (
    <ScrollableTable>
      <table className="w-full text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-slate-200 text-left">
            {columns.map((column) => (
              <th key={column.key} scope="col" className={`type-eyebrow px-3 py-2 ${column.hideOnPhone ? 'hidden sm:table-cell' : ''} ${column.className ?? ''}`.trim()}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={column.key} className={`px-3 py-3 align-middle ${column.hideOnPhone ? 'hidden sm:table-cell' : ''} ${column.className ?? ''}`.trim()}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollableTable>
  );
}
