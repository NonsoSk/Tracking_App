import { CalendarDays, House, Receipt, RotateCcw, Settings, TrendingUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from './data/AppContext';
import { useLedgers } from './data/hooks';
import { TwoStepScreen } from './security/SecuritySettings';
import { ManagerHome } from './screens/manager/ManagerHome';
import { AlertSheet } from './screens/owner/AlertSheet';
import { CatchUp } from './screens/owner/CatchUp';
import { MoneyTab } from './screens/owner/MoneyTab';
import { OwnerHome } from './screens/owner/OwnerHome';
import { ProfitTab } from './screens/owner/ProfitTab';
import { SettingsTab } from './screens/owner/SettingsTab';
import { WeeksTab } from './screens/owner/WeeksTab';
import { SetupWizard } from './screens/start/SetupWizard';
import { Join, NewPassword, Welcome } from './screens/start/Welcome';
import { BrandMark } from './ui/KekeMark';
import { Toasts } from './ui/Toasts';

type Tab = 'home' | 'weeks' | 'money' | 'profit' | 'settings';
const TABS: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'weeks', label: 'Weeks', Icon: CalendarDays },
  { id: 'money', label: 'Spending', Icon: Receipt },
  { id: 'profit', label: 'Profit', Icon: TrendingUp },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

function readParam(name: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

function clearParams(...names: string[]) {
  try {
    const url = new URL(window.location.href);
    names.forEach((n) => url.searchParams.delete(n));
    history.replaceState(history.state, '', url.toString());
  } catch {
    /* fine */
  }
}

/** Text shared into the app from an SMS or notification (Android "Share" menu). */
function readSharedAlert(): string | null {
  const parts = [readParam('shared_title'), readParam('shared_text')].filter(Boolean);
  return parts.length ? parts.join('\n') : null;
}

export type OwnerTarget = Tab | 'catchup' | 'alert';

function OwnerApp() {
  const [tab, setTab] = useState<Tab>('home');
  const { catchUpPrompt, setCatchUpPrompt } = useApp();
  const [catchUp, setCatchUp] = useState<'welcome' | 'open' | null>(catchUpPrompt ? 'welcome' : null);
  const [alertText, setAlertText] = useState<string | null>(() => readSharedAlert());
  useEffect(() => {
    if (catchUpPrompt) setCatchUpPrompt(false);
  }, [catchUpPrompt, setCatchUpPrompt]);
  useEffect(() => {
    if (alertText) clearParams('shared_title', 'shared_text', 'shared_url');
  }, [alertText]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  const ledgers = useLedgers();
  const pending = ledgers.reduce((s, l) => s + l.pendingPayments.length + l.pendingExpenses.length, 0);

  const open = (t: OwnerTarget) => {
    if (t === 'catchup') setCatchUp('open');
    else if (t === 'alert') setAlertText('');
    else setTab(t);
  };

  return (
    <div className="app with-tabs">
      {tab === 'home' && <OwnerHome onOpen={open} />}
      {tab === 'weeks' && <WeeksTab onCatchUp={() => setCatchUp('open')} />}
      {tab === 'money' && <MoneyTab />}
      {tab === 'profit' && <ProfitTab />}
      {tab === 'settings' && <SettingsTab onCatchUp={() => setCatchUp('open')} onCheckAlert={() => setAlertText('')} />}
      {catchUp && <CatchUp welcome={catchUp === 'welcome'} onClose={() => setCatchUp(null)} />}
      {alertText !== null && <AlertSheet initialText={alertText} onClose={() => setAlertText(null)} />}
      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} className="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <Icon />
            {label}
            {id === 'home' && pending > 0 && <span className="dot" aria-label={`${pending} waiting`} />}
          </button>
        ))}
      </nav>
    </div>
  );
}

export function App() {
  const { phase, me, error, reload, cloud } = useApp();
  const [joinCode, setJoinCode] = useState(() => readParam('join'));
  const [recovering, setRecovering] = useState(() => cloud?.recovering ?? false);
  useEffect(() => {
    if (!cloud) return;
    const off = cloud.onRecovery(() => setRecovering(true));
    return () => {
      off();
    };
  }, [cloud]);

  let body;
  if (recovering) {
    body = <NewPassword onDone={() => setRecovering(false)} />;
  } else if (joinCode && phase !== 'loading' && !(phase === 'ready' && me?.role === 'owner')) {
    body = (
      <Join
        code={joinCode}
        onDone={() => {
          setJoinCode(null);
          clearParams('join');
        }}
      />
    );
  } else if (phase === 'loading') {
    body = (
      <div className="welcome" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <BrandMark size={56} tone="yellow" />
      </div>
    );
  } else if (phase === 'error') {
    body = (
      <div className="app">
        <div className="screen" style={{ paddingTop: 48 }}>
          <div className="card">
            <h2>We couldn’t load your records</h2>
            <p className="muted">{error}</p>
            <button className="btn btn-dark" onClick={() => void reload()}>
              <RotateCcw /> Try again
            </button>
          </div>
        </div>
      </div>
    );
  } else if (phase === 'signed-out') {
    body = <Welcome />;
  } else if (phase === 'needs-mfa') {
    body = <TwoStepScreen />;
  } else if (phase === 'no-business') {
    body = <SetupWizard />;
  } else if (me?.role === 'owner') {
    body = <OwnerApp />;
  } else {
    body = (
      <div className="app">
        <ManagerHome />
      </div>
    );
  }

  return (
    <>
      {body}
      <Toasts />
    </>
  );
}
