import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { Search, Wallet } from 'lucide-react';
import { getFirebaseDatabase } from '../lib/firebase';
import { normalizeName } from './club';
import { money, type PublicBalances } from './finance';
import { PlayerAvatar } from './PlayerAvatar';
import { ScrollableList } from './ScrollableList';

export function PublicBalance() {
  const [balances, setBalances] = useState<PublicBalances | null>(null);
  const [query, setQuery] = useState('');
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const db = getFirebaseDatabase();

  useEffect(() => {
    if (!db) return;
    const timer = window.setTimeout(() => setFailed(true), 15000);
    const unsubscribe = onValue(ref(db, 'weeklyMoney/balances'), snapshot => {
      window.clearTimeout(timer);
      setBalances(snapshot.val() ?? {});
      setFailed(false);
    }, () => {
      window.clearTimeout(timer);
      setBalances(null);
      setFailed(true);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [db, attempt]);

  const term = normalizeName(query);
  const accounts = Object.entries(balances ?? {})
    .filter(([, account]) => account.amount > 0 && normalizeName(account.name).includes(term))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, 'sv'));

  return (
    <section className="wk-panel wk-workspace-tab wk-public-balance" aria-labelledby="wk-balance-heading">
      <header className="wk-section-title">
        <div>
          <h2 id="wk-balance-heading"><Wallet size={22} aria-hidden="true" />Prepaid balances</h2>
          <p className="wk-sub">Players with available credit are listed here. Players not listed have 0 kr prepaid.</p>
          <p className="wk-sub">Session fees are deducted from your prepaid balance when you play. To top up, pay the organizer and ask them to add the credit to your name.</p>
        </div>
        <label className="wk-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Find a player’s balance" placeholder="Search by name"
            value={query} onChange={event => setQuery(event.target.value)} />
        </label>
      </header>
      {failed || !db ? (
        <p role="alert">Balances are unavailable.{' '}
          {db && <button className="wk-mini" onClick={() => {
            setFailed(false);
            setAttempt(value => value + 1);
          }}>Retry</button>}
        </p>
      ) : !balances ? <p role="status">Loading balances…</p>
        : !accounts.length ? (
          <p role="status">
            {term ? 'No matching players with credit. Players not listed have 0 kr prepaid.' : 'No available prepaid balances.'}
            {term && <> <button type="button" className="wk-mini" onClick={() => setQuery('')}>Clear search</button></>}
          </p>
        )
        : <ScrollableList key={term} label="Available prepaid credit" className="wk-balance-list"
            items={accounts} renderItem={([key, account]) => (
              <li key={key}>
                <PlayerAvatar name={account.name} tone={1} />
                <span>{account.name}</span>
                <strong>{money(account.amount)}</strong>
              </li>
            )} />}
    </section>
  );
}
