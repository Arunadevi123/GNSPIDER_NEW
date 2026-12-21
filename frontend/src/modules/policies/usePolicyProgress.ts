import { useCallback, useEffect, useMemo, useState } from 'react';

export const FONT_SIZES = [12.5, 13.5, 14.5, 15.5, 16.5];
const DEFAULT_FONT_STEP = 1;

interface ProgressState {
  read: string[];
  fontStep: number;
  /** When this user clicked "I acknowledge" (ISO time), or null if not yet. */
  acknowledgedAt: string | null;
}

const EMPTY: ProgressState = {
  read: [],
  fontStep: DEFAULT_FONT_STEP,
  acknowledgedAt: null,
};

function load(key: string): ProgressState {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<ProgressState>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

/**
 * Per-user reading progress, text size and acknowledgement, kept in this browser (localStorage) by
 * user id. Once acknowledged, the sign box keeps showing the stamp instead of the form.
 */
export function usePolicyProgress(userId: string | undefined) {
  const storageKey = `gn-policies:${userId ?? 'guest'}`;
  const [loadedFor, setLoadedFor] = useState(storageKey);
  const [state, setState] = useState<ProgressState>(() => load(storageKey));
  if (loadedFor !== storageKey) {
    setLoadedFor(storageKey);
    setState(load(storageKey));
  }

  useEffect(() => {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      /* storage unavailable: progress simply isn't remembered */
    }
  }, [storageKey, state]);

  const markRead = useCallback(
    (id: string) => setState((s) => (s.read.includes(id) ? s : { ...s, read: [...s.read, id] })),
    [],
  );
  const changeFont = useCallback(
    (delta: number) =>
      setState((s) => ({
        ...s,
        fontStep: Math.max(0, Math.min(FONT_SIZES.length - 1, s.fontStep + delta)),
      })),
    [],
  );
  const acknowledge = useCallback(
    () =>
      setState((s) => (s.acknowledgedAt ? s : { ...s, acknowledgedAt: new Date().toISOString() })),
    [],
  );

  const readIds = useMemo(() => new Set(state.read), [state.read]);

  return {
    readIds,
    markRead,
    fontStep: state.fontStep,
    fontSize: FONT_SIZES[state.fontStep] ?? FONT_SIZES[DEFAULT_FONT_STEP],
    changeFont,
    acknowledgedAt: state.acknowledgedAt,
    acknowledge,
  };
}
