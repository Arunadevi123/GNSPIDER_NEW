import { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Chip, CircularProgress, Dialog, FormControlLabel, IconButton, MenuItem, Switch, TextField, Typography } from '@mui/material';
import { ClipboardPlus, Mail, Send, X } from 'lucide-react';
import { pmsHrApi, type CycleQuery, type HrMember, type PmsRecord } from './pmsApi';
import { AiButton } from './PmsDialogs';

interface Props { open: boolean; employeeId?: string; members: HrMember[]; query: CycleQuery; onClose: () => void; onSaved: (message: string) => void }

/** "Create PMS" / edit PMS details for one employee: details are filled in from the employee record; HR can email the employee an AI-written kick-off note. */
export default function PmsCreateDialog({ open, employeeId, members, query, onClose, onSaved }: Props) {
  const [picked, setPicked] = useState<string | null>(employeeId ?? null);
  const [record, setRecord] = useState<PmsRecord | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !picked) return undefined;
    let active = true;
    pmsHrApi.record(picked, query).then((r) => { if (active) { setRecord(r); setError(''); } }).catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [open, picked, query]);

  const ready = record && record.employeeId === picked;
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" scroll="paper" slotProps={{ paper: { sx: { borderRadius: '22px', overflow: 'hidden' } } }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.6, px: 2.8, py: 2.2, color: '#fff', background: 'linear-gradient(120deg,#5b3df5,#0a8aa3)' }}>
        <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: '#5b3df5' }}><ClipboardPlus size={21} /></Box>
        <Box sx={{ flex: 1 }}>
          <Typography sx={{ fontSize: 20, fontWeight: 800 }}>{employeeId ? 'Edit PMS' : 'Create PMS'}</Typography>
          <Typography sx={{ fontSize: 13, opacity: 0.9 }}>{record?.cycle.label ?? `${query.cycle ?? ''} ${query.year ?? ''}`} cycle{record ? ` · ${record.cycle.period}` : ''}</Typography>
        </Box>
        <IconButton onClick={onClose} aria-label="Close" sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.16)' }}><X size={18} /></IconButton>
      </Box>
      <Box sx={{ p: 2.5, display: 'grid', gap: 2, overflowY: 'auto' }}>
        {!employeeId && (
          <Autocomplete options={members} value={members.find((m) => m.employeeId === picked) ?? null} onChange={(_, m) => setPicked(m?.employeeId ?? null)}
            getOptionLabel={(m) => `${m.name} (${m.employeeId})`} isOptionEqualToValue={(a, b) => a.employeeId === b.employeeId}
            renderOption={(props, m) => (
              <li {...props} key={m.employeeId}>
                <Box sx={{ flex: 1 }}><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{m.name}</Typography><Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{m.employeeId} · {m.designation || '—'}</Typography></Box>
                <Chip size="small" label={m.stage} sx={{ fontSize: 10.5 }} />
              </li>
            )}
            renderInput={(params) => <TextField {...params} label="Employee name" placeholder="Search employee" />} />
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {picked && !ready && !error && <Box sx={{ py: 4, display: 'grid', placeItems: 'center' }}><CircularProgress /></Box>}
        {ready && <RecordForm key={record.employeeId} record={record} query={query} onClose={onClose} onSaved={onSaved} />}
        {!picked && <Typography sx={{ color: 'var(--gn-text-3)', textAlign: 'center', py: 3 }}>Choose an employee — their details fill in automatically.</Typography>}
      </Box>
    </Dialog>
  );
}

function RecordForm({ record, query, onClose, onSaved }: { record: PmsRecord; query: CycleQuery; onClose: () => void; onSaved: (message: string) => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const creating = record.stage === 'Not initiated';
  const [phone, setPhone] = useState(record.phone);
  const [department, setDepartment] = useState(record.department);
  const [gennextExperience, setGennextExperience] = useState(record.gennextExperience);
  const [overallExperience, setOverallExperience] = useState(record.overallExperience);
  const [startDate, setStartDate] = useState(record.startDate || today);
  const [endDate, setEndDate] = useState(record.endDate);
  const [notify, setNotify] = useState(creating && record.senders.length > 0 && !!record.email);
  const [from, setFrom] = useState(record.senders[0] ?? '');
  const [note, setNote] = useState('');
  const [subject, setSubject] = useState(`Your ${record.cycle.label} appraisal is open`);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const draft = async () => {
    setBusy('ai'); setError('');
    try { const d = await pmsHrApi.aiInvite(record.employeeId, query, { startDate, endDate, note }); setSubject(d.subject); setBody(d.body); }
    catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };
  const save = async () => {
    setBusy('save'); setError('');
    try {
      const r = await pmsHrApi.saveRecord(record.employeeId, query, { phone, department, gennextExperience, overallExperience, startDate, endDate, notify, from, subject, body });
      if (r.mailError) { setError(r.mailError); onSaved(r.message ?? 'Saved.'); return; }
      onSaved(r.message ?? 'Saved.'); onClose();
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  };

  const ro = { slotProps: { input: { readOnly: true } }, sx: { '& .MuiInputBase-root': { bgcolor: 'var(--gn-surface-2)' } } };
  return (
    <>
      {error && <Alert severity="error">{error}</Alert>}
      <Box sx={{ display: 'grid', gap: 1.6, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
        <TextField label="Employee name" value={record.name} {...ro} />
        <TextField label="Employee ID" value={record.employeeId} {...ro} />
        <TextField label="Email" value={record.email || '—'} {...ro} />
        <TextField label="Phone number" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <TextField label="Designation" value={record.designation || '—'} {...ro} />
        <TextField label="Department" value={department} onChange={(e) => setDepartment(e.target.value)} />
        <TextField label="GenNext experience" value={gennextExperience} onChange={(e) => setGennextExperience(e.target.value)}
          helperText={record.joiningDate ? `Joined ${record.joiningDate}` : 'Joining date not on file'} />
        <TextField label="Overall experience" value={overallExperience} onChange={(e) => setOverallExperience(e.target.value)} placeholder="e.g. 6 yrs 2 mos" />
        <TextField label="Reporting manager" value={record.managerName || 'Not set'} {...ro} />
        <TextField label="Appraisal stage" value={creating ? 'Initiated by HR (on save)' : record.stage} {...ro} />
        <TextField label="Appraisal cycle" value={`${record.cycle.month} · ${record.cycle.period}`} {...ro} />
        <TextField label="Assessment year" value={record.cycle.year} {...ro} />
        <TextField type="date" label="Start date" value={startDate} onChange={(e) => setStartDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField type="date" label="Last date to submit" value={endDate} onChange={(e) => setEndDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      </Box>

      <Box sx={{ p: 2, borderRadius: '16px', border: '1px solid var(--gn-border)', display: 'grid', gap: 1.4 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          <FormControlLabel control={<Switch checked={notify} onChange={(e) => setNotify(e.target.checked)} disabled={!record.senders.length || !record.email} />}
            label={<Typography sx={{ fontWeight: 800, display: 'flex', gap: 0.6, alignItems: 'center' }}><Mail size={16} /> Email the employee</Typography>} />
          {record.notifiedAt && <Chip size="small" label={`Last emailed ${record.notifiedAt.slice(0, 16)}`} />}
          <Box sx={{ flex: 1 }} />
          {notify && record.aiConfigured && <AiButton label="Write email with AI" busy={busy === 'ai'} disabled={!endDate} onClick={draft} />}
        </Box>
        {!record.senders.length && <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>Email is off until a company mailbox password is set on the server.</Typography>}
        {notify && <>
          <Box sx={{ display: 'grid', gap: 1.4, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
            <TextField select size="small" label="Send from" value={from} onChange={(e) => setFrom(e.target.value)}>
              {record.senders.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
            </TextField>
            <TextField size="small" label="To" value={record.email} {...ro} />
          </Box>
          {record.aiConfigured && <TextField size="small" label="Note for the AI (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please also update your skills in your profile" />}
          <TextField size="small" label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <TextField multiline minRows={7} label="Message" value={body} onChange={(e) => setBody(e.target.value)}
            helperText={`Sent as ${record.hr.name} from ${from || '—'}.`} />
        </>}
      </Box>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
        <Button variant="outlined" onClick={onClose} disabled={!!busy}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={!!busy || !startDate || !endDate || (notify && (!body.trim() || !subject.trim()))}
          startIcon={busy === 'save' ? <CircularProgress size={16} color="inherit" /> : <Send size={16} />} sx={{ fontWeight: 800 }}>
          {creating ? (notify ? 'Create & send to employee' : 'Create PMS') : (notify ? 'Save & email employee' : 'Save changes')}
        </Button>
      </Box>
    </>
  );
}
