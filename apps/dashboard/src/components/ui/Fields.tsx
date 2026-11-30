import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

interface FieldShell { label: string; error?: string; hint?: string; required?: boolean; children: (p: { id: string; describedBy?: string; invalid: boolean }) => ReactNode; className?: string }
export function Field({ label, error, hint, required, children, className = '' }: FieldShell) {
  const id = useId();
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="label">{label}{required && <span className="text-bad" aria-hidden> *</span>}</label>
      {children({ id, describedBy, invalid: !!error })}
      {error ? <p id={`${id}-err`} role="alert" className="mt-1 text-xs text-bad">{error}</p> : hint ? <p id={`${id}-hint`} className="mt-1 text-xs text-ink-mute">{hint}</p> : null}
    </div>
  );
}

type TextProps = InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string };
export const TextField = forwardRef<HTMLInputElement, TextProps>(({ label, error, hint, className, required, ...rest }, ref) => (
  <Field label={label} error={error} hint={hint} required={required} className={className}>
    {({ id, describedBy, invalid }) => <input ref={ref} id={id} aria-invalid={invalid} aria-describedby={describedBy} className={`input ${invalid ? 'input-error' : ''}`} {...rest} />}
  </Field>
));
TextField.displayName = 'TextField';

type AreaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string; hint?: string };
export const TextArea = forwardRef<HTMLTextAreaElement, AreaProps>(({ label, error, hint, className, required, ...rest }, ref) => (
  <Field label={label} error={error} hint={hint} required={required} className={className}>
    {({ id, describedBy, invalid }) => <textarea ref={ref} id={id} rows={3} aria-invalid={invalid} aria-describedby={describedBy} className={`input ${invalid ? 'input-error' : ''}`} {...rest} />}
  </Field>
));
TextArea.displayName = 'TextArea';

type SelProps = SelectHTMLAttributes<HTMLSelectElement> & { label: string; error?: string; hint?: string; options: { value: string; label: string }[]; placeholder?: string };
export const SelectField = forwardRef<HTMLSelectElement, SelProps>(({ label, error, hint, options, placeholder, className, required, ...rest }, ref) => (
  <Field label={label} error={error} hint={hint} required={required} className={className}>
    {({ id, describedBy, invalid }) => (
      <select ref={ref} id={id} aria-invalid={invalid} aria-describedby={describedBy} className={`input ${invalid ? 'input-error' : ''}`} {...rest}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    )}
  </Field>
));
SelectField.displayName = 'SelectField';

/** Compact filter control with a visually hidden label. */
export function FilterSelect({ label, value, onChange, options, allLabel }: { label: string; value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; allLabel: string }) {
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="input w-auto min-w-[9rem] py-1.5">
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search…', label = 'Search' }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  return <input type="search" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input w-full min-w-[12rem] py-1.5 sm:w-64" />;
}

export function FormError({ message }: { message: string | null }) {
  return message ? <p role="alert" className="rounded-md bg-bad-soft px-3 py-2 text-sm text-bad">{message}</p> : null;
}
