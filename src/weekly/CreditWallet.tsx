import { removalCredit } from './rosterRemoval';
import { ActivityCardHeader } from './ActivityCardHeader';
import { SessionPicker } from './SessionPicker';
import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, History, Pencil, Plus, Wallet, X } from 'lucide-react';
import { checkName, playerKey, sessionDate, type Stats } from './club';
import {
  amountInOre,
  money,
  playerBalances,
  recordPayment,
  sessionFee,
  updateCredit,
  type Ledger,
} from './finance';
import { playerNames, type Session, type Sessions } from './schedule';

type Mode = 'session' | 'topup' | 'balance';
type Change = (mutate: (current: Ledger) => Ledger) => Promise<void>;

function sessionLabel(s: Session) {
  return (
    sessionDate(s, { day: 'numeric', month: 'short', year: 'numeric' }) +
    ' · ' +
    s.startsAt.slice(11) +
    ' · ' +
    s.venue
  );
}

function CreditHistory({
  ledger,
  sessions,
  account,
}: {
  ledger: Ledger;
  sessions: Sessions;
  account?: string;
}) {
  const movements: {
    id: string;
    name: string;
    amount: number;
    at: number;
    label: string;
    detail: string;
    cashRefund?: number;
  }[] = Object.entries(ledger.credits ?? {})
    .filter(([id]) => !ledger.history?.[id]?.removal)
    .map(([id, c]) => ({
      id: 'credit-' + id,
      name: c.name,
      amount: c.amount,
      at: c.at,
      label: c.kind === 'adjustment' ? 'Balance correction' : 'Credit added',
      detail: c.note,
    }));
  const charges = new Set(
    Object.values(ledger.history ?? {})
      .filter((h) => h.method === 'prepaid' && h.action === 'payment')
      .map((h) => JSON.stringify([h.sessionId, playerKey(h.name), h.at])),
  );
  for (const [id, h] of Object.entries(ledger.history ?? {})) {
    if (h.removal === 'swish' || h.removal === 'prepaid') {
      const booking = sessions[h.sessionId]
        ? sessionLabel(sessions[h.sessionId])
        : 'Session ' + h.sessionId;
      if (
        h.method === 'prepaid' &&
        h.priorAmount &&
        !charges.has(
          JSON.stringify([h.sessionId, playerKey(h.name), h.priorAt]),
        )
      ) {
        movements.push({
          id: 'original-' + id,
          name: h.name,
          at: h.priorAt ?? 0,
          amount: -h.priorAmount,
          label: 'Session paid with credit',
          detail: booking,
        });
      }
      movements.push({
        id: 'history-' + id,
        name: h.name,
        at: h.at,
        amount: h.removal === 'prepaid' ? removalCredit : 0,
        ...(h.removal === 'swish' && { cashRefund: h.amount }),
        label:
          h.removal === 'prepaid'
            ? 'Returned to prepaid'
            : 'Manual Swish refund',
        detail:
          h.removal === 'swish'
            ? 'Prepaid balance unchanged · ' + booking
            : booking,
      });
      continue;
    }
    if (h.method !== 'prepaid' || h.action === 'unpaid') continue;
    movements.push({
      id: 'history-' + id,
      name: h.name,
      amount: h.action === 'payment' ? -h.amount : h.amount,
      at: h.at,
      label:
        h.action === 'payment'
          ? 'Session paid with credit'
          : 'Session payment reversed',
      detail: sessions[h.sessionId]
        ? sessionLabel(sessions[h.sessionId])
        : 'Session ' + h.sessionId,
    });
  }
  // Older payments can have a balance impact without a history entry.
  for (const [id, rows] of Object.entries(ledger.payments ?? {})) {
    for (const [key, p] of Object.entries(rows)) {
      if (
        p.method !== 'prepaid' ||
        p.status !== 'paid' ||
        charges.has(JSON.stringify([id, key, p.at]))
      )
        continue;
      movements.push({
        id: 'payment-' + id + '-' + key,
        name: p.name,
        amount: -(p.amount ?? 0),
        at: p.at ?? 0,
        label: 'Session paid with credit',
        detail: sessions[id] ? sessionLabel(sessions[id]) : 'Session ' + id,
      });
    }
  }
  const visible = movements
    .filter((m) => !account || playerKey(m.name) === account)
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
  return (
    <section className="wk-panel wk-activity-card wk-signups">
      <ActivityCardHeader
        title={account ? 'Player credit history' : 'Credit history'}
        icon={History}
      />
      {!visible.length && <p className="wk-sub">No credit activity yet.</p>}
      <ul className="wk-credit-history">
        {visible.map((m) => (
          <li key={m.id}>
            <div>
              <strong>{account ? m.label : m.name + ' · ' + m.label}</strong>
              <small>{m.detail}</small>
              {m.at > 0 && (
                <small>
                  {new Date(m.at).toLocaleString('en-GB', {
                    timeZone: 'Europe/Stockholm',
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </small>
              )}
            </div>
            <b
              className={
                m.cashRefund !== undefined ? '' : m.amount < 0 ? 'out' : 'in'
              }
            >
              {m.amount > 0 ? '+' : ''}
              {money(m.cashRefund ?? m.amount)}
            </b>
          </li>
        ))}
      </ul>
    </section>
  );
}

function AccountEditor({
  name,
  ledger,
  sessions,
  balance,
  change,
  close,
}: {
  name: string;
  ledger: Ledger;
  sessions: Sessions;
  balance: number;
  change: Change;
  close: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  const key = playerKey(name);
  const [mode, setMode] = useState<Mode>(balance > 0 ? 'session' : 'topup');
  const [baseline, setBaseline] = useState(balance),
    [amount, setAmount] = useState(''),
    [note, setNote] = useState('');
  const [id, setId] = useState(''),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState(''),
    [error, setError] = useState('');
  const options = Object.entries(sessions)
    .filter(
      ([sid, s]) =>
        !s.cancelled &&
        !s.archived &&
        ledger.payments?.[sid]?.[key]?.status !== 'paid' &&
        playerNames(s.players).some((n) => playerKey(n) === key),
    )
    .sort(
      ([, a], [, b]) =>
        b.startsAt.localeCompare(a.startsAt) || a.venue.localeCompare(b.venue),
    );
  const selected = options.find(([sid]) => sid === id)?.[1];
  const fee = selected && sessionFee(id, selected, ledger);
  let value: number | undefined;
  if (amount.trim()) {
    try {
      value = amountInOre(amount);
    } catch {
      /* The field reports its expected format on submit. */
    }
  }
  const stale = mode === 'balance' && baseline !== balance;
  const after =
    mode === 'session'
      ? fee === undefined
        ? undefined
        : balance - fee
      : value === undefined
        ? undefined
        : mode === 'balance'
          ? value
          : balance + value;
  function choose(next: Mode) {
    setMode(next);
    setBaseline(balance);
    setAmount(next === 'balance' ? String(balance / 100) : '');
    setNote('');
    setId('');
    setStatus('');
    setError('');
  }
  async function save() {
    if (busy) return;
    setBusy(true);
    setStatus('');
    setError('');
    try {
      // Event-handler timestamp, not render: purity rule false positive here.
      // eslint-disable-next-line react-hooks/purity
      const at = Date.now();
      if (mode === 'session') {
        if (!selected || fee === undefined)
          throw Error('Choose a session with a fee.');
        const expected = ledger.payments?.[id]?.[key];
        await change((current) => {
          if ((playerBalances(current)[key]?.amount ?? 0) !== balance)
            throw Error(
              'The available credit changed. Review the balance before using it.',
            );
          return recordPayment(
            current,
            id,
            name,
            'prepaid',
            expected,
            at,
            selected,
            fee,
          );
        });
        setStatus(
          money(fee) +
            ' used for ' +
            sessionLabel(selected) +
            '. ' +
            name +
            ' is marked paid.',
        );
        setId('');
      } else {
        const entryId = crypto.randomUUID();
        await change((current) =>
          updateCredit(
            current,
            name,
            amount,
            mode,
            baseline,
            note,
            entryId,
            at,
          ),
        );
        setStatus(
          mode === 'balance'
            ? 'Balance set to ' + money(value!) + '.'
            : money(value!) + ' added to ' + name + '’s balance.',
        );
        if (mode === 'balance') {
          setBaseline(value!);
          setAmount(String(value! / 100));
        } else setAmount('');
        setNote('');
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not save the credit change.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="wk-panel wk-activity-card wk-skills wk-credit-editor">
      <header className="wk-activity-head">
        <div>
          <h2 ref={title} tabIndex={-1}>
            {name}
          </h2>
          <p>
            <strong>{money(balance)}</strong> available credit
          </p>
        </div>
        <button
          className="wk-mini"
          aria-label="Close player credit"
          disabled={busy}
          onClick={close}
        >
          <X size={16} />
        </button>
      </header>
      <div className="wk-segment wk-credit-modes">
        {(
          [
            ['session', 'Use for session', CalendarCheck],
            ['topup', 'Add credit', Plus],
            ['balance', 'Set balance', Pencil],
          ] as const
        ).map(([m, label, Icon]) => (
          <button
            key={m}
            disabled={busy}
            aria-pressed={mode === m}
            onClick={() => choose(m)}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>
      <form
        className="wk-credit-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <fieldset disabled={busy}>
          {mode === 'session' ? (
            <>
              <SessionPicker
                sessions={options}
                value={selected ? id : ''}
                onChange={(key) => {
                  setId(key);
                  setStatus('');
                  setError('');
                }}
              />
              {!options.length && (
                <p className="wk-sub">
                  No sessions to pay for. Add the player to a session roster if
                  they’re joining a new game.
                </p>
              )}
              {selected && fee === undefined && (
                <p>Set the session fee in Session payments first.</p>
              )}
              {selected && fee !== undefined && (
                <p className="wk-sub">
                  Session fee <strong>{money(fee)}</strong>
                </p>
              )}
              {fee !== undefined && fee > balance && (
                <p role="alert">
                  Add {money(fee - balance)} more credit to cover this session.
                </p>
              )}
            </>
          ) : (
            <>
              <label>
                {mode === 'balance'
                  ? 'New available balance (SEK)'
                  : 'Credit to add (SEK)'}
                <input
                  required
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <label>
                Note (optional)
                <input
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={
                    mode === 'balance'
                      ? 'Reason for the correction'
                      : 'Payment reference or note'
                  }
                />
              </label>
              {stale && (
                <p role="alert">
                  The balance has changed.{' '}
                  <button
                    type="button"
                    className="wk-mini"
                    onClick={() => choose('balance')}
                  >
                    Review current balance
                  </button>
                </p>
              )}
            </>
          )}
          {after !== undefined && after >= 0 && !stale && (
            <div className="wk-credit-preview">
              <span>
                Balance after{' '}
                {mode === 'session'
                  ? 'payment'
                  : mode === 'balance'
                    ? 'correction'
                    : 'top-up'}
              </span>
              <strong>{money(after)}</strong>
            </div>
          )}
          <button
            className="wk-btn"
            disabled={
              busy ||
              stale ||
              (mode === 'session'
                ? fee === undefined || fee > balance
                : !amount.trim() || (mode === 'balance' && value === balance))
            }
          >
            {busy
              ? 'Saving…'
              : mode === 'session'
                ? fee === undefined
                  ? 'Use credit'
                  : 'Use ' + money(fee) + ' for session'
                : mode === 'balance'
                  ? 'Save balance'
                  : 'Save top-up'}
          </button>
        </fieldset>
      </form>
      {status && (
        <p className="wk-notice" role="status">
          {status}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

export function CreditWallet({
  ledger,
  sessions,
  stats,
  change,
}: {
  ledger: Ledger;
  sessions: Sessions;
  stats: Stats;
  change: Change;
}) {
  const balances = playerBalances(ledger);
  const opener = useRef<HTMLElement | null>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [player, setPlayer] = useState(''),
    [query, setQuery] = useState(''),
    [error, setError] = useState('');
  const accounts = Object.values(balances);
  const visibleAccounts = accounts
    .filter((account) => account.amount !== 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const names = new Map(
    [...stats.directory, ...accounts].map((p) => [playerKey(p.name), p.name]),
  );
  function open(raw: string) {
    try {
      const name = checkName(raw);
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      setPlayer(names.get(playerKey(name)) ?? name);
      setQuery('');
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enter a player name.');
    }
  }
  return (
    <div className="wk-stack">
      <div className="wk-wallet-layout">
        <section className="wk-panel wk-activity-card wk-skills wk-credit-accounts">
          <ActivityCardHeader title="Prepaid balances" icon={Wallet} />
          <form
            className="wk-credit-search"
            onSubmit={(e) => {
              e.preventDefault();
              open(query);
            }}
          >
            <label>
              Find or add a player
              <input
                ref={searchInput}
                required
                maxLength={80}
                list="wk-wallet-players"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <datalist id="wk-wallet-players">
              {[...names.values()]
                .sort((a, b) => a.localeCompare(b, 'sv'))
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </datalist>
            <button className="wk-btn secondary">Open player</button>
          </form>
          {error && <p role="alert">{error}</p>}
          <ul className="wk-wallet-accounts">
            {visibleAccounts.map((a) => (
              <li key={playerKey(a.name)}>
                <button
                  aria-pressed={playerKey(player) === playerKey(a.name)}
                  onClick={() => open(a.name)}
                >
                  <span>{a.name}</span>
                  <strong>{money(a.amount)}</strong>
                  <Pencil size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {!visibleAccounts.length && (
            <p className="wk-sub">
              No prepaid balances to show. Open a player to add credit.
            </p>
          )}
        </section>
        {player ? (
          <AccountEditor
            key={playerKey(player)}
            name={player}
            balance={balances[playerKey(player)]?.amount ?? 0}
            ledger={ledger}
            sessions={sessions}
            change={change}
            close={() => {
              setPlayer('');
              (opener.current?.isConnected
                ? opener.current
                : searchInput.current
              )?.focus();
            }}
          />
        ) : (
          <section className="wk-panel wk-activity-card wk-wallet-empty">
            <ActivityCardHeader title="Player credit" icon={Wallet} />
            <p className="wk-sub">
              Select a player to edit their balance or pay for a session.
            </p>
          </section>
        )}
      </div>
      <CreditHistory
        ledger={ledger}
        sessions={sessions}
        account={player ? playerKey(player) : undefined}
      />
    </div>
  );
}
