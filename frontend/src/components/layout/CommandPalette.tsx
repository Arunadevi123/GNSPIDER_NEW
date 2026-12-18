import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Box, Dialog, InputBase, Typography } from '@mui/material';
import { CornerDownLeft, Download, LogOut, Maximize2, Moon, PanelLeft, Printer, Search, Sun, Zap } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { flattenNavigation } from '../../config/navigation';
import { iconRegistry } from '../../config/icons';
import { useNavItems } from '../../contexts/nav-context';
import { exportFirstTableCsv, useUi } from '../../contexts/ui-context';
import { useThemeMode } from '../../contexts/useThemeMode';
import { useAuth } from '../../contexts/useAuth';

interface Entry { key: string; label: string; hint?: string; icon: ReactNode; kind: 'Pages' | 'Actions'; run: () => void }

/** Ctrl/⌘ + K — jump to any page or run an action. */
export default function CommandPalette() {
  const ui = useUi();
  const navigate = useNavigate();
  const items = useNavItems();
  const { resolvedMode, toggle } = useThemeMode();
  const { logout } = useAuth();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const close = () => { ui.setPaletteOpen(false); window.setTimeout(() => { setQuery(''); setIndex(0); }, 200); };

  const entries = useMemo<Entry[]>(() => {
    const pages: Entry[] = flattenNavigation(items).map((item) => {
      const Icon = iconRegistry[item.icon] ?? iconRegistry.dashboard;
      return { key: `p-${item.path}-${item.label}`, label: item.label, hint: item.group, icon: <Icon size={17} />, kind: 'Pages', run: () => navigate(item.path) };
    });
    const actions: Entry[] = [
      { key: 'a-theme', label: resolvedMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', hint: 'Appearance', icon: resolvedMode === 'dark' ? <Sun size={17} /> : <Moon size={17} />, kind: 'Actions', run: toggle },
      { key: 'a-export', label: 'Export table on this page', hint: 'CSV / Excel', icon: <Download size={17} />, kind: 'Actions', run: () => { exportFirstTableCsv(document.querySelector('.gn-page'), 'gnspider-export'); } },
      { key: 'a-print', label: 'Print this page', icon: <Printer size={17} />, kind: 'Actions', run: () => window.setTimeout(() => window.print(), 250) },
      { key: 'a-focus', label: ui.focusMode ? 'Exit focus mode' : 'Enter focus mode', hint: 'Hide navigation', icon: <Maximize2 size={17} />, kind: 'Actions', run: ui.toggleFocus },
      { key: 'a-menu', label: ui.panelCollapsed ? 'Show menu panel' : 'Hide menu panel', icon: <PanelLeft size={17} />, kind: 'Actions', run: ui.togglePanel },
      { key: 'a-logout', label: 'Log out', icon: <LogOut size={17} />, kind: 'Actions', run: async () => { await logout(); navigate('/login', { replace: true }); } },
    ];
    return [...actions, ...pages];
  }, [items, navigate, resolvedMode, toggle, ui, logout]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...entries.filter((e) => e.kind === 'Pages'), ...entries.filter((e) => e.kind === 'Actions')];
    return entries
      .map((entry) => {
        const label = entry.label.toLowerCase();
        const score = label.startsWith(q) ? 3 : label.includes(q) ? 2 : (entry.hint ?? '').toLowerCase().includes(q) ? 1 : 0;
        return { entry, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.entry);
  }, [entries, query]);

  const choose = (entry: Entry) => { close(); entry.run(); };
  const move = (next: number) => {
    setIndex(next);
    window.requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-index="${next}"]`)?.scrollIntoView({ block: 'nearest' }));
  };

  return (
    <Dialog open={ui.paletteOpen} onClose={close} fullWidth maxWidth="sm" slotProps={{ paper: { className: 'gn-glow-border', sx: { alignSelf: 'flex-start', mt: { xs: 6, sm: 12 }, overflow: 'visible', bgcolor: 'var(--gn-surface)', borderRadius: '22px' } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 2.5, height: 64, borderBottom: '1px solid var(--gn-border)' }}>
        <Search size={20} color="var(--gn-primary)" />
        <InputBase autoFocus fullWidth value={query} onChange={(event) => { setQuery(event.target.value); setIndex(0); }} placeholder="Search pages or type a command…"
          inputProps={{ 'aria-label': 'Search pages and commands' }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); move(Math.min(index + 1, results.length - 1)); }
            if (event.key === 'ArrowUp') { event.preventDefault(); move(Math.max(index - 1, 0)); }
            if (event.key === 'Enter' && results[index]) { event.preventDefault(); choose(results[index]); }
          }}
          sx={{ fontSize: 16.5, fontWeight: 500, color: 'var(--gn-text)' }} />
        <Box component="kbd" sx={{ px: 0.8, py: 0.2, fontSize: 11, fontWeight: 700, fontFamily: 'inherit', color: 'var(--gn-text-3)', border: '1px solid var(--gn-border)', borderRadius: '6px', bgcolor: 'var(--gn-surface-2)' }}>ESC</Box>
      </Box>
      <Box ref={listRef} sx={{ maxHeight: 400, overflowY: 'auto', p: 1 }}>
        {results.length === 0 && (
          <Box sx={{ py: 5, textAlign: 'center' }}>
            <Typography sx={{ color: 'var(--gn-text-3)', fontSize: 14 }}>Nothing found for “{query}”.</Typography>
          </Box>
        )}
        {results.map((entry, i) => {
          const active = i === index;
          const header = i === 0 || results[i - 1].kind !== entry.kind ? entry.kind : null;
          return (
            <Box key={entry.key}>
              {header && <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.6, px: 1.5, pt: i ? 1.5 : 0.5, pb: 0.6, fontSize: 11, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gn-text-muted)' }}>{header === 'Actions' && <Zap size={11} />}{header}</Typography>}
              <Box data-index={i} onMouseEnter={() => setIndex(i)} onClick={() => choose(entry)}
                sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 1, borderRadius: '12px', cursor: 'pointer', bgcolor: active ? 'var(--gn-primary-soft)' : 'transparent', transition: 'background-color .12s' }}>
                <Box sx={{ width: 34, height: 34, borderRadius: '10px', display: 'grid', placeItems: 'center', flexShrink: 0, color: active ? '#fff' : 'var(--gn-text-2)', background: active ? 'var(--gn-gradient)' : 'var(--gn-surface-3)', transition: 'all .15s' }}>{entry.icon}</Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: 14.5, fontWeight: 650, color: active ? 'var(--gn-side-active-text)' : 'var(--gn-text)' }}>{entry.label}</Typography>
                  {entry.hint && <Typography noWrap sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{entry.hint}</Typography>}
                </Box>
                {active && <CornerDownLeft size={15} color="var(--gn-primary)" />}
              </Box>
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', gap: 2, px: 2.5, py: 1.2, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)', color: 'var(--gn-text-3)', fontSize: 12, fontWeight: 600, borderRadius: '0 0 22px 22px' }}>
        <span>↑↓ navigate</span><span>↵ open</span><span style={{ marginLeft: 'auto' }}>{results.length} results</span>
      </Box>
    </Dialog>
  );
}
