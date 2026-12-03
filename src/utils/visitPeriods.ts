const stockholmDate = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Stockholm',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function visitDay(now: Date) {
  return stockholmDate.format(now);
}

export function visitPeriods(now: Date) {
  const day = visitDay(now);
  const monday = new Date(day + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return {
    day,
    week: monday.toISOString().slice(0, 10),
    month: day.slice(0, 7),
  };
}

export type VisitPeriod = keyof ReturnType<typeof visitPeriods>;
export type VisitCounts = Record<VisitPeriod, number>;

export interface VisitDetail {
  at: string;
  city?: string;
  country?: string;
}
export interface VisitBreakdown {
  period: VisitPeriod;
  start: string;
  total: number;
  visitors: VisitDetail[];
}
