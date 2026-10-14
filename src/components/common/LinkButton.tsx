import { AnchorHTMLAttributes, ReactNode } from 'react';
import { buttonClasses, type ButtonSize, type ButtonVariant } from './buttonStyles';

interface LinkButtonProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  children: ReactNode;
}

/**
 * An <a> that looks and measures exactly like <Button> (same height, radius, variants, focus ring).
 * External links (target="_blank") get rel="noopener noreferrer" automatically.
 */
export function LinkButton({ variant = 'secondary', size = 'md', className = '', target, rel, children, ...props }: LinkButtonProps) {
  return (
    <a
      className={buttonClasses(variant, size, className)}
      target={target}
      rel={rel ?? (target === '_blank' ? 'noopener noreferrer' : undefined)}
      {...props}
    >
      {children}
    </a>
  );
}
