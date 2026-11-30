import { House, CalendarDays, Receipt, Settings, TrendingUp, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useApp } from './data/AppContext';
import { useLedgers } from './data/hooks';
import { ManagerHome } from './screens/manager/ManagerHome';
import { CatchUp } from './screens/owner/CatchUp';
import { MoneyTab } from './screens/owner/MoneyTab';
import { OwnerHome } from './screens/owner/OwnerHome';
import { ProfitTab } from './screens/owner/ProfitTab';
import { SettingsTab } from './screens/owner/SettingsTab';
import { WeeksTab } from './screens/owner/WeeksTab';
import { SetupWizard } from './screens/start/SetupWizard';
import { Join, NewPassword, Welcome } from './screens/start/Welcome';
import { KekeLogo } from './ui/KekeMark';
import { Toasts } from './ui/Toasts';

type Tab = 'home' | 'weeks' | 'money' | 'profit' | 'settings';
const TABS: { id: Tab; label: string; Icon: typeof House }[] = [
  { id: 'home', label: 'Home', Icon: House },
  { id: 'weeks', label: 'Weeks', Icon: CalendarDays },
  { id: 'money', label: 'Spending', Icon: Receipt },
  { id: 'profit', label: 'Profit', Icon: TrendingUp },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

function readJoinCode(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('join');
  } catch {
    return null;
  }
}

function OwnerApp() {
  const [tab, setTab] = useState<Tab>('home');
  const { catchUpPrompt, setCatchUpPrompt } = useApp();
  const [catchUp, setCatchUp] = useState<'welcome' | 'open' | null>(catchUpPrompt ? 'welcome' : null);
  useEffect(() => {
    if (catchUpPrompt) setCatchUpPrompt(false);
  }, [catchUpPrompt, setCatchUpPrompt]);
  const ledgers = useLedgers();
  const pending = ledgers.reduce((s, l) => s + l.pendingPayments.length + l.pendingExpenses.length, 0);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  return (
    <div className="app with-tabs">
      {tab === 'home' && <OwnerHome onOpenTab={setTab} />}
      {tab === 'weeks' && <WeeksTab onCatchUp={() => setCatchUp('open')} />}
      {tab === 'money' && <MoneyTab />}
      {tab === 'profit' && <ProfitTab />}
      {tab === 'settings' && <SettingsTab onCatchUp={() => setCatchUp('open')} />}
      {catchUp && <CatchUp welcome={catchUp === 'welcome'} onClose={() => setCatchUp(null)} />}
      <nav className="tabbar" aria-label="Main">
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} className="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <span className="tab-icon">
              <Icon />
            </span>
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
  const [joinCode, setJoinCode] = useState(readJoinCode);
  const [recovering, setRecovering] = useState(() => cloud?.recovering ?? false);
  useEffect(() => {
    if (!cloud) return;
    const off = cloud.onRecovery(() => setRecovering(true));
    return () => {
      off();
    };
  }, [cloud]);
  const clearJoin = () => {
    setJoinCode(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('join');
      history.replaceState(history.state, '', url.toString());
    } catch {
      /* fine */
    }
  };

  let body;
  if (recovering) {
    body = <NewPassword onDone={() => setRecovering(false)} />;
  } else if (joinCode && phase !== 'loading' && !(phase === 'ready' && me?.role === 'owner')) {
    body = <Join code={joinCode} onDone={clearJoin} />;
  } else if (phase === 'loading') {
    body = (
      <div className="welcome" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <KekeLogo size={64} />
      </div>
    );
  } else if (phase === 'error') {
    body = (
      <div className="app">
        <div className="screen" style={{ paddingTop: 48 }}>
          <div className="card">
            <h2>Can’t load your records</h2>
            <p>{error}</p>
            <button className="btn btn-dark" onClick={() => void reload()}>
              <RotateCcw /> Try again
            </button>
          </div>
        </div>
      </div>
    );
  } else if (phase === 'signed-out') {
    body = <Welcome />;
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
