import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Box, ButtonBase, CircularProgress, IconButton, Popover, Tooltip, Typography } from '@mui/material';
import { AlarmClock, Bell, CheckCheck, ClipboardCheck, Megaphone, RotateCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { notificationApi, type NotificationFeed, type NotificationItem, type NotificationKind } from '../../api/notificationApi';

const POLL_MS = 90_000;
const TABS: { key: 'all' | NotificationKind; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'approval', label: 'Approvals' }, { key: 'reminder', label: 'Reminders' }, { key: 'message', label: 'Messages' },
];
const TONE: Record<NotificationItem['tone'], string> = {
  info: 'var(--gn-primary)', warn: 'var(--gn-warning, #d97706)', danger: 'var(--gn-danger, #dc2626)', success: 'var(--gn-success, #16a34a)',
};
const KIND_ICON = { approval: ClipboardCheck, reminder: AlarmClock, message: Megaphone } as const;

function readSeen(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[]); } catch { return new Set(); }
}

/** Header bell: approvals waiting for you, reminders about your own work, and messages (decisions, tickets, announcements). */
export default function NotificationBell() {
  const { user } = useAuth();
  if (!user) return null;
  return <BellBody key={`${user.id}:${user.role}`} storageKey={`gn-notif-seen:${user.id}:${user.role}`} />;
}

function BellBody({ storageKey }: { storageKey: string }) {
  const navigate = useNavigate();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<'all' | NotificationKind>('all');
  const [seen, setSeen] = useState<Set<string>>(() => readSeen(storageKey));

  const lastLoad = useRef(0);
  const load = useCallback((force = true) => {
    if (!force && Date.now() - lastLoad.current < 20_000) return;
    lastLoad.current = Date.now();
    setLoading(true);
    notificationApi.feed()
      .then((data) => { setFeed(data); setFailed(false); })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const first = window.setTimeout(load, 800);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, POLL_MS);
    const onFocus = () => load(false);
    window.addEventListener('focus', onFocus);
    return () => { window.clearTimeout(first); window.clearInterval(timer); window.removeEventListener('focus', onFocus); };
  }, [load]);

  const items = useMemo(() => feed?.items ?? [], [feed]);
  const isUnread = useCallback((item: NotificationItem) => item.kind === 'approval' || !seen.has(item.id), [seen]);
  const badge = items.reduce((sum, item) => sum + (item.kind === 'approval' ? (item.count ?? 1) : isUnread(item) ? 1 : 0), 0);
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items.length, approval: 0, reminder: 0, message: 0 };
    items.forEach((item) => { c[item.kind] += 1; });
    return c;
  }, [items]);
  const shown = tab === 'all' ? items : items.filter((item) => item.kind === tab);

  const persist = (next: Set<string>) => {
    const keep = new Set([...next].filter((id) => items.some((item) => item.id === id)));
    setSeen(keep);
    try { localStorage.setItem(storageKey, JSON.stringify([...keep])); } catch { /* storage full or blocked */ }
  };
  const markAllRead = () => persist(new Set([...seen, ...items.map((item) => item.id)]));
  const open = (item: NotificationItem) => {
    persist(new Set([...seen, item.id]));
    setAnchor(null);
    navigate(item.path);
  };

  return (
    <>
      <Tooltip title={badge ? `${badge} new notification${badge === 1 ? '' : 's'}` : 'Notifications'}>
        <IconButton aria-label="Notifications" onClick={(event) => { setAnchor(event.currentTarget); load(false); }}
          sx={{ color: 'var(--gn-text-2)', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', width: 42, height: 42, borderRadius: '13px', '&:hover': { color: 'var(--gn-primary)', borderColor: 'var(--gn-primary)' } }}>
          <Badge badgeContent={badge} max={99} color="error" overlap="circular" invisible={!badge}
            sx={{ '& .MuiBadge-badge': { fontSize: 10, fontWeight: 800, height: 17, minWidth: 17, px: 0.5 } }}>
            <Bell size={18} />
          </Badge>
        </IconButton>
      </Tooltip>

      <Popover open={Boolean(anchor)} anchorEl={anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { mt: 1, width: { xs: 'calc(100vw - 24px)', sm: 390 }, maxHeight: 560, display: 'flex', flexDirection: 'column', borderRadius: '18px', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow-lg)' } } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2, pt: 1.5, pb: 1 }}>
          <Typography sx={{ fontWeight: 800, flex: 1 }}>Notifications</Typography>
          <Tooltip title="Refresh"><IconButton size="small" onClick={() => load()} aria-label="Refresh notifications">{loading ? <CircularProgress size={14} /> : <RotateCw size={14} />}</IconButton></Tooltip>
          <ButtonBase onClick={markAllRead} disabled={!items.length}
            sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-primary)', display: 'flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.5, borderRadius: '8px', '&:hover': { bgcolor: 'var(--gn-primary-soft)' } }}>
            <CheckCheck size={14} /> Mark all read
          </ButtonBase>
        </Box>
        <Box sx={{ display: 'flex', gap: 0.5, px: 1.5, pb: 1, borderBottom: '1px solid var(--gn-border)' }}>
          {TABS.map((t) => (
            <ButtonBase key={t.key} onClick={() => setTab(t.key)}
              sx={{ px: 1.2, py: 0.5, borderRadius: '999px', fontSize: 12, fontWeight: 700, color: tab === t.key ? 'var(--gn-surface)' : 'var(--gn-text-2)', bgcolor: tab === t.key ? 'var(--gn-primary)' : 'var(--gn-surface-2)' }}>
              {t.label}{counts[t.key] ? ` · ${counts[t.key]}` : ''}
            </ButtonBase>
          ))}
        </Box>

        <Box sx={{ overflowY: 'auto', flex: 1 }}>
          {!feed && loading && <Box sx={{ p: 4, display: 'grid', placeItems: 'center' }}><CircularProgress size={22} /></Box>}
          {failed && !feed && <Typography sx={{ p: 3, fontSize: 13, textAlign: 'center', color: 'text.secondary' }}>Couldn't load notifications. Try refresh.</Typography>}
          {feed && shown.length === 0 && (
            <Box sx={{ p: 3, textAlign: 'center' }}>
              <Box sx={{ width: 56, height: 56, mx: 'auto', mb: 1.5, borderRadius: '50%', display: 'grid', placeItems: 'center', color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' }}><Bell size={24} /></Box>
              <Typography sx={{ fontWeight: 700 }}>You're all caught up</Typography>
              <Typography sx={{ mt: 0.5, fontSize: 13, color: 'text.secondary' }}>Approvals, reminders and messages will show up here.</Typography>
            </Box>
          )}
          {shown.map((item) => {
            const Icon = KIND_ICON[item.kind];
            const unread = isUnread(item);
            return (
              <ButtonBase key={item.id} onClick={() => open(item)}
                sx={{ width: '100%', textAlign: 'left', display: 'flex', alignItems: 'flex-start', gap: 1.25, px: 2, py: 1.25, borderBottom: '1px solid var(--gn-border)', bgcolor: unread ? 'var(--gn-primary-soft)' : 'transparent', '&:hover': { bgcolor: 'var(--gn-surface-2)' } }}>
                <Box sx={{ width: 34, height: 34, flexShrink: 0, borderRadius: '10px', display: 'grid', placeItems: 'center', color: TONE[item.tone], bgcolor: 'var(--gn-surface)', border: `1px solid ${TONE[item.tone]}` }}><Icon size={16} /></Box>
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography sx={{ fontSize: 13.5, fontWeight: unread ? 800 : 650, color: 'var(--gn-text)', lineHeight: 1.35 }}>{item.title}</Typography>
                  {item.detail && <Typography sx={{ mt: 0.25, fontSize: 12.5, color: 'text.secondary', lineHeight: 1.4, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{item.detail}</Typography>}
                  <Typography sx={{ mt: 0.4, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: TONE[item.tone] }}>
                    {item.kind}{item.at ? ` · ${item.at}` : ''}
                  </Typography>
                </Box>
                {unread && <Box sx={{ mt: 0.75, width: 8, height: 8, borderRadius: '50%', flexShrink: 0, bgcolor: 'var(--gn-danger, #dc2626)' }} />}
              </ButtonBase>
            );
          })}
        </Box>
      </Popover>
    </>
  );
}
