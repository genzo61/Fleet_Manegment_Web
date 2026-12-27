import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { StateRobot } from "@/api/live";
import { useLive } from "@/app/live";
import { grantState, grantStore, needsRestart } from "@/app/safety";

/** Gonderilen hareket izinlerinin durumu; izni artik beklemeyen robotun kaydi silinir. */
export function useGrants() {
  const { state, now } = useLive();
  useSyncExternalStore(grantStore.subscribe, grantStore.snapshot);
  useEffect(() => {
    for (const r of state?.robots || []) if (!needsRestart(r)) grantStore.clear(r.name);
  }, [state]);
  const of = useCallback((r: StateRobot) => grantState(r, now), [now]);
  const mark = useCallback((names: string[]) => grantStore.mark(names, now), [now]);
  return { of, mark };
}
