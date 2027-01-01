import { CalendarDays, MapPin } from 'lucide-react';
import { useIsAtLeast } from '../components/layout/breakpoints';
import { PremiumSelect } from './PremiumSelect';
import { shortVenueLabel, venueKey } from './venues';

export function ScheduleFilters({
  range,
  venue,
  venues,
  canViewUnfinished,
  month = '',
  months = [],
  onRange,
  onVenue,
  onMonth,
}: {
  range: string;
  venue: string;
  venues: string[];
  canViewUnfinished: boolean;
  month?: string;
  months?: { value: string; label: string; count: number }[];
  onRange: (value: string) => void;
  onVenue: (value: string) => void;
  onMonth?: (value: string) => void;
}) {
  const desktop = useIsAtLeast(761);
  const dates = ['Upcoming', 'Past', ...(canViewUnfinished ? ['Unfinished'] : [])];
  const period = dates.find((item) => item.toLowerCase() === range) ?? dates[0];
  const venueSelect = (className: string) => (
    <PremiumSelect
      className={className}
      label="Filter by venue"
      value={venue}
      icon={<MapPin size={16} aria-hidden="true" />}
      options={[
        { value: '', label: 'All venues', badge: '✦' },
        ...venues.map((value) => ({
          value,
          label: value,
          badge: shortVenueLabel(value),
          venue: venueKey(value),
        })),
      ]}
      onChange={onVenue}
    />
  );
  const monthSelect = (className: string) =>
    range === 'past' && onMonth ? (
      <PremiumSelect
        className={className}
        label="Filter past sessions by month"
        value={month}
        icon={<CalendarDays size={16} aria-hidden="true" />}
        options={[
          { value: '', label: 'All months' },
          ...months.map((item) => ({
            value: item.value,
            label: item.label,
            hint: String(item.count),
          })),
        ]}
        onChange={onMonth}
      />
    ) : null;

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
        {venueSelect('wk-desktop-venue')}
        {monthSelect('wk-desktop-month')}
      </div>
    );
  }

  // Mobile: no "Filters" expand step — the venue dropdown sits directly
  // in the toolbar row (beside New session), and in Past mode the month
  // dropdown joins it inline below. One control, one tap.
  return (
    <div className="wk-schedule-filter-control">
      {rangeToggle}
      {venueSelect('wk-mobile-venue wk-inline-venue')}
      {monthSelect('wk-mobile-venue wk-inline-month')}
    </div>
  );
}
