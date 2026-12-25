import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, IconButton, InputBase, Switch, TextField, Tooltip, Typography } from '@mui/material';
import {
  AlertTriangle, CalendarDays, CalendarHeart, CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, HeartPulse, Hourglass,
  Palmtree, Pencil, Repeat2, Send, Sparkles, Trash2, Wand2, X,
} from 'lucide-react';
import { holidayApi, workforceApi, type HolidayRecord, type WorkforceRecord } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { addDays, dow, eachDay, fmt, isoOf, isPending, isRejected, isWeekend, pad, parse, todayIso, toneOfStatus, understand } from './leaveSmart';

/* ---------- Types & date helpers ---------- */
type LeaveType = 'Casual Leave' | 'Sick Leave' | 'Comp-Off';
interface LeaveRow {
  id: number; employeeId: string; employeeName: string; start: string; end: string; type: string; days: number; reason: string;
  status: string; opening: string; closing: string; nonPaid: string; available: string; rejectReason: string;
}
interface Draft { id?: number; type: LeaveType; start: string; end: string; half: boolean; reason: string }

const TYPES: { type: LeaveType; icon: typeof Palmtree; tone: string; hint: string }[] = [
  { type: 'Casual Leave', icon: Palmtree, tone: 'var(--gn-t1, var(--gn-primary))', hint: 'Personal work, travel, family' },
  { type: 'Sick Leave', icon: HeartPulse, tone: 'var(--gn-danger)', hint: 'Illness or medical visits' },
  { type: 'Comp-Off', icon: Repeat2, tone: 'var(--gn-t3, var(--gn-success))', hint: 'For extra days you worked' },
];
const REASONS: Record<LeaveType, string[]> = {
  'Casual Leave': ['I would like to request leave due to personal reasons. Kindly approve my request.', 'Attending a family function. Kindly approve my request.', 'Travelling to my hometown. Kindly approve my request.'],
  'Sick Leave': ['Unable to work today due to fever.', 'Unable to work today due to stomach pain.', 'Doctor appointment and rest advised.'],
  'Comp-Off': ['Compensatory off for working on a weekend.', 'Compensatory off for working on a public holiday.'],
};
/* ---------- Page ---------- */
export default function ApplyLeavePage() {
  const { user } = useAuth();
  const isEmployee = user?.role === 'EMPLOYEE';
  const isAdmin = user?.role === 'ADMIN';
  const [rows, setRows] = useState<LeaveRow[]>([]);
  const [balance, setBalance] = useState<WorkforceRecord | null>(null);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [quick, setQuick] = useState('');
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  const [pick, setPick] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<'' | 'pending' | 'approved' | 'rejected'>('');
  const [typeFocus, setTypeFocus] = useState<LeaveType | ''>('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const region = (() => { try { return localStorage.getItem('gnspider-holiday-region') || 'India South'; } catch { return 'India South'; } })();

  const load = async () => {
    try {
      const [requests, balances] = await Promise.all([workforceApi.leaveRequests(), workforceApi.leaveBalances()]);
      setRows(requests.map((r) => ({
        id: Number(r.id), employeeId: String(r.employeeId ?? ''), employeeName: String(r.employeeName ?? ''),
        start: String(r.startDate ?? '').slice(0, 10), end: String(r.endDate ?? r.startDate ?? '').slice(0, 10), type: String(r.leaveType ?? ''),
        days: Number.parseFloat(String(r.numberOfDays ?? '0')) || 0, reason: String(r.reason ?? ''), status: String(r.status ?? 'Request Pending'),
        opening: String(r.openingBalance ?? ''), closing: String(r.closingBalance ?? ''), nonPaid: String(r.nonPaidLeave ?? ''),
        available: String(r.leavesAvailable ?? ''), rejectReason: String(r.rejectReason ?? ''),
      })).sort((a, b) => b.start.localeCompare(a.start)));
      setBalance(balances.find((b) => String(b.employeeId ?? '').trim().toLowerCase() === (user?.id ?? '').toLowerCase()) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load your leave requests.');
    } finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const y = new Date().getFullYear();
    Promise.all([holidayApi.list(y, region), holidayApi.list(y + 1, region)]).then(([a, b]) => setHolidays([...a, ...b])).catch(() => setHolidays([]));
  }, [region]);

  const holidayMap = useMemo(() => new Map(holidays.map((h) => [String(h.date).slice(0, 10), h.name])), [holidays]);
  const mine = useMemo(() => rows.filter((r) => r.employeeId.toLowerCase() === (user?.id ?? '').toLowerCase()), [rows, user?.id]);
  const scope = isEmployee ? mine : rows;
  const balanceOf = (t: LeaveType) => (t === 'Casual Leave' ? Number(balance?.casualLeave ?? 0) : t === 'Sick Leave' ? Number(balance?.sickLeave ?? 0) : 0);
  const pending = scope.filter((r) => isPending(r.status));
  const year = new Date().getFullYear();
  const takenThisYear = scope.filter((r) => !isRejected(r.status) && r.start.startsWith(String(year))).reduce((s, r) => s + r.days, 0);

  /** Leave days per calendar date, for the month view. */
  const byDate = useMemo(() => {
    const m = new Map<string, LeaveRow>();
    scope.forEach((r) => eachDay(r.start, r.end).forEach((d) => { if (!m.has(d) || isRejected(m.get(d)!.status)) m.set(d, r); }));
    return m;
  }, [scope]);

  /** Long-weekend ideas: holidays next to a weekend where 1–2 leave days unlock a longer break. */
  const ideas = useMemo(() => {
    const out: { label: string; start: string; end: string; leave: string[]; off: number; holiday: string }[] = [];
    const today = todayIso();
    [...holidayMap.entries()].filter(([d]) => d >= today && d <= addDays(today, 150)).sort().forEach(([d, name]) => {
      const g = parse(d).getDay();
      let leave: string[] = [];
      if (g === 2) leave = [addDays(d, -1)]; else if (g === 4) leave = [addDays(d, 1)]; else if (g === 3) leave = [addDays(d, 1), addDays(d, 2)];
      leave = leave.filter((x) => !holidayMap.has(x) && !isWeekend(x) && !byDate.has(x));
      if (!leave.length) return;
      const all = [d, ...leave].sort();
      let s = all[0]; let e = all[all.length - 1];
      while (isWeekend(addDays(s, -1)) || holidayMap.has(addDays(s, -1))) s = addDays(s, -1);
      while (isWeekend(addDays(e, 1)) || holidayMap.has(addDays(e, 1))) e = addDays(e, 1);
      out.push({ label: name, start: leave[0], end: leave[leave.length - 1], leave, off: eachDay(s, e).length, holiday: d });
    });
    return out.slice(0, 3);
  }, [holidayMap, byDate]);

  const upcoming = [...holidayMap.entries()].filter(([d]) => d >= todayIso()).sort().slice(0, 4);
  const shown = scope.filter((r) => (!typeFocus || r.type === typeFocus)
    && (focus === 'pending' ? isPending(r.status) : focus === 'rejected' ? isRejected(r.status) : focus === 'approved' ? !isPending(r.status) && !isRejected(r.status) : true));
  const editable = (r: LeaveRow) => isPending(r.status) && (isAdmin || (isEmployee && r.employeeId.toLowerCase() === (user?.id ?? '').toLowerCase()));
  const editList = shown.filter(editable);
  const parsed = understand(quick);

  const openNew = (patch: Partial<Draft> = {}) => {
    if (!isEmployee) { setNotice('Leave is applied from an employee login. Admins can review and correct pending requests below.'); return; }
    setDraft({ type: 'Casual Leave', start: todayIso(), end: todayIso(), half: false, reason: '', ...patch });
  };
  const openEdit = (r: LeaveRow) => setDraft({ id: r.id, type: (TYPES.find((t) => t.type === r.type)?.type ?? 'Casual Leave'), start: r.start, end: r.end, half: r.days === 0.5, reason: r.reason });

  /* Calendar grid */
  const [cy, cm] = month.split('-').map(Number);
  const first = new Date(cy, cm - 1, 1);
  const cells: (string | null)[] = [...Array((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(cy, cm, 0).getDate() }, (_, i) => isoOf(new Date(cy, cm - 1, i + 1)))];
  const shiftMonth = (n: number) => { const d = new Date(cy, cm - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };
  const inPick = (d: string) => !!pick && !!hover && d >= (pick < hover ? pick : hover) && d <= (pick < hover ? hover : pick);
  const clickDay = (d: string) => {
    if (!isEmployee) return;
    // Days already over cannot be applied for.
    if (d < todayIso()) return;
    if (byDate.has(d) && !isRejected(byDate.get(d)!.status)) { const r = byDate.get(d)!; if (editable(r)) openEdit(r); return; }
    if (!pick) { setPick(d); setHover(d); return; }
    const [a, b] = pick <= d ? [pick, d] : [d, pick];
    setPick(null); setHover(null);
    openNew({ start: a, end: b });
  };

  const columns: Column<LeaveRow>[] = [
    ...(isEmployee ? [] : [{ key: 'employee', label: 'Employee', value: (r: LeaveRow) => r.employeeName, render: (r: LeaveRow) => <Box><Box sx={{ fontWeight: 800 }}>{r.employeeName || '—'}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.employeeId || 'No ID'}</Box></Box> } as Column<LeaveRow>]),
    { key: 'dates', label: 'Dates', value: (r) => r.start, render: (r) => <Box sx={{ whiteSpace: 'nowrap' }}><Box sx={{ fontWeight: 800 }}>{r.start === r.end ? fmt(r.start) : `${fmt(r.start, false)} → ${fmt(r.end)}`}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{dow(r.start)}{r.start !== r.end ? ` – ${dow(r.end)}` : ''}</Box></Box> },
    { key: 'type', label: 'Leave type', value: (r) => r.type, render: (r) => { const t = TYPES.find((x) => x.type === r.type); const I = t?.icon ?? CalendarDays; return <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, fontWeight: 750 }}><Box sx={{ width: 28, height: 28, borderRadius: '9px', display: 'grid', placeItems: 'center', color: '#fff', bgcolor: t?.tone ?? 'var(--gn-primary)' }}><I size={14} /></Box>{r.type}</Box>; } },
    { key: 'reason', label: 'Reason', value: (r) => r.reason, long: true, width: 300 },
    { key: 'days', label: 'Days', value: (r) => r.days, align: 'center', render: (r) => <Box sx={{ fontWeight: 800 }}>{r.days === 0.5 ? '½' : r.days}</Box> },
    { key: 'balance', label: 'Balance', value: (r) => r.closing, render: (r) => (r.opening || r.closing ? <Box sx={{ whiteSpace: 'nowrap', fontWeight: 700 }}>{r.opening || '—'} <Box component="span" sx={{ color: 'var(--gn-text-muted)' }}>→</Box> {r.closing || '—'}</Box> : '—') },
    { key: 'nonpaid', label: 'Non-paid', value: (r) => r.nonPaid, align: 'center', render: (r) => (Number(r.nonPaid) > 0 ? <Box sx={{ color: 'var(--gn-danger)', fontWeight: 800 }}>{r.nonPaid}</Box> : '—') },
    { key: 'status', label: 'Status', value: (r) => r.status, render: (r) => <Tooltip title={r.rejectReason ? `Reason: ${r.rejectReason}` : ''}><span><StatusChip label={r.status} /></span></Tooltip> },
    { key: 'available', label: 'Leaves available', value: (r) => r.available, hidden: true },
    { key: 'reject', label: 'Reject reason', value: (r) => r.rejectReason, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={CalendarPlus} title="Apply leave" subtitle={isEmployee ? `${pending.length} pending · ${takenThisYear} day${takenThisYear === 1 ? '' : 's'} requested in ${year}` : `All employees · ${pending.length} requests pending`}
        actions={isEmployee ? <Button variant="contained" startIcon={<CalendarPlus size={17} />} onClick={() => openNew()}>New leave request</Button> : undefined}>
        {isEmployee && (
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, maxWidth: 780, height: 54, pl: 1, pr: 0.8, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow)' }}>
              <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: '11px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)' }}><Wand2 size={18} /></Box>
              <InputBase value={quick} onChange={(e) => setQuick(e.target.value)} fullWidth placeholder="Just type it — “sick leave tomorrow” or “casual leave 24 dec to 26 dec for family function”"
                onKeyDown={(e) => { if (e.key === 'Enter' && parsed) { openNew(parsed); setQuick(''); } }} inputProps={{ 'aria-label': 'Describe your leave' }} sx={{ fontSize: 15 }} />
              {parsed && <Button variant="contained" size="small" onClick={() => { openNew(parsed); setQuick(''); }} endIcon={<ChevronRight size={15} />}>Fill form</Button>}
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.8, mt: 1.2, minHeight: 30 }}>
              {parsed ? (
                <>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: 'var(--gn-ph-sub)', display: 'flex', alignItems: 'center', gap: 0.5 }}><Sparkles size={13} /> Understood as</Typography>
                  {parsed.chips.map((c) => <Box key={c} sx={{ px: 1.2, py: 0.4, borderRadius: '99px', bgcolor: 'var(--gn-surface)', color: 'var(--gn-text)', fontSize: 12.5, fontWeight: 700, boxShadow: 'var(--gn-shadow-sm)' }}>{c}</Box>)}
                  <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-ph-sub)' }}>· press Enter</Typography>
                </>
              ) : (
                <>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-ph-sub)' }}>Try:</Typography>
                  {['sick leave today', 'half day tomorrow', 'casual leave next friday for 3 days'].map((ex) => (
                    <Box key={ex} component="button" type="button" onClick={() => setQuick(ex)} sx={{ px: 1.2, py: 0.4, border: '1px solid rgba(255,255,255,.5)', borderRadius: '99px', bgcolor: 'rgba(255,255,255,.18)', color: 'var(--gn-ph-title)', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>{ex}</Box>
                  ))}
                </>
              )}
            </Box>
          </Box>
        )}
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      {/* Balances & insights */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        {isEmployee && balance ? TYPES.slice(0, 2).map(({ type, icon, tone }) => (
          <InsightCard key={type} icon={icon} tone={tone} title={`${balanceOf(type)} ${type.toLowerCase()} left`} detail={`Click to view ${type.toLowerCase()} requests · ${type === 'Casual Leave' ? 'plan ahead' : 'for health days'}`} active={typeFocus === type} onClick={() => setTypeFocus((current) => current === type ? '' : type)}>
            <Box sx={{ mt: 1, height: 6, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${Math.min(100, (balanceOf(type) / Math.max(1, Number(balance?.total ?? 15))) * 100)}%`, height: '100%', bgcolor: tone, borderRadius: 9 }} /></Box>
          </InsightCard>
        )) : (
          <>
            <InsightCard icon={CalendarDays} tone="var(--gn-primary)" title={`${scope.length} requests`} detail={isEmployee ? 'No leave balance found for your ID' : 'Across all employees'} />
            <InsightCard icon={Clock} tone="var(--gn-t4, var(--gn-primary))" title={`${scope.filter((r) => r.start >= todayIso() && !isRejected(r.status)).length} upcoming`} detail="Starting today or later" />
          </>
        )}
        <InsightCard icon={Hourglass} tone="var(--gn-warning)" title={`${pending.length} waiting for approval`} detail={pending.length ? `Oldest from ${fmt([...pending].sort((a, b) => a.start.localeCompare(b.start))[0].start)}` : 'Nothing pending'} active={focus === 'pending'} onClick={() => setFocus((f) => (f === 'pending' ? '' : 'pending'))} />
        <InsightCard icon={X} tone="var(--gn-danger)" title={`${scope.filter((r) => isRejected(r.status)).length} rejected`} detail="Hover the status to see why" active={focus === 'rejected'} onClick={() => setFocus((f) => (f === 'rejected' ? '' : 'rejected'))} />
      </Box>

      {/* Calendar + smart planner */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.5fr 1fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.4 }}>
            <Typography sx={{ ...panelTitle, mb: 0 }}><CalendarDays size={14} /> {isEmployee ? 'Your calendar · click two days to apply' : 'Team leave calendar'}</Typography>
            <Box sx={{ flex: 1 }} />
            <IconButton size="small" onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size={18} /></IconButton>
            <Typography sx={{ minWidth: 130, textAlign: 'center', fontWeight: 800 }}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Typography>
            <IconButton size="small" onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size={18} /></IconButton>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.6 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <Typography key={d} sx={{ textAlign: 'center', fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)', pb: 0.4 }}>{d}</Typography>)}
            {cells.map((d, i) => {
              if (!d) return <Box key={`e${i}`} />;
              const leave = byDate.get(d); const hol = holidayMap.get(d); const wknd = isWeekend(d); const sel = inPick(d); const today = d === todayIso(); const past = d < todayIso();
              const tone = leave ? toneOfStatus(leave.status) : '';
              return (
                <Tooltip key={d} title={hol ? hol : leave ? `${leave.type} · ${leave.status}${isEmployee ? '' : ` · ${leave.employeeName}`}` : wknd ? 'Weekend' : past ? 'This day is over — leave cannot be applied' : isEmployee ? (pick ? 'Click to finish the range' : 'Click to start a leave range') : ''}>
                  <Box component="button" type="button" disabled={past && isEmployee} onClick={() => clickDay(d)} onMouseEnter={() => pick && !past && setHover(d)}
                    sx={{ position: 'relative', height: { xs: 46, md: 54 }, p: 0.6, border: '1.5px solid', borderColor: today ? 'var(--gn-primary)' : sel ? 'var(--gn-primary)' : 'transparent', borderRadius: '12px', fontFamily: 'inherit', textAlign: 'left', cursor: isEmployee ? (past ? 'not-allowed' : 'pointer') : 'default', opacity: past && !leave && !hol ? 0.45 : 1,
                      bgcolor: sel ? 'var(--gn-primary-soft)' : leave ? `color-mix(in srgb, ${tone} 16%, var(--gn-surface))` : hol ? 'color-mix(in srgb, var(--gn-pink, #ec4899) 12%, var(--gn-surface))' : wknd ? 'var(--gn-surface-2)' : 'var(--gn-surface)',
                      color: wknd && !leave ? 'var(--gn-text-muted)' : 'var(--gn-text)', '&:hover': isEmployee && !past ? { borderColor: 'var(--gn-primary)' } : undefined }}>
                    <Typography sx={{ fontSize: 13, fontWeight: today ? 900 : 700 }}>{Number(d.slice(8))}</Typography>
                    {leave && <Box sx={{ position: 'absolute', left: 6, right: 6, bottom: 6, height: 5, borderRadius: 9, bgcolor: tone }} />}
                    {hol && !leave && <CalendarHeart size={13} style={{ position: 'absolute', right: 6, bottom: 6, color: 'var(--gn-pink, #ec4899)' }} />}
                  </Box>
                </Tooltip>
              );
            })}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.6, mt: 1.4, fontSize: 12, fontWeight: 700, color: 'var(--gn-text-3)' }}>
            {[['var(--gn-success)', 'Approved'], ['var(--gn-warning)', 'Pending'], ['var(--gn-danger)', 'Rejected'], ['var(--gn-pink, #ec4899)', 'Holiday']].map(([c, l]) => <Box key={l} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}><Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: c }} />{l}</Box>)}
            {pick && <Box component="button" type="button" onClick={() => { setPick(null); setHover(null); }} sx={{ ml: 'auto', border: 0, bgcolor: 'transparent', color: 'var(--gn-primary-strong)', fontFamily: 'inherit', fontWeight: 800, cursor: 'pointer' }}>Cancel selection</Box>}
          </Box>
        </Box>

        <Box sx={{ ...panelSx, background: 'linear-gradient(160deg, color-mix(in srgb, var(--gn-primary) 10%, var(--gn-surface)), var(--gn-surface))' }}>
          <Typography sx={panelTitle}><Sparkles size={14} /> Smart planner</Typography>
          {ideas.length ? (
            <>
              <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-2)', fontWeight: 600, mb: 1.4 }}>Long breaks hiding in the {region} holiday calendar:</Typography>
              <Box sx={{ display: 'grid', gap: 1 }}>
                {ideas.map((idea) => (
                  <Box key={idea.holiday} component="button" type="button" onClick={() => openNew({ start: idea.start, end: idea.end, type: 'Casual Leave', reason: `Planned leave around ${idea.label}. Kindly approve my request.` })} disabled={!isEmployee}
                    sx={{ display: 'flex', alignItems: 'center', gap: 1.4, p: 1.4, borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: isEmployee ? 'pointer' : 'default', '&:hover': isEmployee ? { borderColor: 'var(--gn-primary)', transform: 'translateY(-1px)' } : undefined, transition: 'all .15s' }}>
                    <Box sx={{ width: 48, flexShrink: 0, textAlign: 'center', py: 0.6, borderRadius: '12px', color: '#fff', background: 'var(--gn-gradient)' }}>
                      <Typography sx={{ fontSize: 20, fontWeight: 900, lineHeight: 1 }}>{idea.off}</Typography><Typography sx={{ fontSize: 10, fontWeight: 800 }}>DAYS OFF</Typography>
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography noWrap sx={{ fontWeight: 800, fontSize: 14 }}>{idea.label} · {fmt(idea.holiday, false)}</Typography>
                      <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)', fontWeight: 600 }}>Take {idea.leave.length} day{idea.leave.length > 1 ? 's' : ''}: {idea.leave.map((d) => `${dow(d)} ${fmt(d, false)}`).join(', ')}</Typography>
                    </Box>
                    {isEmployee && <ChevronRight size={16} color="var(--gn-text-3)" />}
                  </Box>
                ))}
              </Box>
            </>
          ) : (
            <>
              <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-2)', fontWeight: 600, mb: 1.4 }}>No bridge days needed soon — upcoming {region} holidays:</Typography>
              <Box sx={{ display: 'grid', gap: 0.8 }}>
                {upcoming.map(([d, name]) => {
                  const g = parse(d).getDay();
                  const note = g === 5 || g === 1 ? '3-day weekend' : g === 0 || g === 6 ? 'Falls on a weekend' : 'Midweek break';
                  return (
                    <Box key={d} sx={{ display: 'flex', alignItems: 'center', gap: 1.2, p: 1.1, borderRadius: '14px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)' }}>
                      <Box sx={{ width: 42, flexShrink: 0, textAlign: 'center', py: 0.4, borderRadius: '10px', bgcolor: 'color-mix(in srgb, var(--gn-pink, #ec4899) 14%, var(--gn-surface))', color: 'var(--gn-pink, #ec4899)' }}>
                        <Typography sx={{ fontSize: 17, fontWeight: 900, lineHeight: 1.1 }}>{Number(d.slice(8))}</Typography><Typography sx={{ fontSize: 10, fontWeight: 800 }}>{parse(d).toLocaleDateString(undefined, { month: 'short' }).toUpperCase()}</Typography>
                      </Box>
                      <Box sx={{ minWidth: 0 }}><Typography noWrap sx={{ fontWeight: 800, fontSize: 13.5 }}>{name}</Typography><Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>{dow(d)} · {note}</Typography></Box>
                    </Box>
                  );
                })}
                {!upcoming.length && <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>No published holidays ahead. Pick dates on the calendar or type what you need above.</Typography>}
              </Box>
            </>
          )}
          {isEmployee && balance && (
            <Box sx={{ mt: 2, p: 1.4, borderRadius: '14px', bgcolor: 'var(--gn-surface)', border: '1px dashed var(--gn-border-strong)' }}>
              <Typography sx={{ fontSize: 13, fontWeight: 700, color: 'var(--gn-text-2)' }}>
                {balanceOf('Casual Leave') + balanceOf('Sick Leave') <= 3 ? '⚠ Your balance is running low — extra days will be counted as non-paid.' : `You have ${balanceOf('Casual Leave') + balanceOf('Sick Leave')} paid days left in total.`}
              </Typography>
            </Box>
          )}
        </Box>
      </Box>

      <Typography sx={{ ...panelTitle, mb: 1.2 }}><Clock size={14} /> {isEmployee ? 'My leave history' : 'Leave requests'}</Typography>
      <DataTable rows={shown} columns={columns} loading={loading} exportName="leave-requests" getKey={(r) => String(r.id)}
        filters={[{ key: 'type', label: 'Leave type', value: (r) => r.type }, { key: 'status', label: 'Status', value: (r) => r.status }]}
        dateFilter={{ label: 'Start date', value: (r) => r.start }}
        searchPlaceholder={isEmployee ? 'Search reason or type…' : 'Search employee, reason or type…'}
        rowActions={(r) => editable(r) ? <Tooltip title="Edit request"><IconButton size="small" onClick={() => openEdit(r)} aria-label="Edit leave request"><Pencil size={16} /></IconButton></Tooltip> : null}
        emptyTitle={focus || typeFocus ? 'Nothing in this group' : 'No leave requests yet'}
        emptyHint={typeFocus ? `No ${typeFocus.toLowerCase()} requests found. Click the selected balance card again to show all leave requests.` : isEmployee && !focus ? 'Type what you need in the box above, or click two days on the calendar.' : undefined} />

      {draft && (
        <LeaveDialog key={draft.id ?? 'new'} draft={draft} rows={scope} editList={editList} holidays={holidayMap} balanceOf={balanceOf} hasBalance={!!balance}
          onClose={() => setDraft(null)} onNavigate={(r) => openEdit(r)}
          onSaved={async (msg) => { setDraft(null); setNotice(msg); setLoading(true); await load(); }} />
      )}
    </>
  );
}

/* ---------------- Apply / edit dialog ---------------- */
interface DialogProps {
  draft: Draft; rows: LeaveRow[]; editList: LeaveRow[]; holidays: Map<string, string>; balanceOf: (t: LeaveType) => number; hasBalance: boolean;
  onClose: () => void; onNavigate: (r: LeaveRow) => void; onSaved: (msg: string) => void | Promise<void>;
}

function LeaveDialog({ draft, rows, editList, holidays, balanceOf, hasBalance, onClose, onNavigate, onSaved }: DialogProps) {
  const [d, setD] = useState<Draft>(draft);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const isEdit = draft.id != null;
  const original = rows.find((r) => r.id === draft.id);
  const idx = editList.findIndex((r) => r.id === draft.id);
  const prev = idx > 0 ? editList[idx - 1] : undefined;
  const next = idx >= 0 && idx < editList.length - 1 ? editList[idx + 1] : undefined;
  const set = (p: Partial<Draft>) => setD((x) => {
    const n = { ...x, ...p };
    if (n.end < n.start) n.end = n.start;
    if (n.start !== n.end) n.half = false;
    return n;
  });

  const range = eachDay(d.start, d.end);
  const skipped = range.filter((x) => isWeekend(x) || holidays.has(x));
  const working = range.length - skipped.length;
  const days = d.half ? 0.5 : working;
  // An existing request keeps the balance it was filed against; a new one starts from today's balance.
  const opening = isEdit && original && original.type === d.type && original.opening !== '' && !Number.isNaN(Number(original.opening)) ? Number(original.opening) : balanceOf(d.type);
  const paid = d.type === 'Comp-Off' || !hasBalance ? days : Math.min(days, Math.max(0, opening));
  const nonPaid = d.type === 'Comp-Off' || !hasBalance ? 0 : Math.max(0, days - paid);
  const closing = d.type === 'Comp-Off' || !hasBalance ? opening : opening - paid;
  const overlaps = rows.filter((r) => r.id !== draft.id && !isRejected(r.status) && r.start <= d.end && r.end >= d.start);
  // A new request starts today or later. An existing request keeps its own start date as the earliest allowed.
  const earliest = isEdit && original && original.start < todayIso() ? original.start : todayIso();
  const pastStart = d.start < earliest;
  const notice = pastStart ? 'Leave cannot be applied for a past date. Choose today or a later date.' : d.type === 'Casual Leave' && d.start <= addDays(todayIso(), 1) ? 'Short notice — a clear reason helps your manager approve quickly.' : '';
  const valid = !!d.start && !!d.end && !pastStart && days > 0 && d.reason.trim().length >= 5 && !overlaps.length;
  const changed = JSON.stringify(d) !== JSON.stringify(draft);

  const save = async (then?: LeaveRow) => {
    if (!valid) return;
    setSaving(true); setErr('');
    const body = { startDate: d.start, endDate: d.end, leaveType: d.type, numberOfDays: String(days), reason: d.reason.trim(), nonPaidLeave: String(nonPaid), openingBalance: d.type === 'Comp-Off' ? '' : String(opening), closingBalance: d.type === 'Comp-Off' ? '' : String(closing) };
    try {
      if (isEdit) await workforceApi.updateLeave(draft.id!, body); else await workforceApi.submitLeave(body);
      if (then) { await onSaved(''); onNavigate(then); } else await onSaved(isEdit ? 'Leave request updated.' : `Leave request sent for ${days} day${days === 1 ? '' : 's'} — your manager has been asked to approve it.`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Unable to save the request.'); }
    finally { setSaving(false); }
  };
  const withdraw = async () => {
    setSaving(true); setErr('');
    try { await workforceApi.cancelLeave(draft.id!); await onSaved('Leave request withdrawn.'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Unable to withdraw the request.'); setSaving(false); }
  };
  const go = (target?: LeaveRow) => { if (!target) return; if (changed && valid) void save(target); else onNavigate(target); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void save();
      if (e.altKey && e.key === 'ArrowRight') go(next);
      if (e.altKey && e.key === 'ArrowLeft') go(prev);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const label = (t: string) => <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.8 }}>{t}</Typography>;
  const chip = (active: boolean) => ({ px: 1.3, py: 0.55, borderRadius: '99px', border: '1.5px solid', borderColor: active ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: active ? 'var(--gn-primary-soft)' : 'var(--gn-surface)', color: active ? 'var(--gn-primary-strong)' : 'var(--gn-text-2)', fontFamily: 'inherit', fontWeight: 750, fontSize: 12.5, cursor: 'pointer' });
  const nextMonday = (() => { let x = addDays(todayIso(), 1); while (parse(x).getDay() !== 1) x = addDays(x, 1); return x; })();

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: '24px', overflow: 'hidden' } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, px: 3, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
        <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.22)' }}>{isEdit ? <Pencil size={20} /> : <CalendarPlus size={22} />}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 19, fontWeight: 800 }}>{isEdit ? 'Edit leave request' : 'Apply leave'}</Typography>
          <Typography noWrap sx={{ fontSize: 13, opacity: 0.92 }}>{isEdit ? `Pending request ${idx + 1} of ${editList.length}${original?.employeeName ? ` · ${original.employeeName}` : ''}` : 'Days, balance and non-paid leave are worked out for you'}</Typography>
        </Box>
        {isEdit && editList.length > 1 && <>
          <Tooltip title="Previous request (Alt ←)"><span><IconButton disabled={!prev || saving} onClick={() => go(prev)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronLeft size={18} /></IconButton></span></Tooltip>
          <Tooltip title="Next request (Alt →)"><span><IconButton disabled={!next || saving} onClick={() => go(next)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronRight size={18} /></IconButton></span></Tooltip>
        </>}
        <IconButton onClick={onClose} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
      </Box>

      <Box sx={{ p: 3, display: 'grid', gap: 2.4, maxHeight: '68vh', overflow: 'auto' }}>
        {err && <Alert severity="error" onClose={() => setErr('')}>{err}</Alert>}
        <Box>{label('Leave type')}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' }, gap: 1.2 }}>
            {TYPES.map(({ type, icon: I, tone, hint }) => {
              const active = d.type === type;
              return (
                <Box key={type} component="button" type="button" onClick={() => set({ type })}
                  sx={{ display: 'flex', alignItems: 'center', gap: 1.2, p: 1.4, borderRadius: '16px', border: '2px solid', borderColor: active ? tone : 'var(--gn-border)', bgcolor: active ? `color-mix(in srgb, ${tone} 10%, var(--gn-surface))` : 'var(--gn-surface)', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer', transition: 'all .15s' }}>
                  <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: '12px', display: 'grid', placeItems: 'center', color: '#fff', bgcolor: tone }}><I size={18} /></Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 800, fontSize: 14 }}>{type}</Typography>
                    <Typography noWrap sx={{ fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>{type === 'Comp-Off' || !hasBalance ? hint : `${balanceOf(type)} left · ${hint.split(',')[0]}`}</Typography>
                  </Box>
                  {active && <Check size={17} style={{ marginLeft: 'auto', color: tone, flexShrink: 0 }} />}
                </Box>
              );
            })}
          </Box>
        </Box>

        <Box>
          {label('When')}
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2 }}>
            <TextField type="date" size="small" value={d.start} onChange={(e) => set({ start: e.target.value })} slotProps={{ htmlInput: { 'aria-label': 'Start date', min: earliest } }} />
            <ChevronRight size={16} color="var(--gn-text-3)" />
            <TextField type="date" size="small" value={d.end} onChange={(e) => set({ end: e.target.value })} slotProps={{ htmlInput: { 'aria-label': 'End date', min: d.start } }} />
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4, ml: { sm: 1 } }}>
              <Switch size="small" checked={d.half} disabled={d.start !== d.end} onChange={(e) => set({ half: e.target.checked })} slotProps={{ input: { 'aria-label': 'Half day' } }} />
              <Typography sx={{ fontWeight: 750, fontSize: 13.5, color: d.start !== d.end ? 'var(--gn-text-muted)' : 'var(--gn-text)' }}>Half day</Typography>
            </Box>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 1.2 }}>
            {([['Today', todayIso(), todayIso()], ['Tomorrow', addDays(todayIso(), 1), addDays(todayIso(), 1)], ['Next Monday', nextMonday, nextMonday], ['Next week (Mon–Fri)', nextMonday, addDays(nextMonday, 4)]] as const).map(([l, a, b]) => (
              <Box key={l} component="button" type="button" onClick={() => set({ start: a, end: b })} sx={chip(d.start === a && d.end === b)}>{l}</Box>
            ))}
          </Box>
        </Box>

        {/* Smart summary */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', sm: 'repeat(4,1fr)' }, gap: 1.2 }}>
          {[
            ['Leave days', d.half ? '½' : String(days), skipped.length ? `${skipped.length} day${skipped.length > 1 ? 's' : ''} not counted` : `${range.length} calendar day${range.length > 1 ? 's' : ''}`, 'var(--gn-primary)'],
            ['Opening balance', d.type === 'Comp-Off' || !hasBalance ? '—' : String(opening), d.type === 'Comp-Off' ? 'Not deducted' : d.type, 'var(--gn-text)'],
            ['Closing balance', d.type === 'Comp-Off' || !hasBalance ? '—' : String(closing), 'After this request', closing <= 1 && d.type !== 'Comp-Off' && hasBalance ? 'var(--gn-warning)' : 'var(--gn-success)'],
            ['Non-paid', String(nonPaid), nonPaid ? 'Beyond your balance' : 'All days paid', nonPaid ? 'var(--gn-danger)' : 'var(--gn-text-3)'],
          ].map(([l, v, s, c]) => (
            <Box key={l} sx={{ p: 1.4, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
              <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{l}</Typography>
              <Typography sx={{ fontSize: 24, fontWeight: 900, color: c, lineHeight: 1.2 }}>{v}</Typography>
              <Typography noWrap sx={{ fontSize: 12, fontWeight: 600, color: 'var(--gn-text-3)' }}>{s}</Typography>
            </Box>
          ))}
        </Box>
        {(skipped.length > 0 || overlaps.length > 0 || notice || nonPaid > 0) && (
          <Box sx={{ display: 'grid', gap: 0.8 }}>
            {skipped.length > 0 && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 650, color: 'var(--gn-text-2)' }}><Sparkles size={14} color="var(--gn-primary)" />Not counted: {skipped.slice(0, 5).map((x) => holidays.get(x) ? `${holidays.get(x)} (${fmt(x, false)})` : `${dow(x)} ${fmt(x, false)}`).join(', ')}{skipped.length > 5 ? '…' : ''}</Box>}
            {overlaps.map((o) => <Box key={o.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 750, color: 'var(--gn-danger)' }}><AlertTriangle size={14} />Overlaps your {o.type.toLowerCase()} on {o.start === o.end ? fmt(o.start) : `${fmt(o.start, false)} – ${fmt(o.end)}`} ({o.status})</Box>)}
            {nonPaid > 0 && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 750, color: 'var(--gn-danger)' }}><AlertTriangle size={14} />{nonPaid} day{nonPaid > 1 ? 's' : ''} will be non-paid. {d.type === 'Sick Leave' && balanceOf('Casual Leave') > 0 ? `You still have ${balanceOf('Casual Leave')} casual leave.` : ''}</Box>}
            {notice && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 650, color: 'var(--gn-warning)' }}><Clock size={14} />{notice}</Box>}
          </Box>
        )}

        <Box>
          {label('Reason')}
          <TextField multiline minRows={2} fullWidth value={d.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="Tell your manager why — a sentence is enough"
            helperText={`${d.reason.trim().length} characters${d.reason.trim().length < 5 ? ' · at least 5 needed' : ''}`} />
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 0.6 }}>
            {REASONS[d.type].map((r) => <Box key={r} component="button" type="button" onClick={() => set({ reason: r })} sx={{ ...chip(d.reason === r), maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.replace(' Kindly approve my request.', '')}</Box>)}
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        {isEdit && (confirmCancel
          ? <><Button color="error" variant="contained" size="small" onClick={() => void withdraw()} disabled={saving} startIcon={<Trash2 size={15} />}>Yes, withdraw</Button><Button size="small" onClick={() => setConfirmCancel(false)}>Keep it</Button></>
          : <Button color="error" size="small" startIcon={<Trash2 size={15} />} onClick={() => setConfirmCancel(true)}>Withdraw request</Button>)}
        <Typography sx={{ display: { xs: 'none', md: 'block' }, ml: 1, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>Ctrl+Enter to {isEdit ? 'save' : 'send'}</Typography>
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" onClick={onClose}>Cancel</Button>
        {isEdit && next && <Button variant="outlined" disabled={!valid || saving} onClick={() => void save(next)} endIcon={<ChevronRight size={16} />}>Save &amp; next</Button>}
        <Button variant="contained" disabled={!valid || saving} onClick={() => void save()} startIcon={saving ? <CircularProgress size={15} color="inherit" /> : isEdit ? <Check size={16} /> : <Send size={16} />}>{isEdit ? 'Save changes' : 'Send request'}</Button>
      </Box>
    </Dialog>
  );
}
