import { useState } from 'react';
import { Banknote, CalendarDays, ChevronDown, ListChecks, MapPin } from 'lucide-react';
import type { EventBriefing } from '../utils/eventBriefing';
import type { RulesSection } from '../types';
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

/** Price and rules. Rules are collapsed by default on phones; the category cards live in the registration form. */
export function EventBriefingPanel({ briefing }: EventBriefingPanelProps) {
  const { price } = briefing;

  return (
    <div className="flex flex-col gap-4 sm:gap-5" data-testid="event-briefing">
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
          <p className="mt-1 text-xs text-slate-500">Some categories have a different fee, shown on its category card in the form.</p>
        )}
        <h3 className="mt-4 text-sm font-bold text-slate-950">How to pay</h3>
        {price.howToPay ? (
          <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{price.howToPay}</p>
        ) : (
          <p className="mt-1 text-sm text-slate-600">{price.paymentFallback}</p>
        )}
      </section>

      <RulesCard briefing={briefing} />
    </div>
  );
}

const LEAD_IN = /^((?:\p{Extended_Pictographic}\uFE0F?\s*)?[^:.]{1,40}):\s+(.*)$/su;

/** Bolds a short "Lead-in:" prefix (an optional leading emoji is kept inside the bold part). */
function LeadIn({ text }: { text: string }) {
  const m = LEAD_IN.exec(text);
  if (!m) return <>{text}</>;
  return <><strong className="font-semibold text-slate-950">{m[1]}:</strong> {m[2]}</>;
}

function RulesCard({ briefing }: { briefing: EventBriefing }) {
  const { rules, extraRules } = briefing;
  // Open by default on wide screens, collapsed on phones.
  const [open, setOpen] = useState(
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(min-width: 768px)').matches
  );
  if (rules.sections.length === 0 && extraRules.length === 0) return null;
  return (
    <details
      id={BRIEFING_SECTION_IDS.rules}
      tabIndex={-1}
      open={open}
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
      className={`${SURFACE} group scroll-mt-16`}
      data-testid="briefing-rules"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:px-5 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-950">
            <ListChecks size={18} aria-hidden="true" /> Format &amp; rules
          </h2>
          <p className="mt-0.5 pl-[26px] text-sm text-slate-600">{rules.summary}</p>
        </div>
        <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <div className="space-y-6 border-t border-slate-200 p-4 sm:p-5">
        <RulesSections sections={rules.sections} />
        {extraRules.length > 0 && (
          <section className="max-w-[65ch]">
            <h3 className="text-base font-bold text-slate-950">Additional notes</h3>
            <BulletList items={extraRules} />
          </section>
        )}
      </div>
    </details>
  );
}

/** Renders organizer-written rules sections. Shared with the editor's live preview. */
export function RulesSections({ sections }: { sections: readonly RulesSection[] }) {
  return (
    <>
      {sections.map((section, i) => (
        <section key={i} className="max-w-[65ch]" data-testid="rules-section">
          {section.heading && <h3 className="text-base font-bold text-slate-950">{section.heading}</h3>}
          <div className={`space-y-2.5 ${section.heading ? 'mt-2' : ''}`}>
            {section.blocks.map((block, j) => {
              if (block.type === 'ul') return <BulletList key={j} items={block.items} />;
              const next = section.blocks[j + 1];
              const isLabel = next?.type === 'ul' && !/[:.]/.test(block.text);
              return isLabel
                ? <p key={j} className="pt-1 text-sm font-semibold text-slate-950">{block.text}</p>
                : <p key={j} className="text-sm leading-relaxed text-slate-800"><LeadIn text={block.text} /></p>;
            })}
          </div>
        </section>
      ))}
    </>
  );
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-800 marker:text-slate-400">
      {items.map((item) => <li key={item}><LeadIn text={item} /></li>)}
    </ul>
  );
}
