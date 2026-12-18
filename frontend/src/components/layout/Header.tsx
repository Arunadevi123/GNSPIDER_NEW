import { useMemo, useState, type ReactNode } from 'react';
import { Badge, Box, IconButton, Popover, Snackbar, Tooltip, Typography } from '@mui/material';
import { Bell, CheckCheck, ChevronRight, Download, Maximize2, Menu as MenuIcon, Minimize2, Pin, PinOff, Printer, RotateCw, Search } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useNavItems } from '../../contexts/nav-context';
import { exportFirstTableCsv, togglePin, usePins, useUi } from '../../contexts/ui-context';
import { flattenNavigation } from '../../config/navigation';
import ThemeToggle from '../common/ThemeToggle';

function ToolButton({ label, onClick, children, active }: { label: string; onClick: () => void; children: ReactNode; active?: boolean }) {
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} onClick={onClick} size="small"
        sx={{ width: 34, height: 34, borderRadius: '10px', color: active ? 'var(--gn-primary)' : 'var(--gn-text-2)', bgcolor: active ? 'var(--gn-primary-soft)' : 'transparent', '&:hover': { color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' } }}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

export default function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const items = useNavItems();
  const ui = useUi();
  const pins = usePins();
  const [bellAnchor, setBellAnchor] = useState<HTMLElement | null>(null);
  const [toast, setToast] = useState('');
  const [spinKey, setSpinKey] = useState(0);

  const crumb = useMemo(() => {
    const flat = flattenNavigation(items);
    const path = location.pathname;
    const aliases: Record<string, string> = { '/dsr': '/reports' };
    const match = flat.find((item) => item.path === (aliases[path] ?? path)) ?? (path.startsWith('/employee-profile/') ? { label: 'Employee Profile', group: 'Employees' } : undefined);
    return match ?? { label: path.replace(/^\//, '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Dashboard', group: undefined };
  }, [items, location.pathname]);

  const path = location.pathname;
  const isDashboard = path === '/dashboard';
  const pinned = pins.includes(path);
  const isMac = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);

  return (
    <Box component="header" className="gn-shell-header"
      sx={{
        position: 'sticky', top: 0, zIndex: 10, height: 68, flexShrink: 0, display: 'flex', alignItems: 'center', gap: { xs: 1, sm: 1.5 },
        px: { xs: 1.5, md: 3 }, bgcolor: 'var(--gn-surface-glass)', backdropFilter: 'saturate(180%) blur(16px)', borderBottom: '1px solid var(--gn-border)',
      }}>
      <IconButton aria-label="Open navigation" onClick={ui.openMobileNav} sx={{ display: { xs: 'inline-flex', md: 'none' }, color: 'var(--gn-text-2)', border: '1px solid var(--gn-border)', borderRadius: '12px' }}>
        <MenuIcon size={19} />
      </IconButton>

      <Box sx={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box sx={{ display: { xs: 'none', sm: 'flex' }, alignItems: 'center', gap: 0.5, color: 'var(--gn-text-3)', fontSize: 12, fontWeight: 600 }}>
          <Box component="span" onClick={() => navigate('/dashboard')} sx={{ cursor: 'pointer', '&:hover': { color: 'var(--gn-primary)' } }}>Home</Box>
          {crumb.group && <><ChevronRight size={12} /><span>{crumb.group}</span></>}
        </Box>
        <Typography noWrap sx={{ fontSize: { xs: 16, sm: 18 }, fontWeight: 800, letterSpacing: '-0.025em', color: 'var(--gn-text)' }}>{crumb.label}</Typography>
      </Box>

      <Box sx={{ flex: 1 }} />

      {/* One-click page tools */}
      {!isDashboard && (
        <Box className="gn-page-toolbar" sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', gap: 0.3, p: 0.4, borderRadius: '13px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
          <ToolButton label="Refresh page" onClick={() => { ui.refreshPage(); setSpinKey((k) => k + 1); }}>
            <Box key={spinKey} sx={{ display: 'grid', animation: spinKey ? 'gn-spin-once .6s ease' : 'none', '@keyframes gn-spin-once': { to: { transform: 'rotate(360deg)' } } }}><RotateCw size={16} /></Box>
          </ToolButton>
          <ToolButton label="Export table to Excel (CSV)" onClick={() => {
            const ok = exportFirstTableCsv(document.querySelector('.gn-page'), crumb.label.toLowerCase().replace(/\s+/g, '-'));
            setToast(ok ? `Exported “${crumb.label}” to CSV` : 'There is no table on this page to export');
          }}><Download size={16} /></ToolButton>
          <ToolButton label="Print page" onClick={() => window.print()}><Printer size={16} /></ToolButton>
          <ToolButton label={pinned ? 'Unpin from quick bar' : 'Pin to quick bar'} active={pinned} onClick={() => { togglePin(path); setToast(pinned ? 'Removed from pinned pages' : 'Pinned — find it in the sidebar & dashboard'); }}>
            {pinned ? <PinOff size={16} /> : <Pin size={16} />}
          </ToolButton>
          <ToolButton label={ui.focusMode ? 'Exit focus mode' : 'Focus mode'} active={ui.focusMode} onClick={ui.toggleFocus}>
            {ui.focusMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </ToolButton>
        </Box>
      )}

      <Box component="button" type="button" onClick={() => ui.setPaletteOpen(true)}
        sx={{
          display: { xs: 'none', lg: 'flex' }, alignItems: 'center', gap: 1, width: 230, height: 42, px: 1.5,
          color: 'var(--gn-text-3)', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', borderRadius: '13px', cursor: 'pointer',
          fontSize: 13.5, textAlign: 'left', transition: 'all .18s', '&:hover': { borderColor: 'var(--gn-primary)', boxShadow: '0 0 0 4px var(--gn-ring)' },
        }}>
        <Search size={16} />
        <Box component="span" sx={{ flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Search or command…</Box>
        <Box component="kbd" sx={{ px: 0.7, py: 0.1, fontSize: 11, fontWeight: 700, fontFamily: 'inherit', border: '1px solid var(--gn-border)', borderRadius: '6px', bgcolor: 'var(--gn-surface-2)' }}>{isMac ? '⌘' : 'Ctrl'} K</Box>
      </Box>
      <Tooltip title="Search">
        <IconButton onClick={() => ui.setPaletteOpen(true)} aria-label="Search" sx={{ display: { xs: 'inline-flex', lg: 'none' }, color: 'var(--gn-text-2)' }}><Search size={19} /></IconButton>
      </Tooltip>

      <Box sx={{ display: { xs: 'block', md: 'none' } }}><ThemeToggle size="sm" /></Box>

      <Tooltip title="Notifications">
        <IconButton aria-label="Notifications" onClick={(event) => setBellAnchor(event.currentTarget)} sx={{ color: 'var(--gn-text-2)', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', width: 42, height: 42, borderRadius: '13px', '&:hover': { color: 'var(--gn-primary)', borderColor: 'var(--gn-primary)' } }}>
          <Badge variant="dot" color="error" overlap="circular"><Bell size={18} /></Badge>
        </IconButton>
      </Tooltip>


      <Popover open={Boolean(bellAnchor)} anchorEl={bellAnchor} onClose={() => setBellAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, width: 320, borderRadius: '18px', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow-lg)' } } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 2, py: 1.5, borderBottom: '1px solid var(--gn-border)' }}>
          <Typography sx={{ fontWeight: 800 }}>Notifications</Typography>
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-primary)', display: 'flex', alignItems: 'center', gap: 0.5 }}><CheckCheck size={14} /> Up to date</Typography>
        </Box>
        <Box sx={{ p: 3, textAlign: 'center' }}>
          <Box sx={{ width: 56, height: 56, mx: 'auto', mb: 1.5, borderRadius: '50%', display: 'grid', placeItems: 'center', color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' }}><Bell size={24} /></Box>
          <Typography sx={{ fontWeight: 700 }}>You’re all caught up</Typography>
          <Typography sx={{ mt: 0.5, fontSize: 13, color: 'text.secondary' }}>Approvals and reminders will show up here.</Typography>
        </Box>
      </Popover>

      <Snackbar open={Boolean(toast)} autoHideDuration={2600} onClose={() => setToast('')} message={toast} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{ content: { sx: { borderRadius: '14px', fontWeight: 650, bgcolor: 'var(--gn-text)', color: 'var(--gn-surface)' } } }} />
    </Box>
  );
}
