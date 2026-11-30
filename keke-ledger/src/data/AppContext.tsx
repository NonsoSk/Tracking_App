import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { CLOUD, SUPABASE_KEY, SUPABASE_URL } from '../config';
import { todayISO } from '../domain/dates';
import type { ISODate, Member, Snapshot } from '../domain/types';
import { type Backend, DUPLICATE_RECEIPT, OfflineError } from './backend';
import type { CloudBackend } from './cloudBackend';
import { DemoBackend } from './demoBackend';

export type Phase = 'loading' | 'signed-out' | 'no-business' | 'needs-mfa' | 'ready' | 'error';

export interface Toast {
  id: number;
  message: string;
  tone: 'good' | 'bad' | 'info';
  action?: { label: string; run: () => void };
}

interface AppValue {
  backend: Backend;
  demo: DemoBackend | null;
  cloud: CloudBackend | null;
  phase: Phase;
  error: string | null;
  snapshot: Snapshot | null;
  me: Member | null;
  today: ISODate;
  isSample: boolean;
  reload(): Promise<void>;
  /**
   * Runs a change, refreshes the data and reports the outcome.
   * Returns true when it was saved (online, or queued while offline).
   */
  run(fn: (b: Backend) => Promise<unknown>, success?: string, undo?: () => Promise<unknown>): Promise<boolean>;
  toast(message: string, tone?: Toast['tone'], action?: Toast['action']): void;
  toasts: Toast[];
  dismissToast(id: number): void;
  /** Set by first-time setup when the keke was already running, to open "past weeks" next. */
  catchUpPrompt: boolean;
  setCatchUpPrompt(v: boolean): void;
}

const Ctx = createContext<AppValue | null>(null);

async function createBackend(): Promise<Backend> {
  if (CLOUD) {
    const { CloudBackend } = await import('./cloudBackend');
    return new CloudBackend(SUPABASE_URL, SUPABASE_KEY);
  }
  return new DemoBackend();
}

export function friendlyError(e: unknown): string {
  if (e instanceof OfflineError) return e.message;
  const msg = (e as { message?: string })?.message ?? String(e);
  if (/invalid login credentials/i.test(msg)) return 'That email and password don’t match. Check them and try again.';
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'No internet connection. Check your data or Wi-Fi and try again.';
  if (/row-level security|permission denied/i.test(msg)) return 'You don’t have permission to do that. Ask the owner.';
  if (/receipt_hash/i.test(msg)) return DUPLICATE_RECEIPT;
  if (/payments_business_id_reference_key|duplicate key.*reference/i.test(msg)) return 'That bank alert was already used for another payment.';
  if (/invalid totp code|invalid mfa|code.*(invalid|expired)/i.test(msg)) return 'That code didn’t work. Use the newest 6-digit code from your authenticator app.';
  return msg;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [backend, setBackend] = useState<Backend | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [me, setMe] = useState<Member | null>(null);
  const [today, setToday] = useState(todayISO());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [catchUpPrompt, setCatchUpPrompt] = useState(false);
  const toastId = useRef(0);

  const dismissToast = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (message: string, tone: Toast['tone'] = 'good', action?: Toast['action']) => {
      const id = ++toastId.current;
      setToasts((t) => [...t.slice(-2), { id, message, tone, action }]);
      setTimeout(() => dismissToast(id), action ? 7000 : 4000);
    },
    [dismissToast],
  );

  const reload = useCallback(async () => {
    if (!backend) return;
    try {
      const r = await backend.load();
      if (r.status === 'ready') {
        setSnapshot(r.snapshot);
        setMe(r.me);
      } else {
        setSnapshot(null);
        setMe(null);
      }
      setPhase(r.status);
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
      setPhase((p) => (p === 'ready' ? p : 'error'));
    }
  }, [backend]);

  useEffect(() => {
    void createBackend().then(setBackend);
  }, []);

  useEffect(() => {
    if (!backend) return;
    void reload();
    const off = backend.onRemoteChange(() => void reload());
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        setToday(todayISO());
        void reload();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [backend, reload]);

  const run = useCallback<AppValue['run']>(
    async (fn, success, undo) => {
      if (!backend) return false;
      try {
        await fn(backend);
        await reload();
        if (success) {
          toast(
            success,
            'good',
            undo
              ? {
                  label: 'Undo',
                  run: () => void undo().then(reload),
                }
              : undefined,
          );
        }
        return true;
      } catch (e) {
        if (e instanceof OfflineError) {
          await reload();
          toast(e.message, 'info');
          return true;
        }
        toast(friendlyError(e), 'bad');
        return false;
      }
    },
    [backend, reload, toast],
  );

  const value = useMemo<AppValue | null>(() => {
    if (!backend) return null;
    const demo = backend instanceof DemoBackend ? backend : null;
    return {
      backend,
      demo,
      cloud: backend.mode === 'cloud' ? (backend as CloudBackend) : null,
      phase,
      error,
      snapshot,
      me,
      today,
      isSample: demo?.isSample ?? false,
      reload,
      run,
      toast,
      toasts,
      dismissToast,
      catchUpPrompt,
      setCatchUpPrompt,
    };
  }, [backend, phase, error, snapshot, me, today, reload, run, toast, toasts, dismissToast, catchUpPrompt]);

  if (!value) return null;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

/** For screens that only render once data is loaded. */
export function useReady() {
  const app = useApp();
  if (!app.snapshot || !app.me) throw new Error('Data not loaded');
  return { ...app, snapshot: app.snapshot, me: app.me };
}
