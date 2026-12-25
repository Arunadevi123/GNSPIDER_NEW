import { useState, type FormEvent } from 'react';
import { Alert, Box, MenuItem, TextField, Typography } from '@mui/material';
import { ClipboardPen } from 'lucide-react';
import FormDialog from '../../components/ui/FormDialog';
import { attendanceApi, hhmm, MODES, type AttendanceRow } from './attendanceApi';

const QUICK_REASONS = ['Forgot to punch out', 'Forgot to punch in', 'Punched at the wrong time', 'App / network issue', 'Was at a client site'];

export interface CorrectionPrefill { date?: string; loginTime?: string; logoutTime?: string; mode?: string; location?: string; reason?: string }

/** Employee asks to fix a missed or wrong punch. The approver sees it in Attendance Request. Mount it only while open. */
export default function CorrectionDialog({ onClose, onSaved, prefill, today }: {
  onClose: () => void; onSaved: (row: AttendanceRow) => void; prefill?: CorrectionPrefill; today: string;
}) {
  const [form, setForm] = useState(() => ({
    date: prefill?.date ?? today, loginTime: hhmm(prefill?.loginTime) || '09:30', logoutTime: hhmm(prefill?.logoutTime) || '18:30',
    mode: prefill?.mode ?? '', location: prefill?.location ?? '', reason: prefill?.reason ?? '',
  }));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (form.logoutTime <= form.loginTime) { setError('Punch-out time must be after punch-in time.'); return; }
    if (!form.reason.trim()) { setError('Please add a short reason for HR.'); return; }
    setSaving(true);
    setError('');
    try {
      const row = await attendanceApi.createRequest({ ...form, mode: form.mode || undefined, location: form.location || undefined });
      onSaved(row);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to send the request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open onClose={onClose} onSubmit={(e) => void submit(e)} icon={ClipboardPen} title="Request attendance correction"
      subtitle="Fix a missed or wrong punch — the request goes to HR for approval." submitLabel={saving ? 'Sending…' : 'Send request'}>
      {error && <Alert severity="error" className="full">{error}</Alert>}
      <TextField label="Date" type="date" required value={form.date} onChange={(e) => set('date')(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: today } }} />
      <TextField select label="Work mode (optional)" value={form.mode} onChange={(e) => set('mode')(e.target.value)}>
        <MenuItem value="">Keep as recorded</MenuItem>
        {MODES.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
      </TextField>
      <TextField label="Correct punch-in (IST)" type="time" required value={form.loginTime} onChange={(e) => set('loginTime')(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField label="Correct punch-out (IST)" type="time" required value={form.logoutTime} onChange={(e) => set('logoutTime')(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField className="full" label="Work location (optional)" value={form.location} onChange={(e) => set('location')(e.target.value)} placeholder="e.g. Bangalore, Home, Siemens - Whitefield" />
      <TextField className="full" label="Reason" required multiline minRows={2} value={form.reason} onChange={(e) => set('reason')(e.target.value)} placeholder="What happened?" />
      <Box className="full" sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, alignItems: 'center', mt: -0.5 }}>
        <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>Quick reason:</Typography>
        {QUICK_REASONS.map((r) => (
          <Box key={r} component="button" type="button" onClick={() => set('reason')(r)}
            sx={{ px: 1.2, py: 0.4, borderRadius: '99px', border: '1px solid var(--gn-border)', bgcolor: form.reason === r ? 'var(--gn-primary-soft)' : 'var(--gn-surface-2)', color: 'var(--gn-text-2)', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', '&:hover': { borderColor: 'var(--gn-primary)' } }}>{r}</Box>
        ))}
      </Box>
    </FormDialog>
  );
}
