import { ArrowLeftRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../data/AppContext';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '·';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

/** Header for inner pages. */
export function TopBar({ eyebrow, title, right }: { eyebrow?: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <>
      <DemoBar />
      <header className="topbar">
        <div className="topbar-title">
          {eyebrow && <div className="eyebrow">{eyebrow}</div>}
          <h1>{title}</h1>
        </div>
        {right}
      </header>
    </>
  );
}

/** Navy header for the two home screens; the summary panel overlaps its lower edge. */
export function HomeBand({ hello, name, avatar, right }: { hello: string; name: string; avatar: string; right?: ReactNode }) {
  return (
    <>
      <DemoBar />
      <header className="band">
        <div className="band-row">
          <div className="avatar" aria-hidden="true">
            {initials(avatar)}
          </div>
          <div className="who">
            <div className="hello">{hello}</div>
            <div className="name">{name}</div>
          </div>
          {right}
        </div>
      </header>
    </>
  );
}

/** On the on-device version: says so, and lets one phone show both sides. */
function DemoBar() {
  const { demo, snapshot, me, reload, isSample, toast } = useApp();
  if (!demo || !snapshot || !me) return null;
  const other = snapshot.members.find((m) => m.id !== me.id && (me.role === 'owner' ? m.role === 'manager' : m.role === 'owner'));
  return (
    <div className="sample-band">
      <span>{isSample ? 'Sample business' : 'Saved on this phone only'}</span>
      {other && (
        <button
          className="role-switch"
          onClick={async () => {
            demo.switchTo(other.id);
            await reload();
            window.scrollTo(0, 0);
            toast(other.role === 'owner' ? 'Showing the owner’s view' : `Showing ${other.name}’s view`, 'info');
          }}
        >
          <ArrowLeftRight /> {other.role === 'owner' ? 'Owner view' : `${other.name}’s view`}
        </button>
      )}
      {isSample && (
        <button
          className="btn btn-sm btn-dark"
          onClick={async () => {
            demo.reset();
            await reload();
          }}
        >
          Start mine
        </button>
      )}
    </div>
  );
}
