import { createContext, useContext, useSyncExternalStore, type MouseEvent as ReactMouseEvent } from 'react';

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
  const rows = Array.from(table.querySelectorAll('tr')).map((tr) =>
    Array.from(tr.querySelectorAll('th,td')).map((cell) => `"${(cell.textContent ?? '').trim().replaceAll('"', '""')}"`).join(','),
  ).filter((line) => line.replaceAll('"', '').replaceAll(',', '').trim() !== '');
  if (rows.length === 0) return false;
  const url = URL.createObjectURL(new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}.csv`;
  link.click();
  URL.revokeObjectURL(url);
  return true;
}

export function spotlight(event: ReactMouseEvent<HTMLElement>) {
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
  el.style.setProperty('--my', `${event.clientY - rect.top}px`);
}
