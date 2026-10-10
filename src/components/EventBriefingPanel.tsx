import { Banknote, CalendarDays, ChevronDown, ListChecks, MapPin, Medal, Users } from 'lucide-react';
import { Badge } from './common/Badge';
import type { EventBriefing } from '../utils/eventBriefing';
import { BRIEFING_SECTION_IDS } from '../utils/briefingNav';

const SURFACE = 'rounded-lg border border-slate-200 bg-white';

export function EventWelcome({ briefing }: { briefing: EventBriefing }) {
  return (
    <>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Welcome to {briefing.title}</h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
        {briefing.dateLabel && (
          <span className="inline-flex items-center gap-1.5"><CalendarDays size={15} aria-hidden="true" /> {briefing.dateLabel}</span>
        )}
        {briefing.venue && (
          <span className="inline-flex items-center gap-1.5"><MapPin size={15} aria-hidden="true" /> {briefing.venue}</span>
        )}
      </p>
      {briefing.welcomeText && (
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-700">{briefing.welcomeText}</p>
      )}
    </>
  );
}

interface EventBriefingPanelProps {
  briefing: EventBriefing;
}

/** Categories, price and rules. Rules are collapsed by default; categories and price are always visible. */
export function EventBriefingPanel({ briefing }: EventBriefingPanelProps) {
  const anyOpen = briefing.categories.some((c) => c.open);
  const shown = anyOpen ? briefing.categories.filter((c) => c.open) : briefing.categories;
  const { price } = briefing;

  return (
    <div className="flex flex-col gap-4 sm:gap-5" data-testid="event-briefing">
      <section id={BRIEFING_SECTION_IDS.categories} tabIndex={-1} aria-labelledby="briefing-categories-title" className={`${SURFACE} scroll-mt-16 p-4 sm:p-5`}>
        <h2 id="briefing-categories-title" className="flex items-center gap-2 text-lg font-bold text-slate-950">
          <Users size={18} aria-hidden="true" /> {anyOpen ? 'Categories open for registration' : 'Categories'}
        </h2>
        <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {shown.map((category) => (
            <li key={category.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-950">{category.label}</h3>
                {!category.open && <Badge variant="warning">Closed</Badge>}
              </div>
              <p className="mt-1.5 text-sm font-semibold text-primary-800">
                {category.feePerTeamLabel}
                {category.feePerTeam > 0 && <span className="font-normal text-slate-600"> per team ({category.feePerPersonLabel} per person)</span>}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {category.teamCount} team{category.teamCount === 1 ? '' : 's'} registered
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section id={BRIEFING_SECTION_IDS.price} tabIndex={-1} aria-labelledby="briefing-price-title" className={`${SURFACE} scroll-mt-16 p-4 sm:p-5`}>
        <h2 id="briefing-price-title" className="flex items-center gap-2 text-lg font-bold text-slate-950">
          <Banknote size={18} aria-hidden="true" /> Entry fee and payment
        </h2>
        <p className="mt-2 text-sm text-slate-700">
          <span className="text-xl font-bold text-slate-950">{price.defaultPerTeamLabel}</span>
          {price.defaultPerTeam > 0 && (
            <span> per team, which is {price.defaultPerPersonLabel} per person.</span>
          )}
        </p>
        {briefing.categories.some((c) => c.feeIsOverride) && (
          <p className="mt-1 text-xs text-slate-500">Some categories have a different fee, shown on their card above.</p>
        )}
        <h3 className="mt-4 text-sm font-bold text-slate-950">How to pay</h3>
        {price.howToPay ? (
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{price.howToPay}</p>
        ) : (
          <p className="mt-1 text-sm text-slate-600">{price.paymentFallback}</p>
        )}
      </section>

      <details id={BRIEFING_SECTION_IDS.rules} tabIndex={-1} className={`${SURFACE} group scroll-mt-16`}>
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:px-5 [&::-webkit-details-marker]:hidden">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-950">
            <ListChecks size={18} aria-hidden="true" /> How the tournament works and rules
          </h2>
          <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="space-y-5 border-t border-slate-200 p-4 sm:p-5">
          {briefing.ruleSets.map((ruleSet, index) => (
            <div key={index} data-testid="briefing-ruleset">
              <h3 className="text-base font-bold text-slate-950">
                {ruleSet.formatLabel}
                {ruleSet.appliesTo && <span className="block text-xs font-normal text-slate-500">{ruleSet.appliesTo.join(', ')}</span>}
              </h3>
              <BulletList items={ruleSet.format} />
              <h4 className="mt-3 text-sm font-bold text-slate-900">Scoring</h4>
              <BulletList items={ruleSet.scoring} />
              {ruleSet.standings.length > 0 && (
                <>
                  <h4 className="mt-3 text-sm font-bold text-slate-900">Group standings</h4>
                  <BulletList items={ruleSet.standings} />
                </>
              )}
              {ruleSet.plate && (
                <div className="mt-3 rounded-lg border border-primary-200 bg-primary-50 p-3" data-testid="briefing-plate">
                  <h4 className="flex items-center gap-1.5 text-sm font-bold text-primary-950">
                    <Medal size={15} aria-hidden="true" /> {ruleSet.plate.label} bracket
                  </h4>
                  <p className="mt-1 text-sm text-primary-900">{ruleSet.plate.text}</p>
                </div>
              )}
            </div>
          ))}
          {briefing.extraRules.bullets.length > 0 && (
            <div>
              <h3 className="flex flex-wrap items-center gap-2 text-base font-bold text-slate-950">
                Additional rules and notes
                {briefing.extraRules.isDefault && <Badge variant="info">Default notes, may be updated by the organizer</Badge>}
              </h3>
              <BulletList items={briefing.extraRules.bullets} />
            </div>
          )}
        </div>
      </details>
    </div>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  );
}
