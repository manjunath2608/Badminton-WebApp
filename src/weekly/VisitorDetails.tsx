import { useEffect, useState } from 'react';
import { type User } from 'firebase/auth';
import { Modal } from '../components/common/Modal';
import { getAllUsers } from '../stores/authStore';
import {
  visitPeriods,
  type VisitBreakdown,
  type VisitPeriod,
} from '../utils/visitPeriods';

const time = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Stockholm',
  dateStyle: 'medium',
  timeStyle: 'short',
});
const regions = new Intl.DisplayNames(['en'], { type: 'region' });
type AccountLogin = { uid: string; name: string; at: string };

export function VisitorDetails({
  period,
  label,
  user,
  showLogins,
  onClose,
}: {
  period: VisitPeriod;
  label: string;
  user: User;
  showLogins: boolean;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<VisitBreakdown | null>(null);
  const [logins, setLogins] = useState<AccountLogin[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [loginsFailed, setLoginsFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function read() {
      const token = await user.getIdToken();
      const response = await fetch('/api/site-visits?period=' + period, {
        headers: { Authorization: 'Bearer ' + token },
        cache: 'no-store',
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(15000),
        ]),
      });
      if (!response.ok) throw Error();
      const data: VisitBreakdown = await response.json();
      if (data.period !== period || !Array.isArray(data.visitors))
        throw Error();
      if (!controller.signal.aborted) setDetail(data);
    }
    void read().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    if (showLogins) {
      const now = new Date();
      const start = visitPeriods(now)[period];
      void getAllUsers()
        .then((accounts) => {
          if (controller.signal.aborted) return;
          const rows = accounts
            .filter((account) => {
              const at = Date.parse(account.lastLoginAt);
              return (
                Number.isFinite(at) &&
                at <= now.getTime() &&
                visitPeriods(new Date(at))[period] === start
              );
            })
            .map((account) => ({
              uid: account.uid,
              name: account.displayName || 'Unnamed account',
              at: account.lastLoginAt,
            }))
            .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
          setLogins(rows);
        })
        .catch(() => {
          if (!controller.signal.aborted) setLoginsFailed(true);
        });
    }
    return () => controller.abort();
  }, [period, user, showLogins, attempt]);

  return (
    <Modal isOpen title={'Site visitors · ' + label} onClose={onClose}>
      <div className="wk-visitor-details">
        <section>
          <h3>
            {detail
              ? detail.total +
                (detail.total === 1
                  ? ' estimated visitor'
                  : ' estimated visitors')
              : 'Estimated visitors'}
          </h3>
          <p>
            Approximate location and latest recorded visit per visitor, in
            Stockholm time.
          </p>
          {failed ? (
            <p role="alert">Visit details are temporarily unavailable.</p>
          ) : !detail ? (
            <p role="status">Loading visits…</p>
          ) : (
            <>
              {detail.visitors.length > 0 && (
                <ul aria-label="Visitor locations and times">
                  {detail.visitors.map(({ at, city, country }, i) => (
                    <li key={i}>
                      <span>
                        {[city, country && regions.of(country)]
                          .filter(Boolean)
                          .join(', ') || 'Location unavailable'}
                      </span>
                      <time dateTime={at}>{time.format(new Date(at))}</time>
                    </li>
                  ))}
                </ul>
              )}
              {detail.total === 0 && (
                <p>No visitors recorded for this period.</p>
              )}
              {detail.total > detail.visitors.length && (
                <p>
                  {detail.total - detail.visitors.length} counted before
                  location and time were recorded.
                </p>
              )}
            </>
          )}
        </section>
        {showLogins && (
          <section>
            <h3>Latest account logins</h3>
            <p>
              Each account’s latest saved login in this period. Visitor
              locations are anonymous.
            </p>
            {loginsFailed ? (
              <p role="alert">Account logins are temporarily unavailable.</p>
            ) : !logins ? (
              <p role="status">Loading account logins…</p>
            ) : logins.length ? (
              <ul aria-label="Account login times">
                {logins.map(({ uid, name, at }) => (
                  <li key={uid}>
                    <span>{name}</span>
                    <time dateTime={at}>{time.format(new Date(at))}</time>
                  </li>
                ))}
              </ul>
            ) : (
              <p>No saved account logins in this period.</p>
            )}
          </section>
        )}
        {(failed || loginsFailed) && (
          <button
            className="wk-mini"
            onClick={() => {
              setFailed(false);
              setLoginsFailed(false);
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </button>
        )}
      </div>
    </Modal>
  );
}
