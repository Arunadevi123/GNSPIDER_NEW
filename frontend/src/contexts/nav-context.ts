import { createContext, useContext } from 'react';
import type { NavigationItem } from '../config/navigation';

export const NavItemsContext = createContext<NavigationItem[]>([]);

export function useNavItems() {
  return useContext(NavItemsContext);
}

const RECENT_KEY = 'gnspider-recent-pages';

export function readRecentPaths(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

export function pushRecentPath(path: string) {
  if (!path || path === '/dashboard' || path === '/login') return;
  try {
    const next = [path, ...readRecentPaths().filter((value) => value !== path)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch { /* storage unavailable */ }
}
