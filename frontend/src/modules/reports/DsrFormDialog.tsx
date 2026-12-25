import { useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from 'react';
import { Alert, Box, Button, CircularProgress, Collapse, Dialog, IconButton, MenuItem, Switch, TextField, Tooltip, Typography } from '@mui/material';
import { CalendarDays, Check, ClipboardList, Clock, FolderKanban, Lock, ShieldAlert, Sparkles, UserRound, X } from 'lucide-react';

export interface DsrDraft {
  date: string; project: string; projectTask: string; manualTask: boolean; summary: string; priority: string;
  hours: string; supportType: string; risk: string; riskDescription: string;
}

interface DsrFormDialogProps {
  open: boolean;
  editing: boolean;
  draft: DsrDraft;
  setDraft: Dispatch<SetStateAction<DsrDraft>>;
  projects: string[];
  tasks: string[];
  manager: string;
  /** Hours from attendance for the report date: undefined while loading, null when there is no punch-in. */
  attendanceHours?: number | null;
  /** LEAVE / NOT_PUNCHED_IN block the report: a day with no punch-in is leave. */
  attendanceStatus?: 'PRESENT' | 'NOT_PUNCHED_IN' | 'LEAVE' | 'NOT_TRACKED';
  error?: string;
  onProjectChange: (project: string) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

/** Where the work was done; saved as the DSR's support type. */
const SUPPORT_TYPES = ['Bangalore', 'Pune', 'Client location', 'Remote'];
const PRIORITIES: { value: string; tone: string }[] = [
  { value: 'Low', tone: 'var(--gn-success)' },
  { value: 'Medium', tone: 'var(--gn-warning)' },
  { value: 'High', tone: 'var(--gn-danger)' },
];

/** Most work hours a DSR day can carry; the same number goes on the timesheet. */
export const MAX_DSR_HOURS = 9;

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shiftDay = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return isoDay(d); };

function Section({ icon, title, hint, children }: { icon: ReactNode; title: string; hint?: string; children: ReactNode }) {
  return (
    <Box sx={{ p: { xs: 1.8, sm: 2.2 }, borderRadius: '18px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.1, mb: 1.8 }}>
        <Box sx={{ width: 30, height: 30, borderRadius: '9px', display: 'grid', placeItems: 'center', color: 'var(--gn-primary-strong)', bgcolor: 'var(--gn-primary-soft)' }}>{icon}</Box>
        <Typography sx={{ fontSize: 15, fontWeight: 800, color: 'var(--gn-text)' }}>{title}</Typography>
        {hint && <Typography sx={{ ml: 'auto', fontSize: 12.5, fontWeight: 600, color: 'var(--gn-text-3)' }}>{hint}</Typography>}
      </Box>
      {children}
    </Box>
  );
}

function Pill({ active, onClick, children, tone = 'var(--gn-primary)' }: { active: boolean; onClick: () => void; children: ReactNode; tone?: string }) {
  return (
    <Box component="button" type="button" onClick={onClick} aria-pressed={active}
      sx={{
        display: 'inline-flex', alignItems: 'center', gap: 0.7, height: 38, px: 1.6, borderRadius: '12px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700,
        whiteSpace: 'nowrap', transition: 'all .16s',
        color: active ? '#fff' : 'var(--gn-text-2)',
        background: active ? tone : 'var(--gn-surface-2)',
        border: '1.5px solid', borderColor: active ? tone : 'var(--gn-border)',
        boxShadow: active ? `0 8px 18px -10px ${tone}` : 'none',
        '&:hover': { borderColor: tone, color: active ? '#fff' : 'var(--gn-text)' },
        '&:active': { transform: 'scale(.97)' },
      }}>
      {active && <Check size={15} strokeWidth={3} />}
      {children}
    </Box>
  );
}

/** Redesigned add / edit DSR form: grouped sections, quick picks, live completeness. */
export default function DsrFormDialog({ open, editing, draft, setDraft, projects, tasks, manager, attendanceHours, attendanceStatus, error, onProjectChange, onClose, onSubmit }: DsrFormDialogProps) {
  const [saving, setSaving] = useState(false);
  const [riskOpen, setRiskOpen] = useState(false);
  const showRisk = riskOpen || Boolean(draft.risk || draft.riskDescription);
  const set = <K extends keyof DsrDraft>(key: K, value: DsrDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));

  const required = [
    { label: 'Date', done: Boolean(draft.date) },
    { label: 'Hours', done: Number(draft.hours) > 0 && Number(draft.hours) <= MAX_DSR_HOURS },
    { label: 'Project', done: Boolean(draft.project) },
    { label: 'Summary', done: draft.summary.trim().length > 0 },
  ];
  const doneCount = required.filter((r) => r.done).length;
  const hours = Number(draft.hours) || 0;
  const today = isoDay(new Date());
  // Hours come only from attendance: no submitting while they load, on a leave day, or with no hours.
  const blockedByAttendance = attendanceHours === undefined || attendanceStatus === 'LEAVE' || attendanceStatus === 'NOT_PUNCHED_IN' || !(hours > 0);
  const needsManualTask = draft.manualTask || (draft.project !== '' && tasks.length === 0);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving || blockedByAttendance) return;
    setSaving(true);
    try { await onSubmit(event); } finally { setSaving(false); }
  };

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} fullWidth maxWidth="md"
      slotProps={{ paper: { sx: { borderRadius: '26px', overflow: 'hidden', bgcolor: 'var(--gn-bg)', maxHeight: 'calc(100dvh - 32px)' } } }}>
      <Box component="form" onSubmit={submit} onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') (e.currentTarget as HTMLFormElement).requestSubmit(); }}
        sx={{ display: 'flex', flexDirection: 'column', maxHeight: 'calc(100dvh - 32px)' }}>

        {/* Header */}
        <Box sx={{ position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'center', gap: 1.8, px: { xs: 2.2, sm: 3 }, py: 2.4, color: '#fff', background: 'var(--gn-gradient)' }}>
          <Box aria-hidden sx={{ position: 'absolute', right: -40, top: -70, width: 220, height: 220, borderRadius: '50%', border: '1px solid rgba(255,255,255,.3)', boxShadow: '0 0 0 34px rgba(255,255,255,.07)' }} />
          <Box sx={{ position: 'relative', width: 50, height: 50, flexShrink: 0, borderRadius: '16px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: 'var(--gn-primary-strong)', boxShadow: '0 10px 22px -10px rgba(0,0,0,.4)' }}>
            {editing ? <ClipboardList size={23} /> : <Sparkles size={23} />}
          </Box>
          <Box sx={{ position: 'relative', flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: { xs: 19, sm: 22 }, fontWeight: 800, letterSpacing: '-0.02em' }}>{editing ? 'Edit daily status report' : 'Add daily status report'}</Typography>
            <Typography sx={{ fontSize: 13.5, fontWeight: 500, opacity: 0.92 }}>{editing ? 'Update the details and save.' : 'Tell your manager what you worked on — takes about a minute.'}</Typography>
          </Box>
          <IconButton onClick={onClose} disabled={saving} aria-label="Close" sx={{ position: 'relative', color: '#fff', bgcolor: 'rgba(255,255,255,.16)', '&:hover': { bgcolor: 'rgba(255,255,255,.28)' } }}><X size={18} /></IconButton>
        </Box>

        {/* Body */}
        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', p: { xs: 1.6, sm: 2.4 }, display: 'grid', gap: 1.6 }}>
          {error && <Alert severity="error">{error}</Alert>}
          {attendanceStatus === 'LEAVE' && (
            <Alert severity="warning">No punch-in on {draft.date}, so this day is marked as <b>leave</b>. You can’t file a DSR for it. If you did work that day, raise an attendance correction first.</Alert>
          )}
          {attendanceStatus === 'NOT_PUNCHED_IN' && (
            <Alert severity="info">You haven’t punched in today. Punch in first — your work hours are taken from your attendance.</Alert>
          )}

          <Section icon={<CalendarDays size={16} />} title="When & how long">
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.1fr 1fr 1fr' }, gap: 2 }}>
              <Box>
                <TextField required fullWidth type="date" label="Date" value={draft.date} onChange={(e) => set('date', e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} />
                <Box sx={{ display: 'flex', gap: 0.8, mt: 1 }}>
                  <Pill active={draft.date === today} onClick={() => set('date', today)}>Today</Pill>
                  <Pill active={draft.date === shiftDay(-1)} onClick={() => set('date', shiftDay(-1))}>Yesterday</Pill>
                </Box>
              </Box>
              <Box>
                <Typography component="label" sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)', mb: 0.8 }}><Clock size={13} /> Work hours</Typography>
                {(() => {
                  // The box shows the attendance hours, or Leave when there is no punch-in that day.
                  const loading = attendanceHours === undefined;
                  const notPunched = !loading && !(hours > 0) && attendanceStatus === 'NOT_PUNCHED_IN';
                  const leave = !loading && !(hours > 0) && !notPunched;
                  const tone = leave ? 'var(--gn-warning)' : 'var(--gn-text)';
                  return (
                    <Box aria-label={leave ? 'Leave' : 'Work hours (from attendance)'}
                      sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 1, height: 56, borderRadius: '12px', border: '1.5px solid', borderColor: leave ? 'var(--gn-warning)' : 'var(--gn-border)', bgcolor: leave ? 'color-mix(in srgb, var(--gn-warning) 12%, transparent)' : 'var(--gn-surface-2)' }}>
                      {loading
                        ? <CircularProgress size={18} />
                        : <Typography sx={{ fontSize: notPunched ? 15 : 22, fontWeight: 800, color: notPunched ? 'var(--gn-text-3)' : tone }}>{leave ? 'Leave' : notPunched ? 'Not punched in' : `${hours}h`}</Typography>}
                      <Tooltip title={leave ? 'No punch-in on this day, so it is marked as leave.' : "Taken from your attendance. It can't be changed here."}>
                        <Box component="span" sx={{ display: 'inline-flex', color: leave ? 'var(--gn-warning)' : 'var(--gn-text-3)' }}><Lock size={15} /></Box>
                      </Tooltip>
                    </Box>
                  );
                })()}
                <Typography sx={{ mt: 0.8, fontSize: 11.5, fontWeight: 600, color: 'var(--gn-text-3)' }}>
                  {attendanceHours === undefined
                    ? 'Checking your attendance…'
                    : attendanceHours === null || attendanceHours <= 0
                      ? attendanceStatus === 'NOT_PUNCHED_IN' ? 'Punch in first — hours come from attendance' : editing && hours > 0 ? 'Saved hours · no attendance for this day' : 'No punch-in on this day'
                      : `From attendance: ${Math.round(attendanceHours * 100) / 100}h${attendanceHours > MAX_DSR_HOURS ? ` (max ${MAX_DSR_HOURS}h a day)` : ''}${hours < Math.min(attendanceHours, MAX_DSR_HOURS) - 0.001 ? ' · rest is on your other DSRs' : ''}`}
                  <Box component="span" sx={{ display: 'block' }}>Can't be edited · goes to your timesheet.</Box>
                </Typography>
              </Box>
              <Box>
                <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)', mb: 0.8 }}><UserRound size={13} /> Reporting manager</Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, height: 56, px: 1.4, borderRadius: '12px', bgcolor: 'var(--gn-primary-soft)', border: '1px solid var(--gn-primary-soft-2)' }}>
                  <Box sx={{ width: 34, height: 34, borderRadius: '10px', display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 800, color: '#fff', background: 'var(--gn-gradient)' }}>
                    {(manager || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}
                  </Box>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontWeight: 800, fontSize: 14.5, color: 'var(--gn-text)' }}>{manager || 'Not assigned'}</Typography>
                    <Typography sx={{ fontSize: 11.5, fontWeight: 600, color: 'var(--gn-text-3)' }}>Will review this report</Typography>
                  </Box>
                </Box>
              </Box>
            </Box>
          </Section>

          <Section icon={<FolderKanban size={16} />} title="What you worked on">
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2 }}>
              <TextField select required fullWidth label="Project" value={draft.project} onChange={(e) => onProjectChange(e.target.value)}>
                <MenuItem value="">Select project</MenuItem>
                {projects.map((project) => <MenuItem key={project} value={project}>{project}</MenuItem>)}
              </TextField>
              <TextField select fullWidth label="Project task" disabled={!draft.project} value={draft.manualTask ? '__manual__' : draft.projectTask}
                onChange={(e) => { const value = e.target.value; setDraft((c) => ({ ...c, projectTask: value === '__manual__' ? '' : value, manualTask: value === '__manual__' })); }}>
                <MenuItem value="">{draft.project ? (tasks.length ? 'Select task' : 'No saved tasks') : 'Select a project first'}</MenuItem>
                {tasks.map((task) => <MenuItem key={task} value={task}>{task}</MenuItem>)}
                <MenuItem value="__manual__">✏️ Type a task myself</MenuItem>
              </TextField>
              <Collapse in={needsManualTask} sx={{ gridColumn: '1 / -1' }} unmountOnExit>
                <TextField required fullWidth autoFocus label="Task name" placeholder="e.g. Pre-prod testing" value={draft.projectTask} onChange={(e) => setDraft((c) => ({ ...c, projectTask: e.target.value, manualTask: true }))} />
              </Collapse>
            </Box>
            <Typography sx={{ mt: 2, mb: 1, fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-2)' }}>Work location</Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8 }}>
              {/* An older entry keeps the value it was saved with. */}
              {draft.supportType && !SUPPORT_TYPES.includes(draft.supportType) && <Pill active onClick={() => set('supportType', '')}>{draft.supportType}</Pill>}
              {SUPPORT_TYPES.map((t) => <Pill key={t} active={draft.supportType === t} onClick={() => set('supportType', draft.supportType === t ? '' : t)}>{t}</Pill>)}
            </Box>
            <Box sx={{ mt: 2 }}>
              <TextField required fullWidth multiline minRows={4} label="Task summary" placeholder="What did you finish today? Any blockers or next steps?"
                value={draft.summary} onChange={(e) => set('summary', e.target.value)} slotProps={{ htmlInput: { maxLength: 1000 } }}
                helperText={<Box component="span" sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Tip: short bullet points are easiest to review.</span><span>{draft.summary.length}/1000</span></Box>} />
            </Box>
          </Section>

          <Section icon={<ShieldAlert size={16} />} title="Priority & risk">
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
              <Box sx={{ display: 'flex', gap: 0.8 }}>
                {PRIORITIES.map((p) => <Pill key={p.value} tone={p.tone} active={draft.priority === p.value} onClick={() => set('priority', p.value)}>{p.value}</Pill>)}
              </Box>
              <Box sx={{ ml: 'auto', display: 'flex', alignItems: 'center', gap: 0.5 }}>
                <Typography sx={{ fontSize: 13.5, fontWeight: 700, color: 'var(--gn-text-2)' }}>Any risk to report?</Typography>
                <Switch checked={showRisk} onChange={(e) => { setRiskOpen(e.target.checked); if (!e.target.checked) setDraft((c) => ({ ...c, risk: '', riskDescription: '' })); }} />
              </Box>
            </Box>
            <Collapse in={showRisk}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 2fr' }, gap: 2, mt: 2 }}>
                <TextField fullWidth label="Risk" placeholder="e.g. Delay" value={draft.risk} onChange={(e) => set('risk', e.target.value)} />
                <TextField fullWidth label="Risk description" placeholder="What could go wrong and what's needed" value={draft.riskDescription} onChange={(e) => set('riskDescription', e.target.value)} />
              </Box>
            </Collapse>
          </Section>
        </Box>

        {/* Footer */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', px: { xs: 2, sm: 3 }, py: 1.8, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
          <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
            <Box sx={{ display: 'flex', gap: 0.6, mb: 0.7 }}>
              {required.map((r) => (
                <Tooltip key={r.label} title={`${r.label}${r.done ? ' ✓' : ' — required'}`}>
                  <Box sx={{ flex: 1, height: 6, borderRadius: 9, bgcolor: r.done ? 'var(--gn-success)' : 'var(--gn-surface-3)', transition: 'background-color .25s' }} />
                </Tooltip>
              ))}
            </Box>
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: doneCount === required.length ? 'var(--gn-success)' : 'var(--gn-text-3)' }}>
              {doneCount === required.length ? 'Ready to submit · Ctrl + Enter' : `${doneCount} of ${required.length} required fields done`}
            </Typography>
          </Box>
          <Button variant="outlined" onClick={onClose} disabled={saving} sx={{ height: 46, px: 2.6, borderRadius: '13px' }}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={saving || blockedByAttendance} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : <Check size={18} strokeWidth={2.6} />}
            sx={{ height: 46, px: 3, borderRadius: '13px', fontSize: 15, fontWeight: 800 }}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Submit DSR'}
          </Button>
        </Box>
      </Box>
    </Dialog>
  );
}
