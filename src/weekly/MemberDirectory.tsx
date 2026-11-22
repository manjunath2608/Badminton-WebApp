import { useState } from 'react';
import { Pencil, Search, UserPlus, X } from 'lucide-react';
import { PagedList } from './PagedList';
import { PlayerCharts } from './PlayerCharts';
import {
  directoryTiers,
  checkName,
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
}: {
  stats: Stats;
  members: Members;
  onSave?: (member: Member, previous?: Member) => Promise<void>;
}) {
  const [search, setSearch] = useState(''),
    [filter, setFilter] = useState('*'),
    [name, setName] = useState(''),
    [tier, setTier] = useState('');
  const [adding, setAdding] = useState(false),
    [changing, setChanging] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const visible = stats.directory.filter(
    (p) =>
      p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase()) &&
      (filter === '*' || p.tier === filter),
  );
  async function save(value: Member, create = false) {
    if (!onSave || busy) return;
    setError('');
    setBusy(true);
    try {
      value = { ...value, name: checkName(value.name) };
      const id = playerKey(value.name);
      if (create && stats.directory.some((p) => playerKey(p.name) === id))
        throw Error('This player is already in the directory.');
      await onSave(value, members[id]);
      if (create) {
        setName('');
        setFilter(value.tier);
        setSearch('');
      }
      setChanging('');
      setAnnouncement(
        create
          ? value.name + ' added to the directory.'
          : value.name + ' updated.',
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save player.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="wk-stack wk-directory">
      <PlayerCharts stats={stats} filter={filter} onFilter={setFilter} />
      <section className="wk-panel">
        <div className="wk-section-title">
          <h2>Player directory</h2>
          {onSave && (
            <button
              className="wk-btn"
              aria-expanded={adding}
              onClick={() => setAdding(!adding)}
            >
              {adding ? <X size={15} /> : <UserPlus size={15} />}{' '}
              {adding ? 'Close' : 'New player'}
            </button>
          )}
        </div>
        {adding && onSave && (
          <form
            className="wk-toolbar wk-add"
            onSubmit={(e) => {
              e.preventDefault();
              void save({ name, tier }, true);
            }}
          >
            <label>
              Player name
              <input
                required
                autoFocus
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Skill tier
              <select value={tier} onChange={(e) => setTier(e.target.value)}>
                <option value="">Unassigned</option>
                {tiers.map((t) => (
                  <option key={t.code} value={t.code}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <button disabled={busy} className="wk-btn">
              <UserPlus size={15} /> Add player
            </button>
          </form>
        )}
        {announcement && (
          <p role="status" className="wk-roster-notice">
            {announcement}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="wk-toolbar">
          <label className="wk-search">
            <Search size={16} />
            <input
              aria-label="Search players"
              placeholder="Search players"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by skill tier"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="*">All skill tiers</option>
            <option value="">Unassigned</option>
            {tiers.map((t) => (
              <option key={t.code} value={t.code}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="wk-tier-groups">
          {directoryTiers.map((tier, index) => {
            const players = visible.filter((p) => p.tier === tier.code);
            if (!players.length) return null;
            return (
              <section className="wk-directory-group" key={tier.code}>
                <header>
                  <i style={{ background: tier.color }} />
                  <h3>{tier.name}</h3>
                  {tier.code && <small>{tier.code}</small>}
                  <b>{players.length}</b>
                </header>
                <PagedList
                  key={search}
                  items={players}
                  label={tier.name + ' players'}
                  renderItem={(p) => (
                    <li key={p.name}>
                      <span
                        className={'wk-avatar tone-' + index}
                        aria-hidden="true"
                      >
                        {p.name
                          .split(/\s+/)
                          .slice(0, 2)
                          .map((word) => word[0])
                          .join('')
                          .toLocaleUpperCase()}
                      </span>
                      <div className="wk-player-identity">
                        <strong>{p.name}</strong>
                        <small>
                          {p.sessions}{' '}
                          {p.sessions === 1 ? 'session' : 'sessions'}
                        </small>
                      </div>
                      {onSave &&
                        (changing === p.name ? (
                          <select
                            autoFocus
                            aria-label={'Skill tier for ' + p.name}
                            value={p.tier}
                            disabled={busy}
                            onBlur={() => setChanging('')}
                            onChange={(e) =>
                              void save({ name: p.name, tier: e.target.value })
                            }
                          >
                            <option value="">Unassigned</option>
                            {tiers.map((t) => (
                              <option key={t.code} value={t.code}>
                                {t.code} · {t.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <button
                            className="wk-tier-edit"
                            aria-label={'Change tier for ' + p.name}
                            title="Change skill tier"
                            onClick={() => setChanging(p.name)}
                          >
                            <Pencil size={14} />
                          </button>
                        ))}
                    </li>
                  )}
                />
              </section>
            );
          })}
        </div>
        {!visible.length && <p className="wk-sub">No matching players.</p>}
      </section>
    </div>
  );
}
