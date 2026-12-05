import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { VisitorDetails } from './VisitorDetails';
import { useAuth } from '../components/AuthContext';
import { canManageWeeklyGames } from '../types/auth';
import { Eye, ChevronRight } from 'lucide-react';
import { recordSiteVisit } from '../utils/siteVisits';
import type { VisitCounts, VisitPeriod } from '../utils/visitPeriods';

const periods: [VisitPeriod, string][] = [
  ['day', 'Today'],
  ['week', 'This week'],
  ['month', 'This month'],
];

export function SiteVisitors({ workspace = false }: { workspace?: boolean }) {
  const { user, appUser } = useAuth();
  if (!workspace || !user || !canManageWeeklyGames(appUser?.role)) return null;
  return <VisitorMetrics key={user.uid} user={user} showLogins={appUser?.role === 'owner'} />;
}

function VisitorMetrics({ user, showLogins }: { user: User; showLogins: boolean }) {
  const [period, setPeriod] = useState<VisitPeriod | null>(null);
  const [counts, setCounts] = useState<VisitCounts | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true,
      busy = false;
    async function refresh() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        if ((await recordSiteVisit()) === false) throw new Error();
        const response = await fetch('/api/site-visits', {
          headers: { Authorization: 'Bearer ' + await user.getIdToken() },
          cache: 'no-store',
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (
          !periods.every(
            ([key]) => Number.isSafeInteger(data?.[key]) && data[key] >= 0,
          )
        )
          throw new Error();
        if (active) {
          setCounts(data);
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        busy = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [user]);

  return (
    <section className="wk-panel wk-site-visits" aria-label="Site visitors">
      <header>
        <h3>
          <Eye size={18} aria-hidden="true" />
          Site visitors
        </h3>
        <p>Estimated visitors across the whole site · Stockholm time</p>
      </header>
      <dl>
        {periods.map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {failed || !counts ? (
                '—'
              ) : (
                <button
                  type="button"
                  className="wk-visit-count"
                  aria-haspopup="dialog"
                  aria-label={
                    label + ', ' + counts[key] + ' visitors, show details'
                  }
                  onClick={() => setPeriod(key)}
                >
                  {counts[key].toLocaleString('en-GB')}{' '}
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {period && (
        <VisitorDetails
          key={user.uid + period}
          period={period}
          label={periods.find(([key]) => key === period)![1]}
          user={user}
          showLogins={showLogins}
          onClose={() => setPeriod(null)}
        />
      )}
      {failed && (
        <small role="status">Visitor counts temporarily unavailable.</small>
      )}
    </section>
  );
}
