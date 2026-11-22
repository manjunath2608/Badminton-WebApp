import { useState } from 'react';
import { Search, UserPlus } from 'lucide-react';
import {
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
      if (create) setName('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save player.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wk-panel">
      <div className="wk-section-title">
        <h2>Player directory</h2>
        <span className="wk-count">{stats.directory.length}</span>
      </div>
      {onSave && (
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
      <table className="wk-table">
        <thead>
          <tr>
            <th>Player</th>
            <th>Skill tier</th>
            <th>Sessions</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((p) => (
            <tr key={p.name}>
              <td>
                <strong>{p.name}</strong>
              </td>
              <td>
                {onSave ? (
                  <select
                    aria-label={'Skill tier for ' + p.name}
                    value={p.tier}
                    disabled={busy}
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
                  (tiers.find((t) => t.code === p.tier)?.name ?? 'Unassigned')
                )}
              </td>
              <td>{p.sessions}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!visible.length && <p className="wk-sub">No matching players.</p>}
    </section>
  );
}
