import { ArrowLeftRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../data/AppContext';

/** Page header. On the on-device version it also lets one phone switch between owner and manager. */
export function TopBar({ eyebrow, title, right }: { eyebrow?: ReactNode; title: ReactNode; right?: ReactNode }) {
  const { demo, snapshot, me, reload, isSample, toast } = useApp();
  const other = snapshot?.members.find((m) => m.id !== me?.id && (me?.role === 'owner' ? m.role === 'manager' : m.role === 'owner'));
  return (
    <>
      <header className="topbar">
        <div className="topbar-title">
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
        </div>
        {demo && other && (
          <button
            className="role-switch"
            onClick={async () => {
              demo.switchTo(other.id);
              await reload();
              window.scrollTo(0, 0);
              toast(other.role === 'owner' ? 'Now showing the owner’s view' : `Now showing what ${other.name} sees`, 'info');
            }}
          >
            <ArrowLeftRight /> {other.role === 'owner' ? 'Owner view' : `${other.name}’s view`}
          </button>
        )}
        {right}
      </header>
      {isSample && <SampleBand />}
    </>
  );
}

function SampleBand() {
  const { demo, reload } = useApp();
  return (
    <div className="sample-band">
      <span>
        <b>Sample data.</b> Try both views, then start your own.
      </span>
      <button
        className="btn btn-sm btn-dark"
        onClick={async () => {
          demo?.reset();
          await reload();
        }}
      >
        Start mine
      </button>
    </div>
  );
}
