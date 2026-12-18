import { useState } from 'react';
import { useIsAtLeast } from '../components/layout/breakpoints';
import { Check, Copy, ExternalLink, LayoutGrid } from 'lucide-react';
import { copyTextToClipboard } from '../utils/shareLinks';
import { rosterNames, type Stats } from './club';
import { maxExtraPlayers, numberedCourts, playersPerCourt } from './courts';
import {
  draftLineup,
  groupingLabels,
  isDayBefore,
  lineupMessage,
  validLineup,
  type CourtGroup,
  type Grouping,
  type VenueLineup,
} from './lineup';
import type { Session } from './schedule';

type Draft = { mode: Grouping; groups: CourtGroup[] };
type SharingContext = {
  ownerId: string;
  venueCodes: Record<string, string>;
  otherSessions: [string, Session][];
};
function draftKey(ownerId: string, id: string) {
  return 'weekly-lineup:' + JSON.stringify([ownerId, id]);
}
function restoreDraft(
  storageKey: string,
  names: string[],
  courts: number[],
  directory: Stats['directory'],
) {
  const fresh: Draft = {
    mode: 'similar',
    groups: draftLineup(names, courts, directory, 'similar'),
  };
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return { draft: fresh, notice: '' };
    const draft = JSON.parse(raw);
    if (
      draft &&
      Object.hasOwn(groupingLabels, draft.mode) &&
      validLineup(draft.groups, courts, names)
    )
      return { draft: draft as Draft, notice: '' };
    return {
      draft: fresh,
      notice: 'The courts or roster changed. Review the updated lineup.',
    };
  } catch {
    return { draft: fresh, notice: '' };
  }
}

function LineupEditor({
  id,
  session,
  courts,
  names,
  directory,
  ownerId,
  venueCodes,
  otherSessions,
}: SharingContext & {
  id: string;
  session: Session;
  courts: number[];
  names: string[];
  directory: Stats['directory'];
}) {
  const storageKey = draftKey(ownerId, id);
  const [restored] = useState(() =>
    restoreDraft(storageKey, names, courts, directory),
  );
  const [combine, setCombine] = useState(true);
  const [draft, setDraft] = useState(restored.draft),
    [picked, setPicked] = useState(''),
    [notice, setNotice] = useState(restored.notice);
  const bookings: [string, Session][] = [
    [id, session],
    ...(combine ? otherSessions : []),
  ];
  bookings.sort(
    ([aId, a], [bId, b]) =>
      a.venue.localeCompare(b.venue, 'sv') || aId.localeCompare(bId),
  );
  const lineups: VenueLineup[] = [];
  const issues: string[] = [];
  const regrouped: string[] = [];
  for (const [key, booking] of bookings) {
    const code = venueCodes[booking.venue.trim().toLowerCase()]?.trim();
    if (!code) {
      issues.push('Entrance code unavailable for ' + booking.venue + '.');
      continue;
    }
    let groups = draft.groups;
    if (key !== id) {
      const booked = numberedCourts(booking.courts);
      const roster = rosterNames(booking.players);
      if (
        !booked ||
        !roster.length ||
        roster.length > booked.length * playersPerCourt + maxExtraPlayers
      ) {
        issues.push(
          'Review the courts and roster for ' +
            booking.venue +
            ' before sharing both lineups.',
        );
        continue;
      }
      const saved = restoreDraft(
        draftKey(ownerId, key),
        roster,
        booked,
        directory,
      );
      if (saved.notice) regrouped.push(booking.venue);
      groups = saved.draft.groups;
    }
    lineups.push({ session: booking, groups, code });
  }
  const text = issues.length ? '' : lineupMessage(lineups);
  function update(next: Draft) {
    setDraft(next);
    setPicked('');
    setNotice('');
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      setNotice(
        'Browser storage is unavailable. Copy the message to keep these edits.',
      );
    }
  }
  function choosePlayer(name: string) {
    if (!picked || picked === name) {
      setPicked(picked === name ? '' : name);
      return;
    }
    update({
      ...draft,
      groups: draft.groups.map((g) => ({
        ...g,
        players: g.players.map((n) =>
          n === picked ? name : n === name ? picked : n,
        ),
      })),
    });
  }
  function moveTo(court: number) {
    if (!picked) return;
    update({
      ...draft,
      groups: draft.groups.map((g) => ({
        ...g,
        players:
          g.court === court
            ? [...g.players, picked]
            : g.players.filter((n) => n !== picked),
      })),
    });
  }
  return (
    <div className="wk-lineup-editor">
      <fieldset className="wk-choice-field">
        <legend>Group players by</legend>
        <div className="wk-radio-choices">
          {(Object.keys(groupingLabels) as Grouping[]).map((mode) => (
            <label key={mode}>
              <input
                type="radio"
                name="lineup-grouping"
                checked={draft.mode === mode}
                onChange={() =>
                  update({
                    mode,
                    groups: draftLineup(names, courts, directory, mode),
                  })
                }
              />
              <span>{groupingLabels[mode]}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="wk-sub">
        {picked
          ? 'Select another player to swap with ' +
            picked +
            ', or move them to a court with space.'
          : 'Select two names to swap their places. Edits are saved in this browser.'}
      </p>
      <div className="wk-lineup-grid">
        {draft.groups.map((g) => (
          <section key={g.court}>
            <h4>
              Court {g.court}{' '}
              <small>
                {g.players.length > playersPerCourt
                  ? '+' + (g.players.length - playersPerCourt) + ' extra'
                  : g.players.length + '/' + playersPerCourt}
              </small>
            </h4>
            <ul>
              {g.players.map((name) => (
                <li key={name}>
                  <button
                    type="button"
                    aria-pressed={picked === name}
                    onClick={() => choosePlayer(name)}
                  >
                    {name}
                    {picked === name && <Check size={14} />}
                  </button>
                </li>
              ))}
            </ul>
            {picked &&
              !g.players.includes(picked) &&
              (g.players.length < playersPerCourt ||
                (g.players.length === playersPerCourt &&
                  draft.groups.some(
                    (source) =>
                      source.players.includes(picked) &&
                      source.players.length > playersPerCourt,
                  ))) && (
                <button
                  type="button"
                  className="wk-mini"
                  onClick={() => moveTo(g.court)}
                >
                  Move {picked} here
                </button>
              )}
          </section>
        ))}
      </div>
      {otherSessions.length > 0 && (
        <label className="wk-scope">
          <input
            type="checkbox"
            checked={combine}
            onChange={(e) => setCombine(e.target.checked)}
          />
          Include simultaneous sessions (
          {otherSessions.map(([, s]) => s.venue).join(', ')})
        </label>
      )}
      {combine && otherSessions.length > 0 && (
        <p className="wk-sub">
          Open each session to adjust its groups. New lineups use similar skill
          levels.
        </p>
      )}
      {regrouped.length > 0 && (
        <p className="wk-sub" role="status">
          Review the updated groups for {regrouped.join(', ')}. The courts or
          roster changed.
        </p>
      )}
      {issues.length > 0 && <p role="status">{issues.join(' ')}</p>}
      {text && (
        <>
          <label className="wk-lineup-preview">
            WhatsApp message
            <textarea readOnly rows={7} value={text} />
          </label>
          <div className="wk-actions">
            <button
              type="button"
              className="wk-mini"
              onClick={async () =>
                setNotice(
                  (await copyTextToClipboard(text)) === 'copied'
                    ? 'Lineup copied.'
                    : 'Select the message above to copy it.',
                )
              }
            >
              <Copy size={14} />
              Copy message
            </button>
            <a
              className="wk-btn"
              href={'https://wa.me/?text=' + encodeURIComponent(text)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} />
              Open WhatsApp
            </a>
          </div>
        </>
      )}
      {notice && (
        <p className="wk-sub" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
export function CourtLineup({
  id,
  session,
  ownerId,
  directory,
  otherSessions,
  venueCodes,
}: SharingContext & {
  id: string;
  session: Session;
  directory: Stats['directory'];
}) {
  const tomorrow = isDayBefore(session.startsAt);
  const [open, setOpen] = useState(false);
  const wide = useIsAtLeast(761);
  const courts = numberedCourts(session.courts),
    names = rosterNames(session.players);
  return (
    <div className="wk-lineup">
      <button
        className="wk-mini"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <LayoutGrid size={15} />
        {tomorrow && wide ? 'Tomorrow’s court lineup' : 'Court lineup'}
      </button>
      {open &&
        (!courts ? (
          <p className="wk-sub">
            Enter the booked court numbers in Edit session to prepare the
            lineup.
          </p>
        ) : !names.length ? (
          <p className="wk-sub">
            Add players to the roster to prepare the lineup.
          </p>
        ) : names.length > courts.length * playersPerCourt + maxExtraPlayers ? (
          <p role="alert">
            The roster exceeds the two extra places allowed. Update the roster
            or booked courts before sharing.
          </p>
        ) : (
          <LineupEditor
            key={JSON.stringify([id, ownerId, courts, names])}
            session={session}
            courts={courts}
            names={names}
            directory={directory}
            id={id}
            ownerId={ownerId}
            otherSessions={otherSessions}
            venueCodes={venueCodes}
          />
        ))}
    </div>
  );
}
