import type { ReactNode } from 'react';

export type PageWidth = 'form' | 'medium' | 'full';

export interface PageContainerProps {
  /** `form` = max-w-3xl, `medium` = max-w-4xl, `full` (default) = max-w-7xl (fills the Layout column). */
  width?: PageWidth;
  /** Adds the page gutter (16 / 24 / 32px) for standalone pages that are not inside `Layout`'s main. */
  gutter?: boolean;
  as?: 'div' | 'main';
  className?: string;
  children: ReactNode;
}

const WIDTH_CLASS: Record<PageWidth, string> = {
  form: 'max-w-3xl',
  medium: 'max-w-4xl',
  full: 'max-w-7xl',
};

/**
 * The one page wrapper: centred, width-capped, with the standard vertical rhythm
 * (`space-y-4` below 640px, `space-y-6` from sm up) between page-level blocks.
 * `Layout` already supplies the gutter for tournament pages; pass `gutter` only on standalone pages.
 */
export function PageContainer({ width = 'full', gutter = false, as = 'div', className = '', children }: PageContainerProps) {
  const Tag = as;
  return (
    <Tag
      data-page-width={width}
      className={`mx-auto w-full space-y-4 sm:space-y-6 ${WIDTH_CLASS[width]} ${gutter ? 'px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8' : ''} ${className}`.trim()}
    >
      {children}
    </Tag>
  );
}
