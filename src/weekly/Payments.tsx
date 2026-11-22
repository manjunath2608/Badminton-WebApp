import { useState } from 'react';
import { Wallet, Check, CircleDollarSign } from 'lucide-react';
import { sessionDate, type Stats } from './club';
import {
  amountInOre,
  money,
  paymentRows,
  playerBalances,
  recordPayment,
  sessionFee,
  type Ledger,
} from './finance';
import type { useWeeklyLedger } from './useWeeklyMoney';
import { CreditWallet } from './CreditWallet';
import type { Sessions } from './schedule';

export function Payments({
  sessions,
  stats,
  initialId,
  book,
}: {
  sessions: Sessions;
  stats: Stats;
  initialId: string;
  book: ReturnType<typeof useWeeklyLedger>;
}) {
  const { ledger, error, change } = book;
  const [id, setId] = useState(initialId),
    [filter, setFilter] = useState('all'),
    [fee, setFee] = useState('');
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [wallet, setWallet] = useState(false);
  const ordered = Object.entries(sessions).sort(([, a], [, b]) =>
    b.startsAt.localeCompare(a.startsAt),
  );
  const selected = sessions[id] ? id : ordered[0]?.[0],
    session = sessions[selected];
  async function apply(fn: (book: Ledger) => Ledger, success: string) {
    setBusy(true);
    setMessage('');
    try {
      await change(fn);
      setMessage(success);
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not save payment.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  if (!ledger)
    return (
      <p className="wk-panel" role="status">
        {error || 'Loading payment ledger…'}
      </p>
    );
  const balances = playerBalances(ledger);
  const rows = session ? paymentRows(selected, session, ledger) : [];
  const paid = rows.filter((r) => r.status === 'paid'),
    due = rows.filter((r) => r.active && r.status === 'unpaid');
  const currentFee = session
    ? sessionFee(selected, session, ledger)
    : undefined;
  const totals = Object.entries(sessions).reduce(
    (sum, [key, s]) => {
      const f = sessionFee(key, s, ledger);
      for (const r of paymentRows(key, s, ledger)) {
        if (r.status === 'paid') sum.collected += r.payment?.amount ?? 0;
        if (
          !s.cancelled &&
          !s.archived &&
          r.active &&
          r.status === 'unpaid' &&
          f !== undefined
        )
          sum.due += f;
      }
      return sum;
    },
    { collected: 0, due: 0 },
  );
  const totalCredit = Object.values(balances).reduce((n, p) => n + p.amount, 0);
  return (
    <div className="wk-stack">
      <div className="wk-money-totals">
        {[
          ['Session payments', totals.collected],
          ['Outstanding fees', totals.due],
          ['Prepaid credit', totalCredit],
        ].map(([label, value]) => (
          <div key={label}>
            <span>{label}</span>
            <strong>{money(Number(value))}</strong>
          </div>
        ))}
      </div>
      <div className="wk-segment">
        <button aria-pressed={!wallet} onClick={() => setWallet(false)}>
          <CircleDollarSign size={15} />
          Session payments
        </button>
        <button
          aria-pressed={wallet}
          onClick={() => {
            setWallet(true);
            setMessage('');
          }}
        >
          <Wallet size={15} />
          Prepaid balances
        </button>
      </div>
      {message && (
        <p className="wk-notice" role="status">
          {message}
        </p>
      )}
      {!wallet ? (
        <section className="wk-panel">
          <h2>Session payments</h2>
          <div className="wk-toolbar">
            <label>
              Session
              <select
                value={selected ?? ''}
                onChange={(e) => {
                  setId(e.target.value);
                  setFee('');
                  setMessage('');
                }}
              >
                {ordered.map(([key, s]) => (
                  <option key={key} value={key}>
                    {sessionDate(s, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}{' '}
                    · {s.startsAt.slice(11)} · {s.venue}
                    {s.cancelled ? ' (cancelled)' : ''}
                    {s.archived ? ' (archived)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {session && (
              <form
                className="wk-inline"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (
                    await apply((book) => {
                      if (sessionFee(selected, session, book) !== currentFee)
                        throw Error(
                          'The fee changed. Review it and try again.',
                        );
                      return {
                        ...book,
                        fees: { ...book.fees, [selected]: amountInOre(fee) },
                      };
                    }, 'Session fee updated.')
                  )
                    setFee('');
                }}
              >
                <label>
                  Session fee (SEK)
                  <input
                    aria-label="Session fee in SEK"
                    inputMode="decimal"
                    placeholder={
                      currentFee === undefined
                        ? 'Set fee'
                        : String(currentFee / 100)
                    }
                    value={fee}
                    onChange={(e) => setFee(e.target.value)}
                  />
                </label>
                <button className="wk-btn secondary" disabled={busy || !fee}>
                  Save fee
                </button>
              </form>
            )}
          </div>
          <div className="wk-toolbar">
            <strong>
              {paid.length} paid · {due.length} unpaid
            </strong>
            <select
              aria-label="Filter payment status"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {['all', 'paid', 'unpaid', 'review'].map((v) => (
                <option key={v} value={v}>
                  {
                    {
                      all: 'All statuses',
                      paid: 'Paid',
                      unpaid: 'Unpaid',
                      review: 'Needs review',
                    }[v]
                  }
                </option>
              ))}
            </select>
          </div>
          <div className="wk-payrows">
            {rows
              .filter((r) => filter === 'all' || r.status === filter)
              .map((r) => (
                <div key={r.key}>
                  <div>
                    <strong>{r.name}</strong>
                    <small>
                      {r.active ? '' : 'Withdrawn · '}
                      {r.status === 'paid'
                        ? r.payment?.method === 'prepaid'
                          ? 'Prepaid credit'
                          : r.payment?.method === 'sheet'
                            ? 'Sheet payment'
                            : 'Direct payment'
                        : r.status === 'unpaid'
                          ? 'Unpaid'
                          : 'Needs review'}
                      {r.payment?.amount !== undefined
                        ? ' · ' + money(r.payment.amount)
                        : ''}
                    </small>
                  </div>
                  <div className="wk-actions">
                    {(r.status === 'paid'
                      ? (['unpaid'] as const)
                      : ([
                          'external',
                          'prepaid',
                          ...(r.status === 'review'
                            ? (['unpaid'] as const)
                            : []),
                        ] as const)
                    ).map((method) => (
                      <button
                        key={method}
                        disabled={
                          busy ||
                          (method === 'prepaid' &&
                            (session.cancelled ||
                              session.archived ||
                              (balances[r.key]?.amount ?? 0) <
                                (currentFee ?? Infinity)))
                        }
                        className="wk-mini"
                        onClick={() => {
                          const at = Date.now();
                          void apply(
                            (book) =>
                              recordPayment(
                                book,
                                selected,
                                r.name,
                                method,
                                r.payment,
                                at,
                                session,
                                currentFee,
                              ),
                            'Payment status updated for ' + r.name + '.',
                          );
                        }}
                      >
                        {method === 'prepaid' ? (
                          'Use credit'
                        ) : method === 'external' ? (
                          <>
                            <Check size={13} />
                            Mark paid
                          </>
                        ) : r.status === 'paid' ? (
                          'Reverse payment'
                        ) : (
                          'Mark unpaid'
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
          </div>
          {Object.values(ledger.history ?? {}).some(
            (h) => h.sessionId === selected,
          ) && (
            <details className="wk-subheading">
              <summary>Payment history</summary>
              {Object.entries(ledger.history ?? {})
                .filter(([, h]) => h.sessionId === selected)
                .sort(([, a], [, b]) => b.at - a.at)
                .map(([key, h]) => (
                  <div className="wk-history" key={key}>
                    <strong>{h.name}</strong>
                    <span>
                      {h.action} · {h.method} · {money(h.amount)}
                    </span>
                    <small>
                      {new Date(h.at).toLocaleString('en-GB', {
                        timeZone: 'Europe/Stockholm',
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </small>
                  </div>
                ))}
            </details>
          )}
          {!rows.length && (
            <p className="wk-sub">No players for this session.</p>
          )}
        </section>
      ) : (
        <CreditWallet
          ledger={ledger}
          sessions={sessions}
          stats={stats}
          change={change}
        />
      )}
    </div>
  );
}
