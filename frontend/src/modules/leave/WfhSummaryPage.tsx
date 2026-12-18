import { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Box, Button, CircularProgress, Dialog, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import {
  BarChart3, Briefcase, CalendarClock, CalendarDays, Check, ChevronLeft, ChevronRight, House, Pencil, Sparkles, ThumbsUp,
  TrendingUp, Trophy, Users, X,
} from 'lucide-react';
import { workforceApi } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { BarList, InsightCard, SmartSearch } from '../../components/ui/smart';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';
import { dow, eachDay, fmt, isPending, isRejected, isWeekend, parse } from './leaveSmart';

interface Row { id: number; employeeName: string; start: string; end: string; days: number; reason: string; project: string; manager: string; status: string; rejectReason: string }

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const isApproved = (s: string) => !isPending(s) && !isRejected(s);
/** Days a request covers; legacy rows store a half day (or a missing value) as 0. */
const daysOf = (r: Row) => (r.days > 0 ? r.days : r.start === r.end ? 0.5 : eachDay(r.start, r.end).filter((d) => !isWeekend(d)).length);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const REJECT_REASONS = ['Needed on-site for this project', 'Too many WFH days this month', 'Client meeting scheduled that day'];

export default function WfhSummaryPage() {
  const { user } = useAuth();
  const canDecide = ['ADMIN', 'MANAGER', 'TEAM_MANAGER'].includes(user?.role ?? '');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [person, setPerson] = useState('');
  const [openId, setOpenId] = useState<number | null>(null);

  const load = async () => {
    try {
      const data = await workforceApi.wfhRequests();
      setRows(data.map((r) => ({
        id: Number(r.id), employeeName: String(r.employeeName ?? '').trim(), start: String(r.startDate ?? '').slice(0, 10), end: String(r.endDate ?? r.startDate ?? '').slice(0, 10),
        days: Number(r.numberOfDays ?? 0), reason: String(r.reason ?? '').trim(), project: String(r.projectName ?? '').trim(), manager: String(r.reportingManager ?? '').trim(),
        status: String(r.status ?? 'Request Pending'), rejectReason: String(r.rejectReason ?? ''),
      })).sort((a, b) => b.start.localeCompare(a.start)));
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load the WFH summary.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const tokens = useMemo(() => understandQuery(query, [
    { key: 'employee', label: 'Employee', values: rows.map((r) => r.employeeName), firstNameMatch: true },
    { key: 'project', label: 'Project', values: rows.map((r) => r.project) },
    { key: 'manager', label: 'Manager', values: rows.map((r) => r.manager) },
  ], [
    { re: /\b(pending|waiting)\b/, key: 'state', label: 'Status', value: 'Pending' },
    { re: /\b(approved)\b/, key: 'state', label: 'Status', value: 'Approved' },
    { re: /\b(rejected)\b/, key: 'state', label: 'Status', value: 'Rejected' },
    { re: /\b(sick|not well|fever|health|unwell|doctor)\b/, key: 'topic', label: 'Reason about', value: 'Health' },
    { re: /\b(travel|travelling|traveling|hometown|trip)\b/, key: 'topic', label: 'Reason about', value: 'Travel' },
    { re: /\b(long|more than 2 days)\b/, key: 'long', label: 'Show', value: 'Longer than 2 days' },
  ], true).filter((t) => !removed.includes(`${t.key}:${t.value}`)), [query, rows, removed]);

  const TOPIC: Record<string, RegExp> = { Health: /sick|not well|fever|health|unwell|doctor|dengue|ill/i, Travel: /travel|hometown|trip|journey|native/i };
  const shown = useMemo(() => rows.filter((r) => (!person || r.employeeName === person) && tokens.every((t) => {
    switch (t.key) {
      case 'employee': return r.employeeName === t.value;
      case 'project': return r.project === t.value;
      case 'manager': return r.manager === t.value;
      case 'state': return t.value === 'Pending' ? isPending(r.status) : t.value === 'Rejected' ? isRejected(r.status) : isApproved(r.status);
      case 'topic': return TOPIC[t.value].test(r.reason);
      case 'long': return daysOf(r) > 2;
      case 'month': return r.start.slice(5, 7) === t.value;
      case 'yearMonth': return r.start.startsWith(t.value);
      default: return `${r.employeeName} ${r.project} ${r.reason} ${r.manager}`.toLowerCase().includes(t.value);
    }
  })), [rows, tokens, person]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- Insights over what is shown ---------- */
  const counted = shown.filter((r) => !isRejected(r.status));
  const totalDays = counted.reduce((a, r) => a + daysOf(r), 0);
  const reviewed = shown.filter((r) => !isPending(r.status));
  const approvalRate = reviewed.length ? Math.round((reviewed.filter((r) => isApproved(r.status)).length / reviewed.length) * 100) : 0;
  const byPerson = useMemo(() => {
    const m = new Map<string, number>();
    rows.filter((r) => !isRejected(r.status) && tokens.every((t) => t.key !== 'employee')).forEach((r) => m.set(r.employeeName, (m.get(r.employeeName) ?? 0) + daysOf(r)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([label, value]) => ({ label, value }));
  }, [rows, tokens]);
  const months = useMemo(() => {
    const m = new Map<string, number>();
    counted.forEach((r) => m.set(r.start.slice(0, 7), (m.get(r.start.slice(0, 7)) ?? 0) + daysOf(r)));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-8);
  }, [counted]);
  const weekday = useMemo(() => {
    const c = [0, 0, 0, 0, 0];
    counted.forEach((r) => eachDay(r.start, r.end).forEach((d) => { const g = parse(d).getDay(); if (g >= 1 && g <= 5) c[g - 1] += 1; }));
    return c;
  }, [counted]);
  const monthMax = Math.max(1, ...months.map(([, v]) => v));
  const weekMax = Math.max(1, ...weekday);
  const peakDay = weekday.indexOf(Math.max(...weekday));
  const health = counted.filter((r) => TOPIC.Health.test(r.reason)).length;
  const pending = shown.filter((r) => isPending(r.status));
  const opened = rows.find((r) => r.id === openId) ?? null;

  const decide = async (r: Row, status: 'APPROVED' | 'REJECTED', reason = '') => {
    try {
      await workforceApi.decideWfh(r.id, status, reason);
      setRows((list) => list.map((x) => (x.id === r.id ? { ...x, status: status === 'APPROVED' ? 'Approved by Manager' : 'Rejected by Manager', rejectReason: reason } : x)));
      setNotice(`${status === 'APPROVED' ? 'Approved' : 'Rejected'} ${r.employeeName}'s WFH for ${fmt(r.start)}.`);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save the decision.'); return false; }
  };

  const columns: Column<Row>[] = [
    { key: 'employee', label: 'Employee', value: (r) => r.employeeName, render: (r) => <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Avatar sx={{ width: 32, height: 32, fontSize: 12, fontWeight: 800, background: 'var(--gn-gradient)' }}>{initials(r.employeeName)}</Avatar><Box><Box sx={{ fontWeight: 800 }}>{r.employeeName}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.project || 'No project'}</Box></Box></Box> },
    { key: 'dates', label: 'Dates', value: (r) => r.start, render: (r) => <Box sx={{ whiteSpace: 'nowrap' }}><Box sx={{ fontWeight: 800 }}>{r.start === r.end ? fmt(r.start) : `${fmt(r.start, false)} → ${fmt(r.end)}`}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{dow(r.start)}{r.start !== r.end ? ` – ${dow(r.end)}` : ''}</Box></Box> },
    { key: 'days', label: 'Days', value: (r) => daysOf(r), align: 'center', render: (r) => <Tooltip title={r.days > 0 ? '' : 'Not stored — worked out from the dates'}><Box sx={{ fontWeight: 800 }}>{daysOf(r) === 0.5 ? '½' : daysOf(r)}{r.days > 0 ? '' : '*'}</Box></Tooltip> },
    { key: 'reason', label: 'WFH reason', value: (r) => r.reason, long: true, width: 360 },
    { key: 'status', label: 'Status', value: (r) => r.status, render: (r) => <Tooltip title={r.rejectReason ? `Reason: ${r.rejectReason}` : ''}><span><StatusChip label={r.status} /></span></Tooltip> },
    { key: 'project', label: 'Project', value: (r) => r.project, hidden: true },
    { key: 'manager', label: 'Reporting manager', value: (r) => r.manager, hidden: true },
    { key: 'rejectReason', label: 'Reject reason', value: (r) => r.rejectReason, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={BarChart3} title="WFH summary" subtitle={loading ? 'Reading WFH history…' : `${rows.length} requests · ${new Set(rows.map((r) => r.employeeName)).size} people · ${pending.length} pending`}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “arunkumar rejected” or “health october”"
          examples={['pending', 'health', 'travel long']} />
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={House} tone="var(--gn-primary)" title={`${totalDays % 1 ? totalDays.toFixed(1) : totalDays} WFH days`} detail={`${counted.length} approved or pending requests`} />
        <InsightCard icon={ThumbsUp} tone="var(--gn-success)" title={`${approvalRate}% approved`} detail={`${reviewed.length} reviewed · ${shown.filter((r) => isRejected(r.status)).length} rejected`} onClick={() => { setRemoved([]); setQuery('rejected'); }} />
        <InsightCard icon={Trophy} tone="var(--gn-warning)" title={byPerson[0] ? `${byPerson[0].label} · ${byPerson[0].value}d` : '—'} detail="Most WFH days in this view" onClick={byPerson[0] ? () => setPerson((p) => (p === byPerson[0].label ? '' : byPerson[0].label)) : undefined} active={!!person && person === byPerson[0]?.label} />
        <InsightCard icon={Sparkles} tone="var(--gn-t4, var(--gn-primary))" title={weekday.some(Boolean) ? `${WEEKDAYS[peakDay]} is the busiest WFH day` : 'No pattern yet'} detail={counted.length ? `${Math.round((health / counted.length) * 100)}% of requests mention health` : '—'} onClick={health ? () => { setRemoved([]); setQuery('health'); } : undefined} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.1fr 1fr 0.8fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Users size={14} /> WFH days by person · click to focus</Typography>
          {byPerson.length ? <BarList items={byPerson} active={person} onPick={(p) => setPerson((cur) => (cur === p ? '' : p))} format={(v) => `${v % 1 ? v.toFixed(1) : v}d`} /> : <Typography sx={{ color: 'var(--gn-text-3)' }}>No data.</Typography>}
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><TrendingUp size={14} /> Trend by month</Typography>
          <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1, height: 190 }}>
            {months.map(([m, v], i) => (
              <Tooltip key={m} title={`${parse(`${m}-01`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: ${v} days`}>
                <Box component="button" type="button" onClick={() => { setRemoved([]); setQuery(m); }} sx={{ flex: 1, height: '100%', p: 0, border: 0, bgcolor: 'transparent', cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 0.5, fontFamily: 'inherit' }}>
                  <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-2)' }}>{v % 1 ? v.toFixed(1) : v}</Typography>
                  <Box sx={{ width: '100%', maxWidth: 38, height: `${Math.max(4, (v / monthMax) * 100)}%`, borderRadius: '9px 9px 4px 4px', background: i === months.length - 1 ? 'var(--gn-gradient)' : 'color-mix(in srgb, var(--gn-primary) 45%, var(--gn-surface-3))', transformOrigin: 'bottom', animation: 'gn-grow .6s ease both', animationDelay: `${i * 50}ms`, '@keyframes gn-grow': { from: { transform: 'scaleY(0)' }, to: { transform: 'scaleY(1)' } } }} />
                  <Typography sx={{ fontSize: 11, fontWeight: 700, color: 'var(--gn-text-3)' }}>{parse(`${m}-01`).toLocaleDateString(undefined, { month: 'short' })}</Typography>
                </Box>
              </Tooltip>
            ))}
            {!months.length && <Typography sx={{ color: 'var(--gn-text-3)' }}>No data.</Typography>}
          </Box>
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><CalendarDays size={14} /> By weekday</Typography>
          <Box sx={{ display: 'grid', gap: 0.9 }}>
            {WEEKDAYS.map((d, i) => (
              <Box key={d} sx={{ display: 'grid', gridTemplateColumns: '38px 1fr 30px', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ fontSize: 13, fontWeight: 800, color: i === peakDay && weekday[i] ? 'var(--gn-primary-strong)' : 'var(--gn-text-2)' }}>{d}</Typography>
                <Box sx={{ height: 22, borderRadius: '7px', bgcolor: `color-mix(in srgb, var(--gn-primary) ${Math.round((weekday[i] / weekMax) * 85) + 6}%, var(--gn-surface-2))`, transition: 'background-color .3s' }} />
                <Typography sx={{ fontSize: 12.5, fontWeight: 800, textAlign: 'right' }}>{weekday[i]}</Typography>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>

      {person && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.4 }}>
          <Typography sx={{ fontWeight: 700, color: 'var(--gn-text-2)' }}>Showing only</Typography>
          <Box component="button" type="button" onClick={() => setPerson('')} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, px: 1.3, py: 0.5, border: 0, borderRadius: '99px', bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-primary-strong)', fontFamily: 'inherit', fontWeight: 800, cursor: 'pointer' }}>{person} <X size={14} /></Box>
        </Box>
      )}

      <DataTable rows={shown} columns={columns} loading={loading} exportName="wfh-summary" getKey={(r) => String(r.id)}
        filters={[{ key: 'employee', label: 'Employee', value: (r) => r.employeeName }, { key: 'status', label: 'WFH status', value: (r) => r.status }, { key: 'project', label: 'Project', value: (r) => r.project || '—' }]}
        dateFilter={{ label: 'Date', value: (r) => r.start }}
        searchPlaceholder="Search employee, reason or project…"
        rowActions={(r) => <Tooltip title={isPending(r.status) && canDecide ? 'Review' : 'Details'}><IconButton size="small" onClick={() => setOpenId(r.id)} aria-label="Open WFH request"><Pencil size={16} /></IconButton></Tooltip>}
        emptyTitle="No WFH requests match" emptyHint="Remove a chip from the smart search above." />

      {opened && (
        <DetailDialog key={opened.id} row={opened} list={shown} history={rows.filter((r) => r.employeeName === opened.employeeName)} canDecide={canDecide}
          onClose={() => setOpenId(null)} onNavigate={(r) => setOpenId(r.id)} onDecide={(status, reason) => decide(opened, status, reason)} />
      )}
    </>
  );
}

/* ---------------- Detail / review popup with Previous / Next ---------------- */
interface DetailProps {
  row: Row; list: Row[]; history: Row[]; canDecide: boolean;
  onClose: () => void; onNavigate: (r: Row) => void; onDecide: (status: 'APPROVED' | 'REJECTED', reason: string) => Promise<boolean>;
}

function DetailDialog({ row, list, history, canDecide, onClose, onNavigate, onDecide }: DetailProps) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const idx = list.findIndex((r) => r.id === row.id);
  const prev = idx > 0 ? list[idx - 1] : undefined;
  const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : undefined;
  const pending = isPending(row.status);
  const sorted = [...history].sort((a, b) => b.start.localeCompare(a.start));
  const approvedDays = history.filter((h) => isApproved(h.status)).reduce((a, h) => a + daysOf(h), 0);
  const thisMonth = history.filter((h) => h.id !== row.id && !isRejected(h.status) && h.start.slice(0, 7) === row.start.slice(0, 7)).reduce((a, h) => a + daysOf(h), 0);

  const act = async (status: 'APPROVED' | 'REJECTED') => {
    if (status === 'REJECTED' && !reason.trim()) { setRejecting(true); return; }
    setBusy(true);
    const ok = await onDecide(status, reason.trim());
    setBusy(false);
    if (ok && next) onNavigate(next); else if (ok) onClose();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea')) return;
      if (e.key === 'ArrowRight' && next) onNavigate(next);
      if (e.key === 'ArrowLeft' && prev) onNavigate(prev);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: '24px', overflow: 'hidden' } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, px: 3, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
        <Avatar sx={{ width: 46, height: 46, fontWeight: 800, bgcolor: 'rgba(255,255,255,.25)', color: '#fff' }}>{initials(row.employeeName)}</Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 19, fontWeight: 800 }}>{row.employeeName}</Typography>
          <Typography noWrap sx={{ fontSize: 13, opacity: 0.92 }}>Request {idx + 1} of {list.length}{row.manager ? ` · reports to ${row.manager}` : ''}</Typography>
        </Box>
        <Tooltip title="Previous (←)"><span><IconButton disabled={!prev || busy} onClick={() => prev && onNavigate(prev)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronLeft size={18} /></IconButton></span></Tooltip>
        <Tooltip title="Next (→)"><span><IconButton disabled={!next || busy} onClick={() => next && onNavigate(next)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronRight size={18} /></IconButton></span></Tooltip>
        <IconButton onClick={onClose} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
      </Box>

      <Box sx={{ p: 3, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 2.2, maxHeight: '66vh', overflow: 'auto' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0,1fr))' }, gap: 1.2 }}>
          {[[CalendarClock, 'When', row.start === row.end ? fmt(row.start) : `${fmt(row.start, false)} → ${fmt(row.end)}`, `${dow(row.start)}${row.start !== row.end ? ` – ${dow(row.end)}` : ''} · ${daysOf(row) === 0.5 ? '½ day' : `${daysOf(row)} day${daysOf(row) === 1 ? '' : 's'}`}`],
            [Briefcase, 'Project', row.project || '—', row.status],
            [House, 'Their WFH', `${approvedDays % 1 ? approvedDays.toFixed(1) : approvedDays} days approved`, `${thisMonth} other day${thisMonth === 1 ? '' : 's'} in the same month`]].map(([I, l, v, s]) => {
            const Icon = I as typeof House;
            return (
              <Box key={l as string} sx={{ p: 1.5, borderRadius: '16px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
                <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.05em' }}><Icon size={13} />{l as string}</Typography>
                <Typography sx={{ mt: 0.4, fontWeight: 900, fontSize: 16 }}>{v as string}</Typography>
                <Typography noWrap sx={{ fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>{s as string}</Typography>
              </Box>
            );
          })}
        </Box>
        <Box>
          <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.6 }}>Reason</Typography>
          <Typography sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.6 }}>{row.reason || '—'}</Typography>
          {row.rejectReason && <Alert severity="error" sx={{ mt: 1.2 }}>Rejected: {row.rejectReason}</Alert>}
        </Box>
        <Box>
          <Typography sx={{ ...panelTitle, mb: 1 }}><Sparkles size={14} /> {row.employeeName.split(' ')[0]}’s WFH timeline</Typography>
          <Box sx={{ display: 'flex', gap: 0.8, overflowX: 'auto', pb: 0.6 }}>
            {sorted.slice(0, 12).map((h) => (
              <Tooltip key={h.id} title={`${h.reason.slice(0, 90)}${h.reason.length > 90 ? '…' : ''}`}>
                <Box component="button" type="button" onClick={() => onNavigate(h)} sx={{ flexShrink: 0, minWidth: 92, p: 1, borderRadius: '12px', textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', color: 'inherit', border: '2px solid', borderColor: h.id === row.id ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 800 }}>{fmt(h.start, false)}</Typography>
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: isRejected(h.status) ? 'var(--gn-danger)' : isPending(h.status) ? 'var(--gn-warning)' : 'var(--gn-success)' }}>{isRejected(h.status) ? 'Rejected' : isPending(h.status) ? 'Pending' : 'Approved'} · {daysOf(h) === 0.5 ? '½' : daysOf(h)}d</Typography>
                </Box>
              </Tooltip>
            ))}
          </Box>
        </Box>
        {rejecting && pending && (
          <Box>
            <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-danger)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.8 }}>Reason for rejecting</Typography>
            <TextField autoFocus fullWidth multiline minRows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The employee will see this" />
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 1 }}>
              {REJECT_REASONS.map((t) => <Box key={t} component="button" type="button" onClick={() => setReason(t)} sx={{ px: 1.3, py: 0.55, borderRadius: '99px', border: '1.5px solid', borderColor: reason === t ? 'var(--gn-danger)' : 'var(--gn-border)', bgcolor: 'var(--gn-surface)', color: reason === t ? 'var(--gn-danger)' : 'var(--gn-text-2)', fontFamily: 'inherit', fontWeight: 750, fontSize: 12.5, cursor: 'pointer' }}>{t}</Box>)}
            </Box>
          </Box>
        )}
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>← / → to move between requests</Typography>
        <Box sx={{ flex: 1 }} />
        {pending && canDecide ? (
          <>
            {rejecting
              ? <Button color="error" variant="contained" disabled={busy || !reason.trim()} onClick={() => void act('REJECTED')} startIcon={<X size={16} />}>Reject</Button>
              : <Button color="error" variant="outlined" disabled={busy} onClick={() => setRejecting(true)} startIcon={<X size={16} />}>Reject</Button>}
            <Button variant="contained" color="success" disabled={busy} onClick={() => void act('APPROVED')} startIcon={busy ? <CircularProgress size={15} color="inherit" /> : <Check size={16} />}>Approve</Button>
          </>
        ) : (
          <>
            {prev && <Button variant="outlined" onClick={() => onNavigate(prev)} startIcon={<ChevronLeft size={16} />}>Previous</Button>}
            {next ? <Button variant="contained" onClick={() => onNavigate(next)} endIcon={<ChevronRight size={16} />}>Next</Button> : <Button variant="contained" onClick={onClose}>Close</Button>}
          </>
        )}
      </Box>
    </Dialog>
  );
}
