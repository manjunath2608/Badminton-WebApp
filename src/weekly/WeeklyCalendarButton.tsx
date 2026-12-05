import { useState } from 'react';
import { CalendarPlus, ExternalLink, Download } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { buildIcs, downloadIcs, icsFileName } from '../utils/calendarInvite';
import type { Session } from './schedule';
import { weeklyCalendarEvent } from './sessionCalendar';

export function WeeklyCalendarButton({
  id,
  session,
  wide,
}: {
  id: string;
  session: Session;
  wide: boolean;
}) {
  const [open, setOpen] = useState(false);
  const event = weeklyCalendarEvent(id, session);
  if (!event) return null;
  const mobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  function saveFile() {
    if (!event) return;
    const invite = buildIcs(event);
    if (invite)
      downloadIcs(
        icsFileName(session.startsAt.slice(0, 10) + ' ' + event.title),
        invite,
      );
  }

  const google = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    location: event.location,
    details: event.description,
    dates: [event.startsAt, event.endsAt]
      .map((iso) => iso.replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'))
      .join('/'),
  });
  const outlook = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: event.title,
    location: event.location,
    body: event.description,
    startdt: event.startsAt,
    enddt: event.endsAt,
  });
  const option =
    'flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm font-semibold hover:bg-slate-100 focus-visible:outline-2 dark:hover:bg-slate-800';
  return (
    <>
      <button
        type="button"
        className="wk-calendar"
        aria-label="Add to calendar"
        title="Add to calendar"
        aria-haspopup={mobile ? undefined : 'dialog'}
        onClick={() => (mobile ? saveFile() : setOpen(true))}
      >
        <CalendarPlus size={18} />
        <span>{wide ? 'Add to calendar' : 'Calendar'}</span>
      </button>
      {open && (
        <Modal
          isOpen
          title="Add to calendar"
          size="sm"
          onClose={() => setOpen(false)}
        >
          <div className="grid gap-1 text-slate-900 dark:text-slate-100">
            <a
              className={option + ' bg-emerald-50 dark:bg-emerald-950'}
              href={
                'webcal://' +
                window.location.host +
                '/api/weekly-calendar/' +
                encodeURIComponent(id) +
                '.ics'
              }
            >
              <span>
                Open default calendar app
                <small className="mt-1 block font-normal">
                  Subscribe to updates for this session.
                </small>
              </span>
              <CalendarPlus size={18} aria-hidden="true" />
            </a>
            <a
              className={option}
              href={'https://calendar.google.com/calendar/render?' + google}
              target="_blank"
              rel="noopener noreferrer"
            >
              Add to Google Calendar{' '}
              <ExternalLink size={16} aria-hidden="true" />
            </a>
            <a
              className={option}
              href={
                'https://outlook.live.com/calendar/0/deeplink/compose?' +
                outlook
              }
              target="_blank"
              rel="noopener noreferrer"
            >
              Add to Outlook.com <ExternalLink size={16} aria-hidden="true" />
            </a>
            <button type="button" className={option} onClick={saveFile}>
              Download calendar file (.ics){' '}
              <Download size={16} aria-hidden="true" />
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
