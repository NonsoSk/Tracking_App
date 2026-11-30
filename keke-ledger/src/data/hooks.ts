import { useMemo } from 'react';
import { buildLedgers, type VehicleLedger } from '../domain/ledger';
import { useReady } from './AppContext';

/** Ledgers for every active keke, or only the ones this manager looks after. */
export function useLedgers(): VehicleLedger[] {
  const { snapshot, today, me } = useReady();
  return useMemo(() => {
    const all = buildLedgers(snapshot, today);
    return me.role === 'owner' ? all : all.filter((l) => l.vehicle.managerId === me.id);
  }, [snapshot, today, me]);
}

export function useMemberName() {
  const { snapshot } = useReady();
  return (id: string | null | undefined) => snapshot.members.find((m) => m.id === id)?.name ?? 'Someone';
}
