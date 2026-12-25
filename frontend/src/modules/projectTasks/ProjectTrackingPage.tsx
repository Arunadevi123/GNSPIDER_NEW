import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Tab, Tabs, TextField, Typography,
} from '@mui/material';
import { CalendarDays, CheckCircle2, Clock, FileText, FolderKanban, Radar, RotateCcw, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { splitManagers } from '../projects/projectManagers';
import { CompletionActions, CompletionStatus } from './CompletionFlow';
import { TaskFileLinks } from './TaskFiles';
import { workforceApi } from '../../api/authApi';
import { taskTimeColumns } from './taskTimes';
import { activityLabel, errorMessage, isDsrOfTask, isOverdue, istNow, plural, projectClosed, prettyDate, priorityTone, projectLabel, projectTaskApi, statusTone, workingDays, type ProjectTask, type TaskLog, type TaskStatus } from './projectTaskApi';

interface Summary {
  key: string; project: string; employeeId?: string; employeeName?: string; manager: string; employees: number; tasks: number; completed: number;
  plannedDays: number; daysWorked: number; leaveDays: number; hours: number; last: string;
}

/** Adds up the entries of one project, or of one employee in one project. */
function summarise(key: string, tasks: ProjectTask[], logs: TaskLog[], projectsOf: Map<string, Set<string>>): Summary & { projectCount: number } {
  const first: Partial<ProjectTask> & { projectRef: number; employeeId: string } = tasks[0] ?? { ...logs[0], task: logs[0].task };
  const work = logs.filter((l) => l.type === 'WORK');
  return {
    key, project: projectLabel(first) === 'Project' && logs[0]?.projectName ? logs[0].projectName : projectLabel(first), employeeId: first.employeeId, employeeName: first.employeeName, manager: first.projectManagers || first.projectManager || '',
    projectCount: projectsOf.get(first.employeeId)?.size ?? 0,
    employees: new Set(tasks.map((t) => t.employeeId)).size, tasks: tasks.length, completed: tasks.filter((t) => t.status === 'Completed').length,
    plannedDays: workingDays(first.projectStart, first.projectEnd), daysWorked: new Set(work.map((l) => l.date)).size,
    leaveDays: new Set(logs.filter((l) => l.type === 'LEAVE').map((l) => `${l.employeeId}|${l.date}`)).size,
    hours: work.reduce((sum, l) => sum + l.hours, 0), last: logs.reduce((latest, l) => (l.date > latest ? l.date : latest), ''),
  };
}

/** Project of a row: its project id, or the DSR project name when the project is not in the system. */
const projectKey = (row: { projectRef: number; projectName?: string }) => (row.projectRef ? String(row.projectRef) : `name:${(row.projectName ?? '').toLowerCase()}`);

function groupSummaries(tasks: ProjectTask[], logs: TaskLog[], keyOf: (row: { projectRef: number; employeeId: string; projectName?: string }) => string) {
  const taskGroups = new Map<string, ProjectTask[]>();
  const logGroups = new Map<string, TaskLog[]>();
  const projectsOf = new Map<string, Set<string>>();
  tasks.forEach((t) => { const k = keyOf(t); taskGroups.set(k, [...(taskGroups.get(k) ?? []), t]); });
  logs.forEach((l) => { const k = keyOf(l); logGroups.set(k, [...(logGroups.get(k) ?? []), l]); });
  [...tasks, ...logs].forEach((r) => projectsOf.set(r.employeeId, (projectsOf.get(r.employeeId) ?? new Set()).add(projectKey(r))));
  // DSR work on a project with no task still counts for that project.
  return [...new Set([...taskGroups.keys(), ...logGroups.keys()])].map((key) => summarise(key, taskGroups.get(key) ?? [], logGroups.get(key) ?? [], projectsOf));
}

/**
 * Project Tracking. Embedded inside the Resource Utilization Report it shows without its own page header, and its
 * Project filter is linked to the report's: linkedProject (a project name) selects it here, and choosing a project here
 * calls onProjectChange so the report focuses on it too.
 */
export interface TrackingSummary {
  projects: number; tasks: number; completed: number; hours: number; days: number; leaveDays: number; people: number;
  byProject: { label: string; value: number }[];
  /** Tasks not completed, and those past their complete-by date. */
  open: number; overdue: number;
  /** Person with the most tasks: [name, tasks]. */
  topPerson?: [string, number];
  tasksByProject: { label: string; value: number }[];
  /** [YYYY-MM, tasks starting that month] and [YYYY-MM, hours worked that month], oldest first. */
  tasksByMonth: [string, number][]; hoursByMonth: [string, number][];
}

export default function ProjectTrackingPage({ embedded = false, linkedProject = '', onProjectChange, onSummary }: {
  embedded?: boolean; linkedProject?: string; onProjectChange?: (projectName: string) => void;
  /** Embedded: the tracking totals in view, so the report's own cards show them and this page drops its duplicate cards. */
  onSummary?: (summary: TrackingSummary) => void;
} = {}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const employeeView = user?.role === 'EMPLOYEE';
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [logs, setLogs] = useState<TaskLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'tasks' | 'daily' | 'employee' | 'project'>('tasks');
  const [project, setProject] = useState('');
  const [employee, setEmployee] = useState('');
  const [manager, setManager] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [downloading, setDownloading] = useState(false);
  const [onlyToApprove, setOnlyToApprove] = useState(false);
  const [rejecting, setRejecting] = useState<ProjectTask | null>(null);
  const [reason, setReason] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  /** Asking for the month of a timesheet download: which layout it is for. */
  const [timesheetFor, setTimesheetFor] = useState<'daily' | 'task' | 'project' | null>(null);
  const [timesheetMonth, setTimesheetMonth] = useState(() => new Date().toISOString().slice(0, 7));

  const load = useCallback(() => Promise.all([projectTaskApi.tasks(), projectTaskApi.logs(), projectTaskApi.dsrEntries().catch(() => [] as TaskLog[])])
    .then(([nextTasks, nextLogs, dsr]) => { setTasks(nextTasks); setLogs([...nextLogs.map((l) => ({ ...l, source: 'TASK' as const })), ...dsr]); })
    .catch((reason: unknown) => setError(errorMessage(reason, 'Unable to load project tracking.')))
    .finally(() => setLoading(false)), []);
  useEffect(() => { void load(); }, [load]);

  // The Project dropdown lists open projects only; a closed project's rows still show in the tables.
  const projects = useMemo(() => {
    const closed = new Set(tasks.filter(projectClosed).map((t) => t.projectRef));
    return [...new Map([...logs.filter((l) => l.projectRef).map((l): [number, string] => [l.projectRef, projectLabel(l)]), ...tasks.map((t): [number, string] => [t.projectRef, projectLabel(t)])]).entries()]
      .filter(([id]) => !closed.has(id));
  }, [tasks, logs]);
  const employees = useMemo(() => [...new Map([...logs, ...tasks].map((t) => [t.employeeId, t.employeeName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [tasks, logs]);
  // Names a project goes by (short code, ID, label), to match the report's project name to this page's project.
  const namesOf = useCallback((ref: number) => {
    const row = [...tasks, ...logs].find((x) => x.projectRef === ref);
    return row ? [row.projectName, (row as { projectId?: string }).projectId, projectLabel(row)].filter(Boolean).map((v) => String(v).trim().toLowerCase()) : [];
  }, [tasks, logs]);
  useEffect(() => {
    if (!embedded) return;
    const wanted = linkedProject.trim().toLowerCase();
    const match = wanted ? projects.find(([id]) => namesOf(id).includes(wanted)) : undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setProject(match ? String(match[0]) : '');
  }, [embedded, linkedProject, projects, namesOf]);
  const chooseProject = (value: string) => {
    setProject(value);
    if (!onProjectChange) return;
    const row = [...tasks, ...logs].find((x) => String(x.projectRef) === value);
    onProjectChange(value && row ? String(row.projectName || projectLabel(row)) : '');
  };
  const seesAllManagers = user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'HR';
  const managers = useMemo(() => [...new Set(tasks.flatMap((t) => splitManagers(t.projectManager)))].sort((a, b) => a.localeCompare(b)), [tasks]);
  const inScope = (row: { projectRef: number; employeeId: string; projectManager?: string }) => (!manager || splitManagers(row.projectManager).includes(manager)) && (!project || String(row.projectRef) === project) && (!employee || row.employeeId === employee);
  // Finished tasks needing this person: the project manager's next step, or the delivery manager's sign-off.
  const needsMe = (t: ProjectTask) => t.status === 'Pending Approval' && (t.canDmReview || (t.canApprove && t.dmStatus !== 'Requested'));
  const toApprove = tasks.filter(needsMe);
  // Daily updates from the team waiting for this reporting manager.
  // Daily work is approved on the DSR page, so nothing from the daily entries waits here.
  const entriesToApprove: TaskLog[] = [];
  const shownTasks = tasks.filter((t) => inScope(t) && (!onlyToApprove || needsMe(t)));
  // Daily entries: the DSR entries, plus task updates employees posted before (no new task updates are taken).
  const shownLogs = logs.filter((l) => inScope(l) && (!from || l.date >= from) && (!to || l.date <= to) && (!onlyToApprove || (l.canApprove && l.reviewStatus === 'Pending')));
  const summaryJson = (() => {
    const worked = shownLogs.filter((l) => l.type === 'WORK');
    const perProject = new Map<string, number>();
    const nameOf = (r: { projectName?: string; projectRef: number }) => (projectLabel(r) === 'Project' && r.projectName ? r.projectName : projectLabel(r));
    worked.forEach((l) => { const name = nameOf(l); perProject.set(name, (perProject.get(name) ?? 0) + l.hours); });
    const count = <T,>(items: T[], keyOf: (item: T) => string, amount: (item: T) => number = () => 1) => {
      const m = new Map<string, number>();
      items.forEach((item) => { const k = keyOf(item); if (k) m.set(k, (m.get(k) ?? 0) + amount(item)); });
      return m;
    };
    const byPerson = [...count(shownTasks, (x) => x.employeeName || x.employeeId).entries()].sort((a, b) => b[1] - a[1]);
    const summary: TrackingSummary = {
      projects: new Set([...shownTasks, ...shownLogs].map(projectKey)).size,
      tasks: shownTasks.length,
      completed: shownTasks.filter((t) => t.status === 'Completed').length,
      hours: Math.round(worked.reduce((sum, l) => sum + l.hours, 0) * 100) / 100,
      days: new Set(worked.map((l) => l.date)).size,
      leaveDays: new Set(shownLogs.filter((l) => l.type === 'LEAVE').map((l) => `${l.employeeId}|${l.date}`)).size,
      people: new Set([...shownTasks, ...shownLogs].map((r) => r.employeeId)).size,
      byProject: [...perProject.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value })),
      open: shownTasks.filter((x) => x.status !== 'Completed').length,
      overdue: shownTasks.filter(isOverdue).length,
      topPerson: byPerson[0],
      tasksByProject: [...count(shownTasks, nameOf).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value })),
      tasksByMonth: [...count(shownTasks, (x) => (x.startDate || x.dueDate || '').slice(0, 7)).entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6),
      hoursByMonth: [...count(worked, (l) => l.date.slice(0, 7), (l) => l.hours).entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6),
    };
    return JSON.stringify(summary);
  })();
  useEffect(() => { if (onSummary && !loading) onSummary(JSON.parse(summaryJson) as TrackingSummary); }, [onSummary, loading, summaryJson]);
  const work = shownLogs.filter((l) => l.type === 'WORK');
  const hours = work.reduce((sum, l) => sum + l.hours, 0);
  const dsrLogs = useMemo(() => logs.filter((l) => l.source === 'DSR' && (!from || l.date >= from) && (!to || l.date <= to)), [logs, from, to]);
  // Task updates plus the DSR entries the employee filed on this task, newest first.
  // A task's work: its earlier task updates and the DSR entries the employee filed on it, newest first.
  const updatesOf = (t: ProjectTask) => [...logs.filter((l) => l.source !== 'DSR' && l.taskId === t.id && (!from || l.date >= from) && (!to || l.date <= to)), ...dsrLogs.filter((l) => isDsrOfTask(l, t))]
    .sort((a, b) => b.date.localeCompare(a.date));
  const workedOn = (t: ProjectTask) => {
    const entries = updatesOf(t);
    const worked = entries.filter((l) => l.type === 'WORK');
    const local = { days: worked.length, hours: worked.reduce((sum, l) => sum + l.hours, 0), leave: entries.length - worked.length };
    // Without a date range, the server's totals (task updates + DSR entries on this task) are the reference,
    // so DSR work shows here even when the DSR list could not be loaded.
    if (from || to) return local;
    return { days: Math.max(local.days, Number(t.daysWorked) || 0), hours: Math.round(Math.max(local.hours, Number(t.hours) || 0) * 100) / 100, leave: Math.max(local.leave, Number(t.leaveDays) || 0) };
  };

  /** The employee's projects: their tasks (with milestone / activity) and hours from task updates and DSR. */
  const myProjects = useMemo(() => {
    if (!employeeView) return [];
    const byProject = new Map<string, { key: string; name: string; manager: string; tasks: ProjectTask[]; hours: number; dates: Set<string> }>();
    const entry = (row: { projectRef: number; projectName?: string; projectId?: string; projectManager?: string }) => {
      const key = projectKey(row);
      if (!byProject.has(key)) byProject.set(key, { key, name: row.projectRef ? projectLabel(row) : row.projectName || 'Project', manager: row.projectManager ?? '', tasks: [], hours: 0, dates: new Set() });
      return byProject.get(key)!;
    };
    tasks.filter((t) => t.mine).forEach((t) => entry(t).tasks.push(t));
    logs.filter((l) => l.employeeId.toLowerCase() === (user?.id ?? '').toLowerCase() && l.type === 'WORK').forEach((l) => { const p = entry(l); p.hours += l.hours; p.dates.add(l.date); });
    return [...byProject.values()].map((p) => ({ ...p, hours: Math.round(p.hours * 100) / 100, days: p.dates.size })).sort((a, b) => b.hours - a.hours);
  }, [employeeView, tasks, logs, user?.id]);

  /** The monthly timesheet in the DSR Summary format: by task, daily, or by project. */
  const downloadTimesheet = async () => {
    if (!timesheetFor || !/^\d{4}-\d{2}$/.test(timesheetMonth)) return;
    setDownloading(true); setError('');
    try {
      const { blob, filename } = await workforceApi.exportDsrTimesheet(timesheetMonth, timesheetFor);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = filename; link.click();
      URL.revokeObjectURL(url);
      setTimesheetFor(null);
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to download this timesheet.'));
      setTimesheetFor(null);
    } finally {
      setDownloading(false);
    }
  };
  const changeStatus = async (task: ProjectTask, status: TaskStatus) => {
    try {
      await projectTaskApi.setStatus(task.id, status);
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to change the status.'));
    }
  };
  const sendBack = async () => {
    if (!rejecting || !reason.trim()) return;
    setBusyId(rejecting.id); setError(''); setMessage('');
    try {
      await projectTaskApi.reject(rejecting.id, reason.trim());
      setMessage(`Sent "${rejecting.task}" back to ${rejecting.employeeName}.`);
      setRejecting(null); setReason('');
      await load();
    } catch (failure) {
      setError(errorMessage(failure, 'Unable to send this task back.'));
    } finally {
      setBusyId(null);
    }
  };
  const entryTitle = (l: TaskLog) => `${prettyDate(l.date)} · ${l.type === 'LEAVE' ? 'Leave' : `${l.hours}h`}`;
  const hasActions = tasks.some((t) => t.mine || needsMe(t) || (t.canApprove && t.status === 'Pending Approval'));
  const taskColumns: Column<ProjectTask>[] = [
    { key: 'employee', label: 'Employee', value: (t) => `${t.employeeName} ${t.employeeId}`, render: (t) => <NameCell name={t.employeeName} sub={t.employeeId} /> },
    { key: 'task', label: 'Project task', value: (t) => `${t.task} ${projectLabel(t)}`, render: (t) => (
      <Box sx={{ minWidth: 180, maxWidth: 260, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
        <Box sx={{ fontWeight: 800 }}>{t.task}</Box>
        <Box sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{projectLabel(t)}</Box>
        {activityLabel(t) && <Box sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-primary-strong)' }}>{activityLabel(t)}</Box>}
      </Box>
    ) },
    { key: 'assignedBy', label: 'Assigned by', value: (t) => t.assignedBy ?? '', render: (t) => <Box sx={{ minWidth: 130, whiteSpace: 'normal' }}>{t.assignedBy || '—'}</Box> },
    { key: 'description', label: 'Description', value: (t) => t.description ?? '', long: true, width: 200 },
    { key: 'summary', label: 'Employee summary', long: true, width: 240, value: (t) => updatesOf(t).map((l) => `${entryTitle(l)}: ${l.summary}`).join('\n'), render: (t) => {
      const [latest, ...older] = updatesOf(t);
      if (!latest) return <Box sx={{ color: 'var(--gn-text-3)' }}>{from || to ? 'No update in these dates' : 'No update yet'}</Box>;
      return (
        <Box sx={{ minWidth: 220, maxWidth: 300, pl: 1, borderLeft: '3px solid var(--gn-primary)', fontSize: 12.5, whiteSpace: 'normal' }}>
          <b>{entryTitle(latest)}</b>
          {latest.source === 'DSR' && <Box component="span" sx={{ ml: 0.6, fontSize: 11.5, fontWeight: 800, color: /^approved/i.test(latest.taskStatus) ? 'var(--gn-success)' : 'var(--gn-warning)' }}>· DSR {/^approved/i.test(latest.taskStatus) ? 'approved' : 'pending'}</Box>}
          {latest.reviewStatus && <Box component="span" sx={{ ml: 0.6, fontSize: 11.5, fontWeight: 800, color: latest.reviewStatus === 'Approved' ? 'var(--gn-success)' : latest.reviewStatus === 'Rejected' ? 'var(--gn-danger)' : 'var(--gn-warning)' }}>
            {latest.reviewStatus === 'Pending' ? '· Waiting approval' : `· ${latest.reviewStatus}`}
          </Box>}
          <Box sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{latest.summary}</Box>
          <TaskFileLinks files={latest.files} />
          {older.length > 0 && <Box sx={{ color: 'var(--gn-text-3)' }}>{plural(older.length, 'earlier update')} in Daily entries</Box>}
        </Box>
      );
    } },
    // The project's assigned managers, and the person the employee reports to (who also approves their work).
    { key: 'projectManager', label: 'Project Manager', value: (t) => t.projectManagers || t.projectManager || '', render: (t) => <Box sx={{ minWidth: 130, whiteSpace: 'normal' }}>{t.projectManagers || t.projectManager || '—'}</Box> },
    { key: 'manager', label: 'Reporting Manager', value: (t) => t.reportingManager || t.projectManager || '', render: (t) => <Box sx={{ minWidth: 130, whiteSpace: 'normal' }}>{t.reportingManager || t.projectManager || '—'}</Box> },
    { key: 'start', label: 'Start', value: (t) => t.startDate, render: (t) => prettyDate(t.startDate) },
    { key: 'due', label: 'Complete on', value: (t) => t.dueDate, render: (t) => <Box>{prettyDate(t.dueDate)}{isOverdue(t) && <Box sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-danger)' }}>Overdue</Box>}</Box> },
    { key: 'days', label: 'Days', align: 'right', value: (t) => workingDays(t.startDate, t.dueDate) },
    { key: 'priority', label: 'Priority', value: (t) => t.priority, render: (t) => <StatusChip label={t.priority} tone={priorityTone(t.priority)} /> },
    { key: 'status', label: 'Status', value: (t) => t.status, render: (t) => <Box sx={{ minWidth: 130, whiteSpace: 'normal' }}>
      <StatusChip label={t.status} tone={statusTone(t.status)} />
      <CompletionStatus task={t} />
      {t.reviewNote && t.status !== 'Completed' && t.status !== 'Pending Approval' && <Box sx={{ mt: 0.4, fontSize: 12, color: 'var(--gn-danger)' }}>Sent back: {t.reviewNote}</Box>}
    </Box> },
    { key: 'worked', label: 'Worked', value: (t) => workedOn(t).hours, render: (t) => {
      const total = workedOn(t);
      const dsr = Number(t.dsrCount) || 0;
      const waiting = Number(t.dsrPending) || 0;
      return <Box>{plural(total.days, 'day')} · {total.hours}h{total.leave > 0 && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{total.leave} on leave</Box>}
        {/* The DSR entries filed on this task: approved in DSR (or here) shows as approved. */}
        {dsr > 0 && <Box sx={{ mt: 0.5 }}><StatusChip label={waiting > 0 ? `${waiting} of ${plural(dsr, 'DSR')} to approve` : `${plural(dsr, 'DSR')} approved`} tone={waiting > 0 ? 'warning' : 'success'} /></Box>}
      </Box>;
    } },
    ...taskTimeColumns(),
  ];
  // Daily entries use the DSR Summary layout (each person sees only their own entries; managers their team's).
  // Daily entries show this month (IST) only; older months are in the DSR Summary. A From / To date shows that range instead.
  const thisMonth = istNow().date.slice(0, 7);
  const dailyRows = from || to ? shownLogs : shownLogs.filter((l) => l.date.startsWith(thisMonth));
  const dsrStatusOf = (l: TaskLog) => (l.source === 'DSR' ? l.taskStatus || 'Submitted' : l.reviewStatus === 'Pending' ? 'Waiting approval' : l.reviewStatus || 'Task update');
  const daily: Column<TaskLog>[] = [
    { key: 'type', label: 'Project Type', value: (l) => l.projectType ?? '', render: (l) => (l.projectType ? <Box sx={{ display: 'inline-flex', px: 1, py: 0.3, borderRadius: '8px', fontSize: 12, fontWeight: 800, bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-primary-strong)', whiteSpace: 'nowrap' }}>{l.projectType}</Box> : '—') },
    { key: 'code', label: 'Project Short Code', value: (l) => l.projectId ?? '', render: (l) => <Box sx={{ fontWeight: 700, color: 'var(--gn-text-2)', whiteSpace: 'nowrap' }}>{l.projectId || '—'}</Box> },
    { key: 'project', label: 'Project Name', value: (l) => l.projectName ?? '', render: (l) => <Box sx={{ fontWeight: 800 }}>{l.projectName || '—'}</Box> },
    { key: 'manager', label: 'Manager Name', value: (l) => l.reportingManager ?? '', render: (l) => l.reportingManager || '—' },
    { key: 'employee', label: 'Employee Name', value: (l) => l.employeeName, render: (l) => <Box sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{l.employeeName}</Box> },
    { key: 'activity', label: 'Activity', value: (l) => l.task, long: true, width: 180 },
    { key: 'hours', label: 'Work Hours', align: 'center', value: (l) => (l.type === 'LEAVE' ? 'Leave' : l.hours), render: (l) => (l.type === 'LEAVE' ? <StatusChip label="Leave" tone="violet" /> : <Box sx={{ fontWeight: 800, color: l.hours > 9 ? 'var(--gn-danger)' : 'var(--gn-text)' }}>{l.hours}</Box>) },
    { key: 'status', label: 'DSR Status', value: (l) => dsrStatusOf(l), render: (l) => { const st = dsrStatusOf(l); return <StatusChip label={st} tone={/^approved/i.test(st) ? 'success' : /^rejected/i.test(st) ? 'danger' : st === 'Task update' ? 'info' : 'warning'} />; } },
    { key: 'date', label: 'DSR Date', value: (l) => l.date, render: (l) => <Box sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{prettyDate(l.date)}</Box> },
    { key: 'summary', label: 'Summary', value: (l) => l.summary, long: true, width: 230, hidden: true },
    { key: 'employeeId', label: 'Employee ID', value: (l) => l.employeeId, hidden: true },
  ];
  const totals: Column<Summary>[] = [
    { key: 'tasks', label: 'Tasks completed', value: (s) => `${s.completed} of ${s.tasks}` },
    { key: 'days', label: 'Days worked', align: 'right', value: (s) => s.daysWorked, render: (s) => <b>{s.daysWorked}</b> },
    { key: 'leave', label: 'Leave days', align: 'right', value: (s) => s.leaveDays },
    { key: 'hours', label: 'Hours', align: 'right', value: (s) => s.hours, render: (s) => <b>{s.hours}h</b> },
    { key: 'last', label: 'Last update', value: (s) => s.last, render: (s) => prettyDate(s.last) },
  ];
  const byEmployee: Column<Summary>[] = [
    { key: 'employee', label: 'Employee', value: (s) => `${s.employeeName} ${s.employeeId}`, render: (s) => <NameCell name={s.employeeName ?? ''} sub={s.employeeId} /> },
    { key: 'projects', label: 'Projects working on', align: 'right', value: (s) => (s as Summary & { projectCount: number }).projectCount },
    { key: 'project', label: 'Project', value: (s) => s.project },
    ...totals,
  ];
  const byProject: Column<Summary>[] = [
    { key: 'project', label: 'Project', value: (s) => s.project, render: (s) => <b>{s.project}</b> },
    { key: 'manager', label: 'Project Manager', value: (s) => s.manager },
    { key: 'employees', label: 'Employees', align: 'right', value: (s) => s.employees },
    { key: 'planned', label: 'Planned days', align: 'right', value: (s) => s.plannedDays || '' },
    ...totals,
  ];

  return (
    <>
      {!embedded && <PageHeader icon={Radar} title="Project Tracking" subtitle={employeeView ? 'Update what you did on each project task' : 'What employees did, for how many hours and days'} />}
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}
      {(toApprove.length > 0 || entriesToApprove.length > 0 || onlyToApprove) && (
        <Alert severity="info" icon={<CheckCircle2 size={20} />} sx={{ mb: 2, alignItems: 'center' }}
          action={<Button size="small" color="inherit" onClick={() => { setOnlyToApprove((v) => !v); setTab(toApprove.length > 0 || !entriesToApprove.length ? 'tasks' : 'daily'); }}>{onlyToApprove ? 'Show all' : 'Show them'}</Button>}>
          {toApprove.length + entriesToApprove.length > 0
            ? `Waiting for your approval: ${[toApprove.length ? `${plural(toApprove.length, 'finished task')} (Tasks tab)` : '', entriesToApprove.length ? `${plural(entriesToApprove.length, 'daily update')} (Daily entries tab)` : ''].filter(Boolean).join(' and ')}.`
            : 'Nothing left to approve.'}
        </Alert>
      )}

      {!embedded && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' }, gap: 1.6, mb: 2 }}>
        <InsightCard icon={FolderKanban} tone="var(--gn-primary)" title={plural(new Set([...shownTasks, ...shownLogs].map(projectKey)).size, 'project')} detail={`${shownTasks.filter((t) => t.status === 'Completed').length} of ${shownTasks.length} tasks completed`} />
        <InsightCard icon={Clock} tone="var(--gn-warning)" title={`${Math.round(hours * 100) / 100} hours`} detail="Task updates and DSR entries" />
        <InsightCard icon={CalendarDays} tone="var(--gn-success)" title={`${new Set(work.map((l) => l.date)).size} days worked`} detail="Dates with at least one work entry" />
        <InsightCard icon={Users} tone="var(--gn-violet)" title={`${new Set(shownLogs.filter((l) => l.type === 'LEAVE').map((l) => `${l.employeeId}|${l.date}`)).size} leave days`} detail={employeeView ? 'Updated by you' : 'Updated by employees'} />
      </Box>}

      {employeeView && myProjects.length > 0 && (
        // Right after login, each person sees which project every task and activity belongs to, and their hours there.
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))', gap: 1.4, mb: 2 }}>
          {myProjects.map((p) => (
            <Box key={p.key} sx={{ p: 1.6, borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Typography sx={{ fontWeight: 800 }}>{p.name}</Typography>
                <Typography sx={{ fontWeight: 800, color: 'var(--gn-primary-strong)', whiteSpace: 'nowrap' }}>{p.hours}h</Typography>
              </Box>
              <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)', mb: 0.8 }}>{plural(p.tasks.length, 'task')} · {plural(p.days, 'day')} worked{p.manager ? ` · Reporting manager: ${p.manager}` : ''}</Typography>
              {p.tasks.map((t) => (
                <Box key={t.id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, py: 0.4, borderTop: '1px dashed var(--gn-border)', fontSize: 13 }}>
                  <Box sx={{ minWidth: 0 }}><b>{t.task}</b>{activityLabel(t) && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{activityLabel(t)}</Box>}</Box>
                  <StatusChip label={t.status} tone={statusTone(t.status)} />
                </Box>
              ))}
            </Box>
          ))}
        </Box>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.4, mb: 1.6, '& .MuiTextField-root': { bgcolor: 'var(--gn-surface)' } }}>
        {/* Embedded, this Project box also focuses the host report (cards, bars and its tab). */}
        <TextField select size="small" label="Project" value={project} onChange={(e) => chooseProject(e.target.value)} sx={{ minWidth: 240 }}>
          <MenuItem value="">All projects</MenuItem>
          {projects.map(([id, label]) => <MenuItem key={id} value={String(id)}>{label}</MenuItem>)}
        </TextField>
        {seesAllManagers && (
          <TextField select size="small" label="Project manager" value={manager} onChange={(e) => setManager(e.target.value)} sx={{ minWidth: 220 }}>
            <MenuItem value="">All project managers</MenuItem>
            {managers.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
          </TextField>
        )}
        {(!employeeView || tasks.some((t) => !t.mine)) && (
          <TextField select size="small" label="Employee" value={employee} onChange={(e) => setEmployee(e.target.value)} sx={{ minWidth: 220 }}>
            <MenuItem value="">All employees</MenuItem>
            {employees.map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          </TextField>
        )}
        <TextField size="small" type="date" label="From" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField size="small" type="date" label="To" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      </Box>

      <Tabs value={tab} onChange={(_, value: typeof tab) => setTab(value)} sx={{ mb: 1.6 }}>
        <Tab value="tasks" label={employeeView ? 'My tasks' : 'Tasks'} />
        <Tab value="daily" label="Daily entries" />
        {!employeeView && <Tab value="employee" label="By employee" />}
        <Tab value="project" label="By project" />
      </Tabs>

      {tab === 'tasks' ? (
        // The update buttons stay in view while the table scrolls sideways.
        <Box sx={hasActions ? { '& .gn-row-actions': { opacity: 1 }, '& tbody td:last-of-type': { position: 'sticky', right: 0, bgcolor: 'var(--gn-surface)', borderLeft: '1px solid var(--gn-border)' } } : undefined}>
        <DataTable key="tasks" rows={shownTasks} columns={taskColumns} loading={loading} getKey={(t) => String(t.id)} searchPlaceholder="Search task, employee or summary…"
          exportName="my-tasks" exportList
          toolbarExtra={<Button size="small" variant="outlined" startIcon={<FileText size={15} />} onClick={() => void navigate('/reports')} sx={{ height: 38, borderRadius: '10px', textTransform: 'none', fontWeight: 750, whiteSpace: 'nowrap' }}>Open DSR</Button>} exportAction={() => setTimesheetFor('task')} exportLabel="Timesheet (by task)" exportDisabled={downloading}
          rowActions={hasActions ? (t) => (t.status === 'Pending Approval' && (t.canApprove || t.canDmReview) ? (
            <CompletionActions task={t} onSendBack={(task) => { setReason(''); setRejecting(task); }}
              onDone={(_, text) => { setMessage(text); void load(); }} onError={setError} />
          ) : !t.mine || t.status === 'Completed' ? null : t.status === 'Pending Approval'
            ? (t.dmStatus === 'Requested' || t.dmStatus === 'Approved' ? null : <Button size="small" startIcon={<RotateCcw size={14} />} onClick={() => void changeStatus(t, 'In-Progress')}>Withdraw</Button>)
            // Closing a task is done from Project View Activity (the close icon), not here.
            : null) : undefined}
          emptyTitle="No tasks assigned yet" emptyHint={employeeView ? 'Tasks from your project manager appear here. Report your work on them in the DSR.' : 'Assign a task in Project Activity to see it here.'} />
        </Box>
      ) : tab === 'daily' ? (
        // Daily entries: the DSR entries (as in the DSR Summary) and the earlier task updates.
        <DataTable key="daily" rows={dailyRows} columns={daily} loading={loading} getKey={(l) => `${l.source ?? 'TASK'}-${l.id}`} searchPlaceholder="Search project, employee or summary…"
          exportName="daily-entries" exportList
          toolbarExtra={<Button size="small" variant="outlined" startIcon={<FileText size={15} />} onClick={() => void navigate('/dsr-summary')} sx={{ height: 38, borderRadius: '10px', textTransform: 'none', fontWeight: 750, whiteSpace: 'nowrap' }}>Open DSR summary</Button>} exportAction={() => setTimesheetFor('daily')} exportLabel="Timesheet (daily)" exportDisabled={downloading}
          emptyTitle={from || to ? 'No DSR entries in these dates' : 'No DSR entries this month'} emptyHint="Older months are in the DSR Summary. Pick From / To dates to see another range." />
      ) : tab === 'employee' ? (
        <DataTable key="employee" rows={groupSummaries(shownTasks, shownLogs, (r) => `${projectKey(r)}|${r.employeeId}`)} columns={byEmployee} loading={loading} getKey={(s) => s.key} exportName="project-tracking-by-employee" emptyTitle="No tasks assigned yet" />
      ) : (
        <DataTable key="project" rows={groupSummaries(shownTasks, shownLogs, (r) => projectKey(r))} columns={byProject} loading={loading} getKey={(s) => s.key} emptyTitle="No tasks assigned yet"
          exportName="by-project" exportList exportAction={() => setTimesheetFor('project')} exportLabel="Timesheet (by project)" exportDisabled={downloading} />
      )}

      <Dialog open={Boolean(rejecting)} onClose={() => setRejecting(null)} fullWidth maxWidth="sm">
        <DialogTitle>Send this task back?</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1.5, color: 'var(--gn-text-3)' }}>{rejecting ? `"${rejecting.task}" goes back to ${rejecting.employeeName} as In-Progress.` : ''}</Typography>
          <TextField autoFocus fullWidth multiline minRows={3} label="What still needs to be done?" value={reason} onChange={(e) => setReason(e.target.value)} slotProps={{ htmlInput: { maxLength: 500 } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRejecting(null)}>Cancel</Button>
          <Button variant="contained" color="error" disabled={!reason.trim() || busyId === rejecting?.id} onClick={() => void sendBack()}>Send back</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={Boolean(timesheetFor)} onClose={() => !downloading && setTimesheetFor(null)} fullWidth maxWidth="xs">
        <DialogTitle>Download timesheet{timesheetFor === 'task' ? ' by task' : timesheetFor === 'project' ? ' by project' : ''}</DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 1.5, color: 'var(--gn-text-3)', fontSize: 13.5 }}>
            {timesheetFor === 'task' ? 'One sheet for each project task, with the DSR hours of that task.' : timesheetFor === 'project' ? 'One sheet for each project, with the DSR hours of that project.' : 'The monthly timesheet, like DSR Summary: punch in / out and hours from attendance.'}
            {' '}All DSR entries of the month must be approved first.
          </Typography>
          <TextField fullWidth type="month" label="Month" value={timesheetMonth} onChange={(e) => setTimesheetMonth(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTimesheetFor(null)} disabled={downloading}>Cancel</Button>
          <Button variant="contained" disabled={downloading || !timesheetMonth} onClick={() => void downloadTimesheet()}>{downloading ? 'Downloading…' : 'Download'}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
