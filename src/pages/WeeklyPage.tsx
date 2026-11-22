import { useState } from 'react';
import { CalendarDays, Clock3, MapPin, Pencil, Plus, Share2, Users } from 'lucide-react';
import { useAuth } from '../components/AuthContext';
import { Button } from '../components/common/Button';
import { LinkButton } from '../components/common/LinkButton';
import { getAppBaseUrl, shareOrCopyLink } from '../utils/shareLinks';
import { playerNames, scheduleTabUrl, type Session } from '../weekly/schedule';
import { SessionEditor } from '../weekly/SessionEditor';
import { useWeeklySchedule } from '../weekly/useWeeklySchedule';

const dateLabel = (startsAt: string, options: Intl.DateTimeFormatOptions) =>
  new Date(startsAt + ':00Z').toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

function SessionCard({ session, onEdit }: { session: Session; onEdit?: () => void }) {
  const names = playerNames(session.players);
  return <article className="surface-glass overflow-hidden rounded-xl p-4 sm:p-5">
    <div className="flex items-start gap-4">
      <div className="w-14 shrink-0 rounded-lg bg-primary-50 py-2 text-center text-primary-800 dark:bg-primary-950 dark:text-primary-200">
        <div className="text-xs font-bold uppercase">{dateLabel(session.startsAt, { month: 'short' })}</div>
        <div className="text-2xl font-bold">{session.startsAt.slice(8, 10)}</div>
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="break-words text-lg font-bold">{session.venue}</h3>
        <p className="text-sm">{dateLabel(session.startsAt, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })} · {session.startsAt.slice(11)}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-300">
          {session.duration && <span className="inline-flex items-center gap-1"><Clock3 size={14} /> {session.duration}</span>}
          {session.courts && <span className="inline-flex items-center gap-1"><MapPin size={14} /> Courts {session.courts}</span>}
        </div>
      </div>
      {onEdit && <Button size="sm" variant="secondary" onClick={onEdit} aria-label={'Edit ' + session.venue + ' ' + session.startsAt}><Pencil size={14} /> Edit</Button>}
    </div>
    <div className="mt-4 border-t border-slate-200 pt-3 dark:border-slate-700">
      {session.cancelled ? <strong className="text-red-700 dark:text-red-300">Cancelled</strong> :
        <><p className="flex items-center gap-2 text-sm font-bold"><Users size={16} /> {names.length} signed up</p>
          {names.length > 0 && <p className="mt-1 break-words text-sm leading-6">{names.join(', ')}</p>}</>}
      {session.notes && <p className="mt-2 whitespace-pre-line break-words text-sm"><span className="font-semibold">Notes &amp; waitlist</span> · {session.notes}</p>}
    </div>
  </article>;
}

export function WeeklyPage({ manage = false }: { manage?: boolean }) {
  const board = useWeeklySchedule();
  const { appUser } = useAuth();
  const canManage = manage && (appUser?.role === 'owner' || appUser?.role === 'admin');
  const [editing, setEditing] = useState<{ id: string; initial?: Session } | null>(null);
  const [past, setPast] = useState(false);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(new Date());
  const sessions = Object.entries(board.records ?? {}).sort(([, a], [, b]) =>
    a.startsAt.localeCompare(b.startsAt) || a.venue.localeCompare(b.venue));
  const upcoming = sessions.filter(([, s]) => s.startsAt.slice(0, 10) >= today);
  const history = sessions.filter(([, s]) => s.startsAt.slice(0, 10) < today).reverse();
  const shown = past ? history : upcoming;
  const recent = sessions.flatMap(([id, session]) => session.cancelled ? [] : Object.entries(session.signups ?? {})
    .map(([key, signup]) => ({ key: id + key, ...signup, session }))).sort((a, b) => b.at - a.at).slice(0, 5);
  const publicUrl = getAppBaseUrl() + '#/weekly';

  async function share() {
    const result = await shareOrCopyLink({ url: publicUrl, title: 'Shuttle Smashers weekly badminton' });
    setMessage(result === 'copied' ? 'Group link copied.' : result === 'failed' ? publicUrl : '');
  }
  async function takeOver() {
    setImporting(true); setMessage('');
    try { await board.importSheet(); setMessage('Sessions imported. You can now edit them here.'); }
    catch (err) { setMessage(err instanceof Error ? err.message : 'Could not import the sessions.'); }
    finally { setImporting(false); }
  }

  return <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:px-6 sm:py-10">
      {manage && <a href="#/" className="text-sm font-semibold text-primary-700 dark:text-primary-300">← Tournaments</a>}
      <header className="rounded-2xl bg-slate-900 px-5 py-6 text-white sm:px-8 sm:py-8">
        <div className="flex items-center gap-3 text-sm font-semibold"><img src={import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg'} alt="" width="36" height="36" className="rounded-full" />Shuttle Smashers Club</div>
        <h1 className="my-3 text-3xl font-black sm:text-4xl">Weekly badminton</h1>
        <p className="mb-4 text-sm text-slate-300">Session times in Stockholm</p>
        <Button variant="secondary" onClick={share}><Share2 size={16} /> Share group link</Button>
      </header>
      {message && <p role="status" className="break-all text-sm">{message}</p>}
      {manage && board.source === 'sheet' && <section className="surface-glass space-y-3 rounded-xl p-4">
        <h2 className="font-bold">Schedule from Google Sheets</h2>
        <p className="text-sm">The group page checks the sheet every minute.{canManage && ' Import the current sessions once to manage bookings and rosters here. Future sheet edits will no longer update the group page.'}</p>
        <div className="flex flex-wrap gap-2"><LinkButton href={scheduleTabUrl} target="_blank">Open schedule sheet</LinkButton>
          {canManage && <Button disabled={!board.canImport} loading={importing} onClick={takeOver}>Import and manage in app</Button>}</div>
        {board.dbError && <p className="text-sm">{board.dbError}</p>}
      </section>}
      {board.source !== 'sheet' && board.dbError && <div role="alert" className="space-y-2">
        <p>{board.dbError}</p><Button variant="secondary" onClick={board.retry}>Retry</Button>
      </div>}
      {board.sheetError && <div role="alert" className="surface-glass rounded-xl p-4">
        <p>{board.records ? 'Showing the last loaded schedule.' : 'The schedule is unavailable.'} {board.sheetError}</p>
        <Button variant="secondary" onClick={board.retry}>Retry</Button> <LinkButton href={scheduleTabUrl} target="_blank">View sheet</LinkButton>
      </div>}
      {canManage && board.source === 'app' && !editing && <Button onClick={() => setEditing({ id: crypto.randomUUID() })}><Plus size={16} /> New session</Button>}
      {canManage && editing && <SessionEditor key={editing.id} initial={editing.initial} onClose={() => setEditing(null)}
        onSave={value => board.saveSession(editing.id, value, editing.initial?.revision ?? 0)} />}
      {board.records === null ? !board.sheetError && !board.dbError && <p role="status">Loading weekly sessions…</p> :
        <><div className="flex flex-wrap gap-2" role="group" aria-label="Session dates">
          <Button variant={!past ? 'primary' : 'secondary'} aria-pressed={!past} onClick={() => setPast(false)}><CalendarDays size={16} /> Today &amp; upcoming ({upcoming.length})</Button>
          <Button variant={past ? 'primary' : 'secondary'} aria-pressed={past} onClick={() => setPast(true)}>Past sessions ({history.length})</Button>
        </div>
        <section className="space-y-3" aria-label={past ? 'Past sessions' : 'Today and upcoming sessions'}>
          {shown.length === 0 && <p className="surface-glass rounded-lg p-4">{past ? 'No past sessions.' : 'No upcoming sessions scheduled.'}</p>}
          {shown.map(([id, session]) => <SessionCard key={id} session={session}
            onEdit={canManage && board.source === 'app' && !editing ? () => { setEditing({ id, initial: session }); window.scrollTo(0, 0); } : undefined} />)}
        </section></>}
      {recent.length > 0 && <section className="surface-glass rounded-xl p-4">
        <h2 className="mb-2 text-lg font-bold">Recent signups</h2>
        <ul className="divide-y divide-slate-200 dark:divide-slate-700">{recent.map(({ key, name, at, session }) =>
          <li key={key} className="py-2 text-sm"><strong>{name}</strong> · {session.venue}, {dateLabel(session.startsAt, { month: 'short', day: 'numeric' })} at {session.startsAt.slice(11)}
            <span className="block text-xs text-slate-500">Added {new Date(at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Stockholm' })}</span></li>)}</ul>
      </section>}
    </div>
  </main>;
}
