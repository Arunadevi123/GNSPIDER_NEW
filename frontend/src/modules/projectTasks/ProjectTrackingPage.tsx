import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Tab, Tabs, TextField, Tooltip, Typography,
} from '@mui/material';
import { CalendarDays, Clock, FolderKanban, Pencil, Radar, RotateCcw, Trash2, Users } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { splitManagers } from '../projects/projectManagers';
import TaskUpdateDialog from './TaskUpdateDialog';
import { TaskFileLinks } from './TaskFiles';
import { errorMessage, isOverdue, plural, prettyDate, priorityTone, projectLabel, projectTaskApi, statusTone, workingDays, type ProjectTask, type TaskLog, type TaskStatus } from './projectTaskApi';

interface Summary {
  key: string; project: string; employeeId?: string; employeeName?: string; manager: string; employees: number; tasks: number; completed: number;
  plannedDays: number; daysWorked: number; leaveDays: number; hours: number; last: string;
}

/** Adds up the entries of one project, or of one employee in one project. */
function summarise(key: string, tasks: ProjectTask[], logs: TaskLog[]): Summary {
  const first = tasks[0];
  const work = logs.filter((l) => l.type === 'WORK');
  return {
    key, project: projectLabel(first), employeeId: first.employeeId, employeeName: first.employeeName, manager: first.projectManagers || first.projectManager || '',
    employees: new Set(tasks.map((t) => t.employeeId)).size, tasks: tasks.length, completed: tasks.filter((t) => t.status === 'Completed').length,
    plannedDays: workingDays(first.projectStart, first.projectEnd), daysWorked: new Set(work.map((l) => l.date)).size,
    leaveDays: new Set(logs.filter((l) => l.type === 'LEAVE').map((l) => `${l.employeeId}|${l.date}`)).size,
    hours: work.reduce((sum, l) => sum + l.hours, 0), last: logs.reduce((latest, l) => (l.date > latest ? l.date : latest), ''),
  };
}

function groupSummaries(tasks: ProjectTask[], logs: TaskLog[], keyOf: (row: { projectRef: number; employeeId: string }) => string): Summary[] {
  const taskGroups = new Map<string, ProjectTask[]>();
  const logGroups = new Map<string, TaskLog[]>();
  tasks.forEach((t) => { const k = keyOf(t); taskGroups.set(k, [...(taskGroups.get(k) ?? []), t]); });
  logs.forEach((l) => { const k = keyOf(l); logGroups.set(k, [...(logGroups.get(k) ?? []), l]); });
  return [...taskGroups.entries()].map(([key, rows]) => summarise(key, rows, logGroups.get(key) ?? []));
}

export default function ProjectTrackingPage() {
  const { user } = useAuth();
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
  const [dialog, setDialog] = useState<{ log?: TaskLog; taskId?: number; completing?: boolean } | null>(null);
  const [deleting, setDeleting] = useState<TaskLog | null>(null);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(() => Promise.all([projectTaskApi.tasks(), projectTaskApi.logs()])
    .then(([nextTasks, nextLogs]) => { setTasks(nextTasks); setLogs(nextLogs); })
    .catch((reason: unknown) => setError(errorMessage(reason, 'Unable to load project tracking.')))
    .finally(() => setLoading(false)), []);
  useEffect(() => { void load(); }, [load]);

  const projects = useMemo(() => [...new Map(tasks.map((t) => [t.projectRef, projectLabel(t)])).entries()], [tasks]);
  const employees = useMemo(() => [...new Map(tasks.map((t) => [t.employeeId, t.employeeName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [tasks]);
  const seesAllManagers = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const managers = useMemo(() => [...new Set(tasks.flatMap((t) => splitManagers(t.projectManager)))].sort((a, b) => a.localeCompare(b)), [tasks]);
  const inScope = (row: { projectRef: number; employeeId: string; projectManager?: string }) => (!manager || splitManagers(row.projectManager).includes(manager)) && (!project || String(row.projectRef) === project) && (!employee || row.employeeId === employee);
  const shownTasks = tasks.filter(inScope);
  const shownLogs = logs.filter((l) => inScope(l) && (!from || l.date >= from) && (!to || l.date <= to));
  const openTasks = tasks.filter((t) => t.mine && t.status !== 'Completed');
  const work = shownLogs.filter((l) => l.type === 'WORK');
  const hours = work.reduce((sum, l) => sum + l.hours, 0);
  // Entries arrive newest first, so the first one of a task is its latest update.
  const logsByTask = useMemo(() => {
    const byTask = new Map<number, TaskLog[]>();
    logs.filter((l) => (!from || l.date >= from) && (!to || l.date <= to)).forEach((l) => { const list = byTask.get(l.taskId); if (list) list.push(l); else byTask.set(l.taskId, [l]); });
    return byTask;
  }, [logs, from, to]);
  const updatesOf = (t: ProjectTask) => logsByTask.get(t.id) ?? [];
  const workedOn = (t: ProjectTask) => {
    const entries = updatesOf(t);
    const worked = entries.filter((l) => l.type === 'WORK');
    return { days: worked.length, hours: worked.reduce((sum, l) => sum + l.hours, 0), leave: entries.length - worked.length };
  };

  const download = async (rows: TaskLog[]) => {
    setDownloading(true);
    try {
      await projectTaskApi.downloadExcel(rows.map((l) => l.id));
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to download the Excel file.'));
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
  const remove = async () => {
    if (!deleting) return;
    try {
      await projectTaskApi.removeLog(deleting.id);
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to delete this entry.'));
    } finally {
      setDeleting(null);
    }
  };

  const entryTitle = (l: TaskLog) => `${prettyDate(l.date)} · ${l.type === 'LEAVE' ? 'Leave' : `${l.hours}h`}`;
  const taskColumns: Column<ProjectTask>[] = [
    { key: 'employee', label: 'Employee', value: (t) => `${t.employeeName} ${t.employeeId}`, render: (t) => <NameCell name={t.employeeName} sub={t.employeeId} /> },
    { key: 'task', label: 'Project task', value: (t) => `${t.task} ${projectLabel(t)}`, render: (t) => (
      <Box sx={{ minWidth: 180, maxWidth: 260, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
        <Box sx={{ fontWeight: 800 }}>{t.task}</Box>
        <Box sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{projectLabel(t)}</Box>
      </Box>
    ) },
    { key: 'description', label: 'Description', value: (t) => t.description ?? '', long: true, width: 200 },
    { key: 'summary', label: 'Employee summary', long: true, width: 240, value: (t) => updatesOf(t).map((l) => `${entryTitle(l)}: ${l.summary}`).join('\n'), render: (t) => {
      const [latest, ...older] = updatesOf(t);
      if (!latest) return <Box sx={{ color: 'var(--gn-text-3)' }}>{from || to ? 'No update in these dates' : 'No update yet'}</Box>;
      return (
        <Box sx={{ minWidth: 220, maxWidth: 300, pl: 1, borderLeft: '3px solid var(--gn-primary)', fontSize: 12.5, whiteSpace: 'normal' }}>
          <b>{entryTitle(latest)}</b>
          <Box sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{latest.summary}</Box>
          <TaskFileLinks files={latest.files} />
          {older.length > 0 && <Box sx={{ color: 'var(--gn-text-3)' }}>{plural(older.length, 'earlier update')} in Daily entries</Box>}
        </Box>
      );
    } },
    { key: 'manager', label: 'Given by', value: (t) => t.projectManager ?? '', render: (t) => <Box sx={{ minWidth: 130, whiteSpace: 'normal' }}>{t.projectManager || '—'}</Box> },
    { key: 'start', label: 'Start', value: (t) => t.startDate, render: (t) => prettyDate(t.startDate) },
    { key: 'due', label: 'Complete on', value: (t) => t.dueDate, render: (t) => <Box>{prettyDate(t.dueDate)}{isOverdue(t) && <Box sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-danger)' }}>Overdue</Box>}</Box> },
    { key: 'days', label: 'Days', align: 'right', value: (t) => workingDays(t.startDate, t.dueDate) },
    { key: 'priority', label: 'Priority', value: (t) => t.priority, render: (t) => <StatusChip label={t.priority} tone={priorityTone(t.priority)} /> },
    { key: 'status', label: 'Status', value: (t) => t.status, render: (t) => <StatusChip label={t.status} tone={statusTone(t.status)} /> },
    { key: 'worked', label: 'Worked', value: (t) => workedOn(t).hours, render: (t) => {
      const total = workedOn(t);
      return <Box>{plural(total.days, 'day')} · {total.hours}h{total.leave > 0 && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{total.leave} on leave</Box>}</Box>;
    } },
  ];
  const daily: Column<TaskLog>[] = [
    { key: 'date', label: 'Date', value: (l) => l.date, render: (l) => <Box sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{prettyDate(l.date)}</Box> },
    { key: 'employee', label: 'Employee', value: (l) => `${l.employeeName} ${l.employeeId}`, render: (l) => <NameCell name={l.employeeName} sub={l.employeeId} /> },
    { key: 'task', label: 'Project task', value: (l) => `${l.task} ${projectLabel(l)}`, render: (l) => (
      <Box sx={{ minWidth: 180, maxWidth: 260, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
        <Box sx={{ fontWeight: 800 }}>{l.task}</Box>
        <Box sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{projectLabel(l)}</Box>
      </Box>
    ) },
    { key: 'description', label: 'Description', value: (l) => l.description ?? '', long: true, width: 230 },
    { key: 'summary', label: 'Employee summary', value: (l) => l.summary, long: true, width: 230 },
    { key: 'hours', label: 'Hours', align: 'right', value: (l) => (l.type === 'LEAVE' ? 'Leave' : l.hours), render: (l) => (l.type === 'LEAVE' ? <StatusChip label="Leave" tone="violet" /> : <Box sx={{ fontWeight: 800 }}>{l.hours}h</Box>) },
    { key: 'status', label: 'Status', value: (l) => l.taskStatus, render: (l) => <StatusChip label={l.taskStatus} tone={statusTone(l.taskStatus)} /> },
    { key: 'manager', label: 'Given by', value: (l) => l.projectManager ?? '', render: (l) => <Box sx={{ minWidth: 130, whiteSpace: 'normal' }}>{l.projectManager || '—'}</Box> },
    { key: 'start', label: 'Start', value: (l) => l.startDate, render: (l) => prettyDate(l.startDate) },
    { key: 'due', label: 'Complete on', value: (l) => l.dueDate, render: (l) => prettyDate(l.dueDate) },
    { key: 'days', label: 'Days', align: 'right', value: (l) => workingDays(l.startDate, l.dueDate) },
    { key: 'priority', label: 'Priority', value: (l) => l.priority, render: (l) => <StatusChip label={l.priority} tone={priorityTone(l.priority)} /> },
    { key: 'support', label: 'Support type', value: (l) => l.supportType ?? '' },
    { key: 'files', label: 'Files', width: 190, value: (l) => l.files.map((file) => file.name).join(', '), render: (l) => <TaskFileLinks files={l.files} /> },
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
      <PageHeader icon={Radar} title="Project Tracking" subtitle={employeeView ? 'Update what you did on each project task' : 'What employees did, for how many hours and days'} />
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' }, gap: 1.6, mb: 2 }}>
        <InsightCard icon={FolderKanban} tone="var(--gn-primary)" title={plural(new Set(shownTasks.map((t) => t.projectRef)).size, 'project')} detail={`${shownTasks.filter((t) => t.status === 'Completed').length} of ${shownTasks.length} tasks completed`} />
        <InsightCard icon={Clock} tone="var(--gn-warning)" title={`${hours} hours`} detail="Recorded work" />
        <InsightCard icon={CalendarDays} tone="var(--gn-success)" title={`${new Set(work.map((l) => l.date)).size} days worked`} detail="Dates with at least one work entry" />
        <InsightCard icon={Users} tone="var(--gn-violet)" title={`${new Set(shownLogs.filter((l) => l.type === 'LEAVE').map((l) => `${l.employeeId}|${l.date}`)).size} leave days`} detail={employeeView ? 'Updated by you' : 'Updated by employees'} />
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.4, mb: 1.6, '& .MuiTextField-root': { bgcolor: 'var(--gn-surface)' } }}>
        <TextField select size="small" label="Project" value={project} onChange={(e) => setProject(e.target.value)} sx={{ minWidth: 240 }}>
          <MenuItem value="">All projects</MenuItem>
          {projects.map(([id, label]) => <MenuItem key={id} value={String(id)}>{label}</MenuItem>)}
        </TextField>
        {seesAllManagers && (
          <TextField select size="small" label="Project manager" value={manager} onChange={(e) => setManager(e.target.value)} sx={{ minWidth: 220 }}>
            <MenuItem value="">All project managers</MenuItem>
            {managers.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
          </TextField>
        )}
        {!employeeView && (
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
        <Box sx={tasks.some((t) => t.mine) ? { '& .gn-row-actions': { opacity: 1 }, '& tbody td:last-of-type': { position: 'sticky', right: 0, bgcolor: 'var(--gn-surface)', borderLeft: '1px solid var(--gn-border)' } } : undefined}>
        <DataTable key="tasks" rows={shownTasks} columns={taskColumns} loading={loading} getKey={(t) => String(t.id)} searchPlaceholder="Search task, employee or summary…" exportName="project-tracking-tasks"
          rowActions={tasks.some((t) => t.mine) ? (t) => (!t.mine ? null : t.status === 'Completed'
            ? <Button size="small" startIcon={<RotateCcw size={14} />} onClick={() => void changeStatus(t, 'In-Progress')}>Reopen</Button>
            : <Box sx={{ display: 'inline-grid', gap: 0.4 }}><Button size="small" variant="contained" onClick={() => setDialog({ taskId: t.id })}>Update</Button><Button size="small" onClick={() => setDialog({ taskId: t.id, completing: true })}>Mark completed</Button></Box>) : undefined}
          emptyTitle="No tasks assigned yet" emptyHint={employeeView ? 'Tasks from your project manager will appear here for you to update.' : 'Assign a task in Project Activity to see it here.'} />
        </Box>
      ) : tab === 'daily' ? (
        <DataTable key="daily" rows={shownLogs} columns={daily} loading={loading} getKey={(l) => String(l.id)} searchPlaceholder="Search project, employee or summary…"
          exportAction={(rows) => void download(rows)} exportLabel="Download Excel" exportDisabled={downloading}
          rowActions={(l) => (l.mine && l.taskStatus !== 'Completed' ? (
            <Box sx={{ display: 'flex', gap: 0.3 }}>
              <Tooltip title="Edit"><IconButton size="small" onClick={() => setDialog({ log: l })} aria-label="Edit entry"><Pencil size={16} /></IconButton></Tooltip>
              <Tooltip title="Delete"><IconButton size="small" color="error" onClick={() => setDeleting(l)} aria-label="Delete entry"><Trash2 size={16} /></IconButton></Tooltip>
            </Box>
          ) : null)}
          emptyTitle="No updates yet" emptyHint={employeeView ? 'Update a task in the My tasks tab to see it here.' : 'Entries appear here when employees update their tasks.'} />
      ) : tab === 'employee' ? (
        <DataTable key="employee" rows={groupSummaries(shownTasks, shownLogs, (r) => `${r.projectRef}|${r.employeeId}`)} columns={byEmployee} loading={loading} getKey={(s) => s.key} exportName="project-tracking-by-employee" emptyTitle="No tasks assigned yet" />
      ) : (
        <DataTable key="project" rows={groupSummaries(shownTasks, shownLogs, (r) => String(r.projectRef))} columns={byProject} loading={loading} getKey={(s) => s.key} exportName="project-tracking-by-project" emptyTitle="No tasks assigned yet" />
      )}

      {dialog && <TaskUpdateDialog tasks={openTasks} log={dialog.log} taskId={dialog.taskId} logs={logs} completing={dialog.completing} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void load(); }} />}
      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)}>
        <DialogTitle>Delete this entry?</DialogTitle>
        <DialogContent><Typography>Your entry for {prettyDate(deleting?.date)} on “{deleting?.task}” will be removed{deleting?.files.length ? ', with its files' : ''}.</Typography></DialogContent>
        <DialogActions><Button onClick={() => setDeleting(null)}>Keep it</Button><Button color="error" variant="contained" onClick={() => void remove()}>Delete</Button></DialogActions>
      </Dialog>
    </>
  );
}
