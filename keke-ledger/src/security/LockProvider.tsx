import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useApp } from '../data/AppContext';
import {
  biometricEnabled,
  clearLock,
  hasPin as storedHasPin,
  lockSettings,
  type PinCheck,
  unlockWithBiometric,
  verifyPin,
} from './lock';
import { PinPad } from './PinPad';

interface LockValue {
  hasPin: boolean;
  /** Re-reads the lock settings after they change in Settings. */
  refresh(): void;
  /**
   * Asks for the PIN before a sensitive action (deleting records, changing
   * amounts, signing out a phone). Resolves true straight away when no PIN is set.
   */
  requirePin(reason: string): Promise<boolean>;
}

const Ctx = createContext<LockValue | null>(null);

function messageFor(r: PinCheck): string | null {
  if (r.result === 'ok') return null;
  if (r.result === 'blocked') return `Too many wrong tries. Wait ${r.waitSec} seconds.`;
  if (r.result === 'wrong') return r.attemptsLeft <= 5 ? `Wrong PIN. ${r.attemptsLeft} tries left.` : 'Wrong PIN. Try again.';
  return 'Too many wrong tries.';
}

/** Locks the app when it opens and after it has been in the background for a while. */
export function LockProvider({ children }: { children: ReactNode }) {
  const { phase, backend, demo, reload, toast } = useApp();
  const [hasPin, setHasPin] = useState(storedHasPin);
  const [locked, setLocked] = useState(storedHasPin);
  const [gate, setGate] = useState<{ reason: string; resolve: (ok: boolean) => void } | null>(null);
  const hiddenAt = useRef<number | null>(null);

  const refresh = useCallback(() => setHasPin(storedHasPin()), []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now();
      } else if (hiddenAt.current && storedHasPin()) {
        const timeout = (lockSettings()?.timeoutSec ?? 60) * 1000;
        if (Date.now() - hiddenAt.current > timeout) setLocked(true);
        hiddenAt.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  /** Ten wrong PINs: sign out (online) or erase this phone's records (on-device). */
  const reset = useCallback(async () => {
    clearLock();
    setHasPin(false);
    setLocked(false);
    setGate(null);
    if (demo) demo.reset();
    else await backend.signOut();
    await reload();
    toast(demo ? 'Too many wrong PINs. Records on this phone were erased.' : 'Too many wrong PINs. Sign in again.', 'bad');
  }, [backend, demo, reload, toast]);

  const check = useCallback(
    async (pin: string) => {
      const r = await verifyPin(pin);
      if (r.result === 'reset') {
        await reset();
        return null;
      }
      return messageFor(r);
    },
    [reset],
  );

  const requirePin = useCallback(
    (reason: string) => (storedHasPin() ? new Promise<boolean>((resolve) => setGate({ reason, resolve })) : Promise.resolve(true)),
    [],
  );

  const tryBiometric = useCallback(async (onOk: () => void) => {
    if (await unlockWithBiometric()) onOk();
  }, []);

  // Offer the fingerprint straight away when the lock screen opens.
  useEffect(() => {
    if (locked && phase === 'ready' && biometricEnabled()) void tryBiometric(() => setLocked(false));
  }, [locked, phase, tryBiometric]);

  const showLock = locked && hasPin && phase === 'ready';

  return (
    <Ctx.Provider value={{ hasPin, refresh, requirePin }}>
      {children}
      {showLock && (
        <PinPad
          title="Enter your PIN"
          subtitle="Keke Ledger is locked"
          onSubmit={async (pin) => {
            const err = await check(pin);
            if (!err) setLocked(false);
            return err;
          }}
          onBiometric={biometricEnabled() ? () => void tryBiometric(() => setLocked(false)) : undefined}
          footer={
            <button className="lock-link" onClick={() => void reset()}>
              Forgot PIN? {demo ? 'Erase this phone’s records' : 'Sign out and sign in again'}
            </button>
          }
        />
      )}
      {gate && !showLock && (
        <PinPad
          overlay
          title="Confirm with your PIN"
          subtitle={gate.reason}
          onCancel={() => {
            gate.resolve(false);
            setGate(null);
          }}
          onSubmit={async (pin) => {
            const err = await check(pin);
            if (!err) {
              gate.resolve(true);
              setGate(null);
            }
            return err;
          }}
          onBiometric={
            biometricEnabled()
              ? () =>
                  void tryBiometric(() => {
                    gate.resolve(true);
                    setGate(null);
                  })
              : undefined
          }
        />
      )}
    </Ctx.Provider>
  );
}

export function useLock(): LockValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useLock outside LockProvider');
  return v;
}
