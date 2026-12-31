import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight, ChevronRight, Search, Share2, UsersRound } from 'lucide-react';
import type { Group, Match, Pair, Tournament } from '../../types';
import type { CourtBoard } from '../../utils/courtQueue';
import { hasLiveDraw, buildLiveDraw } from '../../utils/liveKnockout';
import { getMyNextMatch } from '../../utils/myNextMatch';
import { buildPublicLinks, shareOrCopyLink } from '../../utils/shareLinks';
import { useToastStore } from '../../stores/toastStore';
import { Modal } from '../common/Modal';

interface Props {
  rootId: string;
  underway: boolean;
  pairs: Pair[];
  pairRecords: Record<string, Pair>;
  tournaments: Tournament[];
  groups: Group[];
  matches: Match[];
  displayMatches: Match[];
  names: Map<string, string>;
  sections?: { tournament: Tournament; board: CourtBoard; finished: boolean }[];
  /** 'hint' before the draw: a one-line prompt instead of the full hero card. */
  variant?: 'full' | 'hint';
}

const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600';

function usePairDraw(tournament: Tournament | undefined, groups: Group[], matches: Match[], pairs: Record<string, Pair>) {
  return useMemo(() => tournament && hasLiveDraw(tournament, groups, matches)
    ? buildLiveDraw(tournament, groups, matches, Object.values(pairs)) : undefined,
    [tournament, groups, matches, pairs]);
}

export function MyNextMatch({ rootId, underway, pairs, pairRecords, tournaments, groups, matches, displayMatches, names, sections, variant = 'full' }: Props) {
  const [params, setParams] = useSearchParams();
  const storageKey = 'badminton-my-pair-' + rootId;
  const [saved, setSaved] = useState(() => {
    try { return localStorage.getItem(storageKey) || ''; } catch { return ''; }
  });
  const [picking, setPicking] = useState(false);
  const [query, setQuery] = useState('');
  const linkedPair = params.get('pair');
  const pin = linkedPair ? params.get('match') : null;
  const eligible = pairs.filter(p => !p.withdrawn && !p.withdrawnAt);
  const selected = eligible.find(p => p.id === (linkedPair ?? saved));
  const category = selected && tournaments.find(t => t.id === selected.tournamentId);
  const section = sections?.find(s => s.tournament.id === category?.id);
  const finished = !!section?.finished;
  const draw = usePairDraw(underway && !finished ? category : undefined, groups, matches, pairRecords);
  const card = selected && category && getMyNextMatch({ pair: selected, tournament: category, matches: displayMatches, names,
    board: section?.board, groups, draw, finished, sharedMatchId: pin });
  const addToast = useToastStore(s => s.addToast);

  function choose(id: string) {
    setSaved(id);
    try { localStorage.setItem(storageKey, id); } catch { /* The choice still works for this visit. */ }
    if (params.has('pair') || params.has('match')) setParams(prev => {
      const next = new URLSearchParams(prev);
      next.delete('pair'); next.delete('match');
      return next;
    }, { replace: true });
    setPicking(false);
  }

  async function share() {
    if (!selected || !card?.matchId) return;
    const qs = new URLSearchParams({ pair: selected.id, match: card.matchId });
    const url = buildPublicLinks(rootId).follow + '?' + qs;
    const result = await shareOrCopyLink({ url, title: selected.teamName + ' · ' + card.round,
      text: [card.status, selected.teamName + ' vs ' + card.opponent, card.round, card.detail].join(' · ') });
    if (result === 'copied') addToast({ type: 'success', message: 'Match link copied' });
    if (result === 'failed') addToast({ type: 'error', message: 'Could not share the match link' });
  }

  if (!eligible.length && !linkedPair) return null;
  const labels = new Map(tournaments.map(t => [t.id, t.categoryLabel || t.name]));
  const filtered = picking ? eligible.filter(p => (p.teamName + ' ' + (labels.get(p.tournamentId) || '')).toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => a.teamName.localeCompare(b.teamName)) : [];
  const picker = <PairPicker picking={picking} setPicking={setPicking} query={query} setQuery={setQuery} filtered={filtered} labels={labels} tournaments={tournaments} choose={choose} />;
  if (variant === 'hint') {
    return <section aria-label="My next match" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-primary-100 bg-white px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
      <span className="inline-flex items-center gap-1.5"><UsersRound size={15} aria-hidden="true" className="text-primary-600" />
        {selected
          ? <>Following <strong className="break-words text-slate-950 dark:text-white">{selected.teamName}</strong> — your next match appears here once the draw is out.</>
          : <>My next match: choose your pair and your schedule will appear here once the draw is out.</>}
      </span>
      <button type="button" className={action + ' min-h-9 bg-primary-50 px-2.5 py-1 text-primary-800 dark:bg-slate-800 dark:text-primary-200'} onClick={() => { setQuery(''); setPicking(true); }}>
        {selected ? <><ArrowLeftRight size={15} />Change pair</> : <>Choose my pair<ChevronRight size={15} /></>}
      </button>
      {linkedPair && !selected && <span>This pair is unavailable in this event.</span>}
      {picker}
    </section>;
  }
  return <section aria-label="My next match" className="mt-4 rounded-xl border border-primary-200 bg-white p-3 text-slate-950 shadow-sm sm:p-4 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-50">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-bold"><UsersRound size={18} aria-hidden="true" className="text-primary-600" /> My next match</h2>
      <button type="button" className={action + ' bg-primary-50 text-primary-800 dark:bg-slate-800 dark:text-primary-200'} onClick={() => { setQuery(''); setPicking(true); }}>
        {selected ? <><ArrowLeftRight size={15} />Change pair</> : <>Choose my pair<ChevronRight size={15} /></>}
      </button>
    </div>
    {linkedPair && !selected && <p className="mt-2 text-sm">This pair is unavailable in this event.</p>}
    {card && selected && <div className="mt-2 border-t border-slate-200 pt-3 dark:border-slate-700">
      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        <span className={'rounded-md px-2 py-1 ' + (card.status === 'Projected' || card.status === 'Awaiting opponent' ? 'bg-amber-100 text-amber-900' : 'bg-primary-50 text-primary-900')}>{card.status}</span>
        {tournaments.length > 1 && <span>{labels.get(selected.tournamentId)}</span>}
        {card.round && <span>{card.round}</span>}
      </div>
      <p className="mt-2 break-words text-lg font-bold">{selected.teamName}{card.opponent && <> <span className="text-sm font-normal text-slate-500">vs</span> {card.opponent}</>}</p>
      <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{card.detail}</p>
      {(card.matchId || pin) && <div className="mt-2 flex flex-wrap gap-1">
        {card.matchId && <button type="button" onClick={() => void share()} className={action + ' bg-primary-700 text-white'}><Share2 size={15} />Share my match</button>}
        {pin && <button type="button" className={action} onClick={() => setParams(prev => { const next = new URLSearchParams(prev); next.delete('match'); return next; }, { replace: true })}>Show next match</button>}
      </div>}
    </div>}
    {picker}
  </section>;
}

function PairPicker({ picking, setPicking, query, setQuery, filtered, labels, tournaments, choose }: {
  picking: boolean; setPicking: (v: boolean) => void; query: string; setQuery: (v: string) => void;
  filtered: Pair[]; labels: Map<string, string>; tournaments: Tournament[]; choose: (id: string) => void;
}) {
  return <Modal isOpen={picking} onClose={() => setPicking(false)} title="Choose my pair">
      <label className="flex items-center gap-2 rounded-lg border border-slate-300 px-3"><Search size={16} aria-hidden="true" />
        <input aria-label="Find a pair" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a pair" className="min-h-11 min-w-0 flex-1 bg-transparent text-base" />
      </label>
      <ul className="mt-2 divide-y divide-slate-200">{filtered.map(p => <li key={p.id}><button type="button" className="flex min-h-12 w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left hover:bg-primary-50 dark:hover:bg-slate-800" onClick={() => choose(p.id)}>
        <span className="min-w-0 break-words font-semibold">{p.teamName}{tournaments.length > 1 && <small className="block font-normal">{labels.get(p.tournamentId)}</small>}</span><ChevronRight size={16} />
      </button></li>)}</ul>
      {!filtered.length && <p className="mt-4 text-sm">No matching pairs.</p>}
  </Modal>;
}
