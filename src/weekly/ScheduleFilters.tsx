import { CalendarDays, ChevronDown, MapPin } from 'lucide-react';
import { useIsAtLeast } from '../components/layout/breakpoints';

export function ScheduleFilters({
  range,
  venue,
  venues,
  canViewArchive,
  month = '',
  months = [],
  onRange,
  onVenue,
  onMonth,
}: {
  range: string;
  venue: string;
  venues: string[];
  canViewArchive: boolean;
  month?: string;
  months?: { value: string; label: string; count: number }[];
  onRange: (value: string) => void;
  onVenue: (value: string) => void;
  onMonth?: (value: string) => void;
}) {
  const desktop = useIsAtLeast(761);
  const dates = ['Upcoming', 'Past', ...(canViewArchive ? ['Unfinished'] : [])];
  const period = dates.find((item) => item.toLowerCase() === range) ?? dates[0];
  const venueOptions = ['', ...venues].map((value) => (
    <option key={value} value={value}>
      {value || 'All venues'}
    </option>
  ));
  const monthFilter = range === 'past' && onMonth && (
    <label>
      <CalendarDays size={16} aria-hidden="true" />
      <select
        aria-label="Filter past sessions by month"
        value={month}
        onChange={(e) => onMonth(e.target.value)}
      >
        <option value="">All months</option>
        {months.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label} ({item.count})
          </option>
        ))}
      </select>
    </label>
  );

  const rangeToggle = (
    <div className="wk-segment wk-range-toggle" role="group" aria-label="Session dates">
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
  );

  if (desktop) {
    return (
      <div
        className="wk-schedule-selects"
        role="group"
        aria-label="Schedule filters"
      >
        {rangeToggle}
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
        {monthFilter}
      </div>
    );
  }

  // Mobile: no "Filters" expand step — the venue dropdown sits directly
  // in the toolbar row (beside New session), and in Past mode the month
  // dropdown joins it inline below. One control, one tap.
  return (
    <div className="wk-schedule-filter-control">
      {rangeToggle}
      <label className="wk-mobile-venue wk-inline-venue">
        <MapPin size={16} aria-hidden="true" />
        <select
          aria-label="Filter by venue"
          value={venue}
          onChange={(e) => onVenue(e.target.value)}
        >
          {venueOptions}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </label>
      {range === 'past' && onMonth && (
        <label className="wk-mobile-venue wk-inline-month">
          <CalendarDays size={16} aria-hidden="true" />
          <select
            aria-label="Filter past sessions by month"
            value={month}
            onChange={(e) => onMonth(e.target.value)}
          >
            <option value="">All months</option>
            {months.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label} ({item.count})
              </option>
            ))}
          </select>
          <ChevronDown size={15} aria-hidden="true" />
        </label>
      )}
    </div>
  );
}
