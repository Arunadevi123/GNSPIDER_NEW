import { useMemo, useState, type ReactNode } from 'react';
import { Avatar, Box, Collapse, Divider, IconButton, InputBase, ListItemIcon, Menu, MenuItem, Tooltip, Typography } from '@mui/material';
import {
  ChevronDown, ChevronsLeft, LayoutDashboard, LogOut, Moon, PanelLeftOpen, Pin, PinOff, Search, Sun, UserRound, X,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { cleanLabel, flattenNavigation, type NavigationItem } from '../../config/navigation';
import { iconRegistry } from '../../config/icons';
import { useAuth } from '../../contexts/useAuth';
import { useThemeMode } from '../../contexts/useThemeMode';
import { togglePin, usePins, useUi } from '../../contexts/ui-context';
import { roleLabel, userInitials } from './userDisplay';
import { prefetchRoute } from '../../app/routePrefetch';
import './Sidebar.css';

interface SidebarProps {
  items: NavigationItem[];
  mobile?: boolean;
  onNavigate?: () => void;
}

function isActivePath(current: string, path?: string) {
  if (!path) return false;
  return current === path || (path === '/profile' && current.startsWith('/employee-profile/'));
}

function RailButton({ label, hint, active, onClick, children, glow }: { label: string; hint?: string; active?: boolean; onClick: () => void; children: ReactNode; glow?: boolean }) {
  return (
    <Tooltip placement="right" title={hint ? <span>{label} <Box component="span" sx={{ opacity: 0.6, ml: 0.5 }}>{hint}</Box></span> : label}>
      <button type="button" aria-label={label} className={`gn-rail-btn${active ? ' is-active' : ''}${glow ? ' is-glow' : ''}`} onClick={onClick}>
        {children}
      </button>
    </Tooltip>
  );
}

export default function Sidebar({ items, mobile = false, onNavigate }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, switchRole } = useAuth();
  const { resolvedMode, toggle } = useThemeMode();
  const ui = useUi();
  const pins = usePins();
  const [filter, setFilter] = useState('');
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [userAnchor, setUserAnchor] = useState<HTMLElement | null>(null);
  const [roleAnchor, setRoleAnchor] = useState<HTMLElement | null>(null);
  const [roleSwitchError, setRoleSwitchError] = useState('');
  const assignedRoles = user?.roles ?? [];

  const flat = useMemo(() => flattenNavigation(items), [items]);
  const pinned = pins.map((path) => flat.find((item) => item.path === path)).filter((item): item is NonNullable<typeof item> => Boolean(item));

  const activeGroup = items.find((item) => item.children?.some((child) => isActivePath(location.pathname, child.path)))?.id;
  const isExpanded = (id: string) => manual[id] ?? id === activeGroup;
  const toggleGroup = (id: string) => setManual((current) => ({ ...current, [id]: !isExpanded(id) }));

  const query = filter.trim().toLowerCase();
  const visibleItems = useMemo(() => {
    if (!query) return items;
    return items.reduce<NavigationItem[]>((result, item) => {
      const selfMatch = cleanLabel(item.label).toLowerCase().includes(query);
      const children = item.children?.filter((child) => cleanLabel(child.label).toLowerCase().includes(query));
      if (selfMatch || (children && children.length)) result.push({ ...item, children: selfMatch ? item.children : children });
      return result;
    }, []);
  }, [items, query]);

  const go = (path?: string) => {
    if (!path) return;
    navigate(path);
    onNavigate?.();
  };

  const showPanel = mobile || !ui.panelCollapsed;

  const PinButton = ({ path }: { path?: string }) => {
    if (!path) return null;
    const isPinned = pins.includes(path);
    return (
      <Tooltip title={isPinned ? 'Unpin' : 'Pin to quick bar'} placement="right">
        <span
          role="button"
          tabIndex={0}
          aria-label={isPinned ? 'Unpin page' : 'Pin page'}
          className={`gn-pin${isPinned ? ' is-pinned' : ''}`}
          onClick={(event) => { event.stopPropagation(); togglePin(path); }}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.stopPropagation(); togglePin(path); } }}
        >
          {isPinned ? <PinOff size={13} /> : <Pin size={13} />}
        </span>
      </Tooltip>
    );
  };

  return (
    <Box component="aside" className={`gn-shell-side${mobile ? ' is-mobile' : ''}`}>
      {/* ================= Rail ================= */}
      {!mobile && (
        <div className="gn-rail">
          <Tooltip title="GNSpider home" placement="right">
            <button type="button" className="gn-rail-logo" onClick={() => go('/dashboard')} aria-label="GNSpider home">
              <img src={`${import.meta.env.BASE_URL}gnspider-mark.svg`} alt="" />
            </button>
          </Tooltip>
          <div className="gn-rail-sep" />
          <RailButton label="Dashboard" active={location.pathname === '/dashboard'} onClick={() => go('/dashboard')}><LayoutDashboard size={19} /></RailButton>
          <RailButton label="Search" hint="Ctrl K" onClick={() => ui.setPaletteOpen(true)}><Search size={19} /></RailButton>
          <RailButton label={ui.panelCollapsed ? 'Show menu' : 'Hide menu'} onClick={ui.togglePanel}><PanelLeftOpen size={19} /></RailButton>

          {pinned.length > 0 && <div className="gn-rail-sep" />}
          <div className="gn-rail-pins">
            {pinned.map((item) => {
              const Icon = iconRegistry[item.icon] ?? iconRegistry.dashboard;
              return <RailButton key={item.path} label={item.label} active={isActivePath(location.pathname, item.path)} onClick={() => go(item.path)}><Icon size={18} /></RailButton>;
            })}
          </div>

          <div style={{ flex: 1 }} />
          <RailButton label={resolvedMode === 'dark' ? 'Light mode' : 'Dark mode'} onClick={toggle}>
            <span className="gn-rail-theme" key={resolvedMode}>{resolvedMode === 'dark' ? <Sun size={19} /> : <Moon size={19} />}</span>
          </RailButton>
          <Tooltip title={user?.name ?? 'Account'} placement="right">
            <button type="button" className="gn-rail-avatar" onClick={(event) => setUserAnchor(event.currentTarget)} aria-label="Account menu">
              <Avatar sx={{ width: 38, height: 38, fontSize: 13, fontWeight: 800, color: '#fff', background: 'var(--gn-gradient)' }}>{userInitials(user?.name)}</Avatar>
              <span className="gn-online" />
            </button>
          </Tooltip>
          <Menu anchorEl={userAnchor} open={Boolean(userAnchor)} onClose={() => setUserAnchor(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }} slotProps={{ paper: { sx: { width: 240, ml: 1 } } }}>
            <Box sx={{ px: 1.5, py: 1 }}>
              {assignedRoles.length > 1 ? (
                <Box component="button" type="button" onClick={(event) => setRoleAnchor(event.currentTarget)} aria-label="Choose your role" aria-haspopup="menu" aria-expanded={Boolean(roleAnchor)} sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 0.5, p: 0, border: 0, bgcolor: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
                  <Typography noWrap sx={{ flex: 1, fontWeight: 800 }}>{user?.name}</Typography>
                  <ChevronDown size={15} />
                </Box>
              ) : <Typography noWrap sx={{ fontWeight: 800 }}>{user?.name}</Typography>}
              {roleSwitchError && <Typography sx={{ mt: 0.5, fontSize: 11, color: 'error.main' }}>{roleSwitchError}</Typography>}
              <Typography noWrap sx={{ fontSize: 12.5, color: 'text.secondary' }}>{roleLabel(user?.role)} · {user?.id}</Typography>
            </Box>
            <Divider sx={{ my: 0.5 }} />
            <MenuItem onClick={() => { setUserAnchor(null); go('/profile'); }}><ListItemIcon><UserRound size={17} /></ListItemIcon>My profile</MenuItem>
            <MenuItem onClick={async () => { setUserAnchor(null); await logout(); onNavigate?.(); navigate('/login', { replace: true }); }} sx={{ color: 'error.main' }}><ListItemIcon sx={{ color: 'inherit' }}><LogOut size={17} /></ListItemIcon>Log out</MenuItem>
          </Menu>
          <Menu anchorEl={roleAnchor} open={Boolean(roleAnchor)} onClose={() => setRoleAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}>
            {assignedRoles.map((role) => (
              <MenuItem key={role} selected={role === user?.role} onClick={() => {
                setRoleSwitchError('');
                void switchRole(role)
                  .then(() => { setRoleAnchor(null); setUserAnchor(null); navigate('/dashboard', { replace: true }); })
                  .catch((reason: unknown) => { setRoleAnchor(null); setRoleSwitchError(reason instanceof Error ? reason.message : 'Unable to switch role.'); });
              }}>{roleLabel(role)}</MenuItem>
            ))}
          </Menu>
        </div>
      )}

      {/* ================= Panel ================= */}
      <div className={`gn-panel${showPanel ? '' : ' is-hidden'}`} aria-hidden={!showPanel}>
        <div className="gn-panel__head">
          <div className="gn-panel__brand">
            {mobile && <span className="gn-panel__mark"><img src={`${import.meta.env.BASE_URL}gnspider-mark.svg`} alt="" /></span>}
            <div>
              <div className="gn-panel__title"><span className="gn-panel__g">G</span>N<span>Spider</span> <em>2.0</em></div>
              <div className="gn-panel__sub">{roleLabel(user?.role)} workspace</div>
            </div>
          </div>
          {mobile
            ? <IconButton size="small" onClick={onNavigate} aria-label="Close navigation" sx={{ color: 'var(--gn-text-3)' }}><X size={18} /></IconButton>
            : <Tooltip title="Hide menu"><IconButton size="small" onClick={ui.togglePanel} aria-label="Hide menu" sx={{ color: 'var(--gn-text-3)' }}><ChevronsLeft size={18} /></IconButton></Tooltip>}
        </div>

        <div className="gn-panel__search">
          <Search size={15} />
          <InputBase value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter menu…" inputProps={{ 'aria-label': 'Filter menu' }} sx={{ flex: 1, fontSize: 13.5, color: 'var(--gn-text)' }} />
          {filter && <IconButton size="small" onClick={() => setFilter('')} aria-label="Clear" sx={{ p: 0.3 }}><X size={13} /></IconButton>}
        </div>

        <nav className="gn-panel__nav" aria-label="Main navigation">
          {pinned.length > 0 && !query && (
            <>
              <div className="gn-panel__section"><Pin size={11} /> Pinned</div>
              {pinned.map((item) => {
                const Icon = iconRegistry[item.icon] ?? iconRegistry.dashboard;
                const active = isActivePath(location.pathname, item.path);
                return (
                  <button key={`pin-${item.path}`} type="button" className={`gn-link${active ? ' is-active' : ''}`} onClick={() => go(item.path)} onMouseEnter={() => prefetchRoute(item.path)} onFocus={() => prefetchRoute(item.path)}>
                    <span className="gn-link__icon is-pin"><Icon size={16} /></span>
                    <span className="gn-link__label">{item.label}</span>
                    <PinButton path={item.path} />
                  </button>
                );
              })}
            </>
          )}

          <div className="gn-panel__section">Workspace</div>
          {visibleItems.map((item, index) => {
            const Icon = iconRegistry[item.icon] ?? iconRegistry.dashboard;
            const hasChildren = Boolean(item.children?.length);
            const open = Boolean(query) || isExpanded(item.id);
            const active = hasChildren ? item.children!.some((child) => isActivePath(location.pathname, child.path)) : isActivePath(location.pathname, item.path);
            return (
              <div key={item.id} className="gn-link-group" style={{ animationDelay: `${Math.min(index, 14) * 25}ms` }}>
                <button
                  type="button"
                  className={`gn-link${active ? ' is-active' : ''}${hasChildren ? ' has-children' : ''}${open && hasChildren ? ' is-open' : ''}`}
                  onClick={() => (hasChildren ? toggleGroup(item.id) : go(item.path))}
                  onMouseEnter={() => !hasChildren && prefetchRoute(item.path)}
                  onFocus={() => !hasChildren && prefetchRoute(item.path)}
                  aria-expanded={hasChildren ? open : undefined}
                  aria-current={!hasChildren && active ? 'page' : undefined}
                >
                  <span className="gn-link__icon"><Icon size={17} /></span>
                  <span className="gn-link__label">{cleanLabel(item.label)}</span>
                  {hasChildren
                    ? <><span className="gn-link__count">{item.children!.length}</span><ChevronDown size={15} className="gn-link__chev" /></>
                    : <PinButton path={item.path} />}
                </button>
                {hasChildren && (
                  <Collapse in={open} timeout={220} unmountOnExit>
                    <div className="gn-sublinks">
                      {item.children!.map((child) => {
                        const childActive = isActivePath(location.pathname, child.path);
                        return (
                          <button key={child.id} type="button" className={`gn-sublink${childActive ? ' is-active' : ''}`} onClick={() => go(child.path)} onMouseEnter={() => prefetchRoute(child.path)} onFocus={() => prefetchRoute(child.path)} aria-current={childActive ? 'page' : undefined}>
                            <span className="gn-sublink__label">{cleanLabel(child.label)}</span>
                            <PinButton path={child.path} />
                          </button>
                        );
                      })}
                    </div>
                  </Collapse>
                )}
              </div>
            );
          })}
          {visibleItems.length === 0 && <Typography sx={{ px: 2, py: 3, color: 'var(--gn-text-3)', fontSize: 13, textAlign: 'center' }}>Nothing matches “{filter}”.<br />Try Ctrl + K to search everything.</Typography>}
        </nav>

        {mobile && <Box sx={{ p: 1.2, borderTop: '1px solid var(--gn-border)', flexShrink: 0 }}>
          <Box component="button" type="button" onClick={(event) => setUserAnchor(event.currentTarget)} aria-label="Account menu" aria-haspopup="menu" aria-expanded={Boolean(userAnchor)} sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1.2, p: 1, border: '1px solid var(--gn-border)', borderRadius: '14px', bgcolor: 'var(--gn-surface-2)', color: 'var(--gn-text)', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}>
            <Avatar sx={{ width: 38, height: 38, fontSize: 13, fontWeight: 800, color: '#fff', background: 'var(--gn-gradient)' }}>{userInitials(user?.name)}</Avatar>
            <Box sx={{ flex: 1, minWidth: 0 }}><Typography noWrap sx={{ fontSize: 13.5, fontWeight: 800 }}>{user?.name}</Typography><Typography noWrap sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{roleLabel(user?.role)} · {user?.id}</Typography></Box>
            <ChevronDown size={17} />
          </Box>
          <Menu anchorEl={userAnchor} open={Boolean(userAnchor)} onClose={() => setUserAnchor(null)} anchorOrigin={{ vertical: 'top', horizontal: 'right' }} transformOrigin={{ vertical: 'bottom', horizontal: 'left' }} slotProps={{ paper: { sx: { width: 240, ml: 1 } } }}>
            <Box sx={{ px: 1.5, py: 1 }}>
              {assignedRoles.length > 1 ? <Box component="button" type="button" onClick={(event) => setRoleAnchor(event.currentTarget)} aria-label="Choose your role" aria-haspopup="menu" aria-expanded={Boolean(roleAnchor)} sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 0.5, p: 0, border: 0, bgcolor: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', fontFamily: 'inherit' }}><Typography noWrap sx={{ flex: 1, fontWeight: 800 }}>{user?.name}</Typography><ChevronDown size={15} /></Box> : <Typography noWrap sx={{ fontWeight: 800 }}>{user?.name}</Typography>}
              {roleSwitchError && <Typography sx={{ mt: 0.5, fontSize: 11, color: 'error.main' }}>{roleSwitchError}</Typography>}
              <Typography noWrap sx={{ fontSize: 12.5, color: 'text.secondary' }}>{roleLabel(user?.role)} · {user?.id}</Typography>
            </Box>
            <Divider sx={{ my: 0.5 }} />
            <MenuItem onClick={() => { setUserAnchor(null); go('/profile'); }}><ListItemIcon><UserRound size={17} /></ListItemIcon>My profile</MenuItem>
            <MenuItem onClick={async () => { setUserAnchor(null); await logout(); onNavigate?.(); navigate('/login', { replace: true }); }} sx={{ color: 'error.main' }}><ListItemIcon sx={{ color: 'inherit' }}><LogOut size={17} /></ListItemIcon>Log out</MenuItem>
          </Menu>
          <Menu anchorEl={roleAnchor} open={Boolean(roleAnchor)} onClose={() => setRoleAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} transformOrigin={{ vertical: 'top', horizontal: 'left' }}>
            {assignedRoles.map((role) => <MenuItem key={role} selected={role === user?.role} onClick={() => {
              setRoleSwitchError('');
              void switchRole(role)
                .then(() => { setRoleAnchor(null); setUserAnchor(null); navigate('/dashboard', { replace: true }); })
                .catch((reason: unknown) => { setRoleAnchor(null); setRoleSwitchError(reason instanceof Error ? reason.message : 'Unable to switch role.'); });
            }}>{roleLabel(role)}</MenuItem>)}
          </Menu>
        </Box>}

      </div>
    </Box>
  );
}
