import { ArrowLeft, ArrowRight, Check, CheckCheck, CircleCheck, Download, MessageCircle, Pencil, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_NAME, IS_PREVIEW_BUILD } from '../../config';
import { friendlyError, useReady } from '../../data/AppContext';
import { OfflineError } from '../../data/backend';
import { formatShort } from '../../domain/dates';
import { payableWeeks, type VehicleLedger } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { ISODate, Payment } from '../../domain/types';
import { AmountInput } from '../../ui/AmountInput';
import { PhotoButtons, useReceiptSrc } from '../../ui/Receipt';
import { canSharePhotos, photoFile, sharePhoto, whatsappLink } from '../../ui/share';

type Step = 'photo' | 'whatsapp' | 'done';

/**
 * The manager's way to record a payment, in two short steps that can't be skipped:
 * 1. add the receipt (a screenshot from OPay, or a photo);
 * 2. send it to the owner on WhatsApp, photo and message together.
 * Started from the yellow button, or to finish a payment that wasn't shared.
 */
export function PayFlow({
  ledger,
  weekDue: startWeek,
  amount: startAmount,
  editAmount,
  resume,
  onClose,
}: {
  ledger: VehicleLedger;
  weekDue?: ISODate;
  amount?: number;
  /** Open with the amount ready to change ("I sent a different amount"). */
  editAmount?: boolean;
  /** A saved payment whose receipt still has to go out on WhatsApp. */
  resume?: Payment;
  onClose: () => void;
}) {
  const { me, snapshot, today, backend, reload, toast } = useReady();
  const owner = snapshot.members.find((m) => m.role === 'owner');
  const ownerName = owner?.name && owner.name !== 'Owner' ? owner.name : 'your boss';
  const weeks = useMemo(() => payableWeeks(ledger, today), [ledger, today]);

  const [step, setStep] = useState<Step>(resume ? 'whatsapp' : 'photo');
  const [weekDue, setWeekDue] = useState<ISODate>(resume?.weekDue ?? startWeek ?? weeks[0]?.due ?? ledger.nextDue);
  const week = weeks.find((w) => w.due === weekDue) ?? ledger.weeks.find((w) => w.due === weekDue);
  const [amount, setAmount] = useState<number | null>(resume?.amount ?? startAmount ?? week?.remaining ?? null);
  const [editing, setEditing] = useState(Boolean(editAmount));
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const receiptRef = useRef<Promise<string> | null>(null);
  const [saved, setSaved] = useState<Payment | null>(resume ?? null);
  const [offline, setOffline] = useState(false);
  // The shareable preview page can't open the share sheet, so it uses the manual way.
  const [fallback, setFallback] = useState(() => IS_PREVIEW_BUILD || !canSharePhotos());
  const [fallbackDone, setFallbackDone] = useState({ saved: false, opened: false, confirmed: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resumeSrc = useReceiptSrc(resume?.receipt ?? null);
  const shownPhoto = photoUrl ?? resumeSrc;
  const [resumeFile, setResumeFile] = useState<File | null>(null);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // Lock the page behind this screen.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const fileName = `receipt-${weekDue}.jpg`;

  // Have the saved photo ready, so tapping "Send" can open WhatsApp at once.
  useEffect(() => {
    if (resumeSrc) photoFile(resumeSrc, fileName).then(setResumeFile, () => setResumeFile(null));
  }, [resumeSrc, fileName]);
  const message =
    `Hello${ownerName === 'your boss' ? '' : ` ${ownerName}`}, I have sent ${naira(amount ?? 0)} for the week due ${formatShort(weekDue)}` +
    `${snapshot.business.payoutLabel ? ` to ${snapshot.business.payoutLabel}` : ''}. Receipt attached.\n— ${me.name}, ${ledger.vehicle.name} (${APP_NAME})`;

  const choosePhoto = (blob: Blob) => {
    setPhoto(blob);
    setError('');
    // Start uploading now so the WhatsApp step is instant.
    receiptRef.current = backend.saveReceipt(snapshot.business.id, blob);
    receiptRef.current.catch(() => undefined);
  };

  /** Records the payment once (with its receipt). Safe to call more than once. */
  const ensureSaved = async (): Promise<Payment | null> => {
    if (saved) return saved;
    const receipt = await receiptRef.current!;
    try {
      const p = await backend.addPayment(
        { vehicleId: ledger.vehicle.id, weekDue, amount: amount!, paidOn: today, method: 'opay', note: null, receipt },
        me,
        snapshot.business.id,
      );
      setSaved(p);
      return p;
    } catch (e) {
      if (e instanceof OfflineError) {
        // Kept on the phone; it goes up by itself once there's signal.
        const p = e.record as Payment;
        setSaved(p);
        setOffline(true);
        return p;
      }
      throw e;
    }
  };

  const markShared = async (p: Payment | null) => {
    if (p) await backend.updatePayment(p.id, { sharedAt: new Date().toISOString() });
    await reload();
    setStep('done');
  };

  const sendOnWhatsApp = async () => {
    if (busy) return;
    setError('');
    setBusy(true);
    // The share sheet must open right away, while the tap still counts.
    const file = photo ? new File([photo], fileName, { type: 'image/jpeg' }) : resumeFile;
    if (!file) {
      setBusy(false);
      return setError('The receipt photo is missing. Go back and add it again.');
    }
    const shareP = sharePhoto(file, message);
    const saveP = ensureSaved();
    try {
      const [result, p] = await Promise.all([shareP, saveP]);
      if (result === 'shared') await markShared(p);
      else if (result === 'cancelled') {
        await reload();
        setError(`To finish, send it to ${ownerName} on WhatsApp.`);
      } else setFallback(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const finishFallback = async () => {
    setBusy(true);
    try {
      await markShared(await ensureSaved());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const downloadPhoto = () => {
    if (!shownPhoto) return;
    const a = document.createElement('a');
    a.href = shownPhoto;
    a.download = fileName;
    a.click();
    setFallbackDone((d) => ({ ...d, saved: true }));
  };

  const cancelSaved = async () => {
    if (!saved) return onClose();
    setBusy(true);
    try {
      await backend.deletePayment(saved.id);
      await reload();
      toast('Payment cancelled', 'info');
      onClose();
    } catch (e) {
      setError(friendlyError(e));
      setBusy(false);
    }
  };

  if (step === 'done') {
    return (
      <div className="success" role="dialog" aria-modal="true" aria-label="Payment recorded">
        <div className="tick">
          <CircleCheck />
        </div>
        <h2>All done!</h2>
        <p>
          <b style={{ color: 'var(--hero-ink)' }}>{naira(amount ?? 0)}</b> for the week due {formatShort(weekDue)} is recorded, with the receipt.{' '}
          {ownerName[0].toUpperCase() + ownerName.slice(1)} will confirm it.
        </p>
        {offline && <p className="small">No internet right now. It’s saved on this phone and will go up by itself once you’re back online.</p>}
        <div className="actions">
          <button className="btn btn-primary btn-block" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    );
  }

  const stepNo = step === 'photo' ? 1 : 2;
  const canNext = Boolean(photo) && Boolean(amount && amount > 0);

  return (
    <div className="flow" role="dialog" aria-modal="true" aria-label="Record a payment">
      <header className="flow-head">
        {step === 'whatsapp' && !resume && !saved ? (
          <button className="icon-btn" onClick={() => setStep('photo')} aria-label="Back">
            <ArrowLeft />
          </button>
        ) : (
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X />
          </button>
        )}
        <div className="grow">
          <div className="eyebrow">Step {stepNo} of 2</div>
          <h1>{step === 'photo' ? 'Add your receipt' : `Send it to ${ownerName} on WhatsApp`}</h1>
        </div>
      </header>
      <div className="steps flow-steps" aria-hidden="true">
        <i className="on" />
        <i className={stepNo === 2 ? 'on' : ''} />
      </div>

      <div className="flow-body">
        {/* What's being paid */}
        <div className="pay-summary">
          <div>
            <div className="small muted">You sent</div>
            <div className="pay-amount num">{amount ? naira(amount) : '₦—'}</div>
            <div className="small muted">
              for the week due {formatShort(weekDue)}
              {snapshot.business.payoutLabel ? ` · to ${snapshot.business.payoutLabel}` : ''}
            </div>
          </div>
          {step === 'photo' && !editing && (
            <button className="btn btn-soft btn-sm" onClick={() => setEditing(true)}>
              <Pencil /> Change
            </button>
          )}
        </div>

        {step === 'photo' && editing && (
          <div className="card flat">
            <AmountInput value={amount} onChange={setAmount} label="How much did you send?" quick={[week?.remaining ?? 0, week?.expected ?? 0]} autoFocus />
            {weeks.length > 1 && (
              <div className="field">
                <span className="label">For which week?</span>
                <div className="chips">
                  {weeks.map((w) => (
                    <button
                      key={w.due}
                      type="button"
                      className="chip"
                      aria-pressed={weekDue === w.due}
                      onClick={() => {
                        setWeekDue(w.due);
                        setAmount(w.remaining || w.expected);
                      }}
                    >
                      {formatShort(w.due)}
                      {w.overdue ? ' · late' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <button className="btn btn-dark btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing(false)}>
              <Check /> Done
            </button>
          </div>
        )}

        {step === 'photo' && (
          <>
            {shownPhoto ? (
              <div className="photo-preview">
                <img src={shownPhoto} alt="Your receipt" />
                <PhotoButtons compact onPhoto={choosePhoto} />
              </div>
            ) : (
              <div className="photo-drop">
                <p>
                  <b>A receipt is needed for every payment.</b>
                  <br />
                  In OPay, open the transfer and take a screenshot, or snap the screen with the camera.
                </p>
                <PhotoButtons onPhoto={choosePhoto} />
              </div>
            )}
          </>
        )}

        {step === 'whatsapp' && (
          <>
            <p className="small muted">This is what {ownerName} gets on WhatsApp:</p>
            <div className="wa-chat">
              <div className="wa-bubble">
                {shownPhoto && <img src={shownPhoto} alt="Receipt" />}
                <p>{message}</p>
                <span className="wa-meta">
                  now <CheckCheck size={14} />
                </span>
              </div>
            </div>
            {!fallback ? (
              <p className="small muted">Tap the green button, pick WhatsApp, choose {ownerName}’s chat, then press send.</p>
            ) : (
              <div className="card flat fallback">
                <b>This phone can’t attach the photo for you. Do it in three taps:</b>
                {!IS_PREVIEW_BUILD && (
                  <button className={`btn ${fallbackDone.saved ? 'btn-soft' : 'btn-dark'}`} onClick={downloadPhoto}>
                    {fallbackDone.saved ? <Check /> : <Download />} 1. Save the receipt photo
                  </button>
                )}
                <a
                  className={`btn ${fallbackDone.opened ? 'btn-soft' : 'btn-good'}`}
                  href={whatsappLink(owner?.phone ?? null, message)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setFallbackDone((d) => ({ ...d, opened: true }))}
                >
                  {fallbackDone.opened ? <Check /> : <MessageCircle />} 2. Open WhatsApp and attach the photo
                </a>
                <label className="toggle-row">
                  <div className="grow">
                    <b>3. I have sent the photo and message</b>
                  </div>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={fallbackDone.confirmed}
                    onChange={(e) => setFallbackDone((d) => ({ ...d, confirmed: e.target.checked }))}
                  />
                </label>
              </div>
            )}
          </>
        )}

        {error && <p className="form-error">{error}</p>}
      </div>

      <footer className="flow-foot">
        {step === 'photo' ? (
          <button className="btn btn-primary btn-block flow-cta" disabled={!canNext} onClick={() => setStep('whatsapp')}>
            {photo ? (
              <>
                Next: send on WhatsApp <ArrowRight />
              </>
            ) : (
              'Add the receipt to continue'
            )}
          </button>
        ) : fallback ? (
          <button className="btn btn-good btn-block flow-cta" disabled={!fallbackDone.confirmed || busy} onClick={finishFallback}>
            <Check /> {busy ? 'Saving…' : 'Finish'}
          </button>
        ) : (
          <button className="btn btn-good btn-block flow-cta" disabled={busy} onClick={sendOnWhatsApp}>
            <MessageCircle /> {busy ? 'Opening WhatsApp…' : 'Send on WhatsApp'}
          </button>
        )}
        {saved && step === 'whatsapp' && (
          <button className="btn btn-ghost btn-block" onClick={cancelSaved} disabled={busy}>
            I made a mistake, cancel this payment
          </button>
        )}
      </footer>
    </div>
  );
}
