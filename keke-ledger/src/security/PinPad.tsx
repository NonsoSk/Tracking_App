import { Delete, Fingerprint, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BrandMark } from '../ui/KekeMark';

/**
 * Full-screen 6-digit PIN entry with an on-screen keypad. Used to unlock the
 * app, to approve sensitive actions, and to choose a PIN.
 * `onSubmit` returns null when accepted, or a message to show and clear the dots.
 */
export function PinPad({
  title,
  subtitle,
  onSubmit,
  onCancel,
  onBiometric,
  footer,
  overlay,
}: {
  title: string;
  subtitle?: string;
  onSubmit: (pin: string) => Promise<string | null>;
  onCancel?: () => void;
  onBiometric?: () => void;
  footer?: React.ReactNode;
  overlay?: boolean;
}) {
  const [pin, setPin] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);

  const press = useCallback(
    (d: string) => {
      if (busy) return;
      setMessage(null);
      setPin((p) => (p.length < 6 ? p + d : p));
    },
    [busy],
  );
  const back = useCallback(() => !busy && setPin((p) => p.slice(0, -1)), [busy]);

  const submitRef = useRef(onSubmit);
  submitRef.current = onSubmit;
  useEffect(() => {
    if (pin.length !== 6) return;
    setBusy(true);
    void submitRef.current(pin).then((err) => {
      setBusy(false);
      if (err) {
        setMessage(err);
        setShake(true);
        setTimeout(() => setShake(false), 340);
        setPin('');
      }
    });
  }, [pin]);

  // Physical keyboards (and tests) can type the PIN too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') back();
      else if (e.key === 'Escape' && onCancel) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, back, onCancel]);

  return (
    <div className={`lock${overlay ? ' sheet-mode' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
      {onCancel && (
        <button className="icon-btn" style={{ position: 'absolute', top: 'calc(12px + env(safe-area-inset-top, 0px))', right: 16 }} onClick={onCancel} aria-label="Cancel">
          <X />
        </button>
      )}
      <BrandMark size={44} tone="yellow" />
      <h2>{title}</h2>
      <p className={`lock-sub${message ? ' err' : ''}`} aria-live="polite">
        {message ?? subtitle ?? ''}
      </p>
      <div className={`pin-dots${shake ? ' shake' : ''}`} aria-label={`${pin.length} of 6 digits entered`}>
        {Array.from({ length: 6 }, (_, i) => (
          <i key={i} className={i < pin.length ? 'on' : ''} />
        ))}
      </div>
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <button key={d} onClick={() => press(d)} aria-label={d}>
            {d}
          </button>
        ))}
        {onBiometric ? (
          <button className="plain" onClick={onBiometric} aria-label="Use fingerprint">
            <Fingerprint />
          </button>
        ) : (
          <span />
        )}
        <button onClick={() => press('0')} aria-label="0">
          0
        </button>
        <button className="plain" onClick={back} aria-label="Delete">
          <Delete />
        </button>
      </div>
      {footer}
    </div>
  );
}
