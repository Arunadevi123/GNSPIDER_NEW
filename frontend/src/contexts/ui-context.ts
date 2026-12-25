import { createContext, useContext, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from 'react';
import { downloadXlsx } from '../utils/xlsx';

export interface UiContextValue {
  paletteOpen: boolean;
  setPaletteOpen: (open: boolean) => void;
  panelCollapsed: boolean;
  togglePanel: () => void;
  focusMode: boolean;
  toggleFocus: () => void;
  refreshPage: () => void;
  openMobileNav: () => void;
}

export const UiContext = createContext<UiContextValue | null>(null);

export function useUi() {
  const value = useContext(UiContext);
  if (!value) throw new Error('useUi must be used inside AppShell');
  return value;
}

/* ---------- Pinned pages (localStorage-backed, reactive) ---------- */
const PIN_KEY = 'gnspider-pinned-pages';
const listeners = new Set<() => void>();
let pinCache: string[] | null = null;

function loadPins(): string[] {
  if (pinCache) return pinCache;
  try {
    const parsed = JSON.parse(localStorage.getItem(PIN_KEY) ?? '[]');
    pinCache = Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    pinCache = [];
  }
  return pinCache;
}

export function togglePin(path: string) {
  const current = loadPins();
  pinCache = current.includes(path) ? current.filter((p) => p !== path) : [...current, path].slice(-8);
  try { localStorage.setItem(PIN_KEY, JSON.stringify(pinCache)); } catch { /* ignore */ }
  listeners.forEach((listener) => listener());
}

export function usePins() {
  return useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    loadPins,
    loadPins,
  );
}

/* ---------- Helpers shared by toolbar & palette ---------- */
export function exportFirstTableCsv(root: HTMLElement | null, fileName: string): boolean {
  const table = root?.querySelector('table');
  if (!table) return false;
  // Downloads the table on screen as an Excel file (.xlsx).
  const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
    Array.from(tr.querySelectorAll('th,td')).map((cell) => (cell.textContent ?? '').trim()),
  ).filter((cells) => cells.some(Boolean));
  if (rows.length === 0) return false;
  downloadXlsx(fileName, rows[0], rows.slice(1));
  return true;
}

export function spotlight(event: ReactMouseEvent<HTMLElement>) {
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  el.style.setProperty('--my', `${event.clientY - rect.top}px`);
}
