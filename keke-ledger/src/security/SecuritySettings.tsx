import { Clock, Fingerprint, KeyRound, LockKeyhole, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { friendlyError, useApp } from '../data/AppContext';
import { Sheet } from '../ui/Sheet';
import {
  biometricEnabled,
  biometricSupported,
  clearLock,
  disableBiometric,
  enableBiometric,
  isValidPin,
  lockSettings,
  setLockTimeout,
  setPin,
} from './lock';
import { useLock } from './LockProvider';
import { PinPad } from './PinPad';

/** Choose a PIN: enter it, then enter it again. */
export function PinSetup({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [first, setFirst] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <PinPad
      overlay
      key={first ? 'again' : `first-${note ?? ''}`}
      title={first ? 'Enter the PIN again' : 'Choose a 6-digit PIN'}
      subtitle={first ? 'To make sure it’s right' : (note ?? 'You’ll use it to open the app and approve changes.')}
      onCancel={onCancel}
      onSubmit={async (pin) => {
        if (!first) {
          if (!isValidPin(pin)) return 'Too easy to guess. Avoid repeated or sequential digits.';
          setFirst(pin);
          return null;
        }
        if (pin !== first) {
          setFirst(null);
          setNote('The PINs didn’t match. Choose a PIN again.');
          return null;
        }
        await setPin(pin);
        onDone();
        return null;
      }}
    />
  );
}

const TIMEOUTS = [
  { sec: 30, label: '30 seconds' },
  { sec: 60, label: '1 minute' },
  { sec: 300, label: '5 minutes' },
];

/** The "Security" panel in Settings, for owners and managers. */
export function SecuritySettings() {
  const { cloud, me, toast } = useApp();
  const { hasPin, refresh, requirePin } = useLock();
  const [settingPin, setSettingPin] = useState(false);
  const [bioOk, setBioOk] = useState(false);
  const [bioOn, setBioOn] = useState(biometricEnabled());
  const [timeout, setTimeoutSec] = useState(lockSettings()?.timeoutSec ?? 60);
  const [twoStep, setTwoStep] = useState<{ enabled: boolean; factorId: string | null } | null>(null);
  const [twoStepOpen, setTwoStepOpen] = useState(false);

  useEffect(() => {
    void biometricSupported().then(setBioOk);
  }, []);
  useEffect(() => {
    if (cloud && me?.role === 'owner') cloud.mfaState().then(setTwoStep, () => setTwoStep(null));
  }, [cloud, me?.role, twoStepOpen]);

  const afterPin = async () => {
    setSettingPin(false);
    refresh();
    toast('PIN set. The app now locks itself.');
  };

  return (
    <section className="card">
      <div className="card-head">
        <h2>Security</h2>
      </div>
      <div className="list">
        {!hasPin ? (
          <button className="list-item" onClick={() => setSettingPin(true)}>
            <div className="icon-badge keke">
              <LockKeyhole />
            </div>
            <div className="grow">
              <div className="title">Set up an app PIN</div>
              <div className="sub">Locks the app when you leave it, and protects deletes and changes</div>
            </div>
          </button>
        ) : (
          <>
            <button
              className="list-item"
              onClick={async () => {
                if (await requirePin('Enter your current PIN to change it')) setSettingPin(true);
              }}
            >
              <div className="icon-badge good">
                <LockKeyhole />
              </div>
              <div className="grow">
                <div className="title">App PIN is on</div>
                <div className="sub">Tap to change your PIN</div>
              </div>
            </button>
            {bioOk && (
              <label className="list-item">
                <div className="icon-badge">
                  <Fingerprint />
                </div>
                <div className="grow">
                  <div className="title">Unlock with fingerprint</div>
                  <div className="sub">Or face unlock, if your phone has it</div>
                </div>
                <input
                  type="checkbox"
                  className="switch"
                  checked={bioOn}
                  onChange={async (e) => {
                    if (!e.target.checked) {
                      disableBiometric();
                      setBioOn(false);
                      return;
                    }
                    try {
                      await enableBiometric(me?.name ?? 'Keke Ledger');
                      setBioOn(true);
                      toast('Fingerprint unlock is on');
                    } catch (err) {
                      toast(friendlyError(err) || 'Fingerprint unlock wasn’t set up.', 'bad');
                    }
                  }}
                />
              </label>
            )}
            <div className="list-item" style={{ flexWrap: 'wrap' }}>
              <div className="icon-badge">
                <Clock />
              </div>
              <div className="grow">
                <div className="title">Lock after</div>
                <div className="sub">Time away from the app before it asks for the PIN</div>
              </div>
              <div className="chips" style={{ width: '100%', paddingLeft: 50 }}>
                {TIMEOUTS.map((t) => (
                  <button
                    key={t.sec}
                    className="chip"
                    aria-pressed={timeout === t.sec}
                    onClick={() => {
                      setLockTimeout(t.sec);
                      setTimeoutSec(t.sec);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <button
              className="list-item"
              onClick={async () => {
                if (!(await requirePin('Enter your PIN to turn off the app lock'))) return;
                clearLock();
                refresh();
                setBioOn(false);
                toast('App PIN turned off', 'info');
              }}
            >
              <div className="icon-badge bad">
                <LockKeyhole />
              </div>
              <div className="grow">
                <div className="title" style={{ color: 'var(--neg)' }}>
                  Turn off app PIN
                </div>
              </div>
            </button>
          </>
        )}

        {cloud && me?.role === 'owner' && (
          <button className="list-item" onClick={() => setTwoStepOpen(true)}>
            <div className={`icon-badge ${twoStep?.enabled ? 'good' : 'keke'}`}>
              <ShieldCheck />
            </div>
            <div className="grow">
              <div className="title">Two-step sign-in {twoStep?.enabled ? 'is on' : ''}</div>
              <div className="sub">
                {twoStep?.enabled ? 'A code from your authenticator app is needed to sign in' : 'Stop anyone who learns your password from signing in'}
              </div>
            </div>
          </button>
        )}
      </div>

      {settingPin && <PinSetup onDone={afterPin} onCancel={() => setSettingPin(false)} />}
      {twoStepOpen && twoStep && <TwoStepSheet state={twoStep} onClose={() => setTwoStepOpen(false)} />}
    </section>
  );
}

function TwoStepSheet({ state, onClose }: { state: { enabled: boolean; factorId: string | null }; onClose: () => void }) {
  const { cloud, toast } = useApp();
  const { requirePin } = useLock();
  const [setup, setSetup] = useState<{ factorId: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!cloud) return null;

  if (state.enabled) {
    return (
      <Sheet title="Two-step sign-in is on" sub="Signing in needs your password and a code from your authenticator app." onClose={onClose}>
        <div className="notice">
          <ShieldCheck />
          <span>Even someone who learns your password can’t open your records without your phone.</span>
        </div>
        {error && <p className="form-error">{error}</p>}
        <button
          className="btn btn-danger"
          disabled={busy}
          onClick={async () => {
            if (!(await requirePin('Enter your PIN to turn off two-step sign-in'))) return;
            setBusy(true);
            try {
              await cloud.mfaDisable(state.factorId!);
              toast('Two-step sign-in turned off', 'info');
              onClose();
            } catch (e) {
              setError(friendlyError(e));
              setBusy(false);
            }
          }}
        >
          Turn off two-step sign-in
        </button>
      </Sheet>
    );
  }

  return (
    <Sheet
      title="Turn on two-step sign-in"
      sub="You’ll need a free authenticator app, such as Google Authenticator or Microsoft Authenticator."
      onClose={onClose}
      actions={
        setup ? (
          <button
            className="btn btn-primary btn-block btn-lg"
            disabled={busy || code.length !== 6}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await cloud.mfaVerify(setup.factorId, code);
                toast('Two-step sign-in is on');
                onClose();
              } catch (e) {
                setError(friendlyError(e));
                setBusy(false);
              }
            }}
          >
            Turn on
          </button>
        ) : (
          <button
            className="btn btn-primary btn-block btn-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                setSetup(await cloud.mfaStart());
              } catch (e) {
                setError(friendlyError(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <KeyRound /> Start
          </button>
        )
      }
    >
      {setup && (
        <>
          <ol className="help-steps">
            <li>In the authenticator app, tap + and scan this code.</li>
            <li>Type the 6-digit code it shows below.</li>
          </ol>
          <img className="qr" src={setup.qr} alt="Code to scan with your authenticator app" />
          <div className="field">
            <span className="label">Can’t scan? Type this key into the app</span>
            <code className="mono" style={{ wordBreak: 'break-all' }}>
              {setup.secret}
            </code>
          </div>
          <div className="field">
            <label htmlFor="totp">6-digit code</label>
            <input
              id="totp"
              className="input mono"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              style={{ fontSize: 22, letterSpacing: '0.3em' }}
            />
          </div>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
    </Sheet>
  );
}

/** Shown after the password when two-step sign-in is on. */
export function TwoStepScreen() {
  const { cloud, reload } = useApp();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-title">
          <div className="eyebrow">Two-step sign-in</div>
          <h1>Enter your code</h1>
        </div>
      </header>
      <form
        className="screen"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await cloud!.mfaSignIn(code);
            await reload();
          } catch (err) {
            setError(friendlyError(err));
            setBusy(false);
          }
        }}
      >
        <div className="card">
          <p className="muted">Open your authenticator app and type the 6-digit code for Keke Ledger.</p>
          <input
            className="input mono"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            style={{ fontSize: 24, letterSpacing: '0.35em', textAlign: 'center' }}
            aria-label="6-digit code"
          />
        </div>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy || code.length !== 6}>
          {busy ? 'Checking…' : 'Continue'}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={async () => {
            await cloud!.signOut();
            await reload();
          }}
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
