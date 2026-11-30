import { useId } from 'react';
import { naira } from '../domain/money';

/** A big naira amount box with quick picks. Value is whole naira, or null when empty. */
export function AmountInput({
  value,
  onChange,
  quick = [],
  label = 'Amount',
  autoFocus,
  error,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  quick?: number[];
  label?: string;
  autoFocus?: boolean;
  /** A message about this field, shown right under it. */
  error?: string | null;
}) {
  const id = useId();
  const errId = `${id}-error`;
  const shown = value === null ? '' : new Intl.NumberFormat('en-NG').format(value);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="amount-box" data-invalid={error ? 'true' : undefined}>
        <span aria-hidden="true">₦</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={shown}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errId : undefined}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
            onChange(digits ? Number(digits) : null);
          }}
        />
      </div>
      {error && (
        <p className="field-error" id={errId} role="alert">
          {error}
        </p>
      )}
      {quick.length > 0 && (
        <div className="chips">
          {[...new Set(quick)]
            .filter((q) => q > 0)
            .map((q) => (
              <button type="button" key={q} className="chip" aria-pressed={value === q} onClick={() => onChange(q)}>
                {naira(q)}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
