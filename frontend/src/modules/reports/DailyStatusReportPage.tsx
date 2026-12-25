import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Alert, Box, Button, Dialog, IconButton, Tooltip, Typography } from '@mui/material';
import DsrFormDialog from './DsrFormDialog';
import { AlertTriangle, CalendarRange, ChevronLeft, ChevronRight, CircleCheck, Clock, FileText, Flame, Hourglass, Plus, SquarePen, Trash2, XCircle } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { useAuth } from '../../contexts/useAuth';
import { getDsrReminderFromReports, workforceApi, type DsrAttendanceStatus, type DsrReminder, type WorkforceRecord } from '../../api/authApi';

type DsrRow = {
  id: number;
  employeeName: string;
  employeeId: string;
  date: string;
  manager: string;
  project: string;
  supportType: string;
  projectTask: string;
  summary: string;
  risk: string;
  riskDescription: string;
  reassignReason: string;
  priority: string;
  hours: number;
  status: string;
  rejectReason: string;
  canApprove: boolean;
};

const mapDsrRecord = (record: WorkforceRecord): DsrRow => ({
  id: Number(record.id),
  employeeName: String(record.employeeName ?? ''),
  employeeId: String(record.employeeId ?? ''),
  date: String(record.date ?? '').slice(0, 10),
  manager: String(record.reportingManager ?? ''),
  project: String(record.project ?? ''),
  supportType: String(record.supportType ?? ''),
  projectTask: String(record.projectTask ?? ''),
  summary: String(record.projectTaskSummary ?? record.activitySummary ?? ''),
  risk: String(record.risk ?? ''),
  riskDescription: String(record.riskDescription ?? ''),
  reassignReason: String(record.reassignReason ?? record.reasignReason ?? ''),
  priority: String(record.priority ?? ''),
  hours: Number.parseFloat(String(record.workHours ?? '0')) || 0,
  status: normalizeDsrStatus(record.status ?? record.approvalStatus ?? record.approval_status ?? ''),
  rejectReason: String(record.rejectReason ?? ''),
  canApprove: record.canApprove === true || String(record.canApprove ?? '').toLowerCase() === 'true' || String(record.canApprove ?? '') === '1',
});

function normalizeDsrStatus(value: unknown): string {
  const status = String(value ?? '').trim();
  if (/^approved(?:\b|\s)/i.test(status)) return 'Approved';
  if (/^rejected(?:\b|\s)/i.test(status)) return 'Rejected';
  return status;
}

const isDsrApproved = (status: string) => /^approved(?:\b|\s)/i.test(status.trim());
const isDsrRejected = (status: string) => /^rejected(?:\b|\s)/i.test(status.trim());
const isDsrReviewed = (status: string) => isDsrApproved(status) || isDsrRejected(status);

const emptyDraft = {
  date: '', project: '', projectTask: '', manualTask: false, summary: '', priority: 'Medium',
  hours: '8', supportType: '', risk: '', riskDescription: '',
};

export default function DailyStatusReportPage() {
  const { user } = useAuth();
  // Reporting managers approve their reportees' DSRs from the Project Manager workspace too (the server checks it is their reportee).
  const canApprove = user?.role === 'MANAGER' || user?.role === 'TEAM_MANAGER' || user?.role === 'PROJECT_MANAGER';
  const [rows, setRows] = useState<DsrRow[]>([]);
  const [apiError, setApiError] = useState('');
  const [month, setMonth] = useState('');
  const [focus, setFocus] = useState<'' | 'pending' | 'approved' | 'rejected' | 'risk'>('');
  const [appliedMonth, setAppliedMonth] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DsrRow | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState(emptyDraft);
  const [formProjects, setFormProjects] = useState<string[]>([]);
  const [formTasks, setFormTasks] = useState<string[]>([]);
  const [formReportingManager, setFormReportingManager] = useState('');
  const [dsrReminder, setDsrReminder] = useState<DsrReminder | null>(null);
  const [formError, setFormError] = useState('');
  /** Attendance hours for the draft's date: undefined while loading, null when there is no punch-in. */
  /** Attendance for one report date; while it is for another date, the form shows it as loading. */
  const [attendance, setAttendance] = useState<{ date: string; hours: number | null; status: DsrAttendanceStatus } | null>(null);
  /** The saved date of the report being edited; its saved hours are kept unless the date changes. */
  const editingDate = useRef('');
  const editingHours = useRef('');

  useEffect(() => {
    workforceApi.dsr().then((records) => {
      setRows(records.map(mapDsrRecord));
      if (user?.role === 'EMPLOYEE') setDsrReminder(getDsrReminderFromReports(records));
      setApiError('');
    })
      .catch((error: unknown) => setApiError(error instanceof Error ? error.message : 'Unable to load DSR entries.'));
  }, [user?.role]);

  const isPendingStatus = (st: string) => !isDsrReviewed(st);
  const filteredRows = useMemo(() => rows.filter((row) => (!appliedMonth || row.date.startsWith(appliedMonth))
    && (focus === 'pending' ? isPendingStatus(row.status) : focus === 'approved' ? isDsrApproved(row.status) : focus === 'rejected' ? isDsrRejected(row.status) : focus === 'risk' ? /^(yes|high|true)/i.test(row.risk.trim()) : true))
    .sort((a, b) => b.date.localeCompare(a.date)), [rows, appliedMonth, focus]);
  const openCreate = async () => {
    try {
      const options = await workforceApi.dsrOptions();
      setFormProjects(options.projects);
      setFormTasks([]);
      setFormReportingManager(options.reportingManager || rows.find((row) => row.manager.trim())?.manager || '');
      setApiError('');
    } catch (error) {
      setFormProjects([...new Set(rows.map((row) => row.project.trim()).filter(Boolean))].sort());
      setFormReportingManager(rows.find((row) => row.manager.trim())?.manager ?? '');
      setApiError(error instanceof Error ? error.message : 'Unable to load assigned projects.');
    }
    setEditingId(null);
    editingDate.current = '';
    editingHours.current = '';
    setDraft({ ...emptyDraft, date: appliedMonth ? `${appliedMonth}-01` : new Date().toISOString().slice(0, 10) });
    setFormError('');
    setDialogOpen(true);
  };
  const openEdit = async (row: DsrRow) => {
    try {
      const options = await workforceApi.dsrOptions(row.project, row.date);
      setFormProjects(options.projects);
      setFormTasks(options.tasks);
      setFormReportingManager(options.reportingManager || row.manager);
    } catch {
      setFormProjects([...new Set(rows.map((entry) => entry.project.trim()).filter(Boolean))].sort());
      setFormTasks([...new Set(rows.filter((entry) => entry.project === row.project).map((entry) => entry.projectTask.trim()).filter(Boolean))].sort());
      setFormReportingManager(row.manager);
    }
    setEditingId(row.id);
    editingDate.current = row.date;
    editingHours.current = String(row.hours);
    setDraft({
      date: row.date,
      project: row.project,
      projectTask: row.projectTask,
      manualTask: true,
      summary: row.summary,
      priority: row.priority,
      hours: String(row.hours),
      supportType: row.supportType,
      risk: row.risk,
      riskDescription: row.riskDescription,
    });
    setFormError('');
    setDialogOpen(true);
  };
  // The project list follows the report date: a closed project is listed only up to the day it closed.
  const draftDay = dialogOpen && /^\d{4}-\d{2}-\d{2}$/.test(draft.date) ? draft.date : '';
  useEffect(() => {
    if (!draftDay) return;
    let cancelled = false;
    workforceApi.dsrOptions(undefined, draftDay)
      .then((options) => { if (!cancelled) setFormProjects(options.projects); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [draftDay]);
  // Work hours come only from attendance for the report date (at most 9, less other DSRs that day); nobody types them.
  // An older report on a day without attendance keeps the hours it was saved with.
  const draftDate = dialogOpen ? draft.date : '';
  useEffect(() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(draftDate)) return;
    let cancelled = false;
    workforceApi.dsrAttendanceHours(draftDate, editingId ?? undefined)
      .then(({ hours, available, status }) => {
        if (cancelled) return;
        setAttendance({ date: draftDate, hours, status });
        const keepSaved = hours === null && draftDate === editingDate.current ? editingHours.current : '';
        const filled = available != null && available > 0 ? String(available) : keepSaved;
        setDraft((current) => (current.date === draftDate ? { ...current, hours: filled } : current));
      })
      .catch(() => { if (!cancelled) setAttendance({ date: draftDate, hours: null, status: 'NOT_TRACKED' }); });
    return () => { cancelled = true; };
  }, [draftDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const handleProjectChange = async (project: string) => {
    setDraft((value) => ({ ...value, project, projectTask: '', manualTask: false }));
    setFormTasks([]);
    if (!project) return;
    try {
      const options = await workforceApi.dsrOptions(project);
      setFormTasks(options.tasks);
      setDraft((current) => current.project === project
        ? { ...current, projectTask: options.tasks[0] ?? '', manualTask: options.tasks.length === 0 }
        : current);
      setFormReportingManager(options.reportingManager || formReportingManager);
    } catch (error) {
      const tasks = [...new Set(rows.filter((row) => row.project === project).map((row) => row.projectTask.trim()).filter(Boolean))].sort();
      setFormTasks(tasks);
      setDraft((current) => current.project === project
        ? { ...current, projectTask: tasks[0] ?? '', manualTask: tasks.length === 0 }
        : current);
      setApiError(error instanceof Error ? error.message : 'Unable to load project tasks.');
    }
  };
  const saveDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = {
      date: draft.date, project: draft.project, projectTask: draft.projectTask, summary: draft.summary,
      priority: draft.priority, hours: draft.hours, supportType: draft.supportType,
      risk: draft.risk, riskDescription: draft.riskDescription,
    };
    setFormError('');
    try {
      if (editingId !== null) await workforceApi.updateDsr(editingId, body);
      else await workforceApi.submitDsr(body);
      const refreshedRows = await workforceApi.dsr();
      setRows(refreshedRows.map(mapDsrRecord));
      if (user?.role === 'EMPLOYEE') setDsrReminder(getDsrReminderFromReports(refreshedRows));
      setApiError('');
      setDialogOpen(false);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Unable to save this DSR entry.');
    }
  };

  const pendingReviewCount = rows.filter((row) => !isDsrReviewed(row.status) && row.status.trim() !== '').length;
  const applyMonthFilter = async () => {
    setApiError('');
    try {
      const records = await workforceApi.dsr(month || undefined);
      setRows(records.map(mapDsrRecord));
      setAppliedMonth(month);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to filter DSR entries by month.');
    }
  };
  const deleteDsr = async () => {
    if (!deleteTarget) return;
    try {
      await workforceApi.deleteDsr(deleteTarget.id);
      setRows((current) => current.filter((entry) => entry.id !== deleteTarget.id));
      setApiError('');
      setDeleteTarget(null);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to delete this DSR entry.');
      setDeleteTarget(null);
    }
  };

  const shiftMonth = (by: number) => {
    const base = month || new Date().toISOString().slice(0, 7);
    const [y, m] = base.split('-').map(Number);
    const d = new Date(y, m - 1 + by, 1);
    setMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };
  useEffect(() => { if (month !== appliedMonth) void applyMonthFilter(); }, [month]); // eslint-disable-line react-hooks/exhaustive-deps

  const approve = async (row: DsrRow) => {
    try {
      const savedDecision = await workforceApi.decideDsr(row.id, 'APPROVED');
      setRows((current) => current.map((entry) => (entry.id === row.id ? mapDsrRecord(savedDecision) : entry)));
      const databaseRows = await workforceApi.dsr(appliedMonth || undefined);
      setRows(databaseRows.map(mapDsrRecord));
      setApiError('');
    } catch (error) {
      setApiError(error instanceof Error ? error.message : 'Unable to approve this DSR entry.');
    }
  };

  const inMonth = rows.filter((r) => !appliedMonth || r.date.startsWith(appliedMonth));
  const hours = inMonth.reduce((s, r) => s + r.hours, 0);
  const approved = inMonth.filter((r) => isDsrApproved(r.status)).length;
  const rejected = inMonth.filter((r) => isDsrRejected(r.status)).length;
  const risky = inMonth.filter((r) => /^(yes|high|true)/i.test(r.risk.trim())).length;
  const pendingInMonth = inMonth.filter((r) => isPendingStatus(r.status)).length;
  const mine = rows.filter((r) => r.employeeId === user?.id);
  const myDates = new Set(mine.map((r) => r.date));
  /** The last 10 weekdays, ending today, with whether the signed-in user filed a DSR. */
  const week = useMemo(() => {
    const out: { iso: string; label: string; day: string; filed: boolean; today: boolean }[] = [];
    const d = new Date();
    while (out.length < 10) {
      if (d.getDay() !== 0 && d.getDay() !== 6) {
        const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        out.unshift({ iso, label: String(d.getDate()), day: d.toLocaleDateString(undefined, { weekday: 'short' }), filed: myDates.has(iso), today: out.length === 0 && d.toDateString() === new Date().toDateString() });
      }
      d.setDate(d.getDate() - 1);
    }
    return out;
  }, [rows, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const streak = (() => { let n = 0; for (let i = week.length - 1; i >= 0; i--) { if (week[i].filed) n++; else if (!week[i].today) break; } return n; })();
  const missed = week.filter((w) => !w.filed && !w.today).length;
  const monthLabel = appliedMonth ? new Date(`${appliedMonth}-01T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'All months';
  const toggle = (f: typeof focus) => setFocus((c) => (c === f ? '' : f));
  const isManager = user?.role === 'MANAGER' || user?.role === 'TEAM_MANAGER' || user?.role === 'PROJECT_MANAGER';

  const columns: Column<DsrRow>[] = [
    { key: 'date', label: 'Date', value: (r) => r.date, render: (r) => <Box sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{new Date(`${r.date}T00:00:00`).toLocaleDateString(undefined, { day: '2-digit', month: 'short' })}<Box sx={{ fontSize: 11.5, fontWeight: 600, color: 'var(--gn-text-3)' }}>{new Date(`${r.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'long' })}</Box></Box> },
    { key: 'project', label: 'Project / Employee', width: 260, value: (r) => `${r.project} ${r.projectTask} ${r.employeeName} ${r.employeeId}`, render: (r) => <Box sx={{ display: 'grid', gap: 0.35, minWidth: 0 }}>
      <Box sx={{ fontWeight: 800 }}>{r.project || '—'}</Box>
      {r.projectTask && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.projectTask}</Box>}
      <Box sx={{ mt: 0.45, pt: 0.45, borderTop: '1px solid var(--gn-border)', fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)' }}>{r.employeeName || 'Employee'}</Box>
      {r.employeeId && <Box sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{r.employeeId}</Box>}
    </Box> },
    { key: 'summary', label: 'Summary', value: (r) => r.summary, long: true, width: 440 },
    { key: 'support', label: 'Work location', value: (r) => r.supportType },
    { key: 'priority', label: 'Priority', value: (r) => r.priority, render: (r) => <StatusChip label={r.priority || '—'} tone={/high|critical/i.test(r.priority) ? 'danger' : /low/i.test(r.priority) ? 'neutral' : 'warning'} /> },
    { key: 'hours', label: 'Hours', value: (r) => r.hours, align: 'right', render: (r) => <Box sx={{ fontWeight: 800 }}>{r.hours}h</Box> },
    { key: 'status', label: 'Status', value: (r) => r.status || 'Pending', render: (r) => <Tooltip title={r.rejectReason ? `Reason: ${r.rejectReason}` : ''}><span><StatusChip label={r.status || 'Pending'} /></span></Tooltip> },
    { key: 'risk', label: 'Risk', value: (r) => r.risk, render: (r) => (/^(yes|high|true)/i.test(r.risk.trim()) ? <Tooltip title={r.riskDescription || ''}><Box sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, color: 'var(--gn-danger)', fontWeight: 800 }}><AlertTriangle size={14} />{r.risk}</Box></Tooltip> : <Box sx={{ color: 'var(--gn-text-muted)' }}>{r.risk || '—'}</Box>) },
    { key: 'rejectReason', label: 'Reject Reason', value: (r) => r.rejectReason, long: true, width: 220 },
    { key: 'reassignReason', label: 'Reassign Reason', value: (r) => r.reassignReason, long: true, width: 220 },
    { key: 'manager', label: 'Reporting manager', value: (r) => r.manager, hidden: true },
    { key: 'riskDescription', label: 'Risk description', value: (r) => r.riskDescription, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={FileText} title="Daily status reports" subtitle={`${monthLabel} · ${inMonth.length} report${inMonth.length === 1 ? '' : 's'} · ${Math.round(hours).toLocaleString()} hours`}
        actions={
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.3, p: 0.5, borderRadius: '14px', bgcolor: 'var(--gn-surface)', boxShadow: 'var(--gn-shadow-sm)' }}>
              <IconButton size="small" onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size={18} /></IconButton>
              <Box component="label" sx={{ position: 'relative', minWidth: 132, textAlign: 'center', fontWeight: 800, fontSize: 14, color: 'var(--gn-text)', cursor: 'pointer' }}>
                {monthLabel}
                <Box component="input" type="month" value={month} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMonth(e.target.value)} aria-label="Filter by month" sx={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
              </Box>
              <IconButton size="small" onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size={18} /></IconButton>
              {month && <Tooltip title="Show all months"><IconButton size="small" onClick={() => setMonth('')} aria-label="All months"><CalendarRange size={16} /></IconButton></Tooltip>}
            </Box>
            <Button variant="contained" startIcon={<Plus size={17} />} onClick={() => void openCreate()}>New report</Button>
          </Box>
        } />
      {apiError && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setApiError('')}>{apiError}</Alert>}
      {user?.role === 'EMPLOYEE' && dsrReminder?.overdue && (
        <Alert severity="warning" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void openCreate()}>File now</Button>}>
          {dsrReminder.message}{dsrReminder.lastSubmitted ? ` Last DSR submitted: ${dsrReminder.lastSubmitted}.` : ' No DSR has been submitted yet.'}
        </Alert>
      )}
      {isManager && pendingReviewCount > 0 && (
        <Alert severity="info" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => setFocus('pending')}>Review</Button>}>{pendingReviewCount} employee DSR {pendingReviewCount === 1 ? 'entry is' : 'entries are'} waiting for your review.</Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: mine.length || user?.role === 'EMPLOYEE' ? '5fr 4fr' : '1fr' }, gap: 2, mb: 2.4 }}>
        {(mine.length > 0 || user?.role === 'EMPLOYEE') && (
          <Box sx={panelSx}>
            <Typography sx={panelTitle}><Flame size={14} /> Your last 10 working days</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(10, 1fr)', gap: 0.8 }}>
              {week.map((w, i) => (
                <Tooltip key={w.iso} title={w.filed ? 'Report filed' : w.today ? 'Today — not filed yet' : 'Missed — click to file it'}>
                  <Box component="button" type="button" onClick={() => { if (!w.filed) { void openCreate().then(() => setDraft((d) => ({ ...d, date: w.iso }))); } }}
                    sx={{ p: 0, py: 1, border: '1.5px solid', borderColor: w.today ? 'var(--gn-primary)' : 'transparent', borderRadius: '14px', cursor: w.filed ? 'default' : 'pointer', fontFamily: 'inherit', color: w.filed ? '#fff' : 'var(--gn-text-2)', background: w.filed ? 'var(--gn-gradient)' : 'var(--gn-surface-2)', animation: 'gn-pop .35s ease both', animationDelay: `${i * 35}ms`, '&:hover': w.filed ? undefined : { borderColor: 'var(--gn-warning)' } }}>
                    <Typography sx={{ fontSize: 10.5, fontWeight: 700, opacity: 0.85 }}>{w.day}</Typography>
                    <Typography sx={{ fontSize: 17, fontWeight: 800 }}>{w.label}</Typography>
                    <Box sx={{ display: 'grid', placeItems: 'center', height: 16 }}>{w.filed ? <CircleCheck size={14} /> : !w.today && <XCircle size={14} color="var(--gn-warning)" />}</Box>
                  </Box>
                </Tooltip>
              ))}
            </Box>
            <Typography sx={{ mt: 1.4, fontSize: 13.5, fontWeight: 650, color: 'var(--gn-text-2)' }}>
              {streak > 0 ? `🔥 ${streak}-day streak. ` : ''}{missed ? `${missed} missed day${missed === 1 ? '' : 's'} — tap one to file it.` : 'No gaps — nice work.'}
            </Typography>
          </Box>
        )}
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1.6 }}>
          <InsightCard icon={Clock} tone="var(--gn-primary)" title={`${Math.round(hours).toLocaleString()} hours`} detail={`${monthLabel}`} active={!focus} onClick={() => setFocus('')} />
          <InsightCard icon={Hourglass} tone="var(--gn-warning)" title={`${pendingInMonth} awaiting review`} detail={canApprove ? 'Approve them from the table' : 'With your manager'} active={focus === 'pending'} onClick={() => toggle('pending')} />
          <InsightCard icon={CircleCheck} tone="var(--gn-success, #16a34a)" title={`${approved} approved`} detail="Approved DSR reports" active={focus === 'approved'} onClick={() => toggle('approved')} />
          <InsightCard icon={XCircle} tone="var(--gn-danger)" title={`${rejected} rejected`} detail="Hover a status to see why" active={focus === 'rejected'} onClick={() => toggle('rejected')} />
          <InsightCard icon={AlertTriangle} tone="var(--gn-t5, var(--gn-warning))" title={`${risky} flagged risks`} detail="Reports marked with a risk" active={focus === 'risk'} onClick={() => toggle('risk')} />
        </Box>
      </Box>

      <DataTable rows={filteredRows} columns={columns} exportName={`dsr${appliedMonth ? `-${appliedMonth}` : ''}`} getKey={(r) => String(r.id)}
        filters={[{ key: 'project', label: 'Project', value: (r) => r.project }, { key: 'status', label: 'Status', value: (r) => r.status || 'Pending' }, { key: 'priority', label: 'Priority', value: (r) => r.priority }]}
        searchPlaceholder="Search project, task or summary…"
        rowActions={(row) => (
          <Box sx={{ display: 'flex', gap: 0.3 }}>
            {((row.employeeId === user?.id || user?.role === 'ADMIN') || (canApprove && row.canApprove)) && <Tooltip title={isDsrApproved(row.status) ? 'Approved reports are locked' : 'Edit'}><span><IconButton size="small" onClick={() => void openEdit(row)} disabled={isDsrApproved(row.status)} aria-label="Edit DSR entry"><SquarePen size={16} /></IconButton></span></Tooltip>}
            <Tooltip title={isDsrReviewed(row.status)
              ? `Already ${isDsrApproved(row.status) ? 'approved' : 'reviewed'}`
              : canApprove && row.canApprove
                ? 'Approve as reporting manager'
                : 'Only this employee’s reporting manager can approve'}>
              <span><IconButton size="small" color="success" onClick={() => void approve(row)}
                disabled={!canApprove || !row.canApprove || isDsrReviewed(row.status)}
                aria-label="Approve DSR entry (reporting manager only)"><CircleCheck size={17} /></IconButton></span>
            </Tooltip>
            {((row.employeeId === user?.id || user?.role === 'ADMIN') || (canApprove && row.canApprove)) && !isDsrReviewed(row.status) && <Tooltip title="Delete"><IconButton size="small" color="error" onClick={() => setDeleteTarget(row)} aria-label="Delete DSR entry"><Trash2 size={16} /></IconButton></Tooltip>}
          </Box>
        )}
        emptyTitle={focus ? 'Nothing in this group' : 'No reports for this period'} emptyHint={focus ? 'Click the card again to clear the filter.' : 'File today’s report in under a minute.'}
        emptyAction={<Button variant="contained" startIcon={<Plus size={16} />} onClick={() => void openCreate()}>New report</Button>} />

      <DsrFormDialog
        open={dialogOpen}
        editing={editingId !== null}
        draft={draft}
        setDraft={setDraft}
        projects={draft.project && !formProjects.includes(draft.project) ? [...formProjects, draft.project] : formProjects}
        tasks={formTasks}
        manager={formReportingManager}
        attendanceHours={attendance?.date === draft.date ? attendance.hours : undefined}
        attendanceStatus={attendance?.date === draft.date ? attendance.status : undefined}
        error={formError}
        onProjectChange={(project) => void handleProjectChange(project)}
        onClose={() => setDialogOpen(false)}
        onSubmit={saveDraft}
      />
      <Dialog open={deleteTarget !== null} onClose={() => setDeleteTarget(null)} maxWidth="xs" fullWidth slotProps={{ paper: { sx: { borderRadius: '24px' } } }}>
        <Box sx={{ p: 3, textAlign: 'center' }}>
          <Box sx={{ width: 64, height: 64, mx: 'auto', mb: 1.6, borderRadius: '20px', display: 'grid', placeItems: 'center', color: 'var(--gn-danger)', bgcolor: 'var(--gn-danger-soft)' }}><Trash2 size={28} /></Box>
          <Typography sx={{ fontSize: 20, fontWeight: 800 }}>Delete this DSR?</Typography>
          <Typography sx={{ mt: 0.8, color: 'var(--gn-text-3)' }}>The report for <b>{deleteTarget?.date}</b>{deleteTarget?.project ? ` (${deleteTarget.project})` : ''} will be removed permanently.</Typography>
          <Box sx={{ display: 'flex', gap: 1.2, mt: 2.6 }}>
            <Button fullWidth variant="outlined" onClick={() => setDeleteTarget(null)} sx={{ height: 46, borderRadius: '13px' }}>Keep it</Button>
            <Button fullWidth variant="contained" color="error" onClick={deleteDsr} startIcon={<Trash2 size={16} />} sx={{ height: 46, borderRadius: '13px', background: 'var(--gn-danger) !important', boxShadow: 'none' }}>Delete</Button>
          </Box>
        </Box>
      </Dialog>
    </>
  );
}
