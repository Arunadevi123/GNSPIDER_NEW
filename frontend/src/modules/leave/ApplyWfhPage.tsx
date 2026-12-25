import { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Box, Button, CircularProgress, Dialog, IconButton, InputBase, Switch, TextField, Tooltip, Typography } from '@mui/material';
import {
  AlertTriangle, Briefcase, CalendarDays, Check, ChevronLeft, ChevronRight, Clock, Hourglass, House, Laptop, Pencil, Send,
  Sparkles, Trash2, TrendingUp, UserCheck, Wand2, X,
} from 'lucide-react';
import { holidayApi, projectApi, workforceApi, type AssignedProject, type HolidayRecord } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { addDays, dow, eachDay, fmt, isoOf, isPending, isRejected, isWeekend, pad, parse, todayIso, toneOfStatus, understand } from './leaveSmart';

interface WfhRow { id: number; employeeName: string; start: string; end: string; days: number; reason: string; project: string; manager: string; status: string; rejectReason: string }
interface LeaveSpan { start: string; end: string; type: string; status: string }
interface Draft { id?: number; start: string; end: string; half: boolean; project: string; reason: string }

const REASONS = [
  'I would like to request work from home due to personal reasons. Kindly approve my request.',
  'Not feeling well but able to work. Kindly approve work from home.',
  'Waiting for a home repair / delivery. Kindly approve work from home.',
  'Travelling — will work remotely. Kindly approve my request.',
];
const WEEKDAY_NAMES = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const isNoWfh = (p?: AssignedProject) => /^no$/i.test(String(p?.wfhEligible ?? '').trim());

export default function ApplyWfhPage() {
  const { user } = useAuth();
  const isEmployee = user?.role === 'EMPLOYEE';
  const isAdmin = user?.role === 'ADMIN';
  const [rows, setRows] = useState<WfhRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveSpan[]>([]);
  const [projects, setProjects] = useState<AssignedProject[]>([]);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [quick, setQuick] = useState('');
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  const [pick, setPick] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [focus, setFocus] = useState<'' | 'pending' | 'rejected' | 'month'>('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const region = (() => { try { return localStorage.getItem('gnspider-holiday-region') || 'India South'; } catch { return 'India South'; } })();

  const load = async () => {
    try {
      const data = await workforceApi.wfhRequests();
      setRows(data.map((r) => ({
        id: Number(r.id), employeeName: String(r.employeeName ?? ''), start: String(r.startDate ?? '').slice(0, 10), end: String(r.endDate ?? r.startDate ?? '').slice(0, 10),
        days: Number(r.numberOfDays ?? 0), reason: String(r.reason ?? ''), project: String(r.projectName ?? ''), manager: String(r.reportingManager ?? ''),
        status: String(r.status ?? 'Request Pending'), rejectReason: String(r.rejectReason ?? ''),
      })).sort((a, b) => b.start.localeCompare(a.start)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load WFH requests.');
    } finally { setLoading(false); }
  };
  useEffect(() => {
    void load();
    projectApi.selectable().then(setProjects).catch(() => setProjects([]));
    workforceApi.leaveRequests().then((l) => setLeaves(l.filter((x) => String(x.employeeId ?? '').toLowerCase() === (user?.id ?? '').toLowerCase())
      .map((x) => ({ start: String(x.startDate ?? '').slice(0, 10), end: String(x.endDate ?? x.startDate ?? '').slice(0, 10), type: String(x.leaveType ?? 'Leave'), status: String(x.status ?? '') })))).catch(() => setLeaves([]));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const y = new Date().getFullYear();
    Promise.all([holidayApi.list(y, region), holidayApi.list(y + 1, region)]).then(([a, b]) => setHolidays([...a, ...b])).catch(() => setHolidays([]));
  }, [region]);

  const holidayMap = useMemo(() => new Map(holidays.map((h) => [String(h.date).slice(0, 10), h.name])), [holidays]);
  const isMine = (r: WfhRow) => r.employeeName.trim().toLowerCase() === (user?.name ?? '').trim().toLowerCase();
  const scope = isEmployee ? rows.filter(isMine) : rows;
  const pending = scope.filter((r) => isPending(r.status));
  const thisMonth = todayIso().slice(0, 7);
  const monthDays = scope.filter((r) => !isRejected(r.status) && (r.start.startsWith(thisMonth) || r.end.startsWith(thisMonth))).reduce((s, r) => s + (r.days || 0.5), 0);
  const yearDays = scope.filter((r) => !isRejected(r.status) && r.start.startsWith(String(new Date().getFullYear()))).reduce((s, r) => s + (r.days || 0.5), 0);
  const manager = scope.find((r) => r.manager)?.manager ?? '';
  const reviewed = scope.filter((r) => !isPending(r.status)).length;
  const approvedCount = scope.filter((r) => !isPending(r.status) && !isRejected(r.status)).length;

  /** Which weekday this person works from home most — a gentle pattern insight. */
  const pattern = useMemo(() => {
    const count = new Array(7).fill(0);
    scope.filter((r) => !isRejected(r.status)).forEach((r) => eachDay(r.start, r.end).forEach((d) => { if (!isWeekend(d)) count[parse(d).getDay()] += 1; }));
    const total = count.reduce((a, b) => a + b, 0);
    const best = count.indexOf(Math.max(...count));
    return total >= 3 && count[best] / total >= 0.3 ? { day: WEEKDAY_NAMES[best], share: Math.round((count[best] / total) * 100) } : null;
  }, [scope]);
  const topProject = useMemo(() => {
    const m = new Map<string, number>();
    scope.forEach((r) => { if (r.project) m.set(r.project, (m.get(r.project) ?? 0) + 1); });
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  }, [scope]);

  const byDate = useMemo(() => {
    const m = new Map<string, { kind: 'wfh' | 'leave'; label: string; status: string; row?: WfhRow }>();
    leaves.filter((l) => !isRejected(l.status)).forEach((l) => eachDay(l.start, l.end).forEach((d) => m.set(d, { kind: 'leave', label: l.type, status: l.status })));
    scope.forEach((r) => eachDay(r.start, r.end).forEach((d) => { if (!m.has(d) || (m.get(d)!.kind === 'wfh' && isRejected(m.get(d)!.status))) m.set(d, { kind: 'wfh', label: isEmployee ? `WFH · ${r.project || 'no project'}` : `${r.employeeName} · WFH`, status: r.status, row: r }); }));
    return m;
  }, [scope, leaves, isEmployee]);

  const shown = scope.filter((r) => (focus === 'pending' ? isPending(r.status) : focus === 'rejected' ? isRejected(r.status) : focus === 'month' ? r.start.startsWith(thisMonth) || r.end.startsWith(thisMonth) : true));
  const editable = (r: WfhRow) => isPending(r.status) && (isAdmin || (isEmployee && isMine(r)));
  const editList = shown.filter(editable);
  const parsed = quick.trim() ? (() => {
    const u = understand(quick);
    const proj = projects.find((p) => p.projectName && ` ${quick.toLowerCase()} `.includes(` ${p.projectName.toLowerCase()} `));
    if (!u && !proj) return null;
    const chips = (u?.chips ?? []).filter((c) => !/leave|comp-off/i.test(c));
    if (proj?.projectName) chips.push(proj.projectName);
    return { start: u?.start, end: u?.end, half: u?.half, reason: u?.reason, project: proj?.projectName, chips };
  })() : null;
  const defaultProject = topProject || projects.find((p) => !isNoWfh(p))?.projectName || projects[0]?.projectName || '';

  const openNew = (patch: Partial<Draft> = {}) => {
    if (!isEmployee) { setNotice('WFH is requested from an employee login. Admins can review and correct pending requests below.'); return; }
    const clean = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<Draft>;
    setDraft({ start: todayIso(), end: todayIso(), half: false, project: defaultProject, reason: '', ...clean });
  };
  const openEdit = (r: WfhRow) => setDraft({ id: r.id, start: r.start, end: r.end, half: r.days === 0 && r.start === r.end, project: r.project, reason: r.reason });

  const [cy, cm] = month.split('-').map(Number);
  const first = new Date(cy, cm - 1, 1);
  const cells: (string | null)[] = [...Array((first.getDay() + 6) % 7).fill(null), ...Array.from({ length: new Date(cy, cm, 0).getDate() }, (_, i) => isoOf(new Date(cy, cm - 1, i + 1)))];
  const shiftMonth = (n: number) => { const d = new Date(cy, cm - 1 + n, 1); setMonth(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`); };
  const inPick = (d: string) => !!pick && !!hover && d >= (pick < hover ? pick : hover) && d <= (pick < hover ? hover : pick);
  const clickDay = (d: string) => {
    if (!isEmployee) return;
    // Days already over cannot be requested.
    if (d < todayIso()) return;
    const hit = byDate.get(d);
    if (hit?.row && !isRejected(hit.status)) { if (editable(hit.row)) openEdit(hit.row); return; }
    if (!pick) { setPick(d); setHover(d); return; }
    const [a, b] = pick <= d ? [pick, d] : [d, pick];
    setPick(null); setHover(null);
    openNew({ start: a, end: b });
  };

  const columns: Column<WfhRow>[] = [
    ...(isEmployee ? [] : [{ key: 'employee', label: 'Employee', value: (r: WfhRow) => r.employeeName, render: (r: WfhRow) => <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Avatar sx={{ width: 30, height: 30, fontSize: 11.5, fontWeight: 800, background: 'var(--gn-gradient)' }}>{initials(r.employeeName)}</Avatar><Box sx={{ fontWeight: 800 }}>{r.employeeName}</Box></Box> } as Column<WfhRow>]),
    { key: 'dates', label: 'Dates', value: (r) => r.start, render: (r) => <Box sx={{ whiteSpace: 'nowrap' }}><Box sx={{ fontWeight: 800 }}>{r.start === r.end ? fmt(r.start) : `${fmt(r.start, false)} → ${fmt(r.end)}`}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{dow(r.start)}{r.start !== r.end ? ` – ${dow(r.end)}` : ''}</Box></Box> },
    { key: 'reason', label: 'WFH reason', value: (r) => r.reason, long: true, width: 320 },
    { key: 'project', label: 'Project', value: (r) => r.project, render: (r) => (r.project ? <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, fontWeight: 750 }}><Briefcase size={14} color="var(--gn-primary)" />{r.project}</Box> : '—') },
    { key: 'days', label: 'Days', value: (r) => r.days, align: 'center', render: (r) => <Tooltip title={r.days === 0 ? 'Half day (stored as 0)' : ''}><Box sx={{ fontWeight: 800 }}>{r.days === 0 ? '½' : r.days}</Box></Tooltip> },
    { key: 'manager', label: 'Reporting manager', value: (r) => r.manager },
    { key: 'status', label: 'Status', value: (r) => r.status, render: (r) => <Tooltip title={r.rejectReason ? `Reason: ${r.rejectReason}` : ''}><span><StatusChip label={r.status} /></span></Tooltip> },
    { key: 'reject', label: 'Reject reason', value: (r) => r.rejectReason, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={House} title="Work from home" subtitle={isEmployee ? `${monthDays} WFH day${monthDays === 1 ? '' : 's'} this month · ${pending.length} pending${manager ? ` · approver ${manager}` : ''}` : `${scope.length} requests · ${pending.length} pending`}
        actions={isEmployee ? <Button variant="contained" startIcon={<Laptop size={17} />} onClick={() => openNew()}>Request WFH</Button> : undefined}>
        {isEmployee && (
          <Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, maxWidth: 780, height: 54, pl: 1, pr: 0.8, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow)' }}>
              <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: '11px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)' }}><Wand2 size={18} /></Box>
              <InputBase value={quick} onChange={(e) => setQuick(e.target.value)} fullWidth placeholder="Just type it — “wfh tomorrow” or “wfh next monday for 3 days due to home repair”"
                onKeyDown={(e) => { if (e.key === 'Enter' && parsed) { openNew(parsed); setQuick(''); } }} inputProps={{ 'aria-label': 'Describe your WFH' }} sx={{ fontSize: 15 }} />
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
                  {['wfh today', 'half day wfh tomorrow', 'wfh next monday for 3 days'].map((ex) => (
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

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={House} tone="var(--gn-primary)" title={`${monthDays} day${monthDays === 1 ? '' : 's'} this month`} detail={`${yearDays} in ${new Date().getFullYear()}`} active={focus === 'month'} onClick={() => setFocus((f) => (f === 'month' ? '' : 'month'))} />
        <InsightCard icon={Hourglass} tone="var(--gn-warning)" title={`${pending.length} waiting for approval`} detail={pending.length ? `Oldest from ${fmt([...pending].sort((a, b) => a.start.localeCompare(b.start))[0].start)}` : 'Nothing pending'} active={focus === 'pending'} onClick={() => setFocus((f) => (f === 'pending' ? '' : 'pending'))} />
        <InsightCard icon={X} tone="var(--gn-danger)" title={`${scope.filter((r) => isRejected(r.status)).length} rejected`} detail="Hover the status to see why" active={focus === 'rejected'} onClick={() => setFocus((f) => (f === 'rejected' ? '' : 'rejected'))} />
        <InsightCard icon={isEmployee ? UserCheck : TrendingUp} tone="var(--gn-success)" title={isEmployee ? (manager ? `Approver: ${manager}` : 'Approver set by HR') : `${new Set(scope.map((r) => r.employeeName)).size} people`} detail={isEmployee ? (topProject ? `Usually for ${topProject}` : 'Your reporting manager') : 'Have requested WFH'} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '1.5fr 1fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.4 }}>
            <Typography sx={{ ...panelTitle, mb: 0 }}><CalendarDays size={14} /> {isEmployee ? 'Your calendar · click two days to request' : 'Team WFH calendar'}</Typography>
            <Box sx={{ flex: 1 }} />
            <IconButton size="small" onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size={18} /></IconButton>
            <Typography sx={{ minWidth: 130, textAlign: 'center', fontWeight: 800 }}>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Typography>
            <IconButton size="small" onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size={18} /></IconButton>
          </Box>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 0.6 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <Typography key={d} sx={{ textAlign: 'center', fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)', pb: 0.4 }}>{d}</Typography>)}
            {cells.map((d, i) => {
              if (!d) return <Box key={`e${i}`} />;
              const hit = byDate.get(d); const hol = holidayMap.get(d); const wknd = isWeekend(d); const sel = inPick(d); const today = d === todayIso(); const past = d < todayIso();
              const tone = hit?.kind === 'leave' ? 'var(--gn-text-muted)' : hit ? toneOfStatus(hit.status) : '';
              return (
                <Tooltip key={d} title={hol ? hol : hit ? `${hit.label} · ${hit.status}` : wknd ? 'Weekend' : past ? 'This day is over — WFH cannot be requested' : isEmployee ? (pick ? 'Click to finish the range' : 'Click to start a WFH range') : ''}>
                  <Box component="button" type="button" disabled={past && isEmployee} onClick={() => clickDay(d)} onMouseEnter={() => pick && !past && setHover(d)}
                    sx={{ position: 'relative', height: { xs: 46, md: 54 }, p: 0.6, border: '1.5px solid', borderColor: today || sel ? 'var(--gn-primary)' : 'transparent', borderRadius: '12px', fontFamily: 'inherit', textAlign: 'left', cursor: isEmployee ? (past ? 'not-allowed' : 'pointer') : 'default', opacity: past && !hit && !hol ? 0.45 : 1,
                      bgcolor: sel ? 'var(--gn-primary-soft)' : hit ? `color-mix(in srgb, ${tone} 16%, var(--gn-surface))` : hol ? 'color-mix(in srgb, var(--gn-pink, #ec4899) 12%, var(--gn-surface))' : wknd ? 'var(--gn-surface-2)' : 'var(--gn-surface)',
                      color: wknd && !hit ? 'var(--gn-text-muted)' : 'var(--gn-text)', '&:hover': isEmployee && !past ? { borderColor: 'var(--gn-primary)' } : undefined }}>
                    <Typography sx={{ fontSize: 13, fontWeight: today ? 900 : 700 }}>{Number(d.slice(8))}</Typography>
                    {hit?.kind === 'wfh' && <House size={13} style={{ position: 'absolute', right: 6, top: 6, color: tone }} />}
                    {hit && <Box sx={{ position: 'absolute', left: 6, right: 6, bottom: 6, height: 5, borderRadius: 9, bgcolor: tone }} />}
                  </Box>
                </Tooltip>
              );
            })}
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.6, mt: 1.4, fontSize: 12, fontWeight: 700, color: 'var(--gn-text-3)' }}>
            {[['var(--gn-success)', 'WFH approved'], ['var(--gn-warning)', 'WFH pending'], ['var(--gn-text-muted)', 'On leave'], ['var(--gn-pink, #ec4899)', 'Holiday']].map(([c, l]) => <Box key={l} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}><Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: c }} />{l}</Box>)}
            {pick && <Box component="button" type="button" onClick={() => { setPick(null); setHover(null); }} sx={{ ml: 'auto', border: 0, bgcolor: 'transparent', color: 'var(--gn-primary-strong)', fontFamily: 'inherit', fontWeight: 800, cursor: 'pointer' }}>Cancel selection</Box>}
          </Box>
        </Box>

        <Box sx={{ ...panelSx, background: 'linear-gradient(160deg, color-mix(in srgb, var(--gn-primary) 10%, var(--gn-surface)), var(--gn-surface))' }}>
          <Typography sx={panelTitle}><Sparkles size={14} /> Smart insights</Typography>
          <Box sx={{ display: 'grid', gap: 1 }}>
            {[
              pattern && { icon: TrendingUp, title: `You usually work from home on ${pattern.day}`, text: `${pattern.share}% of your WFH days fall on that weekday.`, action: isEmployee ? () => { const idx = WEEKDAY_NAMES.indexOf(pattern.day); let d = addDays(todayIso(), 1); while (parse(d).getDay() !== idx) d = addDays(d, 1); openNew({ start: d, end: d }); } : undefined, actionLabel: `Request next ${pattern.day.slice(0, -1)}` },
              isEmployee && projects.some(isNoWfh) && { icon: AlertTriangle, title: 'Some projects are office-only', text: `${projects.filter(isNoWfh).map((p) => p.projectName).join(', ')} ${projects.filter(isNoWfh).length === 1 ? 'is' : 'are'} marked not WFH-eligible.` },
              reviewed > 0 && { icon: UserCheck, title: `${Math.round((approvedCount / reviewed) * 100)}% of requests approved`, text: `${approvedCount} approved out of ${reviewed} reviewed${pending.length ? ` · ${pending.length} still pending` : ''}.` },
              isEmployee && leaves.some((l) => !isRejected(l.status) && l.end >= todayIso()) && { icon: CalendarDays, title: 'Upcoming leave is blocked out', text: 'Your leave days are greyed out on the calendar so WFH never overlaps them.' },
              { icon: Clock, title: pending.length ? `${pending.length} request${pending.length === 1 ? '' : 's'} waiting${manager ? ` on ${manager}` : ''}` : 'Nothing waiting for approval', text: pending.length ? 'You can still edit or withdraw them until they are reviewed.' : 'New requests usually go to your reporting manager.' },
            ].filter(Boolean).slice(0, 3).map((x, i) => {
              const it = x as { icon: typeof Clock; title: string; text: string; action?: () => void; actionLabel?: string };
              const I = it.icon;
              return (
                <Box key={i} sx={{ display: 'flex', gap: 1.2, p: 1.3, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)' }}>
                  <Box sx={{ width: 34, height: 34, flexShrink: 0, borderRadius: '10px', display: 'grid', placeItems: 'center', color: 'var(--gn-primary-strong)', bgcolor: 'var(--gn-primary-soft)' }}><I size={16} /></Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 800, fontSize: 13.5 }}>{it.title}</Typography>
                    <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)', fontWeight: 600 }}>{it.text}</Typography>
                    {it.action && <Box component="button" type="button" onClick={it.action} sx={{ mt: 0.6, p: 0, border: 0, bgcolor: 'transparent', color: 'var(--gn-primary-strong)', fontFamily: 'inherit', fontWeight: 800, fontSize: 12.5, cursor: 'pointer' }}>{it.actionLabel} →</Box>}
                  </Box>
                </Box>
              );
            })}
          </Box>
        </Box>
      </Box>

      <Typography sx={{ ...panelTitle, mb: 1.2 }}><Clock size={14} /> {isEmployee ? 'My WFH history' : 'WFH requests'}</Typography>
      <DataTable rows={shown} columns={columns} loading={loading} exportName="wfh-requests" getKey={(r) => String(r.id)}
        filters={[{ key: 'project', label: 'Project', value: (r) => r.project || '—' }, { key: 'status', label: 'Status', value: (r) => r.status }]}
        dateFilter={{ label: 'Start date', value: (r) => r.start }}
        searchPlaceholder={isEmployee ? 'Search reason or project…' : 'Search employee, reason or project…'}
        rowActions={(r) => editable(r) ? <Tooltip title="Edit request"><IconButton size="small" onClick={() => openEdit(r)} aria-label="Edit WFH request"><Pencil size={16} /></IconButton></Tooltip> : null}
        emptyTitle={focus ? 'Nothing in this group' : 'No WFH requests yet'} emptyHint={isEmployee ? 'Type what you need above, or click two days on the calendar.' : undefined} />

      {draft && (
        <WfhDialog key={draft.id ?? 'new'} draft={draft} rows={scope} leaves={leaves} editList={editList} projects={projects} holidays={holidayMap} manager={manager}
          onClose={() => setDraft(null)} onNavigate={openEdit}
          onSaved={async (msg) => { setDraft(null); if (msg) setNotice(msg); setLoading(true); await load(); }} />
      )}
    </>
  );
}

/* ---------------- Request / edit dialog ---------------- */
interface DialogProps {
  draft: Draft; rows: WfhRow[]; leaves: LeaveSpan[]; editList: WfhRow[]; projects: AssignedProject[]; holidays: Map<string, string>; manager: string;
  onClose: () => void; onNavigate: (r: WfhRow) => void; onSaved: (msg: string) => void | Promise<void>;
}

function WfhDialog({ draft, rows, leaves, editList, projects, holidays, manager, onClose, onNavigate, onSaved }: DialogProps) {
  const [d, setD] = useState<Draft>(draft);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const isEdit = draft.id != null;
  const idx = editList.findIndex((r) => r.id === draft.id);
  const prev = idx > 0 ? editList[idx - 1] : undefined;
  const next = idx >= 0 && idx < editList.length - 1 ? editList[idx + 1] : undefined;
  const set = (p: Partial<Draft>) => setD((x) => { const n = { ...x, ...p }; if (n.end < n.start) n.end = n.start; if (n.start !== n.end) n.half = false; return n; });

  const range = eachDay(d.start, d.end);
  const skipped = range.filter((x) => isWeekend(x) || holidays.has(x));
  const working = range.length - skipped.length;
  const days = d.half ? 0.5 : working;
  const project = projects.find((p) => p.projectName === d.project);
  const overlaps = rows.filter((r) => r.id !== draft.id && !isRejected(r.status) && r.start <= d.end && r.end >= d.start);
  const leaveClash = leaves.filter((l) => !isRejected(l.status) && l.start <= d.end && l.end >= d.start);
  // A new request starts today or later. An existing request keeps its own start date as the earliest allowed.
  const originalStart = rows.find((r) => r.id === draft.id)?.start;
  const earliest = isEdit && originalStart && originalStart < todayIso() ? originalStart : todayIso();
  const pastStart = d.start < earliest;
  const valid = !!d.start && !pastStart && days > 0 && d.reason.trim().length >= 5 && !overlaps.length && !leaveClash.length;
  const changed = JSON.stringify(d) !== JSON.stringify(draft);
  const projectOptions = [...new Set([...projects.map((p) => p.projectName).filter(Boolean), ...(d.project ? [d.project] : [])])];

  const save = async (then?: WfhRow) => {
    if (!valid) return;
    setSaving(true); setErr('');
    const body = { startDate: d.start, endDate: d.end, numberOfDays: d.half ? '0' : String(working), reason: d.reason.trim(), projectName: d.project };
    try {
      if (isEdit) await workforceApi.updateWfh(draft.id!, body); else await workforceApi.submitWfh(body);
      if (then) { await onSaved(''); onNavigate(then); } else await onSaved(isEdit ? 'WFH request updated.' : `WFH request sent for ${d.half ? 'half a day' : `${days} day${days === 1 ? '' : 's'}`}${manager ? ` — ${manager} has been asked to approve it` : ''}.`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Unable to save the request.'); }
    finally { setSaving(false); }
  };
  const withdraw = async () => {
    setSaving(true); setErr('');
    try { await workforceApi.withdrawWfh(draft.id!); await onSaved('WFH request withdrawn.'); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Unable to withdraw the request.'); setSaving(false); }
  };
  const go = (target?: WfhRow) => { if (!target) return; if (changed && valid) void save(target); else onNavigate(target); };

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
        <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.22)' }}>{isEdit ? <Pencil size={20} /> : <Laptop size={22} />}</Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontSize: 19, fontWeight: 800 }}>{isEdit ? 'Edit WFH request' : 'Request work from home'}</Typography>
          <Typography noWrap sx={{ fontSize: 13, opacity: 0.92 }}>{isEdit ? `Pending request ${idx + 1} of ${editList.length}` : `Working days are counted for you${manager ? ` · goes to ${manager}` : ''}`}</Typography>
        </Box>
        {isEdit && editList.length > 1 && <>
          <Tooltip title="Previous request (Alt ←)"><span><IconButton disabled={!prev || saving} onClick={() => go(prev)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronLeft size={18} /></IconButton></span></Tooltip>
          <Tooltip title="Next request (Alt →)"><span><IconButton disabled={!next || saving} onClick={() => go(next)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronRight size={18} /></IconButton></span></Tooltip>
        </>}
        <IconButton onClick={onClose} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
      </Box>

      <Box sx={{ p: 3, display: 'grid', gap: 2.4, maxHeight: '68vh', overflow: 'auto' }}>
        {err && <Alert severity="error" onClose={() => setErr('')}>{err}</Alert>}
        {pastStart && <Alert severity="warning">WFH cannot be requested for a past date. Choose today or a later date.</Alert>}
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
            <Box sx={{ ml: 'auto', px: 1.6, py: 0.8, borderRadius: '14px', bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-primary-strong)', fontWeight: 900, fontSize: 15 }}>
              {d.half ? '½ day' : `${working} working day${working === 1 ? '' : 's'}`}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 1.2 }}>
            {([['Today', todayIso(), todayIso()], ['Tomorrow', addDays(todayIso(), 1), addDays(todayIso(), 1)], ['Next Monday', nextMonday, nextMonday], ['Next week (Mon–Fri)', nextMonday, addDays(nextMonday, 4)]] as const).map(([l, a, b]) => (
              <Box key={l} component="button" type="button" onClick={() => set({ start: a, end: b })} sx={chip(d.start === a && d.end === b)}>{l}</Box>
            ))}
          </Box>
        </Box>

        <Box>
          {label('Project')}
          {projectOptions.length ? (
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(auto-fill, minmax(200px, 1fr))' }, gap: 1 }}>
              {projectOptions.map((name) => {
                const p = projects.find((x) => x.projectName === name);
                const active = d.project === name; const no = isNoWfh(p);
                return (
                  <Box key={name} component="button" type="button" onClick={() => set({ project: name })}
                    sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1.2, borderRadius: '14px', border: '2px solid', borderColor: active ? (no ? 'var(--gn-warning)' : 'var(--gn-primary)') : 'var(--gn-border)', bgcolor: active ? 'var(--gn-primary-soft)' : 'var(--gn-surface)', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer' }}>
                    <Briefcase size={16} color={no ? 'var(--gn-warning)' : 'var(--gn-primary)'} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography noWrap sx={{ fontWeight: 800, fontSize: 13.5 }}>{name}</Typography>
                      <Typography noWrap sx={{ fontSize: 11.5, fontWeight: 700, color: no ? 'var(--gn-warning)' : 'var(--gn-text-3)' }}>{no ? 'Office only' : /^yes$/i.test(String(p?.wfhEligible ?? '')) ? 'WFH eligible' : p?.projectId || ' '}</Typography>
                    </Box>
                    {active && <Check size={16} color="var(--gn-primary)" />}
                  </Box>
                );
              })}
            </Box>
          ) : <TextField size="small" fullWidth value={d.project} onChange={(e) => set({ project: e.target.value })} placeholder="Project name" />}
        </Box>

        {(skipped.length > 0 || overlaps.length > 0 || leaveClash.length > 0 || isNoWfh(project)) && (
          <Box sx={{ display: 'grid', gap: 0.8 }}>
            {skipped.length > 0 && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 650, color: 'var(--gn-text-2)' }}><Sparkles size={14} color="var(--gn-primary)" />Not counted: {skipped.slice(0, 5).map((x) => holidays.get(x) ? `${holidays.get(x)} (${fmt(x, false)})` : `${dow(x)} ${fmt(x, false)}`).join(', ')}{skipped.length > 5 ? '…' : ''}</Box>}
            {isNoWfh(project) && <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 750, color: 'var(--gn-warning)' }}><AlertTriangle size={14} />{d.project} is marked office-only — mention why in the reason.</Box>}
            {overlaps.map((o) => <Box key={o.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 750, color: 'var(--gn-danger)' }}><AlertTriangle size={14} />You already have WFH on {o.start === o.end ? fmt(o.start) : `${fmt(o.start, false)} – ${fmt(o.end)}`} ({o.status})</Box>)}
            {leaveClash.map((l, i) => <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13, fontWeight: 750, color: 'var(--gn-danger)' }}><AlertTriangle size={14} />You are on {l.type.toLowerCase()} {l.start === l.end ? `on ${fmt(l.start)}` : `from ${fmt(l.start, false)} to ${fmt(l.end)}`}</Box>)}
          </Box>
        )}

        <Box>
          {label('Reason')}
          <TextField multiline minRows={2} fullWidth value={d.reason} onChange={(e) => set({ reason: e.target.value })} placeholder="A sentence for your manager is enough"
            helperText={`${d.reason.trim().length} characters${d.reason.trim().length < 5 ? ' · at least 5 needed' : ''}`} />
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 0.6 }}>
            {REASONS.map((r) => <Box key={r} component="button" type="button" onClick={() => set({ reason: r })} sx={{ ...chip(d.reason === r), maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.replace(/ Kindly approve.*$/, '')}</Box>)}
          </Box>
        </Box>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
        {isEdit && (confirmWithdraw
          ? <><Button color="error" variant="contained" size="small" onClick={() => void withdraw()} disabled={saving} startIcon={<Trash2 size={15} />}>Yes, withdraw</Button><Button size="small" onClick={() => setConfirmWithdraw(false)}>Keep it</Button></>
          : <Button color="error" size="small" startIcon={<Trash2 size={15} />} onClick={() => setConfirmWithdraw(true)}>Withdraw request</Button>)}
        <Typography sx={{ display: { xs: 'none', md: 'block' }, ml: 1, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>Ctrl+Enter to {isEdit ? 'save' : 'send'}</Typography>
        <Box sx={{ flex: 1 }} />
        <Button variant="outlined" onClick={onClose}>Cancel</Button>
        {isEdit && next && <Button variant="outlined" disabled={!valid || saving} onClick={() => void save(next)} endIcon={<ChevronRight size={16} />}>Save &amp; next</Button>}
        <Button variant="contained" disabled={!valid || saving} onClick={() => void save()} startIcon={saving ? <CircularProgress size={15} color="inherit" /> : isEdit ? <Check size={16} /> : <Send size={16} />}>{isEdit ? 'Save changes' : 'Send request'}</Button>
      </Box>
    </Dialog>
  );
}
