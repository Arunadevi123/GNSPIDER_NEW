import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { clearReadCache } from '../api/readCache';
import { prefetchAllRoutes } from './routePrefetch';
import { Box, Drawer, useMediaQuery } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { useLocation } from 'react-router-dom';
import Sidebar from '../components/layout/Sidebar';
import Header from '../components/layout/Header';
import CommandPalette from '../components/layout/CommandPalette';
import FormMemory from '../components/FormMemory';
import LoginPopup from '../components/LoginPopup';
import { useAuth } from '../contexts/useAuth';
import { getNavigationForRole, type NavigationItem } from '../config/navigation';
import { NavItemsContext, pushRecentPath } from '../contexts/nav-context';
import { UiContext, type UiContextValue } from '../contexts/ui-context';
import { useStatusPills } from './useStatusPills';

const PANEL_KEY = 'gnspider-panel-collapsed';

export default function AppShell({ children, navItems }: { children: ReactNode; navItems?: NavigationItem[] }) {
  const { user } = useAuth();
  const theme = useTheme();
  const location = useLocation();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [panelCollapsed, setPanelCollapsed] = useState<boolean>(() => {
    try { return localStorage.getItem(PANEL_KEY) === '1'; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const items = useMemo(() => navItems ?? getNavigationForRole(user?.role ?? 'EMPLOYEE'), [navItems, user?.role]);

  useEffect(() => { pushRecentPath(location.pathname); }, [location.pathname]);
  useEffect(() => { document.body.classList.toggle('gn-focus', focusMode); }, [focusMode]);
  useStatusPills();
  useEffect(() => { prefetchAllRoutes(); }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'k') { event.preventDefault(); setPaletteOpen((open) => !open); }
      if (key === 'escape') setFocusMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const togglePanel = useCallback(() => setPanelCollapsed((value) => {
    const next = !value;
    try { localStorage.setItem(PANEL_KEY, next ? '1' : '0'); } catch { /* ignore */ }
    return next;
  }), []);

  const ui = useMemo<UiContextValue>(() => ({
    paletteOpen, setPaletteOpen, panelCollapsed, togglePanel,
    focusMode, toggleFocus: () => setFocusMode((v) => !v), refreshPage: () => { clearReadCache(); setRefreshKey((k) => k + 1); }, openMobileNav: () => setMobileOpen(true),
  }), [paletteOpen, panelCollapsed, togglePanel, focusMode]);

  return (
    <UiContext.Provider value={ui}>
      <NavItemsContext.Provider value={items}>
        <Box sx={{ position: 'relative', display: 'flex', width: '100%', height: '100dvh', minHeight: '100vh', overflow: 'hidden', bgcolor: 'var(--gn-bg)' }}>
          <div className="gn-aurora" aria-hidden="true"><span /><span /><span /></div>
          <div className="gn-grid-bg" aria-hidden="true" />

          {!isMobile && <Box className="gn-shell-side" sx={{ position: 'relative', zIndex: 5, height: '100%', flexShrink: 0 }}><Sidebar items={items} /></Box>}
          <Drawer open={mobileOpen} onClose={() => setMobileOpen(false)}
            sx={{ display: { xs: 'block', md: 'none' }, '& .MuiDrawer-paper': { width: 300, maxWidth: '88vw', height: '100dvh', border: 0, overflow: 'hidden', bgcolor: 'var(--gn-surface)' } }}>
            <Sidebar items={items} mobile onNavigate={() => setMobileOpen(false)} />
          </Drawer>

          <Box sx={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, height: '100%', minHeight: 0, overflow: 'hidden' }}>
            <Header />
            <Box component="main" className="gn-shell-main" sx={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', p: { xs: 1.5, sm: 2, md: 3 } }}>
              <Box key={`${location.pathname}-${refreshKey}`} className="gn-page-enter gn-page" sx={{ maxWidth: 1600, mx: 'auto' }}>{children}</Box>
            </Box>
          </Box>

          <CommandPalette />
          {/* Remembers what is typed in any form until it is saved, per user, in this browser. */}
          {user?.id && <FormMemory userId={user.id} />}
          {/* New projects and tasks given to this person since they last looked. */}
          {user?.id && <LoginPopup key={user.id} />}
        </Box>
      </NavItemsContext.Provider>
    </UiContext.Provider>
  );
}
