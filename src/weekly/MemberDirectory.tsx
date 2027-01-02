import { useState } from 'react';
import { Pencil, Search, UserMinus, UserPlus } from 'lucide-react';
import { ToastContainer } from '../components/common/Toast';
import { useToastStore } from '../stores/toastStore';
import { MemberEditor } from './MemberEditor';
import { MemberStatusDialog } from './MemberStatusDialog';
import { ScrollableList } from './ScrollableList';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerCharts } from './PlayerCharts';
import { PremiumSelect } from './PremiumSelect';
import {
  directoryTiers,
  normalizeName,
  playerKey,
  tiers,
  type Member,
  type Members,
  type Stats,
} from './club';

export function MemberDirectory({
  stats,
  members,
  onSave,
  showStatistics = false,
}: {
  stats: Stats;
  showStatistics?: boolean;
  members: Members;
  onSave?: (member: Member, previous?: Member) => Promise<void>;
}) {
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('*');
  // Keep the stored record from the moment editing began for the transaction's conflict check.
  const [editor, setEditor] = useState<{
    player?: Member;
    previous?: Member;
  } | null>(null);
  const [statusChange, setStatusChange] = useState<{
    player: Member;
    previous?: Member;
  } | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const query = normalizeName(search);
  const showingRemoved = !!onSave && filter === 'removed';
  const visible = (showingRemoved ? stats.removed : stats.directory).filter(
    (p) =>
      normalizeName(p.name).includes(query) &&
      (showingRemoved || filter === '*' || p.tier === filter),
  );
  return (
    <div className="wk-stack wk-directory wk-workspace-tab">
      {showStatistics && <PlayerCharts stats={stats} filter={filter} onFilter={setFilter} />}
      <section className="wk-panel wk-member-directory">
        <header className="wk-section-title wk-workspace-heading">
          <h2>Player directory</h2>
          {onSave && (
            <button
              type="button"
              className="wk-btn"
              aria-haspopup="dialog"
              onClick={() => setEditor({})}
            >
              <UserPlus size={15} /> New player
            </button>
          )}
        </header>
        {editor && onSave && (
          <MemberEditor
            player={editor.player}
            onClose={() => setEditor(null)}
            onSave={async (value) => {
              const creating = !editor.player;
              if (creating && members[playerKey(value.name)]?.removed)
                throw Error(
                  'This player was removed. Select Removed players in the directory to restore them.',
                );
              if (
                creating &&
                stats.directory.some(
                  (p) => playerKey(p.name) === playerKey(value.name),
                )
              )
                throw Error(
                  'This player is already in the directory. Use their pencil to edit their level.',
                );
              await onSave(value, editor.previous);
              if (creating) setSearch('');
              // The tier filter only changes when the user picks another
              // option; assigning a level must not jump the view to it.
              const level = directoryTiers.find((t) => t.code === value.tier)!;
              const label = level.code
                ? level.code + ' · ' + level.name
                : level.name;
              addToast({
                type: 'success',
                message: creating
                  ? value.name + ' added to ' + label + '.'
                  : value.name + ' moved to ' + label + '.',
              });
            }}
          />
        )}
        {statusChange && onSave && (
          <MemberStatusDialog
            player={statusChange.player}
            onClose={() => setStatusChange(null)}
            onSave={async (value) => {
              await onSave(value, statusChange.previous);
              addToast({
                type: 'success',
                message:
                  value.name +
                  (value.removed
                    ? ' removed from the directory.'
                    : ' restored to the directory.'),
              });
            }}
          />
        )}
        <div className="wk-toolbar wk-directory-tools">
          <label className="wk-search">
            <Search size={16} />
            <input
              aria-label="Search players"
              placeholder="Search players"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <PremiumSelect
            label="Filter by skill tier"
            value={filter}
            options={[
              { value: '*', label: 'All skill tiers' },
              { value: '', label: 'Unassigned' },
              ...tiers.map((t) => ({
                value: t.code,
                label: `${t.code} · ${t.name}`,
                badge: t.code,
              })),
              ...(onSave && (stats.removed.length > 0 || showingRemoved)
                ? [{ value: 'removed', label: 'Removed players', hint: String(stats.removed.length) }]
                : []),
            ]}
            onChange={setFilter}
          />
        </div>
        <div className="wk-tier-groups">
          {directoryTiers.map((tier) => {
            const players = visible.filter((p) => p.tier === tier.code);
            if (!players.length) return null;
            return (
              <section className="wk-directory-group" key={tier.code}>
                <header>
                  <i style={{ background: tier.color }} />
                  <h3>{tier.name}</h3>
                  {tier.code && (
                    <small className={'wk-level tone-' + tier.tone}>
                      {tier.code}
                    </small>
                  )}
                  <b
                    aria-label={
                      players.length +
                      (players.length === 1 ? ' player' : ' players')
                    }
                  >
                    {players.length}
                  </b>
                </header>
                <ScrollableList
                  key={search}
                  items={players}
                  label={tier.name + ' players'}
                  renderItem={(p) => (
                    <li key={p.name}>
                      <PlayerAvatar name={p.name} tone={tier.tone} />
                      <div className="wk-player-identity">
                        <strong>{p.name}</strong>
                        {showStatistics && <small>
                          {p.sessions ? p.sessions + (p.sessions === 1 ? ' session' : ' sessions') : 'No recorded signup'}
                        </small>}
                      </div>
                      {onSave && !showingRemoved && (
                        <button
                          type="button"
                          className="wk-tier-edit"
                          aria-haspopup="dialog"
                          aria-label={'Change tier for ' + p.name}
                          title="Change skill level"
                          onClick={() =>
                            setEditor({
                              player: { name: p.name, tier: p.tier },
                              previous: members[playerKey(p.name)],
                            })
                          }
                        >
                          <Pencil size={16} />
                        </button>
                      )}
                      {onSave && (
                        <button
                          type="button"
                          className={
                            showingRemoved
                              ? 'wk-mini'
                              : 'wk-tier-edit wk-member-remove'
                          }
                          aria-haspopup="dialog"
                          aria-label={
                            (showingRemoved ? 'Restore ' : 'Remove ') + p.name
                          }
                          title={
                            showingRemoved ? 'Restore player' : 'Remove player'
                          }
                          onClick={() =>
                            setStatusChange({
                              player: {
                                name: p.name,
                                tier: p.tier,
                                removed: p.removed,
                              },
                              previous: members[playerKey(p.name)],
                            })
                          }
                        >
                          {showingRemoved ? 'Restore' : <UserMinus size={18} />}
                        </button>
                      )}
                    </li>
                  )}
                />
              </section>
            );
          })}
        </div>
        {!visible.length && (
          <p className="wk-sub" role="status">
            No matching players.{' '}
            {(search || filter !== '*') && (
              <button type="button" className="wk-mini" onClick={() => { setSearch(''); setFilter('*'); }}>
                Clear search
              </button>
            )}
          </p>
        )}
      </section>
      {onSave && !editor && <ToastContainer />}
    </div>
  );
}
