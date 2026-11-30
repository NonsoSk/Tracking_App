import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { IS_PREVIEW_BUILD } from '../config';

let openSheets = 0;

/**
 * A panel that slides up from the bottom. Closes with the X, a tap outside,
 * Escape, or the phone's back button.
 */
export function Sheet({
  title,
  sub,
  onClose,
  children,
  actions,
}: {
  title: ReactNode;
  sub?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    openSheets += 1;
    const depth = openSheets;
    let poppedHere = false;
    const useHistory = !IS_PREVIEW_BUILD;
    if (useHistory) {
      try {
        history.pushState({ ...(history.state ?? {}), sheetDepth: depth }, '');
      } catch {
        /* some embedded browsers refuse */
      }
    }
    const onPop = (e: PopStateEvent) => {
      const d = (e.state as { sheetDepth?: number } | null)?.sheetDepth ?? 0;
      if (d < depth) {
        poppedHere = true;
        onCloseRef.current();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openSheets === depth) onCloseRef.current();
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    ref.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      openSheets -= 1;
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      if (openSheets === 0) document.body.style.overflow = prevOverflow;
      if (useHistory && !poppedHere && (history.state as { sheetDepth?: number } | null)?.sheetDepth === depth) {
        history.back();
      }
    };
  }, []);

  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} ref={ref} tabIndex={-1}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{title}</h2>
            {sub && <div className="sub">{sub}</div>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        {children}
        {actions && <div className="sheet-actions">{actions}</div>}
      </div>
    </div>
  );
}
