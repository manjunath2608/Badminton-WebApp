import { useId, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  MapPin,
  SlidersHorizontal,
} from 'lucide-react';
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
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const dates = ['Upcoming', 'Past', ...(canViewArchive ? ['Archived'] : [])];
  const period = dates.find((item) => item.toLowerCase() === range) ?? dates[0];
  const summary = period + ' · ' + (venue || 'All venues');
  const venueOptions = ['', ...venues].map((value) => (
    <option key={value} value={value}>
      {value || 'All venues'}
    </option>
  ));

  if (desktop) {
    return (
      <div
        className="wk-schedule-selects"
        role="group"
        aria-label="Schedule filters"
      >
        <label>
          <CalendarDays size={16} aria-hidden="true" />
          <select
            aria-label="Session dates"
            value={range}
            onChange={(e) => onRange(e.target.value)}
          >
            {dates.map((item) => (
              <option key={item} value={item.toLowerCase()}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <label>
          <MapPin size={16} aria-hidden="true" />
          <select
            aria-label="Filter by venue"
            value={venue}
            onChange={(e) => onVenue(e.target.value)}
          >
            {venueOptions}
          </select>
        </label>
      </div>
    );
  }

  return (
    <div
      className="wk-schedule-filter-control"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          setOpen(false);
          trigger.current?.focus();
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
        {period}
        {venue && <span> · {venue}</span>}
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open && (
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
              {venueOptions}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </label>
        </div>
      )}
    </div>
  );
}
