import { useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Switch, TextField,
} from '@mui/material';
import { errorMessage, projectTaskApi, today, type LogInput, type ProjectTask, type TaskLog } from './projectTaskApi';

/** Where the work was done; saved in the entry's support type. */
const WORK_LOCATIONS = ['Bangalore', 'Pune', 'Client location', 'Remote'];

interface Props {
  /** The employee's own open tasks. */
  tasks: ProjectTask[];
  /** Task to start on when adding an entry. */
  taskId?: number;
  /** Entry being edited, if any. */
  log?: TaskLog;
  /** Existing entries: choosing a date that already has one opens it instead of adding a second. */
  logs?: TaskLog[];
  /** Open with "completed" already switched on. */
  completing?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

/** Daily update an employee gives on a task: hours and work done, or leave. Mount it only while it is open. */
export default function TaskUpdateDialog({ tasks, taskId, log: editing, logs = [], completing = false, onClose, onSaved }: Props) {
  const entryOn = (id: string, date: string) => logs.find((entry) => entry.mine && String(entry.taskId) === id && entry.date === date);
  const [log, setLog] = useState(() => editing ?? entryOn(String(taskId ?? ''), today()));
  const [selected, setSelected] = useState(String(log?.taskId ?? taskId ?? (tasks.length === 1 ? tasks[0].id : '')));
  // Every entry is work done; leave is applied in Leave Management.
  const [draft, setDraft] = useState<LogInput>({
    date: log?.date ?? today(), type: 'WORK', hours: log?.type === 'WORK' ? log.hours : 8,
    summary: completing && log?.type === 'LEAVE' ? '' : log?.summary ?? '', supportType: log?.supportType ?? '', completed: completing, removeFiles: [],
  });
  const moveTo = (id: string, date: string) => {
    setSelected(id);
    const found = editing ? undefined : entryOn(id, date);
    if (editing || (!found && !log)) { setDraft((current) => ({ ...current, date })); return; }
    setLog(found);
    setDraft((current) => ({
      ...current, date, type: 'WORK', hours: found?.type === 'WORK' ? found.hours : 8, summary: found?.type === 'LEAVE' ? '' : found?.summary ?? '',
      supportType: found?.supportType ?? '', completed: current.completed, removeFiles: [],
    }));
  };
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const task = tasks.find((t) => String(t.id) === selected);
  // Project ID, project name and project task are chosen separately: first the project, then one of its tasks.
  const editedTask: ProjectTask | undefined = log && !task ? { ...(log as unknown as ProjectTask), id: log.taskId } : undefined;
  const choices = editedTask ? [editedTask, ...tasks] : tasks;
  const projectOf = (t: Pick<ProjectTask, 'projectRef'>) => String(t.projectRef);
  const projects = [...new Map(choices.map((t) => [projectOf(t), t])).values()];
  const current = task ?? editedTask;
  const [project, setProject] = useState(current ? projectOf(current) : projects.length === 1 ? projectOf(projects[0]) : '');
  const projectTasks = choices.filter((t) => projectOf(t) === project);
  const chosenProject = projects.find((t) => projectOf(t) === project);
  const pickProject = (ref: string) => {
    setProject(ref);
    const inProject = choices.filter((t) => projectOf(t) === ref);
    moveTo(inProject.length === 1 ? String(inProject[0].id) : '', draft.date);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) { setError('Select the project task.'); return; }
    setSaving(true);
    setError('');
    try {
      if (log) await projectTaskApi.updateLog(log.id, draft, []);
      else await projectTaskApi.addLog(Number(selected), draft, []);
      onSaved();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to save this update.'));
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={() => !saving && onClose()} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>{completing ? 'Project closed' : editing ? 'Edit update' : 'What did you do?'}</DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {log && !editing && <Alert severity="info">You already have an entry for this date. Saving will change it.</Alert>}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.4fr 1.4fr' }, gap: 2 }}>
            <TextField select required size="small" label="Project ID" value={project} disabled={Boolean(editing)} onChange={(e) => pickProject(e.target.value)}>
              {projects.map((t) => <MenuItem key={projectOf(t)} value={projectOf(t)}>{t.projectId || '—'}</MenuItem>)}
            </TextField>
            <TextField size="small" label="Project name" value={chosenProject?.projectName ?? ''} slotProps={{ input: { readOnly: true }, inputLabel: { shrink: true } }} />
            <TextField select required size="small" label="Project task" value={selected} disabled={Boolean(editing) || !project} onChange={(e) => moveTo(e.target.value, draft.date)}
              helperText={!project ? 'Choose the project first' : undefined}>
              {projectTasks.map((t) => <MenuItem key={t.id} value={String(t.id)}>{t.task}</MenuItem>)}
            </TextField>
          </Box>
          {current && (
            // Which milestone (or project-level activity) this task belongs to, and who manages it.
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1.4fr 1.4fr' }, gap: 2 }}>
              <TextField size="small" label="Activity type" value={current.milestone || current.activityType === 'Milestone' ? 'Milestone activity' : 'Project activity'}
                slotProps={{ input: { readOnly: true }, inputLabel: { shrink: true } }} />
              <TextField size="small" label="Milestone" value={current.milestone || '—'} slotProps={{ input: { readOnly: true }, inputLabel: { shrink: true } }} />
              <TextField size="small" label="Project manager" value={current.projectManager || '—'} slotProps={{ input: { readOnly: true }, inputLabel: { shrink: true } }} />
            </Box>
          )}
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' }, gap: 2 }}>
            <TextField required size="small" type="date" label="Date" value={draft.date} onChange={(e) => moveTo(selected, e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }} />
            <TextField required size="small" type="number" label="Hours" value={draft.hours || ''} onChange={(e) => setDraft({ ...draft, hours: Number(e.target.value) })} slotProps={{ htmlInput: { min: 0.25, max: 24, step: 0.25 } }} />
            <TextField select required size="small" label="Work location" value={draft.supportType} onChange={(e) => setDraft({ ...draft, supportType: e.target.value })}>
              {draft.supportType && !WORK_LOCATIONS.includes(draft.supportType) && <MenuItem value={draft.supportType}>{draft.supportType}</MenuItem>}
              {WORK_LOCATIONS.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
            </TextField>
          </Box>
          <TextField required size="small" multiline minRows={4} label="What did you do?" value={draft.summary}
            onChange={(e) => setDraft({ ...draft, summary: e.target.value })} slotProps={{ htmlInput: { maxLength: 1000 } }} />
          <FormControlLabel control={<Switch checked={draft.completed} onChange={(e) => setDraft({ ...draft, completed: e.target.checked })} />} label="This task is done — send to my reporting manager for approval" />
        </DialogContent>
        <DialogActions><Button onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Project update'}</Button></DialogActions>
      </Box>
    </Dialog>
  );
}
