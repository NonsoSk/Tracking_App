import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import { friendlyError, useApp } from '../../data/AppContext';
import { formatLong, nextWeekday, WEEKDAYS, weekday } from '../../domain/dates';
import { naira } from '../../domain/money';
import type { ISODate } from '../../domain/types';
import { AmountInput } from '../../ui/AmountInput';
import { BrandMark } from '../../ui/KekeMark';

const DAYS = [6, 0, 5, 1];

/** Three short steps: you, your keke, who sends the money. */
export function SetupWizard({ onBack }: { onBack?: () => void }) {
  const { backend, today, reload, setCatchUpPrompt } = useApp();
  const [step, setStep] = useState(0);
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [vehicleName, setVehicleName] = useState('Keke 1');
  const [plate, setPlate] = useState('');
  const [weekly, setWeekly] = useState<number | null>(60_000);
  const [firstDue, setFirstDue] = useState<ISODate>(nextWeekday(today, 6));
  const [cost, setCost] = useState<number | null>(null);
  const [managerName, setManagerName] = useState('');
  const [managerPhone, setManagerPhone] = useState('');
  const [payout, setPayout] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inPast = firstDue < today;

  const next = () => {
    setError('');
    if (step === 0 && !businessName.trim()) return setError('Give your business a name. Anything works, e.g. “My Keke”.');
    if (step === 1 && !weekly) return setError('Enter the weekly amount.');
    if (step < 2) return setStep(step + 1);
    void finish();
  };

  const finish = async () => {
    setSaving(true);
    try {
      await backend.setup({
        businessName,
        ownerName,
        ownerPhone,
        payoutLabel: payout,
        vehicleName,
        plate,
        firstDueDate: firstDue,
        weeklyAmount: weekly!,
        purchaseCost: cost ?? 0,
        managerName,
        managerPhone,
      });
      // Already running: ask about the weeks before today next.
      if (inPast) setCatchUpPrompt(true);
      await reload();
    } catch (e) {
      setError(friendlyError(e));
      setSaving(false);
    }
  };

  const back = () => (step === 0 ? onBack?.() : setStep(step - 1));

  return (
    <div className="app">
      <header className="topbar">
        {(step > 0 || onBack) && (
          <button className="icon-btn" onClick={back} aria-label="Back">
            <ArrowLeft />
          </button>
        )}
        <div className="topbar-title">
          <div className="eyebrow">Step {step + 1} of 3</div>
          <h1>{['About you', 'Your keke', 'Who sends the money?'][step]}</h1>
        </div>
        <BrandMark size={36} />
      </header>
      <div className="screen">
        <div className="steps" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <i key={i} className={i <= step ? 'on' : ''} />
          ))}
        </div>

        <div className="card">
          {step === 0 && (
            <>
              <div className="field">
                <label htmlFor="s-biz">Business name</label>
                <input
                  id="s-biz"
                  className="input"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Ada Keke Ventures"
                  maxLength={80}
                  autoFocus
                  aria-invalid={step === 0 && error ? true : undefined}
                />
                {step === 0 && error && (
                  <p className="field-error" role="alert">
                    {error}
                  </p>
                )}
              </div>
              <div className="field">
                <label htmlFor="s-owner">Your name</label>
                <input id="s-owner" className="input" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="e.g. Ada" maxLength={60} />
                <span className="hint">Your manager sees this name.</span>
              </div>
              <div className="field">
                <label htmlFor="s-owner-phone">Your WhatsApp number</label>
                <input
                  id="s-owner-phone"
                  className="input"
                  inputMode="tel"
                  value={ownerPhone}
                  onChange={(e) => setOwnerPhone(e.target.value)}
                  placeholder="0812 000 0000"
                  maxLength={20}
                />
                <span className="hint">Receipts from your manager come here.</span>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="btn-row">
                <div className="field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="s-vname">Name</label>
                  <input id="s-vname" className="input" value={vehicleName} onChange={(e) => setVehicleName(e.target.value)} maxLength={40} />
                </div>
                <div className="field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="s-plate">Plate (optional)</label>
                  <input id="s-plate" className="input" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="LSR 123 XY" maxLength={20} />
                </div>
              </div>
              <AmountInput
                label="How much is remitted each week?"
                value={weekly}
                onChange={setWeekly}
                quick={[50_000, 60_000, 70_000]}
                error={step === 1 && error ? error : null}
              />
              <div className="field">
                <span className="label">Which day is it paid?</span>
                <div className="chips">
                  {DAYS.map((d) => (
                    <button key={d} type="button" className="chip" aria-pressed={weekday(firstDue) === d} onClick={() => setFirstDue(nextWeekday(today, d))}>
                      {WEEKDAYS[d]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label htmlFor="s-first">First payment</label>
                <input id="s-first" type="date" className="input" value={firstDue} onChange={(e) => e.target.value && setFirstDue(e.target.value)} />
                <span className="hint">
                  {formatLong(firstDue)}. Already running? Pick the first {WEEKDAYS[weekday(firstDue)]} he paid.
                </span>
              </div>
              {inPast && (
                <p className="small" style={{ color: 'var(--info)' }}>
                  Next, you’ll fill in what happened in the weeks before today, all on one screen. No receipts needed for those.
                </p>
              )}
              <AmountInput label="What did it cost to get the keke on the road?" value={cost} onChange={setCost} />
              <span className="hint small muted" style={{ marginTop: -6 }}>
                Used to show when the keke has paid for itself. Only you see it.
              </span>
            </>
          )}

          {step === 2 && (
            <>
              <div className="field">
                <label htmlFor="s-mname">Manager’s name</label>
                <input id="s-mname" className="input" value={managerName} onChange={(e) => setManagerName(e.target.value)} placeholder="e.g. Musa" maxLength={60} autoFocus />
              </div>
              <div className="field">
                <label htmlFor="s-mphone">Manager’s phone (optional)</label>
                <input id="s-mphone" className="input" inputMode="tel" value={managerPhone} onChange={(e) => setManagerPhone(e.target.value)} placeholder="0803 000 0000" maxLength={20} />
                <span className="hint">For sending the app link on WhatsApp.</span>
              </div>
              <div className="field">
                <label htmlFor="s-payout">Where does he send it?</label>
                <input id="s-payout" className="input" value={payout} onChange={(e) => setPayout(e.target.value)} placeholder="e.g. OPay · 0812 *** 4567" maxLength={80} />
                <span className="hint">Shown on his pay screen as a reminder.</span>
              </div>
              <div className="card flat" style={{ background: 'var(--surface-2)' }}>
                <b>Ready</b>
                <span className="small muted">
                  {naira(weekly ?? 0)} every {WEEKDAYS[weekday(firstDue)]}
                  {managerName ? ` from ${managerName}` : ''}, starting {formatLong(firstDue)}.
                </span>
              </div>
            </>
          )}
        </div>

        {error && step === 2 && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" style={{ minHeight: 56 }} onClick={next} disabled={saving}>
          {step < 2 ? (
            <>
              Next <ArrowRight />
            </>
          ) : (
            <>
              <Check /> {saving ? 'Setting up…' : 'Finish'}
            </>
          )}
        </button>
      </div>
    </div>
  );
}
