import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { ShuttlecockIcon } from '../assets/ShuttlecockIcon';
import { Modal } from '../components/common/Modal';
import type { ShuttleLog } from './useShuttleLog';
import { sessionDate } from './club';
import type { Session } from './schedule';
import './shuttles.css';

export function ShuttleButton({ id, session, log, compact = false }: {
  id: string; session: Session; log: ShuttleLog; compact?: boolean;
}) {
  const count = log.usage?.[id];
  const [draft, setDraft] = useState<{ previous?: number; value: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const date = sessionDate(session, { day: 'numeric', month: 'short', year: 'numeric' });
  const label = [session.venue, date, session.startsAt.slice(11)].join(' · ');
  const value = draft?.value ?? '';
  const valid = /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
  const change = (text: string) => {
    if (draft) setDraft({ ...draft, value: text });
    setError('');
  };
  async function save(next: number | null) {
    if (!draft || busy) return;
    setBusy(true);
    try {
      await log.save(id, draft.previous, next);
      setDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save shuttle use.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="wk-mini wk-shuttle-button" type="button"
        disabled={!log.usage && !log.error}
        aria-label={`Shuttles used at ${label}, ${count ?? 'not recorded'}`}
        onClick={() => { setError(''); setDraft({ previous: count, value: count?.toString() ?? '' }); }}>
        {!compact && <><ShuttlecockIcon size={21} /> Shuttles</>}
        <strong>{log.error ? 'Unavailable' : !log.usage ? '…' : count ?? (compact ? 'Log' : 'Add')}</strong>
      </button>
      {draft && (
        <Modal isOpen title="Shuttles used" onClose={() => { if (!busy) setDraft(null); }}>
          <div className="wk wk-form-sheet wk-shuttle-dialog">
            <p>{label}</p>
            {log.error ? <p role="alert">{log.error}</p> :
              <form onSubmit={e => { e.preventDefault(); if (valid) void save(Number(value)); }}>
                <label htmlFor="wk-shuttle-count">Individual shuttles across all courts</label>
                <div className="wk-shuttle-step">
                  <button type="button" aria-label="Use one fewer" className="wk-mini"
                    disabled={busy || !valid || Number(value) === 0} onClick={() => change(String(Number(value) - 1))}><Minus /></button>
                  <input id="wk-shuttle-count" inputMode="numeric" required pattern="[0-9]+" placeholder="—"
                    value={value} onChange={e => change(e.target.value)} disabled={busy} />
                  <button type="button" aria-label="Use one more" className="wk-mini"
                    disabled={busy} onClick={() => change(String((valid ? Number(value) : 0) + 1))}><Plus /></button>
                </div>
                <p>Enter 0 if none were used. Leave the count blank if you’re unsure.</p>
                {error && <p role="alert">{error}</p>}
                <div className="wk-actions">
                  {draft.previous !== undefined && <button type="button" className="wk-mini" disabled={busy} onClick={() => void save(null)}>Clear record</button>}
                  <button className="wk-btn" disabled={!valid || busy || Number(value) === draft.previous}>{busy ? 'Saving…' : 'Save count'}</button>
                </div>
              </form>}
          </div>
        </Modal>
      )}
    </>
  );
}
