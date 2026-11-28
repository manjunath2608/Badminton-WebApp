import type { ReactNode } from 'react';

export function ScrollableList<T>({
  items,
  label,
  renderItem,
  ordered = false,
  className = '',
  children,
}: {
  items: T[];
  label: string;
  renderItem: (item: T, index: number) => ReactNode;
  ordered?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  const List = ordered ? 'ol' : 'ul';
  return (
    <>
      <List
        aria-label={label}
        tabIndex={items.length > 5 ? 0 : undefined}
        className={'wk-scroll-list ' + className}
      >
        {items.map(renderItem)}
      </List>
      {children}
    </>
  );
}
