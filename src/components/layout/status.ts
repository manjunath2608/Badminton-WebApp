export type SectionStatus = 'ok' | 'attention' | 'problem' | 'neutral';

/** 8px status dot colours (AccordionSection header, SummaryStrip). */
export const STATUS_DOT: Record<SectionStatus, string> = {
  ok: 'bg-emerald-500',
  attention: 'bg-amber-500',
  problem: 'bg-red-500',
  neutral: 'bg-slate-300',
};

/** Screen-reader text for the dot (colour alone must not carry the meaning). */
export const STATUS_LABEL: Record<SectionStatus, string | null> = {
  ok: 'OK',
  attention: 'Needs attention',
  problem: 'Problem',
  neutral: null,
};
