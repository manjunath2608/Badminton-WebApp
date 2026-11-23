import { useState } from 'react';
import { Check, Copy, ExternalLink, LayoutGrid } from 'lucide-react';
import { copyTextToClipboard } from '../utils/shareLinks';
import { rosterNames, type Stats } from './club';
import { numberedCourts, playersPerCourt } from './courts';
import {
  draftLineup,
  groupingLabels,
  isDayBefore,
  lineupMessage,
  validLineup,
  type CourtGroup,
  type Grouping,
} from './lineup';
import type { Session } from './schedule';

type Draft = { mode: Grouping; groups: CourtGroup[] };
function LineupEditor({
  session,
  courts,
  names,
  directory,
  storageKey,
}: {
  session: Session;
  courts: number[];
  names: string[];
  directory: Stats['directory'];
  storageKey: string;
}) {
  const [restored] = useState(() => {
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
  });
  const [draft, setDraft] = useState(restored.draft),
    [picked, setPicked] = useState(''),
    [notice, setNotice] = useState(restored.notice);
  const text = lineupMessage(session, draft.groups);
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
                {g.players.length}/{playersPerCourt}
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
              g.players.length < playersPerCourt && (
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
}: {
  id: string;
  session: Session;
  ownerId: string;
  directory: Stats['directory'];
}) {
  const tomorrow = isDayBefore(session.startsAt);
  const [expanded, setOpen] = useState<boolean | null>(null);
  const open = expanded ?? tomorrow;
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
        {tomorrow ? 'Tomorrow’s court lineup' : 'Court lineup'}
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
        ) : names.length > courts.length * playersPerCourt ? (
          <p role="alert">
            The roster exceeds five players per court. Update the roster or
            booked courts before sharing.
          </p>
        ) : (
          <LineupEditor
            key={JSON.stringify([id, ownerId, courts, names])}
            session={session}
            courts={courts}
            names={names}
            directory={directory}
            storageKey={'weekly-lineup:' + JSON.stringify([ownerId, id])}
          />
        ))}
    </div>
  );
}
