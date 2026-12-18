import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, IconButton, MenuItem, TextField, Tooltip } from '@mui/material';
import { CalendarCog, Pencil, Plus, Trash2 } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { NameCell } from '../../components/ui/StatusChip';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';

interface LeaveRecord { key: number; employee: string; start: string; end: string; type: string; paid: string; nonPaid: string; reason: string; available: string; }
const emptyForm = { employee: '', start: '', end: '', type: '', paid: '0', nonPaid: '0', reason: '', available: '0' };

const columns: Column<LeaveRecord>[] = [
  { key: 'employee', label: 'Employee', value: (r) => r.employee, render: (r) => <NameCell name={r.employee} sub={r.type} /> },
  { key: 'dates', label: 'Dates', value: (r) => (r.start === r.end ? r.start : `${r.start} → ${r.end}`) },
  { key: 'paid', label: 'Paid', value: (r) => r.paid, align: 'center' },
  { key: 'nonPaid', label: 'Unpaid', value: (r) => r.nonPaid, align: 'center' },
  { key: 'available', label: 'Balance', value: (r) => r.available, align: 'center' },
  { key: 'reason', label: 'Reason', value: (r) => r.reason, long: true, hidden: true },
  { key: 'type', label: 'Leave type', value: (r) => r.type, hidden: true },
];

export default function EditLeavesPage() {
  const [records, setRecords] = useState<LeaveRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<LeaveRecord | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [dialogOpen, setDialogOpen] = useState(false);
  useEffect(() => {
    workforceApi.leaveRequests().then((items: WorkforceRecord[]) => setRecords(items.map((item) => ({
      key: Number(item.id), employee: String(item.employeeName ?? ''), start: String(item.startDate ?? '').slice(0, 10), end: String(item.endDate ?? '').slice(0, 10), type: String(item.leaveType ?? ''),
      paid: String(Number(item.numberOfDays ?? 0) - Number(item.nonPaidLeave ?? 0)), nonPaid: String(item.nonPaidLeave ?? 0), reason: String(item.reason ?? ''), available: String(item.leavesAvailable ?? ''),
    })))).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load leave entries.')).finally(() => setLoading(false));
  }, []);
  const openAdd = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (record: LeaveRecord) => { setEditing(record); setForm({ employee: record.employee, start: record.start, end: record.end, type: record.type, paid: record.paid, nonPaid: record.nonPaid, reason: record.reason, available: record.available }); setDialogOpen(true); };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editing) setRecords((current) => current.map((row) => (row.key === editing.key ? { ...row, ...form } : row)));
    else setRecords((current) => [...current, { ...form, key: Date.now() }]);
    setDialogOpen(false);
  };
  return (
    <>
      <PageHeader icon={CalendarCog} title="Edit leaves" subtitle="Correct or add leave entries for any employee." tone="var(--gn-warning)"
        actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={openAdd}>Add entry</Button>} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={records} columns={columns} loading={loading} exportName="edited-leaves" getKey={(r) => String(r.key)}
        filters={[{ key: 'employee', label: 'Employee', value: (r) => r.employee }, { key: 'type', label: 'Leave type', value: (r) => r.type }]}
        rowActions={(row) => <>
          <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(row)} sx={{ color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' }}><Pencil size={15} /></IconButton></Tooltip>
          <Tooltip title="Delete"><IconButton size="small" onClick={() => setRecords((current) => current.filter((r) => r.key !== row.key))} sx={{ color: 'var(--gn-danger)', bgcolor: 'var(--gn-danger-soft)' }}><Trash2 size={15} /></IconButton></Tooltip>
        </>}
        emptyTitle="No leave entries to edit" emptyHint="Add an entry to correct someone’s leave record." emptyAction={<Button variant="contained" onClick={openAdd}>Add entry</Button>} />
      <FormDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={save} icon={CalendarCog} title={editing ? 'Edit leave entry' : 'Add leave entry'}>
        <TextField className="full" label="Employee name" required value={form.employee} onChange={(event) => setForm({ ...form, employee: event.target.value })} />
        <TextField label="Start date" type="date" required value={form.start} onChange={(event) => setForm({ ...form, start: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField label="End date" type="date" required value={form.end} onChange={(event) => setForm({ ...form, end: event.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField select label="Leave type" required value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
          {['Casual Leave', 'Sick Leave', 'Annual Leave'].map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
        </TextField>
        <TextField label="Leaves available" type="number" value={form.available} onChange={(event) => setForm({ ...form, available: event.target.value })} />
        <TextField label="Paid days" type="number" value={form.paid} onChange={(event) => setForm({ ...form, paid: event.target.value })} />
        <TextField label="Unpaid days" type="number" value={form.nonPaid} onChange={(event) => setForm({ ...form, nonPaid: event.target.value })} />
        <TextField className="full" label="Reason" multiline minRows={2} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
      </FormDialog>
    </>
  );
}
