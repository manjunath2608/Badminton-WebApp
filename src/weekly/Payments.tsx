import { useState } from 'react';
import { Wallet, Check, CircleDollarSign, ReceiptText } from 'lucide-react';
import { ActivityCardHeader } from './ActivityCardHeader';
import { PaymentReport } from './PaymentReport';
import './payments.css';
import { SessionPicker } from './SessionPicker';
import { type Stats } from './club';
import {
  amountInOre,
  money,
  sessionPayments,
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
  openSession = false,
  book,
}: {
  sessions: Sessions;
  stats: Stats;
  initialId: string;
  openSession?: boolean;
  book: ReturnType<typeof useWeeklyLedger>;
}) {
  const { ledger, error, change } = book;
  const [id, setId] = useState(initialId),
    [filter, setFilter] = useState('all'),
    [fee, setFee] = useState('');
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [wallet, setWallet] = useState(!openSession),
    [report, setReport] = useState(false);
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
  const { rows, roster, excluded } = session
    ? sessionPayments(selected, session, ledger)
    : { rows: [], roster: [], excluded: [] };
  const paid = roster.filter(r => r.status === 'paid'),
    due = roster.filter(r => r.status === 'unpaid');
  const currentFee = session
    ? sessionFee(selected, session, ledger)
    : undefined;
  const paidTotal = paid.reduce((sum, row) => sum + (row.payment?.amount ?? 0), 0);
  const totalCredit = Object.values(balances).reduce((n, p) => n + p.amount, 0);
  const visibleRows = rows.filter(
    (r) => filter === 'all' || (r.active ? r.status === filter : filter === 'excluded'),
  );
  function selectSession(key: string) {
    setId(key);
    setFee('');
    setMessage('');
    setFilter('all');
  }
  return (
    <div className="wk-stack wk-payments wk-workspace-tab">
      <div className="wk-payment-nav">
        <div
          className="wk-segment wk-payment-switch"
          role="group"
          aria-label="Payment view"
        >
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
          <button aria-pressed={!wallet} onClick={() => setWallet(false)}>
            <CircleDollarSign size={15} />
            Session payments
          </button>
        </div>
        {wallet && (
          <span className="wk-wallet-total">Total prepaid credit <strong>{money(totalCredit)}</strong></span>
        )}
        <button className="wk-btn secondary" aria-haspopup="dialog" disabled={busy} onClick={() => setReport(true)}>
          <ReceiptText size={16} />
          Payment report
        </button>
      </div>
      {report && (
        <PaymentReport
          sessions={ordered}
          ledger={ledger}
          onClose={() => setReport(false)}
          onOpen={key => {
            selectSession(key);
            setWallet(false);
            setReport(false);
          }}
        />
      )}
      {message && (
        <p className="wk-notice" role="status">
          {message}
        </p>
      )}
      {!wallet ? (
        <section className="wk-panel wk-activity-card wk-session-payments">
          <ActivityCardHeader
            title="Session payments"
            icon={CircleDollarSign}
          />
          <div className="wk-payment-settings">
            <SessionPicker
              sessions={ordered}
              value={selected ?? ''}
              onChange={selectSession}
            />
            {session && (
              <form
                className="wk-fee-form"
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
          <div className="wk-payment-filters">
            <div className="wk-session-totals">
              <strong>This session</strong>
              <span>{paid.length} paid · <b>{paid.some(row => row.payment?.amount === undefined)
                ? 'Amount incomplete' : money(paidTotal)}</b></span>
              <span>{due.length} unpaid
                {due.length > 0 && !session.cancelled && !session.archived && currentFee !== undefined &&
                  <> · <b>{money(due.length * currentFee)} due</b></>}
              </span>
            </div>
            <select
              aria-label="Filter payment status"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              {['all', 'paid', 'unpaid', 'review', 'excluded'].map((v) => (
                <option key={v} value={v}>
                  {
                    {
                      all: 'All statuses',
                      paid: 'Paid',
                      unpaid: 'Unpaid',
                      review: 'Needs review',
                      excluded: 'Off roster',
                    }[v]
                  }
                </option>
              ))}
            </select>
          </div>
          {excluded.length > 0 && (
            <p className="wk-notice">
              {excluded.length} off-roster {excluded.length === 1 ? 'payment is' : 'payments are'} excluded from fees and profit.
              {' '}Review before issuing any refund.
              {' '}<button onClick={() => setFilter('excluded')}>Show excluded</button>
            </p>
          )}
          <ul className="wk-payrows">
            {visibleRows.map((r) => (
              <li key={r.key} data-status={r.status}>
                <div className="wk-payment-player">
                  <strong>{r.name}</strong>
                  <small className="wk-payment-status">
                    {r.active ? '' : 'Off roster · Excluded · '}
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
                <div className="wk-actions wk-payment-actions">
                  {(r.status === 'paid'
                    ? (['unpaid'] as const)
                    : ([
                        'external',
                        'prepaid',
                        ...(r.status === 'review' ? (['unpaid'] as const) : []),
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
                      className={
                        method === 'external'
                          ? 'wk-mini wk-mark-paid'
                          : 'wk-mini'
                      }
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
                          Pay
                        </>
                      ) : (
                        r.status === 'paid' ? 'Refund' : 'Set unpaid'
                      )}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          {!visibleRows.length && (
            <p className="wk-sub">
              {rows.length
                ? 'No players match this status.'
                : 'No players for this session.'}
            </p>
          )}
          {Object.values(ledger.history ?? {}).some(
            (h) => h.sessionId === selected,
          ) && (
            <details className="wk-activity-window wk-payment-history">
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
