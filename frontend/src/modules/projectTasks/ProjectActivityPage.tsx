import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Autocomplete, Avatar, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, InputBase, MenuItem, TextField, Tooltip, Typography,
} from '@mui/material';
import { CalendarClock, CheckCircle2, ChevronRight, ClipboardList, FolderKanban, Pencil, Plus, Send, Trash2, Users, Wand2, X, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { CompletionActions, CompletionStatus } from './CompletionFlow';
import { splitManagers } from '../projects/projectManagers';
import { taskTimeColumns } from './taskTimes';
import {
  dueAfter, errorMessage, isDsrOfTask, istNow, nextDay, plural, prettyDate, PRIORITIES, priorityTone, projectLabel, projectTaskApi, statusTone, today, workingDays,
  type ProjectTask, type TaskEmployee, type TaskInput, type TaskLog, type TaskOptions, type TaskProject, type TaskStatus,
} from './projectTaskApi';

interface PlannedTask { name: string; startDate?: string; endDate?: string; managers: string[]; deliverables?: string; status?: string; timeline?: string }
type ActivityType = 'Milestone' | 'Project';
/** The dates a task must fit in: the chosen milestone's, or the project's. */
interface DateWindow { start?: string; end?: string; label: string }

/** The project's milestones as the server reads them (new and older projects); a project manager gets only theirs. */
function milestonesOf(project: TaskProject): PlannedTask[] {
  return (project.milestoneList ?? []).map((m) => ({ ...m, startDate: m.startDate ?? undefined, endDate: m.endDate ?? undefined, managers: m.managers ?? [] }));
}

/** Activities already planned in the project's execution plan, offered as task names. */
const activitiesOf = (project: TaskProject, options: TaskOptions) =>
  [...new Set(options.activities.filter((a) => a.projectRef === project.id).map((a) => a.name).filter(Boolean))];

/** Whether it is past the night cutoff (IST): a task created now cannot start today. */
const isNight = (cutoff = '19:00') => istNow().time >= cutoff;

/**
 * The task takes the planned dates (milestone, else project) as they are. Only a start of "today"
 * created after the night cutoff moves to the next morning.
 */
function fitDates(range: DateWindow, cutoff?: string): Pick<TaskInput, 'startDate' | 'dueDate'> {
  const now = istNow().date;
  let startDate = range.start || now;
  if (startDate === now && isNight(cutoff)) startDate = nextDay(now);
  const dueDate = range.end && range.end >= startDate ? range.end : dueAfter(startDate, 1);
  return { startDate, dueDate };
}

const emptyTask = (): TaskInput => ({ task: '', description: '', priority: 'Medium', startDate: today(), dueDate: dueAfter(today(), 1) });

/** "M1 - Design" → number M1 and title Design (a milestone without a number keeps its whole name as title). */
const RESOURCE_LOADING = ['25%', '50%', '75%', '100%'];

const milestoneParts = (name: string) => {
  const at = name.indexOf(' - ');
  return at > 0 ? { number: name.slice(0, at).trim(), title: name.slice(at + 3).trim() } : { number: '', title: name };
};

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const TONE_COLOR = { danger: 'var(--gn-danger)', warning: 'var(--gn-warning)', neutral: 'var(--gn-text-2)' } as const;
/** Small uppercase heading above a field, as in the execution plan's activity dialog. */
const label = (text: string) => <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.06em', mb: 0.7 }}>{text}</Typography>;
/** A choice button: highlighted in its tone when active. */
const pill = (active: boolean, tone = 'var(--gn-primary)', disabled = false) => ({
  px: 1.4, py: 0.6, borderRadius: '99px', border: '1.5px solid', borderColor: active ? tone : 'var(--gn-border)', bgcolor: active ? `color-mix(in srgb, ${tone} 14%, var(--gn-surface))` : 'var(--gn-surface)',
  color: active ? tone : 'var(--gn-text-2)', fontFamily: 'inherit', fontWeight: 750, fontSize: 13, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.55 : 1,
});
/** A note chip under the form: grey, or amber for something to fix. */
const infoChip = (warn = false) => ({
  display: 'flex', alignItems: 'center', gap: 0.7, px: 1.3, py: 0.7, borderRadius: '12px', fontWeight: 750, fontSize: 13,
  bgcolor: warn ? 'color-mix(in srgb, var(--gn-warning) 12%, var(--gn-surface))' : 'var(--gn-surface-2)', color: warn ? 'var(--gn-warning)' : 'var(--gn-text-2)',
});

/** Start date, number of working days and completion date: changing days moves the completion date and back. */
function ScheduleFields({ value, compact = false, min, max, onChange }: { value: TaskInput; compact?: boolean; min?: string; max?: string; onChange: (value: TaskInput) => void }) {
  const days = workingDays(value.startDate, value.dueDate);
  return (
    <>
      <TextField required size="small" type="date" label="Task start date" value={value.startDate} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min, max } }}
        onChange={(e) => { const startDate = e.target.value; onChange({ ...value, startDate, dueDate: startDate ? dueAfter(startDate, days || 1) : value.dueDate }); }} />
      <TextField size="small" type="number" label="Working days" value={days || ''} helperText={compact ? undefined : 'Monday to Friday'} slotProps={{ htmlInput: { min: 1, max: 2000 } }}
        onChange={(e) => { const next = Number(e.target.value); if (next >= 1 && value.startDate) onChange({ ...value, dueDate: dueAfter(value.startDate, next) }); }} />
      <TextField required size="small" type="date" label="Task end date" value={value.dueDate} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: value.startDate, max } }}
        onChange={(e) => onChange({ ...value, dueDate: e.target.value })} />
      {/* Low / Medium / High buttons, as in the Same task for everyone form. */}
      <Box role="radiogroup" aria-label="Priority" sx={{ display: 'flex', alignItems: 'center', gap: 0.8, flexWrap: 'wrap' }}>
        {PRIORITIES.map((p) => <Box key={p} component="button" type="button" role="radio" aria-checked={value.priority === p}
          onClick={() => onChange({ ...value, priority: p })} sx={pill(value.priority === p, TONE_COLOR[priorityTone(p)])}>{p}</Box>)}
      </Box>
    </>
  );
}

const pick = ({ task, description, priority, startDate, dueDate }: TaskInput): TaskInput => ({ task, description, priority, startDate, dueDate });

/** The task name: a planned activity of the project, or typed. */
function TaskNameField({ value, activities, project, compact = false, bare = false, onChange }: { value: TaskInput; activities: string[]; project: TaskProject | null; compact?: boolean; bare?: boolean; onChange: (value: TaskInput) => void }) {
  return (
    <Autocomplete freeSolo disabled={!project} options={activities} inputValue={value.task} value={null}
      onInputChange={(_, text, reason) => { if (reason === 'input' || reason === 'clear') onChange({ ...pick(value), task: text }); }}
      onChange={(_, name) => { if (name) onChange({ ...pick(value), task: name }); }}
      renderInput={(params) => bare
        ? <TextField {...params} required size="small" placeholder={!project ? 'Select a project first' : activities.length ? 'Choose a planned activity or type' : 'Type the task'} />
        : <TextField {...params} required size="small" label="Project task" helperText={compact ? undefined : !project ? 'Select a project first' : activities.length ? 'Choose a planned activity or type the task' : 'Type the task for the team'} />} />
  );
}

/** Everything that describes one task: what, when, how urgent. Compact is for the narrow employee cards; showTask=false when the task name sits in the top row. */
function TaskFields({ value, activities, project, span, min, compact = false, showTask = true, onChange }: { value: TaskInput; activities: string[]; project: TaskProject | null; span: DateWindow; min: string; compact?: boolean; showTask?: boolean; onChange: (value: TaskInput) => void }) {
  const outside = Boolean((span.end && value.dueDate > span.end) || (min && value.startDate < min));
  const tonight = value.startDate === istNow().date && isNight();
  return (
    <>
      {showTask && <TaskNameField compact={compact} value={value} activities={activities} project={project} onChange={onChange} />}
      <Box sx={{ display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: compact ? 1.2 : 1.6, ...(compact && { '& .MuiInputBase-input': { px: 1.1, fontSize: 13.5 } }) }}>
        <ScheduleFields compact={compact} value={pick(value)} min={min} max={span.end} onChange={onChange} />
      </Box>
      {outside && <Alert severity="warning">Keep the task between {prettyDate(min)} and {prettyDate(span.end)} ({span.label}).</Alert>}
      {tonight && <Alert severity="warning">It is after the night cutoff, so a task created now cannot start today. Start it tomorrow or later.</Alert>}
      <TextField size="small" multiline minRows={compact ? 1 : 2} maxRows={compact ? 5 : undefined} label="Activity" placeholder="What needs to happen?" value={value.description}
        onChange={(e) => onChange({ ...pick(value), description: e.target.value })} slotProps={{ htmlInput: { maxLength: 2000 } }} />
    </>
  );
}

interface SplitRow extends TaskInput { key: string; employee: TaskEmployee }
let rowNumber = 0;
/** A new task card for one person; it starts on the planned dates (milestone, else project). */
const newRow = (employee: TaskEmployee, dates: Pick<TaskInput, 'startDate' | 'dueDate'>): SplitRow => ({ ...emptyTask(), ...dates, key: `${employee.employeeId}-${++rowNumber}`, employee });

/**
 * The team member search box: the people already picked show inside it as chips (× removes one), and typing
 * after them filters the list below. Backspace in an empty search removes the last person picked.
 */
function TeamSearchBox({ team, search, onSearch, onRemove }: { team: TaskEmployee[]; search: string; onSearch: (value: string) => void; onRemove: (employeeId: string) => void }) {
  return (
    <Box onClick={(event) => (event.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.6, mb: 0.8, px: 1, py: 0.6, minHeight: 40, maxHeight: 132, overflow: 'auto', cursor: 'text',
        borderRadius: '10px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)',
        '&:focus-within': { borderColor: 'var(--gn-primary)', boxShadow: '0 0 0 1px var(--gn-primary)' } }}>
      {team.map((e) => (
        <Chip key={e.employeeId} size="small" color="primary" label={e.employeeName} title={`${e.employeeName} (${e.employeeId})`}
          onDelete={() => onRemove(e.employeeId)} sx={{ fontWeight: 700 }} />
      ))}
      <InputBase value={search} onChange={(event) => onSearch(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Backspace' && !search && team.length) onRemove(team[team.length - 1].employeeId); }}
        placeholder={team.length ? 'Add more…' : 'Type to find a name, e.g. s'}
        inputProps={{ 'aria-label': 'Find team members', 'data-no-memory': true }}
        sx={{ flex: 1, minWidth: 120, fontSize: 14 }} />
    </Box>
  );
}

/**
 * Project Activity: give project tasks to the team. Shown inside the Project Execution Plan (embedded) for one
 * project: only that project's tasks are listed, and Assign task opens the form for it.
 */
export default function ProjectActivityPage({ embedded = false, projectRef, focus = '', onTasks }: {
  embedded?: boolean; projectRef?: number;
  /** Set by the Execution Plan's cards: show only completed, or only overdue, tasks. */
  focus?: '' | 'done' | 'overdue';
  /** Tells the Execution Plan this project's tasks, so its summary counts them. */
  onTasks?: (tasks: ProjectTask[]) => void;
} = {}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [options, setOptions] = useState<TaskOptions>({ projects: [], activities: [], employees: [] });
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  /** DSR entries employees filed; each one is shown under the task it was filed on. */
  const [dsr, setDsr] = useState<TaskLog[]>([]);
  const [message, setMessage] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [project, setProject] = useState<TaskProject | null>(null);
  const [team, setTeam] = useState<TaskEmployee[]>([]);
  const [draft, setDraft] = useState<TaskInput>(emptyTask);
  /** Same task for everyone (false) or separate task each (true); null until chosen in the milestone card. */
  const [split, setSplit] = useState<boolean | null>(false);
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [editing, setEditing] = useState<ProjectTask | null>(null);
  const [edit, setEdit] = useState<TaskInput & { status: TaskStatus }>({ ...emptyTask(), status: 'Assigned' });
  const [deleting, setDeleting] = useState<ProjectTask | null>(null);
  const [activityType, setActivityType] = useState<ActivityType>('Milestone');
  const [milestone, setMilestone] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  /** Letters typed to narrow the team list. */
  const [teamSearch, setTeamSearch] = useState('');
  /** What the milestone task delivers; starts from the milestone's planned deliverable. */
  const [deliverable, setDeliverable] = useState('');
  const [resourceLoading, setResourceLoading] = useState('50%');
  /** Which of the project's managers the task is given for (shown to the employee as their project manager). */
  const [taskManager, setTaskManager] = useState('');
  const [clock, setClock] = useState(istNow);
  useEffect(() => { const t = window.setInterval(() => setClock(istNow()), 30_000); return () => window.clearInterval(t); }, []);

  const load = useCallback(() => Promise.all([projectTaskApi.options(), projectTaskApi.tasks(), projectTaskApi.dsrEntries().catch(() => [] as TaskLog[])])
    .then(([nextOptions, nextTasks, nextDsr]) => { setOptions(nextOptions); setTasks(nextTasks.filter((task) => task.canManage)); setDsr(nextDsr); })
    .catch((reason: unknown) => setError(errorMessage(reason, 'Unable to load project activity.')))
    .finally(() => setLoading(false)), []);
  useEffect(() => { void load(); }, [load]);

  const milestones = useMemo(() => (project ? milestonesOf(project) : []), [project]);
  const activities = useMemo(() => (project ? activitiesOf(project, options) : []), [project, options]);
  const myName = user?.name.trim().toLowerCase() ?? '';
  // Milestones given to this project manager come first.
  const sortedMilestones = useMemo(() => [...milestones].sort((a, b) => Number(b.managers.some((n) => n.toLowerCase() === myName)) - Number(a.managers.some((n) => n.toLowerCase() === myName))), [milestones, myName]);
  const chosenMilestone = milestones.find((m) => m.name === milestone);
  const span: DateWindow = activityType === 'Milestone'
    ? { start: chosenMilestone?.startDate || project?.startDate, end: chosenMilestone?.endDate || project?.endDate, label: chosenMilestone ? `milestone ${chosenMilestone.name}` : 'milestone' }
    : { start: project?.startDate, end: project?.endDate, label: 'project dates' };
  const cutoff = options.nightCutoff ?? '19:00';
  const minStart = span.start ?? '';
  const afterCutoff = clock.time >= cutoff;
  const applyWindow = (next: DateWindow) => {
    const dates = fitDates(next, cutoff);
    setDraft((current) => ({ ...current, ...dates }));
    setRows((current) => current.map((row) => ({ ...row, ...dates })));
  };
  // A closed project (all its tasks approved by the delivery manager and closed) cannot take new tasks; it stays in the database and its module page.
  const openProjects = useMemo(() => options.projects.filter((p) => !/^(closed|completed)$/i.test((p.status ?? '').trim())), [options.projects]);
  const waiting = openProjects.filter((p) => p.taskCount === 0);
  // The activity ID the server will give, like the execution plan's: PROJECT-M1-001 (more people: a range).
  const activityIdPreview = useMemo(() => {
    if (!project || activityType !== 'Milestone' || !milestone) return '';
    const prefix = `${project.projectId?.trim() || 'TASK'}-${(milestoneParts(milestone).number || 'P').replace(/\s+/g, '')}-`;
    const used = tasks.filter((t) => t.projectRef === project.id && t.activityCode?.startsWith(prefix)).length;
    const count = Math.max(1, split ? rows.length : team.length);
    const pad = (n: number) => String(n).padStart(3, '0');
    return count === 1 ? `${prefix}${pad(used + 1)}` : `${prefix}${pad(used + 1)} – ${pad(used + count)}`;
  }, [project, activityType, milestone, tasks, split, rows.length, team.length]);
  // Typing "s" lists the people whose name (any part of it) or employee ID starts with s; picked people stay visible.
  const shownEmployees = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return options.employees;
    return options.employees.filter((e) => team.some((x) => x.employeeId === e.employeeId)
      || e.employeeName.toLowerCase().startsWith(q) || e.employeeName.toLowerCase().split(/\s+/).some((part) => part.startsWith(q))
      || e.employeeId.toLowerCase().includes(q));
  }, [options.employees, teamSearch, team]);

  const chooseProject = (next: TaskProject | null) => {
    setProject(next);
    setFormError('');
    // The person assigning is the default project manager when they manage the project; else the first one.
    const managers = splitManagers(next?.projectManager);
    setTaskManager(managers.find((name) => name.toLowerCase() === myName) ?? managers[0] ?? '');
    // A project starts as a project activity; the Milestone activity button opens the milestone card.
    setActivityType('Project');
    setMilestone('');
    setDeliverable('');
    setDraft((current) => ({ ...emptyTask(), description: current.description, priority: current.priority }));
    applyWindow({ start: next?.startDate, end: next?.endDate, label: '' });
  };
  const chooseActivityType = (type: ActivityType) => {
    setActivityType(type);
    setFormError('');
    // Project activity and the milestone card are separate: nothing chosen or typed in one carries into the other.
    setTeam([]);
    setRows([]);
    setTeamSearch('');
    setSplit(type === 'Milestone' ? null : false);
    setDraft(emptyTask());
    setResourceLoading('50%');
    if (type === 'Project') { setMilestone(''); setDeliverable(''); applyWindow({ start: project?.startDate, end: project?.endDate, label: '' }); }
    else { const first = sortedMilestones[0]; setMilestone(first?.name ?? ''); setDeliverable(first?.deliverables ?? ''); applyWindow({ start: first?.startDate || project?.startDate, end: first?.endDate || project?.endDate, label: '' }); }
  };
  const chooseMilestone = (name: string) => {
    setMilestone(name);
    const found = milestones.find((m) => m.name === name);
    setDeliverable(found?.deliverables ?? '');
    applyWindow({ start: found?.startDate || project?.startDate, end: found?.endDate || project?.endDate, label: '' });
  };
  const chooseTeam = (next: TaskEmployee[]) => {
    setTeam(next);
    setRows((current) => next.flatMap((employee) => {
      const existing = current.filter((row) => row.employee.employeeId === employee.employeeId);
      return existing.length ? existing : [newRow(employee, fitDates(span, cutoff))];
    }));
  };
  /** Opens the assign dialog with a fresh form, optionally for one project. */
  const openAssign = (next?: TaskProject) => {
    setTeam([]);
    setTeamSearch('');
    setRows([]);
    setSplit(false);
    setFormError('');
    setDraft(emptyTask());
    if (next) chooseProject(next);
    else { setProject(null); setMilestone(''); setActivityType('Project'); setTaskManager(''); setDeliverable(''); }
    setResourceLoading('50%');
    setAssignOpen(true);
  };
  const projectTasks = useMemo(() => (embedded && projectRef != null ? tasks.filter((t) => t.projectRef === projectRef) : tasks), [embedded, projectRef, tasks]);
  useEffect(() => { if (!loading) onTasks?.(projectTasks); }, [projectTasks, loading, onTasks]);
  const todayIso = istNow().date;
  const shownTasks = focus === 'done' ? projectTasks.filter((t) => t.status === 'Completed')
    : focus === 'overdue' ? projectTasks.filter((t) => t.status !== 'Completed' && (t.dueDate ?? '').slice(0, 10) < todayIso)
    : projectTasks;
  const changeRow = (key: string, value: TaskInput) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...value } : row)));
  const addRow = (row: SplitRow) => setRows((current) => current.flatMap((item) => (item.key === row.key ? [item, newRow(row.employee, fitDates(span, cutoff))] : [item])));

  const assign = async (event: FormEvent) => {
    event.preventDefault();
    if (!project) { setFormError('Select a project.'); return; }
    if (activityType === 'Milestone' && !milestone) { setFormError('Select a milestone, or choose Project activity.'); return; }
    if (splitManagers(project.projectManager).length > 0 && !taskManager) { setFormError('Choose the project manager for this task.'); return; }
    if (!team.length) { setFormError('Select at least one team member.'); return; }
    if (split === null) { setFormError('Choose Same task for everyone or Separate task each.'); return; }
    const items = split
      ? rows.map(({ employee, task, description, priority, startDate, dueDate }) => ({ employeeId: employee.employeeId, task, description, priority, startDate, dueDate }))
      : team.map((employee) => ({ ...draft, employeeId: employee.employeeId }));
    const missing = items.find((item) => !item.task.trim());
    if (missing) { setFormError(split ? `Select or type a task for ${team.find((e) => e.employeeId === missing.employeeId)?.employeeName}.` : 'Type the task name for everyone.'); return; }
    setSaving(true);
    setFormError('');
    try {
      await projectTaskApi.create({ projectRef: project.id, activityType, milestone: activityType === 'Milestone' ? milestone : undefined, projectManager: taskManager || undefined, deliverable: activityType === 'Milestone' ? deliverable : undefined, resourceLoading: activityType === 'Milestone' ? resourceLoading : undefined, items });
      void navigate('/project-view-activity', { state: { message: `${plural(items.length, 'task')} assigned to ${team.map((e) => e.employeeName).join(', ')}.` } });
    } catch (reason) {
      setFormError(errorMessage(reason, 'Unable to assign this task.'));
      setSaving(false);
    }
  };

  const openEdit = (task: ProjectTask) => {
    setEditing(task);
    setFormError('');
    setEdit({ task: task.task, description: task.description ?? '', priority: task.priority, startDate: task.startDate, dueDate: task.dueDate, status: task.status });
  };
  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      await projectTaskApi.update(editing.id, edit);
      setEditing(null);
      await load();
    } catch (reason) {
      setFormError(errorMessage(reason, 'Unable to save this task.'));
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!deleting) return;
    try {
      await projectTaskApi.remove(deleting.id);
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to delete this task.'));
    } finally {
      setDeleting(null);
    }
  };

  const draftDays = workingDays(draft.startDate, draft.dueDate);
  const hints = [
    !project && 'Choose a project',
    project && activityType === 'Milestone' && !milestone && 'Choose a milestone',
    split === false && !draft.task.trim() && 'Give the task a name',
    !team.length && 'No one is assigned',
    team.length > 0 && split === null && 'Choose how to assign',
    split === false && ((span.end && draft.dueDate > span.end) || (minStart && draft.startDate < minStart)) && `Keep it within ${prettyDate(minStart)} → ${prettyDate(span.end)}`,
  ].filter((h): h is string => Boolean(h));

  // Newest first, as the server sends them.
  const dsrOf = (t: ProjectTask) => dsr.filter((entry) => isDsrOfTask(entry, t));
  const isApproved = (status: string) => /^approved/i.test(status.trim());
  /** Approving the employee's DSR entries here approves them in DSR and DSR Summary too. */
  const approveDsr = async (t: ProjectTask) => {
    setBusyId(t.id); setError(''); setMessage('');
    try {
      const saved = await projectTaskApi.approveDsr(t.id);
      const n = saved.dsrApproved ?? 0;
      setMessage(n ? `Approved ${plural(n, 'DSR entry').replace('entrys', 'entries')} of ${t.employeeName} on "${t.task}". They are approved in DSR too.` : 'Nothing was waiting for approval.');
      await load();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to approve these DSR entries.'));
    } finally { setBusyId(null); }
  };
  const columns: Column<ProjectTask>[] = [
    { key: 'project', label: 'Project', value: (t) => projectLabel(t), render: (t) => <Box><Box sx={{ fontWeight: 800 }}>{t.projectName || '—'}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{t.projectId}</Box></Box> },
    { key: 'milestone', label: 'Milestone / activity', value: (t) => t.milestone || (t.activityType === 'Project' ? 'Project activity' : ''), render: (t) => <Box sx={{ minWidth: 120 }}>{t.milestone || (t.activityType === 'Project' ? 'Project activity' : '—')}</Box> },
    { key: 'task', label: 'Project task', value: (t) => `${t.task} ${t.activityCode ?? ''}`, long: true, render: (t) => (
      <Box sx={{ minWidth: 160, whiteSpace: 'normal' }}>
        <Box sx={{ fontWeight: 700 }}>{t.task}</Box>
        {(t.activityCode || t.deliverable || t.resourceLoading) && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{[t.activityCode, t.deliverable && `Deliverable: ${t.deliverable}`, t.resourceLoading && `Loading ${t.resourceLoading}`].filter(Boolean).join(' · ')}</Box>}
      </Box>
    ) },
    { key: 'employee', label: 'Team member / Responsible', value: (t) => `${t.employeeName} ${t.employeeId}`, render: (t) => <NameCell name={t.employeeName} sub={t.employeeId} /> },
    { key: 'manager', label: 'Reporting Manager', value: (t) => t.projectManager ?? '' },
    { key: 'start', label: 'Start', value: (t) => t.startDate, render: (t) => prettyDate(t.startDate) },
    { key: 'due', label: 'Complete on', value: (t) => t.dueDate, render: (t) => <Box sx={{ whiteSpace: 'nowrap' }}>{prettyDate(t.dueDate)}<Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{workingDays(t.startDate, t.dueDate)} working days</Box></Box> },
    { key: 'days', label: 'Working days', align: 'right', hidden: true, value: (t) => workingDays(t.startDate, t.dueDate) },
    { key: 'priority', label: 'Priority', value: (t) => t.priority, render: (t) => <StatusChip label={t.priority} tone={priorityTone(t.priority)} /> },
    { key: 'status', label: 'Status', value: (t) => t.status, render: (t) => <Box><StatusChip label={t.status} tone={statusTone(t.status)} /><CompletionStatus task={t} /></Box> },
    // What the employee reported in their DSR on this task: latest entry first.
    { key: 'dsr', label: 'Employee DSR', long: true, width: 300, value: (t) => dsrOf(t).map((d) => `${d.date} · ${d.hours}h · ${d.taskStatus}: ${d.summary}`).join('\n'), render: (t) => {
      const [latest, ...older] = dsrOf(t);
      if (!latest) return <Box sx={{ color: 'var(--gn-text-3)' }}>No DSR yet</Box>;
      const pending = dsrOf(t).filter((d) => !isApproved(d.taskStatus)).length;
      return (
        <Box sx={{ minWidth: 240, maxWidth: 320, pl: 1, borderLeft: '3px solid var(--gn-primary)', fontSize: 12.5, whiteSpace: 'normal' }}>
          <b>{prettyDate(latest.date)} · {latest.hours}h</b>
          <Box component="span" sx={{ ml: 0.6, fontSize: 11.5, fontWeight: 800, color: isApproved(latest.taskStatus) ? 'var(--gn-success)' : 'var(--gn-warning)' }}>· {isApproved(latest.taskStatus) ? 'Approved' : 'Pending'}</Box>
          <Box sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{latest.summary}</Box>
          {(older.length > 0 || pending > 0) && <Box sx={{ color: 'var(--gn-text-3)' }}>{[older.length ? plural(older.length, 'earlier entry').replace('entrys', 'entries') : '', pending ? `${pending} waiting for approval` : ''].filter(Boolean).join(' · ')}</Box>}
        </Box>
      );
    } },
    { key: 'worked', label: 'Worked', value: (t) => t.hours, render: (t) => <Box sx={{ whiteSpace: 'nowrap' }}>{plural(t.daysWorked, 'day')} · {t.hours}h</Box> },
    ...taskTimeColumns(),
    { key: 'description', label: 'Description', value: (t) => t.description ?? '', long: true, hidden: true },
  ];

  /** Milestone activities open their own card, like the execution plan's New activity. */
  const milestoneCard = activityType === 'Milestone' && Boolean(project);
  const extras = (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, gap: 1.6, alignItems: 'start' }}>
      <Box>{label('Deliverable')}
        <TextField fullWidth size="small" value={deliverable} onChange={(e) => setDeliverable(e.target.value)} placeholder="e.g. Signed-off build"
          slotProps={{ htmlInput: { maxLength: 500 } }} />
      </Box>
      <Box>{label('Resource loading')}
        <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
          {RESOURCE_LOADING.map((r) => <Box key={r} component="button" type="button" onClick={() => setResourceLoading(r)} sx={pill(resourceLoading === r)}>{r}</Box>)}
        </Box>
      </Box>
    </Box>
  );

  return (
    <>
      {!embedded && <PageHeader icon={ClipboardList} title="Project Activity" subtitle="Pick the project and milestone, choose the team members and tell them what to finish by when" />}
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}

      {!embedded && waiting.length > 0 && (
        <Box sx={{ ...panelSx, mb: 2 }}>
          <Typography sx={panelTitle}><FolderKanban size={14} /> {waiting.length} project{waiting.length === 1 ? '' : 's'} waiting for your team</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, maxHeight: 130, overflowY: 'auto' }}>
            {waiting.map((p) => <Button key={p.id} size="small" variant={project?.id === p.id ? 'contained' : 'outlined'} onClick={() => openAssign(p)}>{projectLabel(p)}</Button>)}
          </Box>
        </Box>
      )}

      {/* Embedded, Assign task sits in the table's own toolbar, so there is one bar, not two. */}
      {!embedded && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, mb: 2 }}>
          <Typography sx={{ flex: 1, fontSize: 13.5, color: 'var(--gn-text-3)', fontWeight: 600 }}>Tasks you have assigned. Use <b>Assign task</b> to give a project task to your team.</Typography>
          <Button variant="contained" startIcon={<Plus size={16} />} onClick={() => openAssign()}>Assign task</Button>
        </Box>
      )}

      <Dialog open={assignOpen} onClose={() => !saving && setAssignOpen(false)} fullWidth maxWidth="md" slotProps={{ paper: { sx: { borderRadius: '24px', overflow: 'hidden' } } }}>
      <Box component="form" onSubmit={assign} sx={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, px: 3, py: 2.2, color: '#fff', background: 'var(--gn-gradient)' }}>
          {milestoneCard
            ? <IconButton onClick={() => chooseActivityType('Project')} sx={{ width: 44, height: 44, borderRadius: '14px', color: '#fff', bgcolor: 'rgba(255,255,255,.22)' }} aria-label="Back to project activity"><ArrowLeft size={22} /></IconButton>
            : <Box sx={{ width: 44, height: 44, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.22)' }}><Plus size={22} /></Box>}
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 19, fontWeight: 800 }}>{milestoneCard ? 'New milestone activity' : 'Assign a project task'}</Typography>
            <Typography noWrap sx={{ fontSize: 13, opacity: 0.9 }}>{milestoneCard ? 'Fill the essentials — the activity ID is worked out for you' : 'Pick the project, choose the team and tell them what to finish by when'}</Typography>
          </Box>
          <IconButton onClick={() => !saving && setAssignOpen(false)} sx={{ color: '#fff' }} aria-label="Close"><X size={20} /></IconButton>
        </Box>
      <Box sx={{ p: 3, display: 'grid', gap: 2.4, maxHeight: '68vh', overflow: 'auto' }}>
        {formError && !editing && <Alert severity="error">{formError}</Alert>}
        {milestoneCard && project ? (
          <>
            {/* The milestone card: laid out like the execution plan's New activity, for one or many people. */}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mt: -0.6 }}>
              <Box sx={infoChip()}><FolderKanban size={14} />{project.projectId || '—'} · {project.fullName?.trim() || project.projectName}</Box>
              {taskManager && <Box sx={infoChip()}><Users size={14} />Project manager: {taskManager}</Box>}
              <Box sx={{ flex: 1 }} />
              <Button size="small" startIcon={<ArrowLeft size={15} />} onClick={() => chooseActivityType('Project')}>Project activity</Button>
            </Box>
            {/* Laid out like the execution plan's New activity: milestone number, its name and the activity ID. */}
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '150px 1fr 220px' }, gap: 1.6, alignItems: 'start' }}>
              <Box>{label('Milestone # *')}
                <TextField select fullWidth size="small" value={milestone} disabled={!project} onChange={(e) => chooseMilestone(e.target.value)}
                  helperText={!project ? 'Select a project first' : milestones.length ? undefined : 'No milestones for you. Choose Project activity.'}
                  slotProps={{ select: { displayEmpty: true, renderValue: (v) => (v ? milestoneParts(String(v)).number || String(v) : <Box component="span" sx={{ color: 'var(--gn-text-3)' }}>Choose</Box>) } }}>
                  {sortedMilestones.map((m) => (
                    <MenuItem key={m.name} value={m.name}>
                      <Box>
                        <Box sx={{ fontWeight: 750 }}>{m.name}</Box>
                        <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{[`${prettyDate(m.startDate)} → ${prettyDate(m.endDate)}`, m.status, m.managers.join(', ')].filter(Boolean).join(' · ')}</Box>
                      </Box>
                    </MenuItem>
                  ))}
                </TextField>
              </Box>
              <Box>{label('Milestone name')}
                <TextField fullWidth size="small" value={milestone ? milestoneParts(milestone).title : ''} placeholder="Filled from the milestone" slotProps={{ input: { readOnly: true } }} />
              </Box>
              <Box>{label('Activity ID')}
                <TextField fullWidth size="small" value={activityIdPreview} placeholder="Given automatically" helperText={activityIdPreview ? 'Given automatically when saved' : undefined}
                  slotProps={{ input: { readOnly: true, endAdornment: <Wand2 size={15} color="var(--gn-text-3)" /> } }} />
              </Box>
            </Box>
            {chosenMilestone && (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: -1 }}>
                <Box sx={infoChip()}><CalendarClock size={14} />Milestone: {prettyDate(chosenMilestone.startDate)} → {prettyDate(chosenMilestone.endDate)}</Box>
                {chosenMilestone.status && <Box sx={infoChip()}>Status: {chosenMilestone.status}</Box>}
                {chosenMilestone.managers.length > 0 && <Box sx={infoChip()}><Users size={14} />{chosenMilestone.managers.join(', ')}</Box>}
              </Box>
            )}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.4fr 1fr' }, gap: 1.6 }}>
          <Box>{label('Team members *')}
            {/* Click a name to add or remove it; no typing needed. */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.8 }}>
              <Typography sx={{ flex: 1, fontSize: 12.5, color: 'var(--gn-text-3)', fontWeight: 600 }}>{team.length ? `${team.length} selected` : 'Click the people to assign'}</Typography>
              {options.employees.length > 0 && team.length < options.employees.length && <Button size="small" onClick={() => chooseTeam(options.employees)}>Select all</Button>}
              {team.length > 0 && <Button size="small" color="inherit" onClick={() => chooseTeam([])}>Clear</Button>}
            </Box>
            <TeamSearchBox team={team} search={teamSearch} onSearch={setTeamSearch}
              onRemove={(employeeId) => chooseTeam(team.filter((x) => x.employeeId !== employeeId))} />
            <Box role="group" aria-label="Team members" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, maxHeight: 190, overflow: 'auto', p: 1, borderRadius: '14px', border: '1px solid var(--gn-border)' }}>
              {shownEmployees.length === 0 && <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{teamSearch ? `No one matches "${teamSearch}".` : 'No team members found.'}</Typography>}
              {shownEmployees.map((e) => {
                const picked = team.some((x) => x.employeeId === e.employeeId);
                return (
                  <Chip key={e.employeeId} clickable aria-pressed={picked} title={`${e.employeeName} (${e.employeeId})`}
                    onClick={() => chooseTeam(picked ? team.filter((x) => x.employeeId !== e.employeeId) : [...team, e])}
                    label={e.employeeName} variant={picked ? 'filled' : 'outlined'} color={picked ? 'primary' : 'default'}
                    icon={picked ? <CheckCircle2 size={15} /> : undefined}
                    avatar={picked ? undefined : <Avatar sx={{ background: 'var(--gn-gradient)', color: '#fff !important', fontSize: '10px !important', fontWeight: 800 }}>{initials(e.employeeName)}</Avatar>}
                    sx={{ fontWeight: 700 }} />
                );
              })}
            </Box>
          </Box>
          <Box>{label('Assign as')}
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
              <Box component="button" type="button" onClick={() => setSplit(false)} sx={pill(split === false)}>Same task for everyone</Box>
              <Box component="button" type="button" onClick={() => setSplit(true)} sx={pill(split === true)}>Separate task each</Box>
            </Box>
          </Box>
        </Box>


        {split === null ? (
          <Typography sx={{ color: 'var(--gn-text-3)' }}>{team.length ? 'Choose how to assign: Same task for everyone or Separate task each.' : 'Select the team members, then choose how to assign.'}</Typography>
        ) : !split ? (team.length === 0 ? (
          <Typography sx={{ color: 'var(--gn-text-3)' }}>Select the team members, then give them the activity.</Typography>
        ) : (
          <>
            <Box>{label('Task for everyone *')}
              <TaskNameField bare value={draft} activities={activities} project={project} onChange={setDraft} />
            </Box>
            <Box>{label('Activity')}
              <TextField fullWidth multiline minRows={2} value={draft.description} placeholder="What needs to happen?"
                onChange={(e) => setDraft({ ...pick(draft), description: e.target.value })} slotProps={{ htmlInput: { maxLength: 2000 } }} />
            </Box>
            <Box>{label(`Schedule · ${plural(draftDays, 'working day')}`)}
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2 }}>
                <TextField type="date" size="small" value={draft.startDate} slotProps={{ htmlInput: { 'aria-label': 'Task start date' } }}
                  onChange={(e) => { const startDate = e.target.value; setDraft({ ...draft, startDate, dueDate: startDate ? dueAfter(startDate, draftDays || 1) : draft.dueDate }); }} />
                <ChevronRight size={16} color="var(--gn-text-3)" />
                <TextField type="date" size="small" value={draft.dueDate} slotProps={{ htmlInput: { 'aria-label': 'Task end date', min: draft.startDate } }}
                  onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
                {(milestoneCard ? [['+1 week', 5], ['+2 weeks', 10], ['+1 month', 22]] as const : [['1 day', 1], ['1 week', 5], ['2 weeks', 10], ['1 month', 22]] as const).map(([l, n]) => (
                  <Box key={l} component="button" type="button" onClick={() => draft.startDate && setDraft({ ...draft, dueDate: dueAfter(draft.startDate, n) })} sx={pill(draftDays === n)}>{l}</Box>
                ))}
              </Box>
            </Box>
            {milestoneCard && extras}
            <Box>{label('Priority')}
              <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
                {PRIORITIES.map((p) => <Box key={p} component="button" type="button" onClick={() => setDraft({ ...draft, priority: p })} sx={pill(draft.priority === p, TONE_COLOR[priorityTone(p)])}>{p}</Box>)}
              </Box>
            </Box>
          </>
        )) : rows.length === 0 ? (
          <Typography sx={{ color: 'var(--gn-text-3)' }}>Select the team members to give each person an activity.</Typography>
        ) : (
          <>
            {extras}
            <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{!project ? 'Select a project first.' : 'Choose a planned activity or type the task for each person.'}</Typography>
            {/* Three or four employees side by side, fewer on small screens. */}
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 272px), 1fr))', alignItems: 'start', gap: 1.4 }}>
              {rows.map((row) => (
                <Box key={row.key} role="group" aria-label={`Task for ${row.employee.employeeName}`} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 1.3, p: 1.4, borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}><NameCell name={row.employee.employeeName} sub={row.employee.employeeId} /></Box>
                    <Tooltip title="Another task"><IconButton size="small" color="primary" aria-label={`Another task for ${row.employee.employeeName}`} onClick={() => addRow(row)}><Plus size={16} /></IconButton></Tooltip>
                    {rows.filter((item) => item.employee.employeeId === row.employee.employeeId).length > 1 && (
                      <IconButton size="small" color="error" aria-label="Remove this task" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}><Trash2 size={16} /></IconButton>
                    )}
                  </Box>
                  <TaskFields compact value={row} activities={activities} project={project} span={span} min={minStart} onChange={(value) => changeRow(row.key, value)} />
                </Box>
              ))}
            </Box>
          </>
        )}
          </>
        ) : (
          <>
        {/* Project, who gives the task and its project manager, all on one line. */}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: '170px 1fr 1fr 1fr' }, gap: 1.6, alignItems: 'start' }}>
          <Box>{label('Project ID *')}
            <Autocomplete options={openProjects} value={project} loading={loading} onChange={(_, value) => chooseProject(value)}
              getOptionLabel={(p) => p.projectId?.trim() || p.projectName || 'Project'} getOptionKey={(p) => p.id} isOptionEqualToValue={(a, b) => a.id === b.id}
              renderOption={(props, p) => <li {...props} key={p.id}><Box><Box sx={{ fontWeight: 800 }}>{p.projectId || '—'}</Box><Box sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{p.fullName?.trim() || p.projectName}</Box></Box></li>}
              noOptionsText="No projects are assigned to you"
              renderInput={(params) => <TextField {...params} required size="small" placeholder="Choose" />} />
          </Box>
          <Box>{label('Project name')}
            <TextField fullWidth size="small" value={project ? (project.fullName?.trim() || project.projectName || '') : ''} placeholder="Filled from the project" slotProps={{ input: { readOnly: true } }} />
          </Box>
          <Box>{label('Assigned by')}
            {/* The person who assigned this project (created it); before a project is chosen, nothing to show. */}
            <TextField fullWidth size="small" value={project ? (project.assignedBy?.trim() || 'Not recorded') : ''} placeholder="Filled from the project" slotProps={{ input: { readOnly: true } }} />
          </Box>
          <Box>{label('Project manager *')}
            <TextField select fullWidth size="small" value={taskManager} disabled={!project} onChange={(e) => setTaskManager(e.target.value)}
              helperText={!project ? 'Select a project first' : taskManager && taskManager.toLowerCase() !== myName ? `${taskManager} approves this task` : undefined}
              slotProps={{ select: { displayEmpty: true, renderValue: (v) => (v ? String(v) : <Box component="span" sx={{ color: 'var(--gn-text-3)' }}>Choose the project manager</Box>) } }}>
              {splitManagers(project?.projectManager).map((name) => <MenuItem key={name} value={name}>{name}{name.toLowerCase() === myName ? ' (you)' : ''}</MenuItem>)}
            </TextField>
          </Box>
        </Box>
        {project && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: -1 }}>
            <Box sx={infoChip()}><CalendarClock size={14} />Project: {prettyDate(project.startDate)} → {prettyDate(project.endDate)}</Box>
          </Box>
        )}

        <Box>{label('Activity type')}
          <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
            {(['Project', 'Milestone'] as ActivityType[]).map((t) => (
              <Box key={t} component="button" type="button" disabled={!project} onClick={() => chooseActivityType(t)} sx={pill(activityType === t, 'var(--gn-primary)', !project)}>{t} activity</Box>
            ))}
          </Box>
          {project && <Typography sx={{ mt: 0.6, fontSize: 12, color: 'var(--gn-text-3)' }}>Project activity uses the project dates {prettyDate(project.startDate)} → {prettyDate(project.endDate)}. Milestone activity opens the milestone card.</Typography>}
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.4fr 1fr' }, gap: 1.6 }}>
          <Box>{label('Team members *')}
            {/* Click a name to add or remove it; no typing needed. */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.8 }}>
              <Typography sx={{ flex: 1, fontSize: 12.5, color: 'var(--gn-text-3)', fontWeight: 600 }}>{team.length ? `${team.length} selected` : 'Click the people to assign'}</Typography>
              {options.employees.length > 0 && team.length < options.employees.length && <Button size="small" onClick={() => chooseTeam(options.employees)}>Select all</Button>}
              {team.length > 0 && <Button size="small" color="inherit" onClick={() => chooseTeam([])}>Clear</Button>}
            </Box>
            <TeamSearchBox team={team} search={teamSearch} onSearch={setTeamSearch}
              onRemove={(employeeId) => chooseTeam(team.filter((x) => x.employeeId !== employeeId))} />
            <Box role="group" aria-label="Team members" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, maxHeight: 190, overflow: 'auto', p: 1, borderRadius: '14px', border: '1px solid var(--gn-border)' }}>
              {shownEmployees.length === 0 && <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{teamSearch ? `No one matches "${teamSearch}".` : 'No team members found.'}</Typography>}
              {shownEmployees.map((e) => {
                const picked = team.some((x) => x.employeeId === e.employeeId);
                return (
                  <Chip key={e.employeeId} clickable aria-pressed={picked} title={`${e.employeeName} (${e.employeeId})`}
                    onClick={() => chooseTeam(picked ? team.filter((x) => x.employeeId !== e.employeeId) : [...team, e])}
                    label={e.employeeName} variant={picked ? 'filled' : 'outlined'} color={picked ? 'primary' : 'default'}
                    icon={picked ? <CheckCircle2 size={15} /> : undefined}
                    avatar={picked ? undefined : <Avatar sx={{ background: 'var(--gn-gradient)', color: '#fff !important', fontSize: '10px !important', fontWeight: 800 }}>{initials(e.employeeName)}</Avatar>}
                    sx={{ fontWeight: 700 }} />
                );
              })}
            </Box>
          </Box>
          <Box>{label('Assign as')}
            <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
              <Box component="button" type="button" onClick={() => setSplit(false)} sx={pill(split === false)}>Same task for everyone</Box>
              <Box component="button" type="button" onClick={() => setSplit(true)} sx={pill(split === true)}>Separate task each</Box>
            </Box>
          </Box>
        </Box>


        {!split ? (team.length === 0 ? (
          <Typography sx={{ color: 'var(--gn-text-3)' }}>Select the team members, then give them the task.</Typography>
        ) : (
          <>
            <Box>{label('Task for everyone *')}
              <TaskNameField bare value={draft} activities={activities} project={project} onChange={setDraft} />
            </Box>
            <Box>{label('Activity')}
              <TextField fullWidth multiline minRows={2} value={draft.description} placeholder="What needs to happen?"
                onChange={(e) => setDraft({ ...pick(draft), description: e.target.value })} slotProps={{ htmlInput: { maxLength: 2000 } }} />
            </Box>
            <Box>{label(`Schedule · ${plural(draftDays, 'working day')}`)}
              <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2 }}>
                <TextField type="date" size="small" value={draft.startDate} slotProps={{ htmlInput: { 'aria-label': 'Task start date' } }}
                  onChange={(e) => { const startDate = e.target.value; setDraft({ ...draft, startDate, dueDate: startDate ? dueAfter(startDate, draftDays || 1) : draft.dueDate }); }} />
                <ChevronRight size={16} color="var(--gn-text-3)" />
                <TextField type="date" size="small" value={draft.dueDate} slotProps={{ htmlInput: { 'aria-label': 'Task end date', min: draft.startDate } }}
                  onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })} />
                {(milestoneCard ? [['+1 week', 5], ['+2 weeks', 10], ['+1 month', 22]] as const : [['1 day', 1], ['1 week', 5], ['2 weeks', 10], ['1 month', 22]] as const).map(([l, n]) => (
                  <Box key={l} component="button" type="button" onClick={() => draft.startDate && setDraft({ ...draft, dueDate: dueAfter(draft.startDate, n) })} sx={pill(draftDays === n)}>{l}</Box>
                ))}
              </Box>
            </Box>
            {milestoneCard && extras}
            <Box>{label('Priority')}
              <Box sx={{ display: 'flex', gap: 0.8, flexWrap: 'wrap' }}>
                {PRIORITIES.map((p) => <Box key={p} component="button" type="button" onClick={() => setDraft({ ...draft, priority: p })} sx={pill(draft.priority === p, TONE_COLOR[priorityTone(p)])}>{p}</Box>)}
              </Box>
            </Box>
          </>
        )) : rows.length === 0 ? (
          <Typography sx={{ color: 'var(--gn-text-3)' }}>Select the team members to give each person a task.</Typography>
        ) : (
          <>
            <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{!project ? 'Select a project first.' : 'Choose a planned activity or type the task for each person.'}</Typography>
            {/* Three or four employees side by side, fewer on small screens. */}
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 272px), 1fr))', alignItems: 'start', gap: 1.4 }}>
              {rows.map((row) => (
                <Box key={row.key} role="group" aria-label={`Task for ${row.employee.employeeName}`} sx={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gap: 1.3, p: 1.4, borderRadius: '16px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.4 }}>
                    <Box sx={{ flex: 1, minWidth: 0 }}><NameCell name={row.employee.employeeName} sub={row.employee.employeeId} /></Box>
                    <Tooltip title="Another task"><IconButton size="small" color="primary" aria-label={`Another task for ${row.employee.employeeName}`} onClick={() => addRow(row)}><Plus size={16} /></IconButton></Tooltip>
                    {rows.filter((item) => item.employee.employeeId === row.employee.employeeId).length > 1 && (
                      <IconButton size="small" color="error" aria-label="Remove this task" onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}><Trash2 size={16} /></IconButton>
                    )}
                  </Box>
                  <TaskFields compact value={row} activities={activities} project={project} span={span} min={minStart} onChange={(value) => changeRow(row.key, value)} />
                </Box>
              ))}
            </Box>
          </>
        )}
          </>
        )}

        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {/* Only after the night cutoff, when it matters: tasks created now start the next day. */}
          {afterCutoff && <Box sx={infoChip(true)}><CalendarClock size={15} />After {cutoff} IST a new task starts {prettyDate(nextDay(clock.date))} or later</Box>}
          {hints.map((h) => <Box key={h} sx={infoChip(true)}><Users size={14} />{h}</Box>)}
        </Box>
      </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 3, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
          <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>{team.length ? `${plural(split ? rows.length : team.length, 'task')} for ${(team.length === 1 ? '1 person' : `${team.length} people`)}` : 'No one is assigned yet'}</Typography>
          <Box sx={{ flex: 1 }} />
          <Button variant="outlined" onClick={() => setAssignOpen(false)} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving} startIcon={<Send size={16} />}>{saving ? 'Assigning…' : 'Assign task'}</Button>
        </Box>
      </Box>
      </Dialog>

      <DataTable rows={shownTasks} columns={columns} loading={loading} getKey={(t) => String(t.id)} exportName="project-activity" searchPlaceholder="Search project, task or employee…"
        filters={[...(embedded ? [] : [{ key: 'project', label: 'Project', value: (t: ProjectTask) => projectLabel(t) }]), { key: 'employee', label: 'Employee', value: (t) => t.employeeName }, { key: 'status', label: 'Status', value: (t) => t.status }]}
        toolbarExtra={embedded ? <Button variant="contained" size="small" startIcon={<Plus size={16} />} onClick={() => openAssign(openProjects.find((p) => p.id === projectRef))} sx={{ whiteSpace: 'nowrap' }}>Assign task</Button> : undefined}
        rowActions={(t) => (
          <Box sx={{ display: 'flex', gap: 0.3 }}>
            {t.status === 'Pending Approval' && (t.canApprove || t.canDmReview) && (
              <CompletionActions task={t} onDone={(_, text) => { setMessage(text); void load(); }} onError={setError} />
            )}
            {t.canApprove && t.status !== 'Pending Approval' && (t.dsrPending ?? 0) > 0 && (
              <Tooltip title={`Approve ${t.dsrPending} DSR ${(t.dsrPending ?? 0) === 1 ? 'entry' : 'entries'} on this task (approved in DSR too)`}><span>
                <Button size="small" variant="contained" color="success" disabled={busyId === t.id} onClick={() => void approveDsr(t)} startIcon={<CheckCircle2 size={14} />} sx={{ whiteSpace: 'nowrap' }}>Approve DSR ({t.dsrPending})</Button>
              </span></Tooltip>
            )}
            <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(t)} aria-label="Edit task"><Pencil size={16} /></IconButton></Tooltip>
            <Tooltip title={t.daysWorked + t.leaveDays > 0 ? 'Work is already recorded on this task' : 'Delete'}><span><IconButton size="small" color="error" disabled={t.daysWorked + t.leaveDays > 0} onClick={() => setDeleting(t)} aria-label="Delete task"><Trash2 size={16} /></IconButton></span></Tooltip>
          </Box>
        )}
        emptyTitle="No tasks assigned yet" emptyHint="Click Assign task to give your team the first task." />

      <Dialog open={Boolean(editing)} onClose={() => !saving && setEditing(null)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={saveEdit}>
          <DialogTitle>Edit task for {editing?.employeeName}</DialogTitle>
          <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField required size="small" label="Project task" value={edit.task} onChange={(e) => setEdit({ ...edit, task: e.target.value })} slotProps={{ htmlInput: { maxLength: 255 } }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
              <ScheduleFields value={edit} onChange={(value) => setEdit({ ...edit, ...value })} />
              <TextField select size="small" label="Status" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as TaskStatus })}>
                {['Assigned', 'In-Progress', 'Pending Approval', 'Completed'].map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
              </TextField>
            </Box>
            <TextField size="small" multiline minRows={3} label="Description" value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} slotProps={{ htmlInput: { maxLength: 2000 } }} />
          </DialogContent>
          <DialogActions><Button onClick={() => setEditing(null)} disabled={saving}>Cancel</Button><Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</Button></DialogActions>
        </Box>
      </Dialog>
      <Dialog open={Boolean(deleting)} onClose={() => setDeleting(null)}>
        <DialogTitle>Delete this task?</DialogTitle>
        <DialogContent><Typography>“{deleting?.task}” will be removed for {deleting?.employeeName}.</Typography></DialogContent>
        <DialogActions><Button onClick={() => setDeleting(null)}>Keep it</Button><Button color="error" variant="contained" onClick={() => void remove()}>Delete</Button></DialogActions>
      </Dialog>
    </>
  );
}
