import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, IconButton, TextField, Tooltip } from '@mui/material';
import { Gift, HeartPulse, Pencil, Plus, Sun, Trash2, Users } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { NameCell } from '../../components/ui/StatusChip';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';

interface LeaveCredit { id: string; employee: string; casual: number; sick: number; }
const emptyForm = { id: '', employee: '', casual: 0, sick: 0 };

const columns: Column<LeaveCredit>[] = [
  { key: 'employee', label: 'Employee', value: (r) => r.employee, render: (r) => <NameCell name={r.employee} sub={r.id} /> },
  { key: 'id', label: 'Employee ID', value: (r) => r.id, hidden: true },
  { key: 'casual', label: 'Casual', value: (r) => r.casual, align: 'center' },
  { key: 'sick', label: 'Sick', value: (r) => r.sick, align: 'center' },
  { key: 'total', label: 'Total credited', value: (r) => r.casual + r.sick, align: 'center' },
];

export default function CreditLeavesPage() {
  const [rows, setRows] = useState<LeaveCredit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<LeaveCredit | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [dialogOpen, setDialogOpen] = useState(false);
  useEffect(() => {
    workforceApi.leaveBalances().then((records: WorkforceRecord[]) => setRows(records.map((record) => ({
      id: String(record.employeeId ?? ''), employee: String(record.employeeName ?? ''),
      casual: Number(record.casualLeave ?? 0), sick: Number(record.sickLeave ?? 0),
    })))).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load leave balances.')).finally(() => setLoading(false));
  }, []);
  const openAdd = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (editing) setRows((current) => current.map((row) => (row === editing ? form : row)));
    else setRows((current) => [...current, form]);
    setDialogOpen(false);
  };
  const remove = (target: LeaveCredit) => setRows((current) => current.filter((row) => row !== target));

  return (
    <>
      <PageHeader icon={Gift} title="Credit leaves" subtitle="Add or adjust leave credited to each employee." tone="var(--gn-success)"
        actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={openAdd}>Credit leave</Button>} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} exportName="credit-leaves" getKey={(r) => `${r.id}-${r.employee}`}
        stats={[
          { label: 'Employees', icon: Users, tone: 'var(--gn-primary)' },
          { label: 'Casual credited', icon: Sun, tone: 'var(--gn-warning)', value: (rs) => rs.reduce((s, r) => s + r.casual, 0) },
          { label: 'Sick credited', icon: HeartPulse, tone: 'var(--gn-accent)', value: (rs) => rs.reduce((s, r) => s + r.sick, 0) },
        ]}
        rowActions={(row) => <>
          <Tooltip title="Edit"><IconButton size="small" onClick={() => { setEditing(row); setForm(row); setDialogOpen(true); }} sx={{ color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' }}><Pencil size={15} /></IconButton></Tooltip>
          <Tooltip title="Remove"><IconButton size="small" onClick={() => remove(row)} sx={{ color: 'var(--gn-danger)', bgcolor: 'var(--gn-danger-soft)' }}><Trash2 size={15} /></IconButton></Tooltip>
        </>}
        emptyTitle="No credits yet" emptyAction={<Button variant="contained" onClick={openAdd}>Credit leave</Button>} />
      <FormDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={save} icon={Gift} title={editing ? 'Edit credited leave' : 'Credit leave'} subtitle="Casual and sick leave balance">
        <TextField label="Employee name" required value={form.employee} onChange={(event) => setForm({ ...form, employee: event.target.value })} />
        <TextField label="Employee ID" required value={form.id} onChange={(event) => setForm({ ...form, id: event.target.value })} />
        <TextField label="Casual leave" type="number" value={form.casual} onChange={(event) => setForm({ ...form, casual: Number(event.target.value) })} />
        <TextField label="Sick leave" type="number" value={form.sick} onChange={(event) => setForm({ ...form, sick: Number(event.target.value) })} />
      </FormDialog>
    </>
  );
}
