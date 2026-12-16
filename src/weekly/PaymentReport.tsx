import { useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { normalizeName, sessionDate } from './club';
import { money, paymentRows, sessionFee, type Ledger } from './finance';
import type { Session } from './schedule';

const methods = {
  external: 'Direct payment',
  prepaid: 'Prepaid credit',
  sheet: 'Sheet payment',
};
const recordedTime = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Europe/Stockholm',
});

type ReportProps = {
  sessions: [string, Session][];
  ledger: Ledger;
  onOpen: (id: string) => void;
  onClose: () => void;
};

// The current ledger, rather than the history of edits, determines whether
// a fee is still paid. Reversals and deposits must never count as extra fees.
function charges(sessions: ReportProps['sessions'], ledger: Ledger) {
  return sessions.flatMap(([id, session]) => {
    const fee = sessionFee(id, session, ledger);
    const date = sessionDate(session, { day: 'numeric', month: 'short', year: 'numeric' });
    return paymentRows(id, session, ledger)
      .filter(row => row.status === 'paid' || (
        row.status === 'unpaid' && row.active && !session.cancelled && !session.archived
      ))
      .map(row => ({
        ...row, id, session, date,
        amount: row.status === 'paid' ? row.payment?.amount : fee,
      }));
  });
}

export function PaymentReport({ sessions, ledger, onOpen, onClose }: ReportProps) {
  const [status, setStatus] = useState('paid');
  const [month, setMonth] = useState('');
  const [venue, setVenue] = useState('');
  const [method, setMethod] = useState('');
  const [query, setQuery] = useState('');
  const all = useMemo(() => charges(sessions, ledger), [sessions, ledger]);
  const months = new Map(sessions.map(([, s]) => [
    s.startsAt.slice(0, 7), sessionDate(s, { month: 'short', year: 'numeric' }),
  ]));
  const venues = [...new Set(sessions.map(([, s]) => s.venue))].sort();
  const term = normalizeName(query);
  const paid = status === 'paid';
  const rows = all.filter(row =>
    row.status === status &&
    (!month || row.session.startsAt.startsWith(month)) &&
    (!venue || row.session.venue === venue) &&
    (!paid || !method || row.payment?.method === method) &&
    (!term || normalizeName(row.name).includes(term)),
  );
  const missing = rows.filter(row => row.amount === undefined).length;
  const total = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const count = new Set(rows.map(row => row.id)).size;
  const breakdown = paid && !method ? Object.entries(methods).flatMap(([key, label]) => {
    const entries = rows.filter(row => row.payment?.method === key && row.amount !== undefined);
    return entries.length
      ? [{ key, label, amount: entries.reduce((sum, entry) => sum + (entry.amount ?? 0), 0) }]
      : [];
  }) : [];

  return (
    <Modal isOpen title="Payment report" size="xl" onClose={onClose}>
      <div className="wk wk-form-sheet wk-workspace-tab wk-payment-report">
        <div className="wk-segment" role="group" aria-label="Payment totals">
          <button aria-pressed={paid} onClick={() => setStatus('paid')}>Paid fees</button>
          <button aria-pressed={!paid} onClick={() => setStatus('unpaid')}>Outstanding</button>
        </div>
        <div className="wk-report-filters">
          <label>Session month
            <select value={month} onChange={event => setMonth(event.target.value)}>
              <option value="">All months</option>
              {[...months].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>Venue
            <select value={venue} onChange={event => setVenue(event.target.value)}>
              <option value="">All venues</option>
              {venues.map(value => <option key={value}>{value}</option>)}
            </select>
          </label>
          {paid && <label>Payment method
            <select value={method} onChange={event => setMethod(event.target.value)}>
              <option value="">All methods</option>
              {Object.entries(methods).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>}
          <label>Player
            <span className="wk-search">
              <Search size={16} />
              <input type="search" placeholder="Find a player" value={query} onChange={event => setQuery(event.target.value)} />
            </span>
          </label>
        </div>
        <div className="wk-report-total">
          <div role="status">
            <strong>{rows.length && missing === rows.length ? 'Amount unknown' : money(total)}</strong>
            <span>{rows.length} {paid ? 'paid' : 'unpaid'} {rows.length === 1 ? 'fee' : 'fees'} · {count} {count === 1 ? 'session' : 'sessions'}</span>
            {missing > 0 && <small>{missing} with no recorded amount excluded from the total.</small>}
          </div>
          {breakdown.length > 1 && (
            <div className="wk-report-methods" role="group" aria-label="Filter by payment method">
              {breakdown.map(item => (
                <button key={item.key} onClick={() => setMethod(item.key)}>
                  {item.label} <b>{money(item.amount)}</b>
                </button>
              ))}
            </div>
          )}
          {(month || venue || (paid && method) || query) && (
            <button onClick={() => { setMonth(''); setVenue(''); setMethod(''); setQuery(''); }}>Clear filters</button>
          )}
        </div>
        <p className="wk-sub">
          {paid
            ? 'Current payments by session date, including upcoming, archived and cancelled sessions. Refunds and credit top-ups are excluded.'
            : 'Unpaid bookings on current rosters, excluding archived and cancelled sessions. Fees awaiting review are excluded.'}
        </p>
        <ul aria-label="Matching fees" className="wk-report-rows">
          {rows.map(row => (
            <li key={row.id + '/' + row.key}>
              <button onClick={() => onOpen(row.id)} title="Open session payments">
                <span>
                  <strong>{row.name}</strong>
                  <span>{row.date} · {row.session.startsAt.slice(11)} · {row.session.venue}
                    {row.session.cancelled && ' · Cancelled'}
                    {row.session.archived && ' · Archived'}
                    {!row.active && ' · Withdrawn'}
                  </span>
                  {paid && row.payment && (
                    <small>{methods[row.payment.method]}
                      {row.payment.at ? ' · Recorded ' + recordedTime.format(row.payment.at) : ' · Time unknown'}
                    </small>
                  )}
                </span>
                <b>{row.amount === undefined ? 'Unknown' : money(row.amount)}</b>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        {!rows.length && <p className="wk-sub">No matching fees.</p>}
      </div>
    </Modal>
  );
}
