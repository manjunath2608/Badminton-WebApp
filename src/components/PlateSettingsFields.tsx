import { useId } from 'react';
import { DEFAULT_PLATE_LABEL } from '../utils/plateBracket';
import {
  estimateGroupSizes,
  previewPlateSplit,
  plateMaxRankForScope,
  type PlateFormState,
  type PlateScope,
} from '../utils/plateSettings';

interface Props {
  value: PlateFormState;
  onChange: (next: PlateFormState) => void;
  advancingPerGroup: number;
  wildcardAdvancers?: number;
  /** Registered (non-withdrawn) team count, when known. */
  teamCount?: number;
  /** Real or planned number of groups (0 = auto / unknown). */
  groupCount?: number;
  /** Actual group sizes when the groups already exist (wins over the estimate). */
  groupSizes?: number[];
  /** Compact styling for the per-category panel. */
  compact?: boolean;
  idPrefix?: string;
}

const switchOn = 'bg-primary-600';
const switchOff = 'bg-slate-300';

function Switch({
  checked, onChange, label, description,
}: { checked: boolean; onChange: (next: boolean) => void; label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm font-semibold text-slate-800 dark:text-slate-200">{label}</label>
        {description && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative -my-1.5 inline-flex h-11 w-14 shrink-0 cursor-pointer items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
      >
        <span className={`inline-flex h-7 w-12 items-center rounded-full transition-colors ${checked ? switchOn : switchOff}`}>
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
        </span>
      </button>
    </div>
  );
}

export function PlateSettingsFields({
  value, onChange, advancingPerGroup, wildcardAdvancers = 0, teamCount, groupCount, groupSizes, compact = false, idPrefix = 'plate',
}: Props) {
  const label = value.label.trim() || DEFAULT_PLATE_LABEL;
  const nextRanksLabel = `${advancingPerGroup + 1}${advancingPerGroup + 1 === advancingPerGroup * 2 ? '' : `-${advancingPerGroup * 2}`}`;
  const sizes = groupSizes && groupSizes.length > 0
    ? groupSizes
    : estimateGroupSizes(teamCount ?? 0, groupCount ?? 0);
  const preview = sizes.length > 0
    ? previewPlateSplit(sizes, advancingPerGroup, {
        wildcardAdvancers,
        plateMaxRank: plateMaxRankForScope(value.scope, advancingPerGroup),
      })
    : null;
  const set = (patch: Partial<PlateFormState>) => onChange({ ...value, ...patch });

  return (
    <div className={`rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-slate-900/40 ${compact ? '' : 'mt-4'}`} data-testid={`${idPrefix}-settings`}>
      <Switch
        checked={value.enabled}
        onChange={(enabled) => set({ enabled })}
        label="Plate bracket for teams that don't qualify"
        description="Teams that miss the main knockout play their own knockout instead of going home. The winner is the lower-tier champion."
      />
      {value.enabled && (
        <div className="mt-4 space-y-4 border-t border-slate-100 pt-4 dark:border-slate-700">
          <div>
            <label htmlFor={`${idPrefix}-label`} className="block text-sm font-semibold text-slate-700 dark:text-slate-300">Bracket name</label>
            <input
              id={`${idPrefix}-label`}
              type="text"
              value={value.label}
              maxLength={24}
              placeholder={DEFAULT_PLATE_LABEL}
              onChange={(e) => set({ label: e.target.value })}
              className="mt-1.5 min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-950 outline-none focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Shown to players and spectators, e.g. Plate, Silver or Consolation.</p>
          </div>

          <fieldset>
            <legend className="text-sm font-semibold text-slate-700 dark:text-slate-300">Who plays in the {label}</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {([
                { value: 'all', title: 'All non-qualifiers', text: 'Every team outside the main knockout.' },
                { value: 'next', title: 'Only the next group places', text: `Ranks ${nextRanksLabel} in each group; the rest are eliminated.` },
              ] as Array<{ value: PlateScope; title: string; text: string }>).map((option) => (
                <label
                  key={option.value}
                  className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm ${value.scope === option.value ? 'border-primary-500 bg-primary-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                >
                  <input
                    type="radio"
                    name={`${idPrefix}-scope`}
                    value={option.value}
                    checked={value.scope === option.value}
                    onChange={() => set({ scope: option.value })}
                    className="mt-0.5 h-4 w-4 accent-primary-600"
                  />
                  <span>
                    <span className="block font-semibold text-slate-800">{option.title}</span>
                    <span className="block text-xs text-slate-500">{option.text}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <Switch
            checked={!!value.winnerTakesThird}
            onChange={(winnerTakesThird) => set({ winnerTakesThird })}
            label={`${label} winner takes 3rd place`}
            description={`Podium: final winner, final loser, ${label} winner. No third-place match in either bracket.`}
          />

          {!value.winnerTakesThird && (
            <Switch
              checked={value.thirdPlace}
              onChange={(thirdPlace) => set({ thirdPlace })}
              label={`Third-place match in the ${label}`}
              description="Losing semi-finalists play for third place."
            />
          )}

          <div
            className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700 dark:bg-slate-800/50 dark:text-slate-300"
            aria-live="polite"
            data-testid={`${idPrefix}-preview`}
          >
            {preview ? (
              <>
                <span className="font-semibold">Preview:</span>{' '}
                {preview.main} team{preview.main === 1 ? '' : 's'} in the main bracket, {preview.plate} in the {label}
                {preview.eliminated > 0 ? `, ${preview.eliminated} eliminated` : ''}
                {' '}({preview.groups} group{preview.groups === 1 ? '' : 's'}{groupSizes && groupSizes.length > 0 ? '' : ', estimated'}).
                {preview.plate < 2 && <span className="block text-xs text-amber-700">Fewer than 2 teams would play the {label}, so no bracket would be created.</span>}
              </>
            ) : (
              <span className="text-slate-500">Set the number of groups and register teams to see how many would play the {label}.</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
