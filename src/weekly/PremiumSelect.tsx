import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface PremiumOption {
  value: string;
  label: string;
  /** Small badge text, e.g. venue short label F / S / Su. */
  badge?: string;
  /** Venue key for badge colours (frescati / sollentuna / sundbyberg). */
  venue?: string;
  /** Muted trailing detail, e.g. a count. */
  hint?: string;
}

/**
 * Custom dropdown replacing the native <select> (whose iOS menu is a grey
 * system sheet that clashes with the app). Rounded card menu, selected
 * checkmark, smooth open animation, listbox semantics with full keyboard
 * support, closes on outside tap / Esc.
 */
export function PremiumSelect({
  label,
  value,
  options,
  onChange,
  icon,
  className = '',
}: {
  label: string;
  value: string;
  options: PremiumOption[];
  onChange: (value: string) => void;
  icon?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const [active, setActive] = useState(selectedIndex);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listId = useId();
  const selected = options[selectedIndex];

  const openMenu = (index = selectedIndex) => {
    setActive(index);
    setOpen(true);
  };
  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const choose = (option: PremiumOption) => {
    onChange(option.value);
    close(true);
  };

  useEffect(() => {
    if (!open) return;
    optionRefs.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onButtonKeyDown = (event: KeyboardEvent) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
      event.preventDefault();
      openMenu(event.key === 'ArrowUp' ? options.length - 1 : selectedIndex);
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActive((i) => Math.min(options.length - 1, i + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case 'Home':
        event.preventDefault();
        setActive(0);
        break;
      case 'End':
        event.preventDefault();
        setActive(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (options[active]) choose(options[active]);
        break;
      case 'Escape':
        event.preventDefault();
        close(true);
        break;
      case 'Tab':
        close();
        break;
      default: {
        // Typeahead: jump to the next option starting with the typed letter.
        if (event.key.length === 1) {
          const letter = event.key.toLocaleLowerCase();
          const next = options.findIndex(
            (o, i) => i > active && o.label.toLocaleLowerCase().startsWith(letter),
          );
          const wrapped = options.findIndex((o) =>
            o.label.toLocaleLowerCase().startsWith(letter),
          );
          const target = next >= 0 ? next : wrapped;
          if (target >= 0) setActive(target);
        }
      }
    }
  };

  const badge = (option: PremiumOption) =>
    option.badge ? (
      <span className="wk-premium-badge" data-venue={option.venue} aria-hidden="true">
        {option.badge}
      </span>
    ) : null;

  return (
    <div className={`wk-premium-select ${className}`} ref={rootRef}>
      <button
        type="button"
        ref={buttonRef}
        className="wk-premium-button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onButtonKeyDown}
      >
        {icon}
        {selected && badge(selected)}
        <span className="wk-premium-value">{selected?.label}</span>
        <ChevronDown size={16} className="wk-premium-chevron" aria-hidden="true" />
      </button>
      {open && (
        <>
          <div className="wk-premium-backdrop" aria-hidden="true" onClick={() => close()} />
          <div
            className="wk-premium-menu"
            role="listbox"
            id={listId}
            aria-label={label}
            onKeyDown={onMenuKeyDown}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              return (
                <button
                  type="button"
                  key={option.value || '__all'}
                  ref={(el) => {
                    optionRefs.current[index] = el;
                  }}
                  role="option"
                  aria-selected={isSelected}
                  tabIndex={index === active ? 0 : -1}
                  className={
                    'wk-premium-option' +
                    (isSelected ? ' is-selected' : '') +
                    (index === active ? ' is-active' : '')
                  }
                  onClick={() => choose(option)}
                  onMouseEnter={() => setActive(index)}
                >
                  {badge(option)}
                  <span className="wk-premium-option-label">{option.label}</span>
                  {option.hint && <span className="wk-premium-hint">{option.hint}</span>}
                  {isSelected && <Check size={17} className="wk-premium-check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
