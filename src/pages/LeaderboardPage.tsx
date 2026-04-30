import { useNavigate } from 'react-router-dom';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { ToastContainer } from '../components/common/Toast';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ChevronLeft, Calendar, MapPin, Trophy } from 'lucide-react';
import { AppBackground } from '../components/AppBackground';

// ─── Past Tournament Winners (Hall of Fame Data) ───
interface PastWinner {
  date: string;
  venue: string;
  tournamentType: string;
  typeEmoji: string;
  first:  { team: string };
  second: { team: string };
  third:  { team: string };
}

const PAST_WINNERS: PastWinner[] = [
  {
    date: '18th Jan 2026',
    venue: 'Kista Rackethall',
    tournamentType: 'Random Partner',
    typeEmoji: '🎲',
    first:  { team: 'Varun - Sajaval' },
    second: { team: 'Azar - NK' },
    third:  { team: 'Manjunath - Caroline' },
  },
  {
    date: '15th Feb 2026',
    venue: 'Kista Rackethall',
    tournamentType: 'Partner of Choice',
    typeEmoji: '🤝',
    first:  { team: 'Azar - Nikhil' },
    second: { team: 'Caroline - Irfan' },
    third:  { team: 'Sachin - Varsha' },
  },
  {
    date: '22nd Mar 2026',
    venue: 'Kista Rackethall',
    tournamentType: 'Balanced Partner',
    typeEmoji: '⚖️',
    first:  { team: 'TBD' },
    second: { team: 'TBD' },
    third:  { team: 'TBD' },
  },
];

export function LeaderboardPage() {
  const navigate = useNavigate();

  const completedWinners = PAST_WINNERS.filter(w => w.first.team !== 'TBD');
  const upcomingEvents = PAST_WINNERS.filter(w => w.first.team === 'TBD');

  return (
    <div className="min-h-screen relative safe-area-pt">
      <AppBackground />

      <div className="p-4 sm:p-6 lg:p-8 relative">
        <div className="max-w-3xl mx-auto space-y-6">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-800 dark:text-slate-300 dark:hover:text-slate-100 transition-colors mb-2"
          >
            <ChevronLeft size={16} /> Back to Home
          </button>

          <PageHeader
            eyebrow="Champions"
            title="Hall of Fame"
            description="Shuttle Smashers monthly champions, podium finishes, and upcoming events."
            icon={Trophy}
            meta={
              <>
                <HeaderChip>{completedWinners.length} completed</HeaderChip>
                <HeaderChip>{upcomingEvents.length} upcoming</HeaderChip>
              </>
            }
          />

          {/* Completed tournament winners */}
          <div className="space-y-5">
            {completedWinners.map((w, idx) => (
              <Card key={idx} className="overflow-hidden border-amber-200/50 dark:border-amber-800/30">
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-xl bg-amber-500 dark:bg-amber-600 flex items-center justify-center text-white font-black text-lg shadow-sm">
                      {idx + 1}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <Calendar size={14} className="text-slate-400" />
                        <span className="font-bold text-slate-900 dark:text-slate-100">{w.date}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <MapPin size={12} className="text-slate-400" />
                        <span className="text-xs text-slate-500 dark:text-slate-400">{w.venue}</span>
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0">
                    <Badge variant="default">
                      {w.typeEmoji} {w.tournamentType}
                    </Badge>
                  </div>
                </div>

                {/* Podium */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 text-center">
                    <div className="text-3xl mb-1">🥇</div>
                    <div className="text-[10px] uppercase tracking-wider text-amber-600 dark:text-amber-400 font-bold mb-1">Champion</div>
                    <div className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">{w.first.team}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-600/40 text-center">
                    <div className="text-3xl mb-1">🥈</div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold mb-1">Runner-up</div>
                    <div className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">{w.second.team}</div>
                  </div>
                  <div className="p-4 rounded-xl bg-orange-50 dark:bg-orange-900/15 border border-orange-200 dark:border-orange-700/40 text-center">
                    <div className="text-3xl mb-1">🥉</div>
                    <div className="text-[10px] uppercase tracking-wider text-orange-600 dark:text-orange-400 font-bold mb-1">3rd Place</div>
                    <div className="font-bold text-sm text-slate-900 dark:text-slate-100 leading-tight">{w.third.team}</div>
                  </div>
                </div>
              </Card>
            ))}
          </div>

          {/* Upcoming */}
          {upcomingEvents.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Upcoming</h3>
              {upcomingEvents.map((w, idx) => (
                <Card key={idx} className="border-dashed border-2 border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-400 dark:text-slate-500">
                        <Calendar size={18} />
                      </div>
                      <div>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{w.date}</span>
                        <div className="text-xs text-slate-400 dark:text-slate-500">{w.venue}</div>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <Badge variant="default">
                        {w.typeEmoji} {w.tournamentType}
                      </Badge>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>
      <ToastContainer />
    </div>
  );
}
