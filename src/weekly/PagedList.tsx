import { useId, useState, type ReactNode } from 'react';

export function PagedList<T>({
  items,
  label,
  renderItem,
  ordered = false,
  className,
  children,
}: {
  items: T[];
  label: string;
  renderItem: (item: T, index: number) => ReactNode;
  ordered?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const pageSize = 5;
  const [limit, setLimit] = useState(pageSize);
  const id = useId();
  const List = ordered ? 'ol' : 'ul';
  const visible = Math.min(limit, items.length);
  return (
    <>
      <List
        id={id}
        className={className}
        data-expanded={visible > pageSize || undefined}
      >
        {items.slice(0, visible).map(renderItem)}
      </List>
      {children}
      {items.length > pageSize && (
        <div className="wk-list-controls">
          <small>
            {visible} of {items.length}
          </small>
          {visible < items.length && (
            <button
              type="button"
              className="wk-mini"
              aria-controls={id}
              aria-label={'Load more ' + label}
              onClick={() => setLimit((n) => n + pageSize)}
            >
              Load more
            </button>
          )}
          {limit > pageSize && (
            <button
              type="button"
              className="wk-mini"
              aria-controls={id}
              aria-label={'Show fewer ' + label}
              onClick={() => setLimit(pageSize)}
            >
              Show less
            </button>
          )}
        </div>
      )}
    </>
  );
}
