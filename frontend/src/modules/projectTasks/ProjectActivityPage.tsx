import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
} from '@mui/material';
import { ClipboardList, FolderKanban, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { splitManagers } from '../projects/projectManagers';
import {
  dueAfter, errorMessage, plural, prettyDate, PRIORITIES, priorityTone, projectLabel, projectTaskApi, statusTone, today, workingDays,
  type ProjectTask, type TaskEmployee, type TaskInput, type TaskOptions, type TaskProject, type TaskStatus,
} from './projectTaskApi';

interface PlannedTask { name: string; startDate?: string; endDate?: string; managers: string[] }

/** Task names already planned for a project: its milestones first, then its execution-plan activities. */
function plannedTasks(project: TaskProject, options: TaskOptions): PlannedTask[] {
  let milestones: PlannedTask[] = [];
  try {
    const rows: unknown = JSON.parse(project.milestonesJson || '[]');
    if (Array.isArray(rows)) {
      milestones = rows.filter((row) => row && typeof row === 'object').map((row: Record<string, unknown>) => ({
        name: [row.number, row.name].map((part) => String(part ?? '').trim()).filter(Boolean).join(' - '),
        startDate: String(row.startDate ?? '') || undefined,
        endDate: String(row.endDate ?? '') || undefined,
        managers: splitManagers(String(row.managers ?? '')),
      }));
    }
  } catch { /* Legacy projects keep milestones as plain text; the task can be typed. */ }
  const activities = options.activities.filter((a) => a.projectRef === project.id).map((a) => ({ ...a, managers: [] }));
  const seen = new Set<string>();
  return [...milestones, ...activities].filter((task) => {
    const key = task.name.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const emptyTask = (): TaskInput => ({ task: '', description: '', priority: 'Medium', startDate: today(), dueDate: dueAfter(today(), 1) });

function ReadOnly({ label, value }: { label: string; value?: string }) {
  return (
    <Box sx={{ p: 1.2, borderRadius: '12px', bgcolor: 'var(--gn-surface-2)', minWidth: 0 }}>
      <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>{label}</Typography>
      <Typography sx={{ mt: 0.3, fontSize: 14, fontWeight: 700, overflowWrap: 'anywhere' }}>{value?.trim() || '—'}</Typography>
    </Box>
  );
}

/** Start date, number of working days and completion date: changing days moves the completion date and back. */
function ScheduleFields({ value, compact = false, onChange }: { value: TaskInput; compact?: boolean; onChange: (value: TaskInput) => void }) {
  const days = workingDays(value.startDate, value.dueDate);
  return (
    <>
      <TextField required size="small" type="date" label="Task start date" value={value.startDate} slotProps={{ inputLabel: { shrink: true } }}
        onChange={(e) => { const startDate = e.target.value; onChange({ ...value, startDate, dueDate: startDate ? dueAfter(startDate, days || 1) : value.dueDate }); }} />
      <TextField size="small" type="number" label="Working days" value={days || ''} helperText={compact ? undefined : 'Monday to Friday'} slotProps={{ htmlInput: { min: 1, max: 2000 } }}
        onChange={(e) => { const next = Number(e.target.value); if (next >= 1 && value.startDate) onChange({ ...value, dueDate: dueAfter(value.startDate, next) }); }} />
      <TextField required size="small" type="date" label="Complete on" value={value.dueDate} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: value.startDate } }}
        onChange={(e) => onChange({ ...value, dueDate: e.target.value })} />
      <TextField select size="small" label="Priority" value={value.priority} onChange={(e) => onChange({ ...value, priority: e.target.value })}>
        {PRIORITIES.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
      </TextField>
    </>
  );
}

const withPlanned = (value: TaskInput, name: string, planned: PlannedTask[]): TaskInput => {
  const match = planned.find((task) => task.name === name);
  return { ...value, task: name, ...(match?.startDate && match.endDate && match.endDate >= match.startDate ? { startDate: match.startDate, dueDate: match.endDate } : {}) };
};

/** Everything that describes one task: what, when, how urgent. Compact is for the narrow employee cards. */
function TaskFields({ value, planned, project, compact = false, onChange }: { value: TaskInput; planned: PlannedTask[]; project: TaskProject | null; compact?: boolean; onChange: (value: TaskInput) => void }) {
  const pick = ({ task, description, priority, startDate, dueDate }: TaskInput): TaskInput => ({ task, description, priority, startDate, dueDate });
  return (
    <>
      <Autocomplete freeSolo disabled={!project} options={planned.map((task) => task.name)} inputValue={value.task} value={null}
        onInputChange={(_, text, reason) => { if (reason === 'input' || reason === 'clear') onChange({ ...pick(value), task: text }); }}
        onChange={(_, name) => { if (name) onChange(withPlanned(pick(value), name, planned)); }}
        renderInput={(params) => <TextField {...params} required size="small" label="Project task" helperText={compact ? undefined : !project ? 'Select a project first' : planned.length ? 'Choose a planned task or type your own' : 'This project has no milestones or activities yet. Type the task.'} />} />
      <Box sx={{ display: 'grid', gridTemplateColumns: compact ? '1fr 1fr' : { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(4,1fr)' }, gap: compact ? 1.2 : 1.6, ...(compact && { '& .MuiInputBase-input': { px: 1.1, fontSize: 13.5 } }) }}>
        <ScheduleFields compact={compact} value={pick(value)} onChange={onChange} />
      </Box>
      {project?.endDate && value.dueDate > project.endDate && <Alert severity="warning">This task finishes after the project end date ({prettyDate(project.endDate)}).</Alert>}
      <TextField size="small" multiline minRows={compact ? 1 : 2} maxRows={compact ? 5 : undefined} label="Description" placeholder="What should the employee do?" value={value.description}
        onChange={(e) => onChange({ ...pick(value), description: e.target.value })} slotProps={{ htmlInput: { maxLength: 2000 } }} />
    </>
  );
}

interface SplitRow extends TaskInput { key: string; employee: TaskEmployee }
let rowNumber = 0;
const newRow = (employee: TaskEmployee): SplitRow => ({ ...emptyTask(), key: `${employee.employeeId}-${++rowNumber}`, employee });

export default function ProjectActivityPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [options, setOptions] = useState<TaskOptions>({ projects: [], activities: [], employees: [] });
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [project, setProject] = useState<TaskProject | null>(null);
  const [team, setTeam] = useState<TaskEmployee[]>([]);
  const [draft, setDraft] = useState<TaskInput>(emptyTask);
  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState<SplitRow[]>([]);
  const [editing, setEditing] = useState<ProjectTask | null>(null);
  const [edit, setEdit] = useState<TaskInput & { status: TaskStatus }>({ ...emptyTask(), status: 'Assigned' });
  const [deleting, setDeleting] = useState<ProjectTask | null>(null);

  const load = useCallback(() => Promise.all([projectTaskApi.options(), projectTaskApi.tasks()])
    .then(([nextOptions, nextTasks]) => { setOptions(nextOptions); setTasks(nextTasks.filter((task) => task.canManage)); })
    .catch((reason: unknown) => setError(errorMessage(reason, 'Unable to load project activity.')))
    .finally(() => setLoading(false)), []);
  useEffect(() => { void load(); }, [load]);

  const planned = useMemo(() => (project ? plannedTasks(project, options) : []), [project, options]);
  const waiting = options.projects.filter((p) => p.taskCount === 0);

  const chooseProject = (next: TaskProject | null) => {
    setProject(next);
    setFormError('');
    const list = next ? plannedTasks(next, options) : [];
    // Prefer a milestone given to this project manager, otherwise the first planned task.
    const mine = list.find((task) => task.managers.some((name) => name.toLowerCase() === user?.name.trim().toLowerCase()));
    setDraft((current) => withPlanned({ ...emptyTask(), description: current.description, priority: current.priority }, (mine ?? list[0])?.name ?? '', list));
    setRows((current) => current.map((row) => ({ ...row, ...emptyTask() })));
  };
  const chooseTeam = (next: TaskEmployee[]) => {
    setTeam(next);
    setRows((current) => next.flatMap((employee) => {
      const existing = current.filter((row) => row.employee.employeeId === employee.employeeId);
      return existing.length ? existing : [newRow(employee)];
    }));
  };
  const changeRow = (key: string, value: TaskInput) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...value } : row)));
  const addRow = (row: SplitRow) => setRows((current) => current.flatMap((item) => (item.key === row.key ? [item, newRow(row.employee)] : [item])));

  const assign = async (event: FormEvent) => {
    event.preventDefault();
    if (!project) { setFormError('Select a project.'); return; }
    if (!team.length) { setFormError('Select at least one employee.'); return; }
    const items = split
      ? rows.map(({ employee, task, description, priority, startDate, dueDate }) => ({ employeeId: employee.employeeId, task, description, priority, startDate, dueDate }))
      : team.map((employee) => ({ ...draft, employeeId: employee.employeeId }));
    const missing = items.find((item) => !item.task.trim());
    if (missing) { setFormError(split ? `Select or type a task for ${team.find((e) => e.employeeId === missing.employeeId)?.employeeName}.` : 'Select or type the project task.'); return; }
    setSaving(true);
    setFormError('');
    try {
      await projectTaskApi.create({ projectRef: project.id, items });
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

  const columns: Column<ProjectTask>[] = [
    { key: 'project', label: 'Project', value: (t) => projectLabel(t), render: (t) => <Box><Box sx={{ fontWeight: 800 }}>{t.projectName || '—'}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{t.projectId}</Box></Box> },
    { key: 'task', label: 'Project task', value: (t) => t.task, long: true },
    { key: 'employee', label: 'Employee', value: (t) => `${t.employeeName} ${t.employeeId}`, render: (t) => <NameCell name={t.employeeName} sub={t.employeeId} /> },
    { key: 'manager', label: 'Project Manager', value: (t) => t.projectManager ?? '' },
    { key: 'start', label: 'Start', value: (t) => t.startDate, render: (t) => prettyDate(t.startDate) },
    { key: 'due', label: 'Complete on', value: (t) => t.dueDate, render: (t) => <Box sx={{ whiteSpace: 'nowrap' }}>{prettyDate(t.dueDate)}<Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{workingDays(t.startDate, t.dueDate)} working days</Box></Box> },
    { key: 'days', label: 'Working days', align: 'right', hidden: true, value: (t) => workingDays(t.startDate, t.dueDate) },
    { key: 'priority', label: 'Priority', value: (t) => t.priority, render: (t) => <StatusChip label={t.priority} tone={priorityTone(t.priority)} /> },
    { key: 'status', label: 'Status', value: (t) => t.status, render: (t) => <StatusChip label={t.status} tone={statusTone(t.status)} /> },
    { key: 'description', label: 'Description', value: (t) => t.description ?? '', long: true, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={ClipboardList} title="Project Activity" subtitle="Pick a project, choose your team and tell them what to finish by when" />
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      {waiting.length > 0 && (
        <Box sx={{ ...panelSx, mb: 2 }}>
          <Typography sx={panelTitle}><FolderKanban size={14} /> {waiting.length} project{waiting.length === 1 ? '' : 's'} waiting for your team</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, maxHeight: 130, overflowY: 'auto' }}>
            {waiting.map((p) => <Button key={p.id} size="small" variant={project?.id === p.id ? 'contained' : 'outlined'} onClick={() => chooseProject(p)}>{projectLabel(p)}</Button>)}
          </Box>
        </Box>
      )}

      <Box component="form" onSubmit={assign} sx={{ ...panelSx, mb: 2.4, display: 'grid', gap: 2 }}>
        <Typography sx={{ ...panelTitle, mb: 0 }}>Assign a project task</Typography>
        {formError && !editing && <Alert severity="error">{formError}</Alert>}
        <Autocomplete options={options.projects} value={project} loading={loading} onChange={(_, value) => chooseProject(value)}
          getOptionLabel={projectLabel} getOptionKey={(p) => p.id} isOptionEqualToValue={(a, b) => a.id === b.id}
          noOptionsText="No projects are assigned to you"
          renderInput={(params) => <TextField {...params} required size="small" label="Project ID / name" />} />
        {project && (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', md: 'repeat(5,1fr)' }, gap: 1.2 }}>
            <ReadOnly label="Project ID" value={project.projectId} />
            <ReadOnly label="Project name" value={project.fullName?.trim() || project.projectName} />
            <ReadOnly label="Project manager" value={project.projectManager} />
            <ReadOnly label="Project start date" value={prettyDate(project.startDate)} />
            <ReadOnly label="Project end date" value={prettyDate(project.endDate)} />
          </Box>
        )}
        <Autocomplete multiple disableCloseOnSelect options={options.employees} value={team} onChange={(_, value) => chooseTeam(value)}
          getOptionLabel={(e) => `${e.employeeName} (${e.employeeId})`} getOptionKey={(e) => e.employeeId} isOptionEqualToValue={(x, y) => x.employeeId === y.employeeId}
          renderInput={(params) => <TextField {...params} size="small" label="Your team *" placeholder={team.length ? '' : 'Select one or more employees'} />} />
        <ToggleButtonGroup exclusive fullWidth size="small" color="primary" value={split ? 'split' : 'same'} aria-label="How to give the task" onChange={(_, value: string | null) => { if (value) setSplit(value === 'split'); }}>
          <ToggleButton value="same">Same task for everyone</ToggleButton>
          <ToggleButton value="split">Separate task for each employee</ToggleButton>
        </ToggleButtonGroup>
        {!split ? <TaskFields value={draft} planned={planned} project={project} onChange={setDraft} /> : rows.length === 0 ? (
          <Typography sx={{ color: 'var(--gn-text-3)' }}>Select your team to give each employee a task.</Typography>
        ) : (
          <>
            <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{!project ? 'Select a project first.' : planned.length ? 'Choose a planned task or type your own for each employee.' : 'This project has no milestones or activities yet. Type the task for each employee.'}</Typography>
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
                  <TaskFields compact value={row} planned={planned} project={project} onChange={(value) => changeRow(row.key, value)} />
                </Box>
              ))}
            </Box>
          </>
        )}
        <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button type="submit" variant="contained" disabled={saving} startIcon={<Send size={16} />}>{saving ? 'Assigning…' : 'Assign task'}</Button>
        </Box>
      </Box>

      <DataTable rows={tasks} columns={columns} loading={loading} getKey={(t) => String(t.id)} exportName="project-activity" searchPlaceholder="Search project, task or employee…"
        filters={[{ key: 'project', label: 'Project', value: (t) => projectLabel(t) }, { key: 'employee', label: 'Employee', value: (t) => t.employeeName }, { key: 'status', label: 'Status', value: (t) => t.status }]}
        rowActions={(t) => (
          <Box sx={{ display: 'flex', gap: 0.3 }}>
            <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(t)} aria-label="Edit task"><Pencil size={16} /></IconButton></Tooltip>
            <Tooltip title={t.daysWorked + t.leaveDays > 0 ? 'Work is already recorded on this task' : 'Delete'}><span><IconButton size="small" color="error" disabled={t.daysWorked + t.leaveDays > 0} onClick={() => setDeleting(t)} aria-label="Delete task"><Trash2 size={16} /></IconButton></span></Tooltip>
          </Box>
        )}
        emptyTitle="No tasks assigned yet" emptyHint="Assign the first task using the form above." />

      <Dialog open={Boolean(editing)} onClose={() => !saving && setEditing(null)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={saveEdit}>
          <DialogTitle>Edit task for {editing?.employeeName}</DialogTitle>
          <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField required size="small" label="Project task" value={edit.task} onChange={(e) => setEdit({ ...edit, task: e.target.value })} slotProps={{ htmlInput: { maxLength: 255 } }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
              <ScheduleFields value={edit} onChange={(value) => setEdit({ ...edit, ...value })} />
              <TextField select size="small" label="Status" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as TaskStatus })}>
                {['Assigned', 'In-Progress', 'Completed'].map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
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
