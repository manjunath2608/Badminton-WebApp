import { ReactNode, useId } from 'react';
import { AlertCircle, Check, CheckCircle2 } from 'lucide-react';

/**
 * Form building blocks for the public registration page. Flat solid surfaces, the teal primary
 * token, 16px inputs (no iOS zoom), 48px touch targets, errors/hints linked with aria-describedby
 * and motion that switches off under prefers-reduced-motion.
 */

const CONTROL_BASE =
  'min-h-12 w-full rounded-lg border bg-white px-3.5 text-base text-slate-950 outline-none transition-colors duration-150 placeholder:text-slate-400 motion-reduce:transition-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400';
const CONTROL_OK = 'border-slate-300 hover:border-primary-400 focus:border-primary-600 focus:ring-2 focus:ring-primary-200';
const CONTROL_BAD = 'border-red-400 focus:border-red-600 focus:ring-2 focus:ring-red-200';
const CONTROL_GOOD = 'border-primary-500 focus:border-primary-600 focus:ring-2 focus:ring-primary-200';

interface FieldFrameProps {
  id: string;
  label: string;
  required?: boolean;
  hint?: ReactNode;
  error?: string;
  /** Show the teal check once the value is valid. */
  valid?: boolean;
  children: (aria: { 'aria-describedby'?: string; 'aria-invalid'?: true; className: string }) => ReactNode;
  icon?: ReactNode;
  trailing?: ReactNode;
}

function FieldFrame({ id, label, required, hint, error, valid, children, icon, trailing }: FieldFrameProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  const state = error ? CONTROL_BAD : valid ? CONTROL_GOOD : CONTROL_OK;
  const padding = `${icon ? 'pl-10 ' : ''}${valid || error || trailing ? 'pr-10' : ''}`;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800">
        {label}
        {required && <span aria-hidden="true" className="ml-0.5 text-red-600">*</span>}
      </label>
      <div className="relative">
        {icon && (
          <span aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
            {icon}
          </span>
        )}
        {children({
          ...(describedBy ? { 'aria-describedby': describedBy } : {}),
          ...(error ? { 'aria-invalid': true as const } : {}),
          className: `${CONTROL_BASE} ${state} ${padding}`,
        })}
        <span className="absolute right-3 top-1/2 -translate-y-1/2">
          {error ? <AlertCircle size={18} className="text-red-600" aria-hidden="true" />
            : valid ? <CheckCircle2 size={18} className="text-primary-600" aria-hidden="true" />
            : trailing}
        </span>
      </div>
      {error && <p id={errorId} role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      {hint && <p id={hintId} className="text-xs leading-5 text-slate-500">{hint}</p>}
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  hint?: ReactNode;
  valid?: boolean;
  required?: boolean;
  type?: 'text' | 'email' | 'tel';
  inputMode?: 'text' | 'email' | 'tel';
  autoComplete?: string;
  placeholder?: string;
  icon?: ReactNode;
  disabled?: boolean;
  name?: string;
  /** Overrides the id (otherwise generated). */
  id?: string;
  maxLength?: number;
}

export function TextField({
  label, value, onChange, onBlur, error, hint, valid, required, type = 'text', inputMode, autoComplete,
  placeholder, icon, disabled, name, id: idProp, maxLength,
}: TextFieldProps) {
  const generated = useId();
  const id = idProp || `f-${generated}`;
  return (
    <FieldFrame id={id} label={label} required={required} hint={hint} error={error} valid={valid} icon={icon}>
      {(aria) => (
        <input
          id={id}
          name={name}
          type={type}
          inputMode={inputMode}
          autoComplete={autoComplete}
          aria-label={label}
          aria-required={required || undefined}
          value={value}
          placeholder={placeholder}
          disabled={disabled}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onBlur}
          {...aria}
        />
      )}
    </FieldFrame>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  disabled?: boolean;
  id?: string;
}

export function SelectField({ label, value, onChange, options, error, hint, required, disabled, id: idProp }: SelectFieldProps) {
  const generated = useId();
  const id = idProp || `s-${generated}`;
  return (
    <FieldFrame id={id} label={label} required={required} hint={hint} error={error}>
      {(aria) => (
        <select
          id={id}
          aria-label={label}
          aria-required={required || undefined}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          {...aria}
          className={`${aria.className} cursor-pointer pr-10`}
        >
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      )}
    </FieldFrame>
  );
}

interface SegmentedChoiceProps<T extends string> {
  legend: string;
  name: string;
  value: T | '';
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string; description?: string }>;
  error?: string;
  hint?: string;
  required?: boolean;
}

/** Native radios (keyboard + screen-reader friendly) styled as a segmented control. */
export function SegmentedChoice<T extends string>({
  legend, name, value, onChange, options, error, hint, required,
}: SegmentedChoiceProps<T>) {
  const generated = useId();
  const errorId = `${generated}-error`;
  const hintId = `${generated}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;
  return (
    <fieldset aria-describedby={describedBy} className="space-y-2">
      <legend className="text-sm font-semibold text-slate-800">
        {legend}
        {required && <span aria-hidden="true" className="ml-0.5 text-red-600">*</span>}
      </legend>
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label
              key={option.value}
              className={`relative flex min-h-12 cursor-pointer items-center justify-center rounded-md px-3 text-base font-semibold transition-colors duration-150 motion-reduce:transition-none focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-1 ${
                checked ? 'bg-primary-600 text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      {error && <p id={errorId} role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      {hint && <p id={hintId} className="text-xs leading-5 text-slate-500">{hint}</p>}
    </fieldset>
  );
}

export interface CategoryChoiceOption {
  id: string;
  label: string;
  feePerTeam: number;
  feePerTeamLabel: string;
  feePerPersonLabel: string;
  teamCount: number;
}

interface CategoryCardChoiceProps {
  /** Id of the fieldset (jump target and focus target for validation). */
  id: string;
  options: CategoryChoiceOption[];
  value: string;
  onChange: (id: string) => void;
  error?: string;
}

/**
 * Category picker: native radios (arrow keys, grouping and announcements for free) shown as cards.
 * Exactly one category can be chosen. 1 column on phones, 2 from md.
 */
export function CategoryCardChoice({ id, options, value, onChange, error }: CategoryCardChoiceProps) {
  const errorId = `${id}-error`;
  const name = `${id}-radio`;
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      role="radiogroup"
      aria-required="true"
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? errorId : undefined}
      className="scroll-mt-16 space-y-2 focus:outline-none"
    >
      <legend className="text-sm font-semibold text-slate-800">
        Choose your category<span aria-hidden="true" className="ml-0.5 text-red-600">*</span>
      </legend>
      <div className="grid gap-2.5 md:grid-cols-2">
        {options.map((option) => {
          const checked = value === option.id;
          return (
            <label
              key={option.id}
              data-testid="category-card"
              className={`relative flex min-h-[72px] cursor-pointer items-start justify-between gap-3 rounded-lg border-2 p-3.5 transition-colors duration-150 motion-reduce:transition-none focus-within:ring-2 focus-within:ring-primary-500 focus-within:ring-offset-2 active:bg-primary-100 ${
                checked
                  ? 'border-primary-600 bg-primary-50'
                  : error ? 'border-red-300 bg-white hover:border-primary-400 hover:bg-slate-50' : 'border-slate-200 bg-white hover:border-primary-400 hover:bg-slate-50'
              }`}
            >
              <input
                type="radio"
                name={name}
                value={option.id}
                checked={checked}
                onChange={() => onChange(option.id)}
                className="sr-only"
              />
              <span className="min-w-0">
                <span className="block text-base font-semibold text-slate-950">{option.label}</span>
                <span className="mt-1.5 block text-sm font-semibold text-primary-800">
                  {option.feePerTeamLabel}
                  {option.feePerTeam > 0 && <span className="font-normal text-slate-600"> per team ({option.feePerPersonLabel} per person)</span>}
                </span>
                <span className="mt-1 block text-xs text-slate-500">
                  {option.teamCount} team{option.teamCount === 1 ? '' : 's'} registered
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                  checked ? 'border-primary-600 bg-primary-600 text-white' : 'border-slate-300 bg-white text-transparent'
                }`}
              >
                <Check size={14} strokeWidth={3} />
              </span>
            </label>
          );
        })}
      </div>
      {error && <p id={errorId} role="alert" className="text-sm font-medium text-red-700">{error}</p>}
    </fieldset>
  );
}
