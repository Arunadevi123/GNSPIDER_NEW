import { useEffect, useMemo, useState } from 'react';
import { Avatar, Box, Button, Dialog, IconButton, Tooltip, Typography } from '@mui/material';
import { Activity, ArrowRight, ChevronLeft, ChevronRight, Radio, Sparkles, X } from 'lucide-react';
import type { HolidayRecord } from '../../api/authApi';
import { ago, initials, KIND, statusWord, type FeedEvent } from './feedData';

/** A plain-language read of the latest activity — counts, the busiest kind and any cluster around a holiday. */
function summarise(events: FeedEvent[], holidays: HolidayRecord[], now: Date) {
  if (!events.length) return 'No activity yet — new leave, WFH and DSR updates will appear here as they happen.';
  const dayMs = 86400000;
  let windowDays = 1;
  let recent = events.filter((e) => now.getTime() - e.at.getTime() <= dayMs);
  if (!recent.length) { windowDays = 7; recent = events.filter((e) => now.getTime() - e.at.getTime() <= 7 * dayMs); }
  if (!recent.length) return `Quiet lately — the last update was ${events[0].who || 'someone'}’s ${({ leave: 'leave request', wfh: 'WFH request', dsr: 'DSR', profile: 'profile update' })[events[0].kind]}, ${ago(events[0].at, now)}.`;
  const count = (k: FeedEvent['kind']) => recent.filter((e) => e.kind === k).length;
  const parts = [['leave request', count('leave')], ['WFH request', count('wfh')], ['DSR', count('dsr')], ['profile change', count('profile')]]
    .filter(([, n]) => (n as number) > 0).map(([l, n]) => `${n} ${l}${n === 1 ? '' : 's'}`);
  let line = `${windowDays === 1 ? 'In the last 24 hours' : 'This past week'}: ${parts.join(', ')}.`;
  const people = new Set(recent.map((e) => e.who)).size;
  if (people > 1) line += ` ${people} people were active.`;
  const upcoming = holidays.find((h) => new Date(`${h.date.slice(0, 10)}T00:00:00`) >= now);
  if (upcoming) {
    const hd = new Date(`${upcoming.date.slice(0, 10)}T00:00:00`).getTime();
    const near = events.filter((e) => e.kind === 'leave' && !/reject/i.test(e.status ?? '') && Math.abs(e.at.getTime() - now.getTime()) < 60 * dayMs).length;
    if (near && hd - now.getTime() < 21 * dayMs) line += ` ${upcoming.name} is close — expect more leave requests.`;
  }
  return line;
}

export default function ActivityFeed({ events, holidays, onOpen }: { events: FeedEvent[]; holidays: HolidayRecord[]; onOpen: (path: string) => void }) {
  const [now, setNow] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'' | FeedEvent['kind']>('');
  const [page, setPage] = useState(0);
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => { setNow(new Date()); setTick((x) => x + 1); }, 6000); return () => window.clearInterval(t); }, []);

  const latest = events.slice(0, 12);
  const visible = latest.length > 4 ? [0, 1, 2, 3].map((i) => latest[(tick + i) % latest.length]) : latest;
  const counts = useMemo(() => {
    const today = now.toDateString();
    return (Object.keys(KIND) as FeedEvent['kind'][]).map((k) => ({ k, n: events.filter((e) => e.kind === k && e.at.toDateString() === today).length }));
  }, [events, now]);
  const filtered = events.filter((e) => !kind || e.kind === kind);
  const perPage = 8;
  const pages = Math.max(1, Math.ceil(filtered.length / perPage));
  const pageItems = filtered.slice(page * perPage, page * perPage + perPage);
  const groupOf = (d: Date) => { const diff = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000); return diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff < 7 ? 'This week' : 'Earlier'; };

  const row = (e: FeedEvent, i: number, compact = false) => {
    const k = KIND[e.kind]; const Icon = k.icon; const st = statusWord(e.status ?? '');
    return (
      <Box key={`${e.id}-${i}`} component="button" type="button" onClick={() => e.path && onOpen(e.path)}
        sx={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 1.2, width: '100%', p: compact ? 1.2 : 1.3, textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer',
          borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', transition: 'transform .15s, border-color .15s', animation: 'gn-fade-up .45s ease both', animationDelay: `${i * 70}ms`,
          '&:hover': { transform: 'translateY(-2px)', borderColor: k.tone } }}>
        <Box sx={{ position: 'relative', flexShrink: 0 }}>
          <Avatar sx={{ width: 38, height: 38, fontSize: 13, fontWeight: 800, background: 'var(--gn-gradient)' }}>{initials(e.who)}</Avatar>
          <Box sx={{ position: 'absolute', right: -4, bottom: -4, width: 20, height: 20, borderRadius: '7px', display: 'grid', placeItems: 'center', color: '#fff', bgcolor: k.tone, border: '2px solid var(--gn-surface)' }}><Icon size={11} /></Box>
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 750, color: 'var(--gn-text)' }}>{e.text}</Typography>
          <Typography noWrap sx={{ fontSize: 12, fontWeight: 600, color: 'var(--gn-text-3)' }}>{e.detail}{st ? <Box component="span" sx={{ ml: 0.6, color: st === 'rejected' ? 'var(--gn-danger)' : st === 'pending' ? 'var(--gn-warning)' : 'var(--gn-success)' }}>· {st}</Box> : null}</Typography>
        </Box>
        <Typography sx={{ flexShrink: 0, fontSize: 11.5, fontWeight: 800, color: now.getTime() - e.at.getTime() < 3600000 ? 'var(--gn-success)' : 'var(--gn-text-muted)' }}>{ago(e.at, now)}</Typography>
      </Box>
    );
  };

  return (
    <>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2, mb: 1.6 }}>
        <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 12, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gn-text-3)' }}>
          <Box component="span" sx={{ position: 'relative', display: 'grid', placeItems: 'center', color: 'var(--gn-success)' }}><Radio size={15} /></Box> Live activity
        </Typography>
        <Box sx={{ display: 'flex', gap: 0.6, flexWrap: 'wrap' }}>
          {counts.map(({ k, n }) => (
            <Tooltip key={k} title={`${KIND[k].label} updates today`}>
              <Box component="button" type="button" onClick={() => { setKind(k); setPage(0); setOpen(true); }}
                sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, px: 1, py: 0.3, border: 0, borderRadius: '99px', fontFamily: 'inherit', fontSize: 12, fontWeight: 800, cursor: 'pointer', color: n ? KIND[k].tone : 'var(--gn-text-muted)', bgcolor: n ? `color-mix(in srgb, ${KIND[k].tone} 12%, transparent)` : 'var(--gn-surface-2)' }}>
                {n} {KIND[k].label}
              </Box>
            </Tooltip>
          ))}
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-text-muted)', alignSelf: 'center' }}>today</Typography>
        </Box>
        <Box sx={{ flex: 1 }} />
        <Button size="small" endIcon={<ArrowRight size={14} />} onClick={() => { setKind(''); setPage(0); setOpen(true); }}>View all {events.length ? `(${events.length})` : ''}</Button>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, mb: 1.6, p: 1.3, borderRadius: '14px', background: 'linear-gradient(120deg, color-mix(in srgb, var(--gn-primary) 10%, var(--gn-surface)), var(--gn-surface))', border: '1px solid var(--gn-border)' }}>
        <Sparkles size={16} color="var(--gn-primary)" style={{ flexShrink: 0, marginTop: 2 }} />
        <Typography sx={{ fontSize: 13.5, fontWeight: 650, color: 'var(--gn-text-2)' }}>{summarise(events, holidays, now)}</Typography>
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0,1fr))', xl: 'repeat(4, minmax(0,1fr))' }, gap: 1.2 }}>
        {visible.length ? visible.map((e, i) => row(e, i, true))
          : <Typography sx={{ color: 'var(--gn-text-3)', fontSize: 13.5 }}><Activity size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Nothing yet.</Typography>}
      </Box>

      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="sm" slotProps={{ paper: { sx: { borderRadius: '24px', overflow: 'hidden' } } }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, px: 2.6, py: 2, color: '#fff', background: 'var(--gn-gradient)' }}>
          <Radio size={20} />
          <Box sx={{ flex: 1 }}><Typography sx={{ fontSize: 18, fontWeight: 800 }}>Activity</Typography><Typography sx={{ fontSize: 12.5, opacity: 0.9 }}>{filtered.length} update{filtered.length === 1 ? '' : 's'}{kind ? ` · ${KIND[kind].label}` : ''}</Typography></Box>
          <IconButton onClick={() => setOpen(false)} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
        </Box>
        <Box sx={{ display: 'flex', gap: 0.8, px: 2.6, pt: 2, flexWrap: 'wrap' }}>
          {([['', 'All'], ['leave', 'Leave'], ['wfh', 'WFH'], ['dsr', 'DSR'], ['profile', 'Profile']] as const).map(([k, l]) => (
            <Box key={l} component="button" type="button" onClick={() => { setKind(k); setPage(0); }} sx={{ px: 1.4, py: 0.5, borderRadius: '99px', border: '1.5px solid', borderColor: kind === k ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: kind === k ? 'var(--gn-primary-soft)' : 'var(--gn-surface)', color: kind === k ? 'var(--gn-primary-strong)' : 'var(--gn-text-2)', fontFamily: 'inherit', fontWeight: 750, fontSize: 12.5, cursor: 'pointer' }}>{l}</Box>
          ))}
        </Box>
        <Box sx={{ p: 2.6, display: 'grid', gap: 0.9, minHeight: 300 }}>
          {pageItems.map((e, i) => (
            <Box key={e.id}>
              {(i === 0 || groupOf(pageItems[i - 1].at) !== groupOf(e.at)) && <Typography sx={{ fontSize: 11.5, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--gn-text-3)', mt: i ? 1 : 0, mb: 0.6 }}>{groupOf(e.at)}</Typography>}
              {row(e, i)}
            </Box>
          ))}
          {!pageItems.length && <Typography sx={{ color: 'var(--gn-text-3)', textAlign: 'center', mt: 6 }}>Nothing here yet.</Typography>}
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 2.6, py: 1.6, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
          <Button variant="outlined" size="small" startIcon={<ChevronLeft size={16} />} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <Typography sx={{ flex: 1, textAlign: 'center', fontSize: 13, fontWeight: 800 }}>{page + 1} / {pages}</Typography>
          <Button variant="contained" size="small" endIcon={<ChevronRight size={16} />} disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </Box>
      </Dialog>
    </>
  );
}
