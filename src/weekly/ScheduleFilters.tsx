import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, SlidersHorizontal } from 'lucide-react';
import { useIsAtLeast } from '../components/layout/breakpoints';

export function ScheduleFilters({
  range,
  venue,
  venues,
  canViewArchive,
  onRange,
  onVenue,
}: {
  range: string;
  venue: string;
  venues: string[];
  canViewArchive: boolean;
  onRange: (value: string) => void;
  onVenue: (value: string) => void;
}) {
  const desktop = useIsAtLeast(761);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const dates = ['Upcoming', 'Past', ...(canViewArchive ? ['Archived'] : [])];
  const period = dates.find((item) => item.toLowerCase() === range) ?? dates[0];
  const summary = period + ' · ' + (venue || 'All venues');
  useEffect(() => {
    if (!desktop || !open) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target))
        setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [desktop, open]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div
      ref={root}
      className="wk-schedule-filter-control"
      onBlur={(event) => {
        if (
          desktop &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        )
          setOpen(false);
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
    >
      <button
        ref={trigger}
        type="button"
        className="wk-filter-toggle"
        aria-label={'Schedule filters, ' + summary}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        {desktop ? (
          <span>{summary}</span>
        ) : (
          <>
            {period}
            {venue && <span> · {venue}</span>}
          </>
        )}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open &&
        (desktop ? (
          <div id={panelId} className="wk-schedule-filter-panel">
            {[
              {
                label: 'Session dates',
                values: dates,
                selected: period,
                choose: (value: string) => onRange(value.toLowerCase()),
              },
              {
                label: 'Venue',
                values: ['', ...venues],
                selected: venue,
                choose: onVenue,
              },
            ].map(({ label, values, selected, choose }) => (
              <fieldset key={label}>
                <legend>{label}</legend>
                {values.map((value) => (
                  <label key={value} className="wk-schedule-option">
                    <input
                      type="radio"
                      name={panelId + label}
                      checked={selected === value}
                      onChange={() => choose(value)}
                    />
                    <span>{value || 'All venues'}</span>
                    {selected === value && (
                      <Check size={16} aria-hidden="true" />
                    )}
                  </label>
                ))}
              </fieldset>
            ))}
            <button type="button" className="wk-filter-done" onClick={close}>
              Done
            </button>
          </div>
        ) : (
          <div id={panelId} className="wk-filters is-open">
            <div className="wk-segment" role="group" aria-label="Session dates">
              {dates.map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={period === item}
                  onClick={() => onRange(item.toLowerCase())}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="wk-mobile-venue">
              <select
                aria-label="Filter by venue"
                value={venue}
                onChange={(e) => onVenue(e.target.value)}
              >
                {['', ...venues].map((v) => (
                  <option key={v} value={v}>
                    {v || 'All venues'}
                  </option>
                ))}
              </select>
              <ChevronDown size={15} aria-hidden="true" />
            </label>
          </div>
        ))}
    </div>
  );
}
