import { useState, type FormEvent } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Switch, TextField, ToggleButton, ToggleButtonGroup,
} from '@mui/material';
import { errorMessage, projectLabel, projectTaskApi, today, type LogInput, type ProjectTask, type TaskLog } from './projectTaskApi';
import { TaskFilePicker } from './TaskFiles';

const SUPPORT_TYPES = ['Onsite', 'Offsite', 'Onsite (out of Bangalore)', 'Remote'];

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
  const [draft, setDraft] = useState<LogInput>({
    date: log?.date ?? today(), type: completing ? 'WORK' : log?.type ?? 'WORK', hours: log?.type === 'WORK' ? log.hours : 8,
    summary: completing && log?.type === 'LEAVE' ? '' : log?.summary ?? '', supportType: log?.supportType ?? '', completed: completing, removeFiles: [],
  });
  const [files, setFiles] = useState<File[]>([]);
  const moveTo = (id: string, date: string) => {
    setSelected(id);
    const found = editing ? undefined : entryOn(id, date);
    if (editing || (!found && !log)) { setDraft((current) => ({ ...current, date })); return; }
    setLog(found);
    setDraft((current) => ({
      ...current, date, type: found?.type ?? 'WORK', hours: found?.type === 'WORK' ? found.hours : 8, summary: found?.summary ?? '', supportType: found?.supportType ?? '',
      completed: current.completed && found?.type !== 'LEAVE', removeFiles: [],
    }));
  };
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const leave = draft.type === 'LEAVE';
  const task = tasks.find((t) => String(t.id) === selected);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selected) { setError('Select a task.'); return; }
    setSaving(true);
    setError('');
    try {
      if (log) await projectTaskApi.updateLog(log.id, draft, files);
      else await projectTaskApi.addLog(Number(selected), draft, files);
      onSaved();
    } catch (reason) {
      setError(errorMessage(reason, 'Unable to save this update.'));
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={() => !saving && onClose()} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>{completing ? 'Complete this task' : editing ? 'Edit update' : 'What did you do?'}</DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 2 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {log && !editing && <Alert severity="info">You already have an entry for this date. Saving will change it.</Alert>}
          <TextField select required size="small" label="Project task" value={selected} disabled={Boolean(editing)} onChange={(e) => moveTo(e.target.value, draft.date)}
            helperText={task ? `Project manager: ${task.projectManager || '—'}` : undefined}>
            {log && !task && <MenuItem value={String(log.taskId)}>{projectLabel(log)} — {log.task}</MenuItem>}
            {tasks.map((t) => <MenuItem key={t.id} value={String(t.id)}>{projectLabel(t)} — {t.task}</MenuItem>)}
          </TextField>
          <ToggleButtonGroup exclusive fullWidth size="small" color="primary" value={draft.type} aria-label="Entry type"
            onChange={(_, value: LogInput['type'] | null) => { if (value) setDraft({ ...draft, type: value, completed: false, summary: draft.summary === 'On leave' ? '' : draft.summary }); }}>
            <ToggleButton value="WORK">Worked</ToggleButton>
            <ToggleButton value="LEAVE">On leave</ToggleButton>
          </ToggleButtonGroup>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: leave ? '1fr' : 'repeat(3,1fr)' }, gap: 2 }}>
            <TextField required size="small" type="date" label="Date" value={draft.date} onChange={(e) => moveTo(selected, e.target.value)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: task?.startDate, max: leave ? undefined : today() } }} />
            {!leave && <TextField required size="small" type="number" label="Hours" value={draft.hours || ''} onChange={(e) => setDraft({ ...draft, hours: Number(e.target.value) })} slotProps={{ htmlInput: { min: 0.25, max: 24, step: 0.25 } }} />}
            {!leave && (
              <TextField select size="small" label="Support type" value={draft.supportType} onChange={(e) => setDraft({ ...draft, supportType: e.target.value })}>
                <MenuItem value="">None</MenuItem>
                {SUPPORT_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
              </TextField>
            )}
          </Box>
          <TextField required={!leave} size="small" multiline minRows={4} label={leave ? 'Reason (optional)' : 'What did you do?'} value={draft.summary}
            onChange={(e) => setDraft({ ...draft, summary: e.target.value })} slotProps={{ htmlInput: { maxLength: 1000 } }} />
          <TaskFilePicker saved={(log?.files ?? []).filter((file) => !draft.removeFiles.includes(file.id))} added={files}
            onAdd={(chosen) => setFiles([...files, ...chosen])} onRemoveAdded={(index) => setFiles(files.filter((_, i) => i !== index))}
            onRemoveSaved={(id) => setDraft({ ...draft, removeFiles: [...draft.removeFiles, id] })} />
          {leave && <Alert severity="info">This tells your project manager only. Apply for the leave itself in Leave Management.</Alert>}
          {!leave && <FormControlLabel control={<Switch checked={draft.completed} onChange={(e) => setDraft({ ...draft, completed: e.target.checked })} />} label="This task is now completed" />}
        </DialogContent>
        <DialogActions><Button onClick={onClose} disabled={saving}>Cancel</Button><Button type="submit" variant="contained" disabled={saving}>{saving ? 'Saving…' : 'Save update'}</Button></DialogActions>
      </Box>
    </Dialog>
  );
}
