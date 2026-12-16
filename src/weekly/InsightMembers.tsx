import { ChevronRight, Search } from 'lucide-react';
import { useState } from 'react';
import { Modal } from '../components/common/Modal';
import { normalizeName } from './club';
import {
  activeWindow,
  frequencyBand,
  rankPlayers,
  insightDate,
  frequencyLabels,
  type ActivePeriod,
  type Breakdown,
  type Insights,
  type InsightGame,
  type PlayerVisits,
} from './sessionInsights';

function gameLabel(game: InsightGame) {
  return (
    insightDate(game.startsAt, true) +
    ' · ' +
    game.startsAt.slice(11) +
    ' · ' +
    game.venue
  );
}

function MemberList({ players }: { players: PlayerVisits[] }) {
  if (!players.length)
    return <p className="wk-sub">No players in this group.</p>;
  return (
    <ul className="wk-insight-members" aria-label="Player session counts">
      {players.map((p) => (
        <li key={normalizeName(p.name)}>
          <details>
            <summary tabIndex={0}>
              <strong>{p.name}</strong>
              <span>
                {p.games.length} {p.games.length === 1 ? 'session' : 'sessions'}
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </summary>
            <ul aria-label={'Sessions for ' + p.name}>
              {[...p.games].reverse().map((g) => (
                <li key={g.id}>{gameLabel(g)}</li>
              ))}
            </ul>
          </details>
        </li>
      ))}
    </ul>
  );
}

export function ActivePlayers({
  data,
  now,
  period,
  onPeriod,
}: {
  data: Insights;
  now: number;
  period: ActivePeriod;
  onPeriod: (period: ActivePeriod) => void;
}) {
  const [minimum, setMinimum] = useState(2);
  const [search, setSearch] = useState('');
  const range = activeWindow(now, period);
  const active = data.ranked.filter((p) => p.games.length >= minimum);
  const matches = active.filter((p) =>
    normalizeName(p.name).includes(normalizeName(search)),
  );
  return (
    <section className="wk-panel wk-active-players">
      <header className="wk-analytics-head">
        <div>
          <h3>Active players</h3>
          <p>
            {insightDate(range.start, true)} – {insightDate(range.end, true)}
          </p>
        </div>
        <div
          className="wk-analytics-period wk-active-period"
          role="group"
          aria-label="Active player period"
        >
          {(['fourWeeks', 3, 6, 12] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={period === option}
              onClick={() => onPeriod(option)}
            >
              {option === 'fourWeeks' ? '4 weeks' : option + ' months'}
            </button>
          ))}
        </div>
      </header>
      <p className="wk-active-rule">
        Players listed in at least {minimum} completed sessions across both
        venues. Paid and unpaid roster places count.
      </p>
      <div className="wk-active-tools">
        <div
          className="wk-analytics-period"
          role="group"
          aria-label="Minimum sessions"
        >
          {[2, 4, 8].map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={minimum === n}
              onClick={() => setMinimum(n)}
            >
              {n}+ sessions
            </button>
          ))}
        </div>
        <label className="wk-search">
          <Search size={16} />
          <input
            aria-label="Find active player"
            placeholder="Find a player"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <p className="wk-member-count" role="status">
        {search.trim() ? matches.length + ' of ' : ''}
        {active.length} active {active.length === 1 ? 'player' : 'players'} ·{' '}
        {data.sessions} completed {data.sessions === 1 ? 'session' : 'sessions'}
        {data.first && ' · First recorded ' + insightDate(data.first, true)}
      </p>
      {matches.length ? (
        <div
          className="wk-scroll-list"
          role="region"
          aria-label="Active player ranking"
          tabIndex={0}
        >
          <MemberList players={matches} />
        </div>
      ) : (
        <p className="wk-sub">
          {search.trim() && active.length
            ? 'No names match your search.'
            : 'No players reached this threshold in the selected period.'}
        </p>
      )}
    </section>
  );
}

export function InsightBreakdown({
  selection,
  data,
  onClose,
}: {
  selection: Breakdown;
  data: Insights;
  onClose: () => void;
}) {
  let title: string, summary: string;
  let players: PlayerVisits[] = data.ranked;
  let games: InsightGame[] | undefined;
  switch (selection.kind) {
    case 'week': {
      const w = data.weeks.find((w) => w.start === selection.key);
      title = 'Week of ' + insightDate(selection.key, true);
      games = w?.games ?? [];
      summary =
        (w?.roster ?? 0) +
        ' roster entries · ' +
        (w?.waiting ?? 0) +
        ' waitlist entries';
      break;
    }
    case 'venue': {
      const v = data.venues.find((v) => v.name === selection.key);
      games = v?.games ?? [];
      title = selection.key;
      summary = v?.capacity
        ? v.filled + ' of ' + v.capacity + ' booked places filled'
        : 'Capacity unavailable';
      break;
    }
    case 'frequency':
      title = frequencyLabels[selection.band];
      players = players.filter(
        (p) => frequencyBand(p.games.length) === selection.band,
      );
      summary =
        players.length +
        (players.length === 1 ? ' player' : ' players') +
        ' in the selected window';
      break;
    case 'repeat':
      title = 'Repeat players';
      players = players.filter((p) => p.games.length >= 2);
      summary =
        players.length +
        (players.length === 1 ? ' player with' : ' players with') +
        ' two or more sessions';
      break;
    case 'signups':
      title = 'Roster signups';
      summary = data.signups + ' entries across ' + data.players + ' players';
      break;
    case 'waitlist':
      title = 'Waitlist entries';
      players = rankPlayers(data.games, 'waiting');
      summary =
        data.waitlisted + ' entries across ' + players.length + ' players';
      break;
    case 'players':
      title = 'Distinct players';
      summary = data.players + ' players in the selected sessions';
      break;
  }
  return (
    <Modal isOpen title={title} onClose={onClose}>
      <div className="wk wk-insight-detail">
        <p className="wk-member-count">{summary}</p>
        {games ? (
          [...games].reverse().map((g) => (
            <section key={g.id} className="wk-game-members">
              <h3>{gameLabel(g)}</h3>
              {selection.kind === 'venue' && (
                <p>
                  {g.capacity
                    ? Math.min(g.roster.length, g.capacity) +
                      ' / ' +
                      g.capacity +
                      ' places filled'
                    : 'Capacity unavailable'}
                </p>
              )}
              <h4>Roster · {g.roster.length}</h4>
              <p>{g.roster.join(', ') || 'No roster entries'}</p>
              {g.waiting.length > 0 && (
                <>
                  <h4>Waitlist · {g.waiting.length}</h4>
                  <p>{g.waiting.join(', ')}</p>
                </>
              )}
            </section>
          ))
        ) : (
          <MemberList players={players} />
        )}
      </div>
    </Modal>
  );
}
