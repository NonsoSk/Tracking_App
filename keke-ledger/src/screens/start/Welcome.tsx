import { ArrowLeft, ChevronRight, KeyRound, MessageCircle, Sparkles, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { APP_NAME } from '../../config';
import { friendlyError, useApp } from '../../data/AppContext';
import { KekeArt, KekeLogo } from '../../ui/KekeMark';
import { SetupWizard } from './SetupWizard';

function Hero() {
  return (
    <div className="welcome-hero">
      <div className="brand">
        <KekeLogo /> {APP_NAME}
      </div>
      <h1>Every weekly remittance, in one place.</h1>
      <p>Know who paid, what was spent on the keke, and when it will have paid for itself.</p>
      <KekeArt className="keke-art" />
    </div>
  );
}

/** First screen on a phone with nothing set up. */
export function Welcome() {
  const { demo, cloud, reload } = useApp();
  const [view, setView] = useState<'choose' | 'setup' | 'signin' | 'manager'>('choose');

  if (view === 'setup') return <SetupWizard onBack={() => setView('choose')} />;
  if (view === 'signin' && cloud) return <SignIn onBack={() => setView('choose')} />;

  return (
    <div className="welcome app">
      <Hero />
      <div className="welcome-body">
        {view === 'manager' ? (
          <>
            <button className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setView('choose')}>
              <ArrowLeft /> Back
            </button>
            <div className="card">
              <div className="icon-badge good">
                <MessageCircle />
              </div>
              <h2>Ask your boss for your link</h2>
              <p>
                Your boss sends you a link on WhatsApp from {APP_NAME}. Open it on this phone once and you’re in. No password needed.
              </p>
            </div>
          </>
        ) : demo ? (
          <>
            <button
              className="choice"
              onClick={async () => {
                demo.loadSample();
                await reload();
              }}
            >
              <div className="icon-badge keke">
                <Sparkles />
              </div>
              <div className="grow">
                <b>See how it works</b>
                <span>Half a year of sample records. Switch between owner and manager.</span>
              </div>
              <ChevronRight />
            </button>
            <button className="choice" onClick={() => setView('setup')}>
              <div className="icon-badge">
                <KeyRound />
              </div>
              <div className="grow">
                <b>Set up my keke</b>
                <span>Three short steps. Takes about a minute.</span>
              </div>
              <ChevronRight />
            </button>
            <p className="small muted" style={{ textAlign: 'center' }}>
              This version keeps records on this phone.
            </p>
          </>
        ) : (
          <>
            <button className="choice" onClick={() => setView('signin')}>
              <div className="icon-badge keke">
                <KeyRound />
              </div>
              <div className="grow">
                <b>I own the keke</b>
                <span>Sign in or create your account</span>
              </div>
              <ChevronRight />
            </button>
            <button className="choice" onClick={() => setView('manager')}>
              <div className="icon-badge good">
                <Wallet />
              </div>
              <div className="grow">
                <b>I send the weekly money</b>
                <span>Join with the link from your boss</span>
              </div>
              <ChevronRight />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function SignIn({ onBack }: { onBack: () => void }) {
  const { cloud, reload } = useApp();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloud) return;
    setError('');
    setBusy(true);
    try {
      if (mode === 'reset') {
        await cloud.requestPasswordReset(email.trim());
        setNote(`If ${email.trim()} has an account, a link to set a new password is on its way. Check your email.`);
        return;
      }
      if (mode === 'up') {
        const r = await cloud.signUp(email.trim(), password);
        if (r === 'confirm-email') {
          setNote(`We sent a link to ${email.trim()}. Open it, then come back and sign in.`);
          setMode('in');
          return;
        }
      } else {
        await cloud.signIn(email.trim(), password);
      }
      await reload();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Back">
          <ArrowLeft />
        </button>
        <div className="topbar-title">
          <div className="eyebrow">{APP_NAME}</div>
          <h1>{mode === 'up' ? 'Create your account' : mode === 'in' ? 'Welcome back' : 'Forgot your password?'}</h1>
        </div>
      </header>
      <form className="screen" onSubmit={submit}>
        <div className="card">
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode !== 'reset' && (
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              className="input"
              type="password"
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'}
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {mode === 'up' && <span className="hint">At least 8 characters.</span>}
          </div>
          )}
        </div>
        {note && <p style={{ color: 'var(--good)', fontWeight: 600 }}>{note}</p>}
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" style={{ minHeight: 56 }} disabled={busy}>
          {busy ? 'Please wait…' : mode === 'up' ? 'Create account' : mode === 'in' ? 'Sign in' : 'Email me a reset link'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => { setMode(mode === 'up' ? 'in' : 'up'); setNote(''); setError(''); }}>
          {mode === 'up' ? 'I already have an account' : 'Create a new account'}
        </button>
        {mode === 'in' && (
          <button type="button" className="btn btn-ghost" onClick={() => { setMode('reset'); setNote(''); setError(''); }}>
            Forgot password?
          </button>
        )}
        <p className="small muted" style={{ textAlign: 'center' }}>
          By continuing you agree to the{' '}
          <a href="./terms.html" target="_blank" rel="noreferrer">
            Terms
          </a>{' '}
          and{' '}
          <a href="./privacy.html" target="_blank" rel="noreferrer">
            Privacy Policy
          </a>
          .
        </p>
      </form>
    </div>
  );
}

/** Opened from the WhatsApp invite link on the manager's phone. */
export function Join({ code, onDone }: { code: string; onDone: () => void }) {
  const { cloud, reload } = useApp();
  const [info, setInfo] = useState<{ businessName: string; memberName: string } | null | 'loading'>('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    cloud
      ?.previewInvite(code)
      .then(setInfo)
      .catch((e) => {
        setInfo(null);
        setError(friendlyError(e));
      });
  }, [cloud, code]);

  return (
    <div className="welcome app">
      <Hero />
      <div className="welcome-body">
        {info === 'loading' ? (
          <p className="muted">Checking your link…</p>
        ) : info ? (
          <div className="card">
            <h2>Hello {info.memberName}!</h2>
            <p>
              Join <b>{info.businessName}</b> to record your weekly payments. You only do this once on this phone.
            </p>
            {error && <p className="form-error">{error}</p>}
            <button
              className="btn btn-primary btn-xl btn-block"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await cloud!.acceptInvite(code);
                  onDone();
                  await reload();
                } catch (e) {
                  setError(friendlyError(e));
                  setBusy(false);
                }
              }}
            >
              {busy ? 'Joining…' : 'Join'}
            </button>
          </div>
        ) : (
          <div className="card">
            <h2>This link doesn’t work any more</h2>
            <p>{error || 'It may have expired or been used already. Ask your boss to send a new one.'}</p>
            <button className="btn btn-soft" onClick={onDone}>
              Continue
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Opened from the "reset your password" email. */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const { cloud, reload } = useApp();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-title">
          <div className="eyebrow">{APP_NAME}</div>
          <h1>Set a new password</h1>
        </div>
      </header>
      <form
        className="screen"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await cloud!.setNewPassword(password);
            onDone();
            await reload();
          } catch (err) {
            setError(friendlyError(err));
            setBusy(false);
          }
        }}
      >
        <div className="card">
          <div className="field">
            <label htmlFor="new-password">New password</label>
            <input id="new-password" className="input" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
            <span className="hint">At least 8 characters.</span>
          </div>
        </div>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-primary btn-block" style={{ minHeight: 56 }} disabled={busy}>
          {busy ? 'Saving…' : 'Save and continue'}
        </button>
      </form>
    </div>
  );
}
