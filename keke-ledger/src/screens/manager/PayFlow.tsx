import { ArrowLeft, Check, Download, FileImage, Hourglass, MessageCircle, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_NAME, IS_PREVIEW_BUILD } from '../../config';
import { friendlyError, useReady } from '../../data/AppContext';
import { OfflineError } from '../../data/backend';
import { formatFull, formatShort } from '../../domain/dates';
import { payableWeeks, type VehicleLedger } from '../../domain/ledger';
import { naira } from '../../domain/money';
import type { ISODate, Payment } from '../../domain/types';
import { AmountInput } from '../../ui/AmountInput';
import { PhotoButtons, useReceiptSrc } from '../../ui/Receipt';
import { canSharePhotos, photoFile, savePhoto, sharePhoto, whatsappLink } from '../../ui/share';

type Step = 'photo' | 'share' | 'done';

/**
 * The manager's way to record a payment, in two steps that can't be skipped:
 * 1. add the receipt (a screenshot from the bank app, or a photo);
 * 2. share it to the owner on WhatsApp, photo and message together.
 * Also used to finish a payment whose receipt wasn't shared.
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
  /** Open with the amount ready to change ("Different amount"). */
  editAmount?: boolean;
  /** A saved payment whose receipt still has to go out on WhatsApp. */
  resume?: Payment;
  onClose: () => void;
}) {
  const { me, snapshot, today, backend, reload, toast } = useReady();
  const owner = snapshot.members.find((m) => m.role === 'owner');
  const ownerName = owner?.name && owner.name !== 'Owner' ? owner.name : 'your boss';
  const weeks = useMemo(() => payableWeeks(ledger, today), [ledger, today]);

  const [step, setStep] = useState<Step>(resume ? 'share' : 'photo');
  const [weekDue, setWeekDue] = useState<ISODate>(resume?.weekDue ?? startWeek ?? weeks[0]?.due ?? ledger.nextDue);
  const week = weeks.find((w) => w.due === weekDue) ?? ledger.weeks.find((w) => w.due === weekDue);
  const [amount, setAmount] = useState<number | null>(resume?.amount ?? startAmount ?? week?.remaining ?? null);
  const [editing, setEditing] = useState(Boolean(editAmount));
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const receiptRef = useRef<Promise<string> | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [saved, setSaved] = useState<Payment | null>(resume ?? null);
  const [offline, setOffline] = useState(false);
  // The shareable preview page can't open the share menu, so it uses the manual way.
  const [manual, setManual] = useState(() => IS_PREVIEW_BUILD || !canSharePhotos());
  const [manualDone, setManualDone] = useState({ saved: false, opened: false, confirmed: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const resumeSrc = useReceiptSrc(resume?.receipt ?? null);
  const shownPhoto = photoUrl ?? resumeSrc;
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const fileName = `receipt-${weekDue}.jpg`;

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // Have a saved photo ready, so tapping Share can open WhatsApp at once.
  useEffect(() => {
    if (resumeSrc) photoFile(resumeSrc, fileName).then(setResumeFile, () => setResumeFile(null));
  }, [resumeSrc, fileName]);

  // A private link to the photo, for phones that can't attach it directly.
  useEffect(() => {
    if (resume?.receipt) void backend.receiptShareLink(resume.receipt).then(setLink);
  }, [backend, resume?.receipt]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const message =
    `Hello${ownerName === 'your boss' ? '' : ` ${ownerName}`}, I have sent ${naira(amount ?? 0)} for the week due ${formatShort(weekDue)}` +
    `${snapshot.business.payoutLabel ? ` to ${snapshot.business.payoutLabel}` : ''}. Receipt attached.\n— ${me.name}, ${ledger.vehicle.name} (${APP_NAME})`;
  const manualMessage = link ? `${message}\nReceipt photo: ${link}` : message;

  const choosePhoto = (blob: Blob, h: string) => {
    setError('');
    const used = snapshot.payments.find((p) => p.receiptHash === h && p.id !== resume?.id);
    if (used) {
      setError(`This receipt was already used for the week due ${formatShort(used.weekDue)}. Add the receipt for this payment.`);
      return;
    }
    setPhoto(blob);
    setHash(h);
    receiptRef.current = backend.saveReceipt(snapshot.business.id, blob);
    receiptRef.current.then((ref) => backend.receiptShareLink(ref).then(setLink)).catch(() => undefined);
  };

  /** Records the payment once, with its receipt. Safe to call more than once. */
  const ensureSaved = async (): Promise<Payment | null> => {
    if (saved) return saved;
    const receipt = await receiptRef.current!;
    try {
      const p = await backend.addPayment(
        { vehicleId: ledger.vehicle.id, weekDue, amount: amount!, paidOn: today, method: 'opay', note: null, receipt, receiptHash: hash },
        me,
        snapshot.business.id,
      );
      setSaved(p);
      return p;
    } catch (e) {
      if (e instanceof OfflineError) {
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

  const share = async () => {
    if (busy) return;
    setError('');
    setBusy(true);
    const file = photo ? new File([photo], fileName, { type: 'image/jpeg' }) : resumeFile;
    if (!file) {
      setBusy(false);
      return setError('The receipt photo is missing. Go back and add it again.');
    }
    // The share menu has to open straight from the tap.
    const shareP = sharePhoto(file, message);
    const saveP = ensureSaved();
    try {
      const [result, p] = await Promise.all([shareP, saveP]);
      if (result === 'shared') await markShared(p);
      else if (result === 'cancelled') {
        await reload();
        setError(`To finish, share it to ${ownerName} on WhatsApp.`);
      } else setManual(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };

  const finishManual = async () => {
    setBusy(true);
    try {
      await markShared(await ensureSaved());
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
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
    const ref = (saved?.id ?? '').replace(/-/g, '').slice(0, 10).toUpperCase();
    return (
      <div className="status-page" role="dialog" aria-modal="true" aria-label="Remittance submitted">
        <div className="status-top">
          <div className="status-icon" aria-hidden="true">
            <Hourglass />
          </div>
          <h2 style={{ fontSize: '1.125rem', fontWeight: 600 }}>Remittance submitted</h2>
          <div className="status-amount">{naira(amount ?? 0)}</div>
          <span className="pill awaiting">Awaiting confirmation by {ownerName}</span>
        </div>
        <div className="status-body">
          <section className="card">
            <dl className="details" style={{ margin: 0 }}>
              <div>
                <dt>For week due</dt>
                <dd>{formatFull(weekDue)}</dd>
              </div>
              <div>
                <dt>Date sent</dt>
                <dd>{formatFull(today)}</dd>
              </div>
              {snapshot.business.payoutLabel && (
                <div>
                  <dt>Paid to</dt>
                  <dd>{snapshot.business.payoutLabel}</dd>
                </div>
              )}
              <div>
                <dt>Receipt</dt>
                <dd>Attached</dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>Shared with {ownerName}</dd>
              </div>
              {ref && (
                <div>
                  <dt>Reference</dt>
                  <dd className="mono">KL-{ref}</dd>
                </div>
              )}
            </dl>
          </section>
          {offline && (
            <div className="notice warn">
              <MessageCircle />
              <span>No internet right now. It’s saved on this phone and will upload by itself when you’re back online.</span>
            </div>
          )}
          <button className="btn btn-primary btn-block btn-lg" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    );
  }

  const stepNo = step === 'photo' ? 1 : 2;
  const canNext = Boolean(photo) && Boolean(amount && amount > 0);

  return (
    <div className="flow" role="dialog" aria-modal="true" aria-label="Record remittance">
      <header className="flow-head">
        {step === 'share' && !resume && !saved ? (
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
          <h1>{step === 'photo' ? 'Record remittance' : `Share with ${ownerName}`}</h1>
        </div>
      </header>
      <div className="flow-steps" aria-hidden="true">
        <i className="on" />
        <i className={stepNo === 2 ? 'on' : ''} />
      </div>

      <div className="flow-body">
        <section className="card">
          <div className="card-head">
            <h2>Payment details</h2>
            {step === 'photo' && !editing && (
              <button className="link-btn small" onClick={() => setEditing(true)}>
                Change
              </button>
            )}
          </div>
          {!editing ? (
            <dl className="details" style={{ margin: 0 }}>
              <div>
                <dt>Amount</dt>
                <dd className="pay-amount" style={{ fontSize: 20 }}>
                  {amount ? naira(amount) : '—'}
                </dd>
              </div>
              <div>
                <dt>For week due</dt>
                <dd>{formatFull(weekDue)}</dd>
              </div>
              {snapshot.business.payoutLabel && (
                <div>
                  <dt>Paid to</dt>
                  <dd>{snapshot.business.payoutLabel}</dd>
                </div>
              )}
              <div>
                <dt>Keke</dt>
                <dd>
                  {ledger.vehicle.name}
                  {ledger.vehicle.plate ? ` · ${ledger.vehicle.plate}` : ''}
                </dd>
              </div>
            </dl>
          ) : (
            <>
              <AmountInput value={amount} onChange={setAmount} label="Amount sent" quick={[week?.remaining ?? 0, week?.expected ?? 0]} autoFocus />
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
                        {w.overdue ? ' · overdue' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <button className="btn btn-dark btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing(false)}>
                <Check /> Done
              </button>
            </>
          )}
        </section>

        {step === 'photo' && (
          <section className="upload">
            <div className="upload-head">
              <FileImage />
              <div>
                <b>Transfer receipt</b> <span className="req">Required</span>
                <p className="small muted">A screenshot of the successful transfer in your bank app, or a clear photo of it.</p>
              </div>
            </div>
            {shownPhoto && (
              <div className="photo-preview">
                <img src={shownPhoto} alt="Your receipt" />
              </div>
            )}
            <PhotoButtons onPhoto={choosePhoto} />
          </section>
        )}

        {step === 'share' && (
          <>
            <section className="message-preview" aria-label="Message preview">
              <div className="mp-head">
                <MessageCircle size={15} /> WhatsApp message to {ownerName}
              </div>
              <div className="mp-body">
                {shownPhoto && <img src={shownPhoto} alt="Receipt" />}
                <p>{manual ? manualMessage : message}</p>
              </div>
            </section>
            {!manual ? (
              <p className="small muted">
                Tap <b>Share to WhatsApp</b>, choose WhatsApp, pick {ownerName}’s chat and press send. The receipt is attached to the message.
              </p>
            ) : (
              <section className="card fallback">
                <b>Send it in three steps</b>
                <p className="small muted">
                  {IS_PREVIEW_BUILD
                    ? 'This preview page can’t hand the photo to WhatsApp. The installed app does it in one tap.'
                    : 'This phone can’t attach the photo for you.'}
                  {link ? ' The message also carries a private link to the receipt.' : ''}
                </p>
                {shownPhoto && (
                  <button
                    className={`btn ${manualDone.saved ? 'btn-soft' : 'btn-dark'}`}
                    onClick={async () => {
                      const blob = photo ?? resumeFile;
                      if (blob && (await savePhoto(blob, fileName, IS_PREVIEW_BUILD))) setManualDone((d) => ({ ...d, saved: true }));
                    }}
                  >
                    {manualDone.saved ? <Check /> : <Download />} 1. Save the receipt photo
                  </button>
                )}
                <a
                  className={`btn ${manualDone.opened ? 'btn-soft' : 'btn-good'}`}
                  href={whatsappLink(owner?.phone ?? null, manualMessage)}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => setManualDone((d) => ({ ...d, opened: true }))}
                >
                  {manualDone.opened ? <Check /> : <MessageCircle />} 2. Open WhatsApp and attach the photo
                </a>
                <label className="toggle-row">
                  <div className="grow">
                    <b>3. I have sent the photo and message</b>
                  </div>
                  <input
                    type="checkbox"
                    className="switch"
                    checked={manualDone.confirmed}
                    onChange={(e) => setManualDone((d) => ({ ...d, confirmed: e.target.checked }))}
                  />
                </label>
              </section>
            )}
          </>
        )}

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>

      <footer className="flow-foot">
        {step === 'photo' ? (
          <button className="btn btn-primary btn-block flow-cta" disabled={!canNext} onClick={() => setStep('share')}>
            {photo ? 'Continue' : 'Add the receipt to continue'}
          </button>
        ) : manual ? (
          <button className="btn btn-primary btn-block flow-cta" disabled={!manualDone.confirmed || busy} onClick={finishManual}>
            {busy ? 'Saving…' : 'Finish'}
          </button>
        ) : (
          <button className="btn btn-primary btn-block flow-cta" disabled={busy} onClick={share}>
            <MessageCircle /> {busy ? 'Opening WhatsApp…' : 'Share to WhatsApp'}
          </button>
        )}
        {saved && step === 'share' && (
          <button className="btn btn-ghost btn-block" onClick={cancelSaved} disabled={busy}>
            I made a mistake, cancel this payment
          </button>
        )}
      </footer>
    </div>
  );
}
