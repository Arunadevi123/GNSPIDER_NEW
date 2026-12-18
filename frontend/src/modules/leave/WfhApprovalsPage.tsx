import { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Box, Button, CircularProgress, Dialog, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import {
  AlertTriangle, Briefcase, CalendarClock, Check, CheckCheck, ChevronLeft, ChevronRight, ClipboardCheck, Clock, House,
  Pencil, Sparkles, ThumbsUp, Users, X,
} from 'lucide-react';
import { projectApi, workforceApi, type AssignedProject } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { InsightCard, SmartSearch } from '../../components/ui/smart';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';
import { addDays, dow, eachDay, fmt, isPending, isRejected, isWeekend, todayIso } from './leaveSmart';

interface Row { id: number; employeeName: string; start: string; end: string; days: number; reason: string; project: string; manager: string; status: string; rejectReason: string; createdAt: string }
interface LeaveSpan { name: string; start: string; end: string; type: string; status: string }
type Signal = { tone: 'ok' | 'warn' | 'bad'; text: string };

const REJECT_REASONS = ['Needed on-site for this project', 'Too many WFH days this month', 'Client meeting scheduled that day', 'Please apply closer to the date'];
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const toneColor = { ok: 'var(--gn-success)', warn: 'var(--gn-warning)', bad: 'var(--gn-danger)' };
const isApproved = (s: string) => !isPending(s) && !isRejected(s);
const daysOf = (r: Row) => (r.days === 0 ? 0.5 : r.days);

export default function WfhApprovalsPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [rows, setRows] = useState<Row[]>([]);
  const [leaves, setLeaves] = useState<LeaveSpan[]>([]);
  const [projects, setProjects] = useState<AssignedProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  // Show every request on initial load; the insight cards apply optional filters.
  const [focus, setFocus] = useState<'' | 'pending' | 'routine' | 'check'>('');
  const [reviewId, setReviewId] = useState<number | null>(null);
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => workforceApi.wfhRequests()
    .then((data) => setRows(data.map((r) => ({
        id: Number(r.id), employeeName: String(r.employeeName ?? '').trim(), start: String(r.startDate ?? '').slice(0, 10), end: String(r.endDate ?? r.startDate ?? '').slice(0, 10),
        days: Number(r.numberOfDays ?? 0), reason: String(r.reason ?? ''), project: String(r.projectName ?? ''), manager: String(r.reportingManager ?? ''),
        status: String(r.status ?? 'Request Pending'), rejectReason: String(r.rejectReason ?? ''), createdAt: String(r.createdAt ?? '').slice(0, 10),
      })).sort((a, b) => (isPending(a.status) === isPending(b.status) ? b.start.localeCompare(a.start) : isPending(a.status) ? -1 : 1))))
    .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load WFH requests.'))
    .finally(() => setLoading(false));
  useEffect(() => {
    void load();
    projectApi.assigned().then(setProjects).catch(() => setProjects([]));
    workforceApi.leaveRequests().then((l) => setLeaves(l.map((x) => ({ name: String(x.employeeName ?? '').trim(), start: String(x.startDate ?? '').slice(0, 10), end: String(x.endDate ?? x.startDate ?? '').slice(0, 10), type: String(x.leaveType ?? 'Leave'), status: String(x.status ?? '') })))).catch(() => setLeaves([]));
  }, []);

  /* ---------- Smart triage: why a request is routine or needs a look ---------- */
  const signals = useMemo(() => {
    const month = todayIso().slice(0, 7);
    const map = new Map<number, Signal[]>();
    rows.forEach((r) => {
      const s: Signal[] = [];
      const monthDays = rows.filter((o) => o.id !== r.id && o.employeeName === r.employeeName && isApproved(o.status) && o.start.startsWith(r.start.slice(0, 7) || month)).reduce((a, o) => a + daysOf(o), 0);
      const proj = projects.find((p) => (p.projectName ?? '').trim().toLowerCase() === r.project.trim().toLowerCase());
      const leaveClash = leaves.find((l) => l.name.toLowerCase() === r.employeeName.toLowerCase() && !isRejected(l.status) && l.start <= r.end && l.end >= r.start);
      const overlap = rows.find((o) => o.id !== r.id && o.employeeName === r.employeeName && !isRejected(o.status) && o.start <= r.end && o.end >= r.start);
      if (/^no$/i.test(String(proj?.wfhEligible ?? '').trim())) s.push({ tone: 'bad', text: `${r.project} is office-only` });
      if (leaveClash) s.push({ tone: 'bad', text: `On ${leaveClash.type.toLowerCase()} ${fmt(leaveClash.start, false)}` });
      if (overlap) s.push({ tone: 'bad', text: 'Overlaps another WFH request' });
      if (daysOf(r) > 3) s.push({ tone: 'warn', text: `Long request · ${daysOf(r)} days` });
      if (monthDays >= 5) s.push({ tone: 'warn', text: `Already ${monthDays} WFH days that month` });
      if (r.start < todayIso() && isPending(r.status)) s.push({ tone: 'warn', text: 'Start date has passed' });
      if (!r.project) s.push({ tone: 'warn', text: 'No project given' });
      if (!s.length) s.push({ tone: 'ok', text: daysOf(r) <= 1 ? 'Short request · no conflicts' : 'No conflicts found' });
      map.set(r.id, s);
    });
    return map;
  }, [rows, leaves, projects]);
  const isRoutine = (r: Row) => (signals.get(r.id) ?? []).every((s) => s.tone === 'ok');

  const tokens = useMemo(() => understandQuery(query, [
    { key: 'employee', label: 'Employee', values: rows.map((r) => r.employeeName), firstNameMatch: true },
    { key: 'project', label: 'Project', values: rows.map((r) => r.project) },
    { key: 'manager', label: 'Manager', values: rows.map((r) => r.manager) },
  ], [
    { re: /\b(pending|waiting|to review)\b/, key: 'state', label: 'Status', value: 'Pending' },
    { re: /\b(approved)\b/, key: 'state', label: 'Status', value: 'Approved' },
    { re: /\b(rejected)\b/, key: 'state', label: 'Status', value: 'Rejected' },
    { re: /\b(this week|next 7 days)\b/, key: 'when', label: 'When', value: 'Next 7 days' },
    { re: /\b(long|more than 3 days)\b/, key: 'long', label: 'Show', value: 'Longer than 3 days' },
  ], true).filter((t) => !removed.includes(`${t.key}:${t.value}`)), [query, rows, removed]);

  const shown = useMemo(() => rows.filter((r) => tokens.every((t) => {
    switch (t.key) {
      case 'employee': return r.employeeName === t.value;
      case 'project': return r.project === t.value;
      case 'manager': return r.manager === t.value;
      case 'state': return t.value === 'Pending' ? isPending(r.status) : t.value === 'Rejected' ? isRejected(r.status) : isApproved(r.status);
      case 'when': return r.start <= addDays(todayIso(), 7) && r.end >= todayIso();
      case 'long': return daysOf(r) > 3;
      case 'month': return r.start.slice(5, 7) === t.value;
      case 'yearMonth': return r.start.startsWith(t.value);
      default: return `${r.employeeName} ${r.project} ${r.reason} ${r.manager}`.toLowerCase().includes(t.value);
    }
  }) && (focus === 'pending' ? isPending(r.status) : focus === 'routine' ? isPending(r.status) && isRoutine(r) : focus === 'check' ? isPending(r.status) && !isRoutine(r) : true)),
  [rows, tokens, focus, signals]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = rows.filter((r) => isPending(r.status));
  const routine = pending.filter(isRoutine);
  const needsCheck = pending.length - routine.length;
  const today = todayIso();
  const remoteToday = rows.filter((r) => isApproved(r.status) && r.start <= today && r.end >= today && !isWeekend(today));
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i)).filter((d) => !isWeekend(d)).slice(0, 5);
  const reviewList = shown.filter((r) => isPending(r.status));
  const reviewing = rows.find((r) => r.id === reviewId) ?? null;

  const decide = async (r: Row, status: 'APPROVED' | 'REJECTED', reason = '') => {
    setError('');
    try {
      await workforceApi.decideWfh(r.id, status, reason);
      setRows((list) => list.map((x) => (x.id === r.id ? { ...x, status: status === 'APPROVED' ? 'Approved by Manager' : 'Rejected by Manager', rejectReason: reason } : x)));
      setNotice(`${status === 'APPROVED' ? 'Approved' : 'Rejected'} ${r.employeeName}'s WFH for ${r.start === r.end ? fmt(r.start) : `${fmt(r.start, false)} – ${fmt(r.end)}`}.`);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to save the decision.'); return false; }
  };
  const approveRoutine = async () => {
    setBusy(true); let ok = 0;
    for (const r of routine) { try { await workforceApi.decideWfh(r.id, 'APPROVED'); ok++; } catch { /* keep going */ } }
    setBusy(false); setBulkConfirm(false); setNotice(`Approved ${ok} routine request${ok === 1 ? '' : 's'}.`); setLoading(true); await load();
  };

  const columns: Column<Row>[] = [
    { key: 'employee', label: 'Employee', value: (r) => r.employeeName, render: (r) => <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><Avatar sx={{ width: 32, height: 32, fontSize: 12, fontWeight: 800, background: 'var(--gn-gradient)' }}>{initials(r.employeeName)}</Avatar><Box><Box sx={{ fontWeight: 800 }}>{r.employeeName}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.manager ? `Reports to ${r.manager}` : '—'}</Box></Box></Box> },
    { key: 'dates', label: 'Dates', value: (r) => r.start, render: (r) => <Box sx={{ whiteSpace: 'nowrap' }}><Box sx={{ fontWeight: 800 }}>{r.start === r.end ? fmt(r.start) : `${fmt(r.start, false)} → ${fmt(r.end)}`}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{dow(r.start)}{r.start !== r.end ? ` – ${dow(r.end)}` : ''} · {r.days === 0 ? '½ day' : `${r.days} day${r.days === 1 ? '' : 's'}`}</Box></Box> },
    { key: 'reason', label: 'WFH reason', value: (r) => r.reason, long: true, width: 210 },
    { key: 'project', label: 'Project', value: (r) => r.project, render: (r) => (r.project ? <Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, fontWeight: 750 }}><Briefcase size={14} color="var(--gn-primary)" />{r.project}</Box> : '—') },
    { key: 'check', label: 'Smart check', value: (r) => (signals.get(r.id) ?? []).map((s) => s.text).join('; '), render: (r) => (
      <Box sx={{ display: 'grid', gap: 0.4 }}>
        {(signals.get(r.id) ?? []).slice(0, 2).map((s) => <Box key={s.text} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, fontSize: 12.5, fontWeight: 750, color: toneColor[s.tone] }}>{s.tone === 'ok' ? <ThumbsUp size={13} /> : <AlertTriangle size={13} />}{s.text}</Box>)}
      </Box>) },
    { key: 'status', label: 'Status', value: (r) => r.status, render: (r) => <Tooltip title={r.rejectReason ? `Reason: ${r.rejectReason}` : ''}><span><StatusChip label={r.status} /></span></Tooltip> },
    { key: 'manager', label: 'Reporting manager', value: (r) => r.manager, hidden: true },
    { key: 'rejectReason', label: 'Reject reason', value: (r) => r.rejectReason, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={ClipboardCheck} title="WFH requests" subtitle={loading ? 'Loading requests…' : `${pending.length} waiting for review · ${remoteToday.length} working from home today`}
        actions={routine.length > 0 ? (bulkConfirm
          ? <Box sx={{ display: 'flex', gap: 1 }}><Button variant="outlined" onClick={() => setBulkConfirm(false)} disabled={busy}>Cancel</Button><Button variant="contained" color="success" onClick={() => void approveRoutine()} disabled={busy} startIcon={busy ? <CircularProgress size={15} color="inherit" /> : <Check size={17} />}>Confirm — approve {routine.length}</Button></Box>
          : <Button variant="contained" startIcon={<CheckCheck size={17} />} onClick={() => setBulkConfirm(true)}>Approve {routine.length} routine</Button>) : undefined}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “pending this week” or “ARDC long”"
          examples={['pending this week', 'long', 'rejected']} />
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Clock} tone="var(--gn-warning)" title={`${pending.length} waiting`} detail={pending.length ? `Oldest starts ${fmt([...pending].sort((a, b) => a.start.localeCompare(b.start))[0].start)}` : 'Inbox zero'} active={focus === 'pending'} onClick={() => setFocus((f) => (f === 'pending' ? '' : 'pending'))} />
        <InsightCard icon={ThumbsUp} tone="var(--gn-success)" title={`${routine.length} look routine`} detail="No conflicts — safe to approve" active={focus === 'routine'} onClick={() => setFocus((f) => (f === 'routine' ? '' : 'routine'))} />
        <InsightCard icon={AlertTriangle} tone="var(--gn-danger)" title={`${needsCheck} need a look`} detail="Leave clash, office-only project or long" active={focus === 'check'} onClick={() => setFocus((f) => (f === 'check' ? '' : 'check'))} />
        <InsightCard icon={Users} tone="var(--gn-primary)" title={`${rows.length} requests in total`} detail={`${rows.filter((r) => isRejected(r.status)).length} rejected so far`} active={focus === ''} onClick={() => setFocus('')} />
      </Box>

      <Box sx={{ ...panelSx, mb: 2.4 }}>
        <Typography sx={panelTitle}><House size={14} /> Who’s working from home · next 5 working days</Typography>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, gap: 1.2 }}>
          {week.map((d) => {
            const people = rows.filter((r) => !isRejected(r.status) && r.start <= d && r.end >= d);
            return (
              <Box key={d} sx={{ p: 1.3, borderRadius: '16px', border: '1px solid', borderColor: d === today ? 'var(--gn-primary)' : 'var(--gn-border)', bgcolor: d === today ? 'var(--gn-primary-soft)' : 'var(--gn-surface-2)', minHeight: 92 }}>
                <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)' }}>{d === today ? 'TODAY' : dow(d).toUpperCase()} · {fmt(d, false)}</Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.8 }}>
                  {people.slice(0, 6).map((p) => (
                    <Tooltip key={p.id} title={`${p.employeeName} · ${isPending(p.status) ? 'pending' : 'approved'}`}>
                      <Avatar onClick={() => isPending(p.status) && setReviewId(p.id)} sx={{ width: 30, height: 30, fontSize: 11, fontWeight: 800, cursor: isPending(p.status) ? 'pointer' : 'default', background: isPending(p.status) ? 'var(--gn-warning)' : 'var(--gn-gradient)', border: '2px solid var(--gn-surface)' }}>{initials(p.employeeName)}</Avatar>
                    </Tooltip>
                  ))}
                  {people.length > 6 && <Avatar sx={{ width: 30, height: 30, fontSize: 11, fontWeight: 800, bgcolor: 'var(--gn-surface-3)', color: 'var(--gn-text-2)' }}>+{people.length - 6}</Avatar>}
                  {!people.length && <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-muted)', fontWeight: 600 }}>Everyone in office</Typography>}
                </Box>
              </Box>
            );
          })}
        </Box>
        <Typography sx={{ mt: 1.2, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>Orange = still pending · click it to review</Typography>
      </Box>

      <DataTable rows={shown} columns={columns} loading={loading} exportName="wfh-requests" getKey={(r) => String(r.id)}
        filters={[{ key: 'project', label: 'Project', value: (r) => r.project || '—' }, { key: 'status', label: 'Status', value: (r) => r.status }, { key: 'manager', label: 'Manager', value: (r) => r.manager || '—' }]}
        dateFilter={{ label: 'Start date', value: (r) => r.start }}
        searchPlaceholder="Search employee, project or reason…"
        rowActions={(r) => {
          const pendingRow = isPending(r.status);
          return <Box sx={{ display: 'flex', gap: 0.3 }}>
            <Tooltip title={pendingRow ? 'Approve' : 'Already reviewed'}><span><IconButton size="small" color="success" disabled={!pendingRow} onClick={() => void decide(r, 'APPROVED')} aria-label="Approve WFH request"><Check size={17} /></IconButton></span></Tooltip>
            <Tooltip title={pendingRow ? 'Reject' : 'Already reviewed'}><span><IconButton size="small" disabled={!pendingRow} onClick={() => pendingRow && setReviewId(r.id)} aria-label="Reject WFH request"><X size={17} /></IconButton></span></Tooltip>
          </Box>;
        }}
        emptyTitle={focus === 'pending' ? 'No requests waiting 🎉' : 'Nothing matches'} emptyHint={focus ? 'Click the highlighted card again to see every request.' : 'Remove a chip from the smart search above.'} />

      {reviewing && (
        <ReviewDialog key={reviewing.id} row={reviewing} list={reviewList.some((r) => r.id === reviewing.id) ? reviewList : [reviewing]} signals={signals.get(reviewing.id) ?? []}
          history={rows.filter((o) => o.employeeName === reviewing.employeeName && o.id !== reviewing.id)} canEdit={isAdmin}
          onClose={() => setReviewId(null)} onNavigate={(r) => setReviewId(r.id)}
          onDecide={async (status, reason, next) => { if (await decide(reviewing, status, reason)) setReviewId(next?.id ?? null); }}
          onEdited={async () => { setLoading(true); await load(); }} />
      )}
    </>
  );
}

/* ---------------- Review popup ---------------- */
interface ReviewProps {
  row: Row; list: Row[]; signals: Signal[]; history: Row[]; canEdit: boolean;
  onClose: () => void; onNavigate: (r: Row) => void; onDecide: (status: 'APPROVED' | 'REJECTED', reason: string, next?: Row) => Promise<void>; onEdited: () => Promise<void>;
}

function ReviewDialog({ row, list, signals, history, canEdit, onClose, onNavigate, onDecide, onEdited }: ReviewProps) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ start: row.start, end: row.end, project: row.project, reason: row.reason });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const pending = isPending(row.status);
  const idx = list.findIndex((r) => r.id === row.id);
  const prev = idx > 0 ? list[idx - 1] : undefined;
  const next = idx < list.length - 1 ? list[idx + 1] : undefined;
  const approvedDays = history.filter((h) => isApproved(h.status)).reduce((a, h) => a + daysOf(h), 0);
  const rejectedCount = history.filter((h) => isRejected(h.status)).length;
  const editDays = eachDay(draft.start, draft.end).filter((d) => !isWeekend(d)).length;

  const act = async (status: 'APPROVED' | 'REJECTED') => {
    if (status === 'REJECTED' && !reason.trim()) { setRejecting(true); return; }
    setBusy(true); await onDecide(status, reason.trim(), next); setBusy(false);
  };
  const saveEdit = async () => {
    setBusy(true); setErr('');
    try {
      await workforceApi.updateWfh(row.id, { startDate: draft.start, endDate: draft.end < draft.start ? draft.start : draft.end, numberOfDays: String(row.days === 0 && draft.start === draft.end ? 0 : editDays), reason: draft.reason, projectName: draft.project });
      await onEdited(); setEditing(false);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Unable to save changes.'); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea') || busy) return;
      if (e.key === 'a' && pending) void act('APPROVED');
      if (e.key === 'r' && pending) setRejecting(true);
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
          <Typography noWrap sx={{ fontSize: 13, opacity: 0.92 }}>{pending ? `Pending ${idx + 1} of ${list.length}` : row.status}{row.manager ? ` · reports to ${row.manager}` : ''}</Typography>
        </Box>
        {list.length > 1 && <>
          <Tooltip title="Previous (←)"><span><IconButton disabled={!prev || busy} onClick={() => prev && onNavigate(prev)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronLeft size={18} /></IconButton></span></Tooltip>
          <Tooltip title="Next (→)"><span><IconButton disabled={!next || busy} onClick={() => next && onNavigate(next)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}><ChevronRight size={18} /></IconButton></span></Tooltip>
        </>}
        <IconButton onClick={onClose} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
      </Box>

      <Box sx={{ p: 3, display: 'grid', gap: 2.2, maxHeight: '66vh', overflow: 'auto' }}>
        {err && <Alert severity="error" onClose={() => setErr('')}>{err}</Alert>}
        {!editing ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0,1fr))' }, gap: 1.2 }}>
            {[[CalendarClock, 'When', row.start === row.end ? fmt(row.start) : `${fmt(row.start, false)} → ${fmt(row.end)}`, `${dow(row.start)}${row.start !== row.end ? ` – ${dow(row.end)}` : ''} · ${row.days === 0 ? '½ day' : `${row.days} day${row.days === 1 ? '' : 's'}`}`],
              [Briefcase, 'Project', row.project || '—', 'As given by the employee'],
              [House, 'Earlier WFH', `${approvedDays} day${approvedDays === 1 ? '' : 's'} approved`, rejectedCount ? `${rejectedCount} rejected before` : 'None rejected before']].map(([I, l, v, s]) => {
              const Icon = I as typeof Clock;
              return (
                <Box key={l as string} sx={{ p: 1.5, borderRadius: '16px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
                  <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.05em' }}><Icon size={13} />{l as string}</Typography>
                  <Typography sx={{ mt: 0.4, fontWeight: 900, fontSize: 16 }}>{v as string}</Typography>
                  <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>{s as string}</Typography>
                </Box>
              );
            })}
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr 1.2fr' }, gap: 1.2 }}>
            <TextField type="date" label="Start" size="small" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField type="date" label="End" size="small" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: draft.start } }} />
            <TextField label="Project" size="small" value={draft.project} onChange={(e) => setDraft({ ...draft, project: e.target.value })} />
            <TextField label="Reason" multiline minRows={2} value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} sx={{ gridColumn: '1 / -1' }} />
          </Box>
        )}

        {!editing && (
          <Box>
            <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.6 }}>Reason</Typography>
            <Typography sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.6 }}>{row.reason || '—'}</Typography>
          </Box>
        )}

        <Box sx={{ p: 1.6, borderRadius: '16px', background: 'linear-gradient(160deg, color-mix(in srgb, var(--gn-primary) 10%, var(--gn-surface)), var(--gn-surface))', border: '1px solid var(--gn-border)' }}>
          <Typography sx={{ ...panelTitle, mb: 1 }}><Sparkles size={14} /> Smart check</Typography>
          <Box sx={{ display: 'grid', gap: 0.6 }}>
            {signals.map((s) => <Box key={s.text} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 13.5, fontWeight: 750, color: toneColor[s.tone] }}>{s.tone === 'ok' ? <ThumbsUp size={15} /> : <AlertTriangle size={15} />}{s.text}</Box>)}
          </Box>
          <Typography sx={{ mt: 1, fontSize: 12.5, color: 'var(--gn-text-2)', fontWeight: 650 }}>
            {signals.every((s) => s.tone === 'ok') ? 'Suggestion: looks routine — approve.' : signals.some((s) => s.tone === 'bad') ? 'Suggestion: talk to the employee or reject with a reason.' : 'Suggestion: fine to approve if the team can cover.'}
          </Typography>
        </Box>

        {rejecting && pending && (
          <Box sx={{ animation: 'gn-fade-up .3s ease both' }}>
            <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-danger)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.8 }}>Reason for rejecting (the employee will see this)</Typography>
            <TextField autoFocus fullWidth multiline minRows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="A short, kind explanation" />
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 1 }}>
              {REJECT_REASONS.map((t) => <Box key={t} component="button" type="button" onClick={() => setReason(t)} sx={{ px: 1.3, py: 0.55, borderRadius: '99px', border: '1.5px solid', borderColor: reason === t ? 'var(--gn-danger)' : 'var(--gn-border)', bgcolor: 'var(--gn-surface)', color: reason === t ? 'var(--gn-danger)' : 'var(--gn-text-2)', fontFamily: 'inherit', fontWeight: 750, fontSize: 12.5, cursor: 'pointer' }}>{t}</Box>)}
            </Box>
          </Box>
        )}
        {!pending && row.rejectReason && <Alert severity="error">Rejected: {row.rejectReason}</Alert>}
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)', flexWrap: 'wrap' }}>
        {canEdit && pending && !editing && <Button size="small" startIcon={<Pencil size={14} />} onClick={() => setEditing(true)}>Edit request</Button>}
        {editing && <><Button size="small" onClick={() => setEditing(false)} disabled={busy}>Cancel edit</Button><Button size="small" variant="contained" onClick={() => void saveEdit()} disabled={busy || !draft.reason.trim()}>Save changes</Button></>}
        {pending && !editing && <Typography sx={{ display: { xs: 'none', md: 'block' }, ml: 1, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>A approve · R reject · ←/→ move</Typography>}
        <Box sx={{ flex: 1 }} />
        {pending && !editing ? (
          <>
            {rejecting
              ? <Button color="error" variant="contained" disabled={busy || !reason.trim()} onClick={() => void act('REJECTED')} startIcon={<X size={16} />}>Reject{next ? ' & next' : ''}</Button>
              : <Button color="error" variant="outlined" disabled={busy} onClick={() => setRejecting(true)} startIcon={<X size={16} />}>Reject</Button>}
            <Button variant="contained" color="success" disabled={busy} onClick={() => void act('APPROVED')} startIcon={busy ? <CircularProgress size={15} color="inherit" /> : <Check size={16} />}>Approve{next ? ' & next' : ''}</Button>
          </>
        ) : !editing && <Button variant="outlined" onClick={onClose}>Close</Button>}
      </Box>
    </Dialog>
  );
}
