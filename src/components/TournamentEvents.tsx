import {
  ArrowUpRight,
  Calendar,
  Copy,
  Layers,
  MapPin,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Tournament, TournamentStatus } from '../types';
import {
  formatDateRange,
  formatTournamentStatus,
  formatTournamentType,
} from '../utils/formatters';
import { parseVenueInstant, REGISTRATION_TIME_ZONE } from '../utils/stockholmTime';

function EventFacts({
  event,
  showFormat = true,
}: {
  event: Tournament;
  showFormat?: boolean;
}) {
  const fallback = /^\d{4}-\d{2}-\d{2}$/.test(event.date)
    ? event.date + 'T12:00:00'
    : event.date;
  const when = formatDateRange(event.startsAt, event.endsAt, fallback);
  const type = formatTournamentType(event.tournamentType).label;
  return (
    <div className="event-facts">
      {when && (
        <span>
          <Calendar size={15} aria-hidden="true" />
          {when}
        </span>
      )}
      {event.venue && (
        <span>
          <MapPin size={15} aria-hidden="true" />
          {event.venue}
        </span>
      )}
      {showFormat && type && (
        <span>
          <Layers size={15} aria-hidden="true" />
          {type}
        </span>
      )}
    </div>
  );
}

export function TournamentPoster({
  event,
  status,
  live,
}: {
  event: Tournament;
  status: TournamentStatus;
  live: boolean;
}) {
  return (
    <section className="event-poster" aria-labelledby="featured-tournament">
      <div className="event-poster-copy">
        <div className="event-kicker">
          <span>
            {status === 'completed'
              ? 'Last completed'
              : live
                ? 'Happening now'
                : 'Up next'}
          </span>
          <span className="event-stage">{formatTournamentStatus(status)}</span>
        </div>
        <h2 id="featured-tournament">{event.name}</h2>
        <EventFacts event={event} />
        <Link
          className="event-open"
          to={'/tournament/' + event.id}
          aria-label={'Open featured tournament ' + event.name}
        >
          Open tournament <ArrowUpRight size={17} aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}

export function TournamentEntry({
  event,
  status,
  onOpen,
  onDuplicate,
  onDelete,
}: {
  event: Tournament;
  status: TournamentStatus;
  onOpen: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
}) {
  const venueMs = parseVenueInstant(event.startsAt);
  const date = venueMs !== null ? new Date(venueMs) : new Date(event.date);
  const format = formatTournamentType(event.tournamentType).label;
  const hasDate = Number.isFinite(date.getTime());
  const categories =
    event.tournyStyleCategories?.filter((c) => c.isActive).length || 0;
  return (
    <article className="event-entry" data-stage={status}>
      <button
        type="button"
        className="event-entry-main"
        aria-label={'Open tournament ' + event.name}
        onClick={onOpen}
      >
        <span className="event-date-tile" aria-hidden="true">
          {hasDate ? (
            <>
              <small>
                {date.toLocaleDateString('en-US', {
                  month: 'short',
                  timeZone: venueMs !== null ? REGISTRATION_TIME_ZONE : 'UTC',
                })}
              </small>
              <b>{venueMs !== null
                ? Number(date.toLocaleDateString('en-GB', { day: 'numeric', timeZone: REGISTRATION_TIME_ZONE }))
                : date.getUTCDate()}</b>
            </>
          ) : (
            <Calendar size={22} />
          )}
        </span>
        <span className="event-entry-label">
          <span className="event-entry-status">
            <i />
            {formatTournamentStatus(status)}
            {event.tournyStyleEnabled && (
              <small>
                · {categories} {categories === 1 ? 'category' : 'categories'}
              </small>
            )}
          </span>
          <strong>{event.name}</strong>
        </span>
        <ArrowUpRight
          size={16}
          className="event-entry-arrow"
          aria-hidden="true"
        />
      </button>
      <div className="event-entry-bottom">
        <EventFacts event={event} showFormat={false} />
      </div>
      {(format || onDuplicate || onDelete) && (
        <footer className="event-entry-footer">
          {format && (
            <span className="event-format">
              <Layers size={15} aria-hidden="true" />
              {format}
            </span>
          )}
          {(onDuplicate || onDelete) && (
            <div className="event-actions">
              {onDuplicate && (
                <button
                  type="button"
                  onClick={onDuplicate}
                  title="Duplicate tournament"
                  aria-label={'Duplicate ' + event.name}
                >
                  <Copy size={16} />
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={onDelete}
                  title="Delete tournament"
                  aria-label={'Delete ' + event.name}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          )}
        </footer>
      )}
    </article>
  );
}
