import { useId } from 'react';
import { naira } from '../domain/money';

/** A big naira amount box with quick picks. Value is whole naira, or null when empty. */
export function AmountInput({
  value,
  onChange,
  quick = [],
  label = 'Amount',
  autoFocus,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  quick?: number[];
  label?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const shown = value === null ? '' : new Intl.NumberFormat('en-NG').format(value);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="amount-box">
        <span aria-hidden="true">₦</span>
        <input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          value={shown}
          autoFocus={autoFocus}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
            onChange(digits ? Number(digits) : null);
          }}
        />
      </div>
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
