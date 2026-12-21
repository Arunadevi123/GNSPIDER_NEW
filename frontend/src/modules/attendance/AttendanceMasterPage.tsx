import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import { ChevronLeft, ChevronRight, Clock, Database, History, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import StatusChip from '../../components/ui/StatusChip';
import GpsLink from './GpsLink';
import { attendanceApi, duration, hhmm, istNow, MODES, statusTone, time12, type AttendanceRow, type StaffMember } from './attendanceApi';

interface AuditEntry { key: string; when: string; by: string; employee: string; employeeId: string; date: string; change: string; recordId: number }
interface FormState { id?: number; employeeId: string; employeeName: string; date: string; mode: string; loginTime: string; logoutTime: string; location: string; note: string }
const blank = (): FormState => ({ employeeId: '', employeeName: '', date: istNow().date, mode: 'Office', loginTime: '09:30', logoutTime: '18:30', location: '', note: '' });

export default function AttendanceMasterPage() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<AttendanceRow | null>(null);
  const [history, setHistory] = useState<AttendanceRow | null>(null);
  const [tab, setTab] = useState<'override' | 'audit'>('override');

  const load = useCallback(() => {
    return attendanceApi.records({}).then((r) => { setRows(r); setError(''); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load attendance.')).finally(() => setLoading(false));
  }, []);
  useEffect(() => { void load(); attendanceApi.employees().then(setStaff).catch(() => setStaff([])); }, [load]);

  // Every change line stored on the records, newest first.
  const audit = useMemo<AuditEntry[]>(() => rows.flatMap((r) => (r.changeLog ?? '').split('\n').filter(Boolean).map((line, i) => {
    const [when = '', by = '', ...rest] = line.split(' · ');
    return { key: `${r.id}-${i}`, when: when.replace(' IST', ''), by, employee: r.employeeName, employeeId: r.employeeId, date: r.date, change: rest.join(' · '), recordId: r.id };
  })).sort((a, b) => b.when.localeCompare(a.when)), [rows]);
  const auditColumns: Column<AuditEntry>[] = [
    { key: 'when', label: 'When (IST)', value: (a) => a.when, render: (a) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 700, fontSize: 12.5, whiteSpace: 'nowrap' }}>{a.when}</Box> },
    { key: 'by', label: 'Changed by', value: (a) => a.by },
    { key: 'employee', label: 'Employee', value: (a) => a.employee, render: (a) => <Box><Box sx={{ fontWeight: 800 }}>{a.employee}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-primary-strong)', fontFamily: 'ui-monospace, monospace' }}>{a.employeeId}</Box></Box> },
    { key: 'date', label: 'Work date', value: (a) => a.date },
    { key: 'change', label: 'What changed', value: (a) => a.change, long: true, width: 360 },
  ];

  const index = form?.id ? rows.findIndex((r) => r.id === form.id) : -1;
  const edit = (row: AttendanceRow) => {
    setFormError('');
    setForm({ id: row.id, employeeId: row.employeeId, employeeName: row.employeeName, date: row.date, mode: row.mode || 'Office', loginTime: hhmm(row.loginTime), logoutTime: hhmm(row.logoutTime), location: row.location ?? '', note: row.note ?? '' });
  };
  const set = (key: keyof FormState) => (value: string) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const locations = useMemo(() => [...new Set(rows.map((r) => r.location).filter((l): l is string => Boolean(l)))].slice(0, 30), [rows]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form) return;
    if (!form.employeeId) { setFormError('Choose an employee.'); return; }
    if (form.logoutTime && form.logoutTime <= form.loginTime) { setFormError('Punch-out time must be after punch-in time.'); return; }
    setSaving(true); setFormError('');
    const body = { employeeId: form.employeeId, employeeName: form.employeeName, date: form.date, mode: form.mode, loginTime: form.loginTime, logoutTime: form.logoutTime || undefined, location: form.location, note: form.note };
    try {
      const saved = form.id ? await attendanceApi.updateRecord(form.id, body) : await attendanceApi.addRecord(body);
      setRows((list) => (list.some((r) => r.id === saved.id) ? list.map((r) => (r.id === saved.id ? saved : r)) : [saved, ...list]));
      setNotice(`Saved ${saved.employeeName}'s attendance for ${saved.date}. The change is in the record’s history.`);
      setForm(null);
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Unable to save.'); } finally { setSaving(false); }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await attendanceApi.deleteRecord(deleting.id);
      setRows((list) => list.filter((r) => r.id !== deleting.id));
      setNotice(`Deleted ${deleting.employeeName}'s record for ${deleting.date}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to delete.'); } finally { setDeleting(null); }
  };

  const columns: Column<AttendanceRow>[] = [
    { key: 'employee', label: 'Employee', value: (r) => r.employeeName, render: (r) => <Box><Box sx={{ fontWeight: 800 }}>{r.employeeName}</Box><Box sx={{ fontSize: 12, fontFamily: 'ui-monospace, monospace', color: 'var(--gn-primary-strong)' }}>{r.employeeId}</Box></Box> },
    { key: 'date', label: 'Work date', value: (r) => r.date, render: (r) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 800, fontSize: 13 }}>{r.date}</Box> },
    { key: 'in', label: 'Punch in (IST)', value: (r) => time12(r.loginTime), render: (r) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 800, color: 'var(--gn-success)' }}>{time12(r.loginTime)}</Box> },
    { key: 'out', label: 'Punch out (IST)', value: (r) => time12(r.logoutTime), render: (r) => <Box sx={{ fontFamily: 'ui-monospace, monospace', fontWeight: 800, color: 'var(--gn-danger)' }}>{time12(r.logoutTime)}</Box> },
    { key: 'duration', label: 'Duration', value: (r) => (r.dayStatus === 'Working' ? 'Active' : duration(r.minutes)), render: (r) => <Box sx={{ fontWeight: 800, color: 'var(--gn-primary-strong)' }}>{r.dayStatus === 'Working' ? 'Active' : duration(r.minutes)}</Box> },
    { key: 'mode', label: 'Mode & location', value: (r) => `${r.mode ?? ''} ${r.location ?? ''}`, render: (r) => <Box><Box sx={{ fontWeight: 700 }}>{(r.mode ?? '—').toUpperCase()}{r.location ? ` • ${r.location}` : ''}<GpsLink gps={r.checkInGps} label="Punch-in location" /></Box>{r.note && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.note}</Box>}</Box> },
    { key: 'outLocation', label: 'Punch-out location', value: (r) => r.checkOutLocation ?? '', render: (r) => <Box>{r.checkOutLocation || '—'}<GpsLink gps={r.checkOutGps} label="Punch-out location" /></Box> },
    { key: 'status', label: 'Status', value: (r) => r.dayStatus, render: (r) => <StatusChip label={r.dayStatus} tone={statusTone(r.dayStatus)} /> },
    { key: 'edits', label: 'Edits', value: (r) => r.editCount ?? '', align: 'center', hidden: true },
    { key: 'log', label: 'Change log', value: (r) => r.changeLog ?? '', hidden: true, long: true },
  ];

  return (
    <>
      <PageHeader icon={Database} title="Attendance Master" tone="var(--gn-primary)" subtitle="Every punch for every employee. Edit timing, delete or add a punch — every change is logged."
        actions={<>
          <Button variant="contained" startIcon={<RefreshCw size={16} />} onClick={() => { setLoading(true); void load(); }} disabled={loading}>Refresh</Button>
          <Button variant="contained" color="success" startIcon={<Plus size={17} />} onClick={() => { setFormError(''); setForm(blank()); }}>Add / Edit Punch</Button>
        </>} />

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice('')}>{notice}</Alert>}

      <Box sx={{ display: 'inline-flex', p: 0.5, mb: 2, borderRadius: '14px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)' }}>
        {([['override', 'Punch-In / Out Override', Clock], ['audit', `Audit Trail (${audit.length})`, History]] as const).map(([v, label, Icon]) => (
          <Button key={v} onClick={() => setTab(v)} startIcon={<Icon size={15} />}
            sx={{ borderRadius: '10px', px: 1.8, fontWeight: 800, color: tab === v ? '#fff' : 'var(--gn-text-2)', background: tab === v ? 'var(--gn-gradient)' : 'transparent' }}>{label}</Button>
        ))}
      </Box>

      {tab === 'audit' ? (
        <DataTable rows={audit} columns={auditColumns} loading={loading} getKey={(a) => a.key} exportName="attendance-audit-trail" pageSizes={[25, 50, 100]}
          filters={[{ key: 'by', label: 'Changed by', value: (a) => a.by }, { key: 'employee', label: 'Employee', value: (a) => a.employee }]}
          dateFilter={{ label: 'Changed on', value: (a) => a.when }} searchPlaceholder="Search who, employee or change…"
          emptyTitle="No changes yet" emptyHint="Punches, approvals and admin edits appear here."
          rowActions={(a) => { const r = rows.find((x) => x.id === a.recordId); return r ? <Button size="small" startIcon={<Pencil size={14} />} onClick={() => edit(r)}>Open</Button> : null; }} />
      ) : (
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r) => String(r.id)} exportName="attendance-master" pageSizes={[25, 50, 100]}
        filters={[{ key: 'employee', label: 'Employee', value: (r) => r.employeeName }, { key: 'mode', label: 'Mode', value: (r) => r.mode ?? '' }, { key: 'status', label: 'Status', value: (r) => r.dayStatus }]}
        dateFilter={{ label: 'Work date', value: (r) => r.date }} searchPlaceholder="Search employee, location or notes…"
        stats={[
          { label: 'Records', icon: Database, tone: 'var(--gn-primary)' },
          { label: 'Active now', icon: Clock, tone: 'var(--gn-success)', match: (r) => r.dayStatus === 'Working' },
          { label: 'Missed punch-out', icon: History, tone: 'var(--gn-danger)', match: (r) => r.dayStatus === 'Missed Punch-out' },
          { label: 'Corrected', icon: Pencil, tone: 'var(--gn-warning)', match: (r) => Boolean(r.changeLog) },
        ]}
        emptyTitle="No attendance records" emptyHint="Use Add / Edit Punch to create one."
        rowActions={(r) => (
          <Box sx={{ display: 'flex', gap: 0.5 }}>
            <Button size="small" variant="outlined" startIcon={<Pencil size={14} />} onClick={() => edit(r)}>Edit timing</Button>
            {r.changeLog && <Tooltip title="Change history"><IconButton size="small" onClick={() => setHistory(r)} aria-label="Change history"><History size={16} /></IconButton></Tooltip>}
            <Tooltip title="Delete"><IconButton size="small" color="error" onClick={() => setDeleting(r)} aria-label="Delete record"><Trash2 size={16} /></IconButton></Tooltip>
          </Box>)} />
      )}

      {/* ---------- Edit timing / Add punch ---------- */}
      <FormDialog open={form !== null} onClose={() => setForm(null)} onSubmit={(e) => void save(e)} icon={Clock}
        title={form?.id ? 'Edit punch-in / punch-out timing' : 'Add / override attendance'}
        subtitle={form?.id ? `Record ${index + 1} of ${rows.length}` : 'If the employee already has a record that day, it is overwritten.'} submitLabel={saving ? 'Saving…' : 'Save timing'}>
        {form && (
          <>
            {formError && <Alert severity="error" className="full">{formError}</Alert>}
            {form.id ? (
              <TextField className="full" label="Employee" value={`${form.employeeId} · ${form.employeeName}`} disabled />
            ) : (
              <Autocomplete className="full" options={staff} value={staff.find((s) => s.employeeId === form.employeeId) ?? null}
                getOptionLabel={(s) => `${s.employeeId} · ${s.name}${s.designation ? ` (${s.designation})` : ''}`}
                onChange={(_, s) => setForm((f) => (f ? { ...f, employeeId: s?.employeeId ?? '', employeeName: s?.name ?? '' } : f))}
                renderInput={(params) => <TextField {...params} label="Employee" required placeholder="Search by Emp ID, name or designation…" />} />
            )}
            <TextField label="Work date" type="date" required value={form.date} onChange={(e) => set('date')(e.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { max: istNow().date } }} />
            <TextField select label="Work mode" required value={form.mode} onChange={(e) => set('mode')(e.target.value)}>
              {MODES.map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
            </TextField>
            <TextField label="Punch-in time (IST)" type="time" required value={form.loginTime} onChange={(e) => set('loginTime')(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <Box>
              <TextField fullWidth label="Punch-out time (IST)" type="time" value={form.logoutTime} onChange={(e) => set('logoutTime')(e.target.value)} slotProps={{ inputLabel: { shrink: true } }}
                helperText={form.logoutTime ? undefined : 'Empty = shift still active'} />
              {form.logoutTime && <Button size="small" color="error" onClick={() => set('logoutTime')('')} sx={{ mt: 0.3, p: 0, minWidth: 0, fontSize: 12 }}>Clear (Active)</Button>}
            </Box>
            <Autocomplete className="full" freeSolo options={locations} inputValue={form.location} onInputChange={(_, v) => set('location')(v)}
              renderInput={(params) => <TextField {...params} label="Work location" required />} />
            <TextField className="full" label="Shift notes (optional)" value={form.note} onChange={(e) => set('note')(e.target.value)} placeholder="e.g. Corrected by admin — forgot punch-out" />
            {form.id && (
              <Box className="full" sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Button size="small" startIcon={<ChevronLeft size={16} />} disabled={index <= 0} onClick={() => edit(rows[index - 1])}>Previous</Button>
                <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>Unsaved changes are discarded when you move</Typography>
                <Button size="small" endIcon={<ChevronRight size={16} />} disabled={index < 0 || index >= rows.length - 1} onClick={() => edit(rows[index + 1])}>Next</Button>
              </Box>
            )}
          </>
        )}
      </FormDialog>

      <Dialog open={deleting !== null} onClose={() => setDeleting(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Delete this record?</DialogTitle>
        <DialogContent>
          <Typography sx={{ color: 'var(--gn-text-2)' }}>{deleting?.employeeName} · {deleting?.date} · {time12(deleting?.loginTime)} → {time12(deleting?.logoutTime)}. This cannot be undone (the deletion is written to the server log).</Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDeleting(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={() => void remove()}>Delete</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={history !== null} onClose={() => setHistory(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>Change history · {history?.employeeName} · {history?.date}</DialogTitle>
        <DialogContent>
          {(history?.changeLog ?? '').split('\n').reverse().map((line, i) => (
            <Box key={i} sx={{ py: 1, borderTop: i ? '1px dashed var(--gn-border)' : 0, fontSize: 13.5, color: 'var(--gn-text-2)' }}>{line}</Box>
          ))}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={() => setHistory(null)}>Close</Button></DialogActions>
      </Dialog>
    </>
  );
}
