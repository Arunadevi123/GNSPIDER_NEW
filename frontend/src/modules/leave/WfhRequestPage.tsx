import { useEffect, useState, type FormEvent } from 'react';
import { Alert, IconButton, TextField, Tooltip } from '@mui/material';
import { House, PlusCircle } from 'lucide-react';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import PageHeader from '../../components/ui/PageHeader';
import { NameCell } from '../../components/ui/StatusChip';
import { useAuth } from '../../contexts/useAuth';

type WfhRow = {
  id: number;
  serial: number;
  employee: string;
  start: string;
  end: string;
  reason: string;
  project: string;
  days: number;
  manager: string;
  status: string;
  rejectReason: string;
};

const text = (value: unknown) => value == null ? '' : String(value).trim();
const baseColumns: Column<WfhRow>[] = [
  { key: 'serial', label: 'SL. No.', value: (row) => row.serial, align: 'center' },
  { key: 'start', label: 'Start Date', value: (row) => row.start },
  { key: 'end', label: 'End Date', value: (row) => row.end },
  { key: 'reason', label: 'WFH Reason', value: (row) => row.reason, long: true },
  { key: 'project', label: 'Project Name', value: (row) => row.project || '—' },
  { key: 'days', label: 'No. of Days', value: (row) => row.days, align: 'center' },
  { key: 'manager', label: 'Reporting Manager', value: (row) => row.manager || '—' },
  { key: 'status', label: 'Status', value: (row) => row.status, status: true },
  { key: 'rejectReason', label: 'Reject Reason', value: (row) => row.rejectReason || '—', long: true },
];

export default function WfhRequestPage() {
  const { user } = useAuth();
  const [rows, setRows] = useState<WfhRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [projectName, setProjectName] = useState('');
  const [reason, setReason] = useState('');

  const load = async () => {
    const records = await workforceApi.wfhRequests();
    setRows(records.map((record: WorkforceRecord, index) => ({
      id: Number(record.id), serial: index + 1,
      employee: text(record.employeeName) || text(record.employeeId),
      start: text(record.startDate).slice(0, 10), end: text(record.endDate).slice(0, 10),
      reason: text(record.reason), project: text(record.projectName),
      days: Number(record.numberOfDays) || 0, manager: text(record.reportingManager),
      status: text(record.status) || 'Unknown', rejectReason: text(record.rejectReason),
    })));
  };

  useEffect(() => {
    let active = true;
    load().catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : 'Unable to load WFH records.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!startDate || !endDate || endDate < startDate || !reason.trim()) return;
    setSaving(true); setError(''); setMessage('');
    try {
      let days = 0;
      for (const date = new Date(`${startDate}T00:00:00`); date <= new Date(`${endDate}T00:00:00`); date.setDate(date.getDate() + 1)) {
        if (date.getDay() !== 0 && date.getDay() !== 6) days += 1;
      }
      await workforceApi.submitWfh({ startDate, endDate, numberOfDays: String(Math.max(days, 1)), reason: reason.trim(), projectName: projectName.trim() });
      await load();
      setDialogOpen(false); setStartDate(''); setEndDate(''); setReason(''); setProjectName('');
      setMessage('Your WFH request was submitted.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Unable to submit WFH request.'); }
    finally { setSaving(false); }
  };

  const columns: Column<WfhRow>[] = user?.role === 'EMPLOYEE' ? baseColumns : [
    { key: 'employee', label: 'Employee', value: (row: WfhRow) => row.employee, render: (row: WfhRow) => <NameCell name={row.employee} /> },
    ...baseColumns,
  ];

  return <>
    <PageHeader icon={House} title="Apply WFH" subtitle="View your work-from-home schedule and request new dates." tone="var(--gn-accent)"
      actions={user?.role === 'EMPLOYEE' ? <Tooltip title="Apply WFH"><IconButton aria-label="Apply WFH" onClick={() => { setError(''); setDialogOpen(true); }} sx={{ color: '#fff', bgcolor: 'var(--gn-primary)', borderRadius: '10px', '&:hover': { bgcolor: 'var(--gn-primary-strong)' } }}><PlusCircle size={20} /></IconButton></Tooltip> : undefined} />
    {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {message && <Alert severity="success" onClose={() => setMessage('')} sx={{ mb: 2 }}>{message}</Alert>}
    <DataTable rows={rows} columns={columns} loading={loading} exportName="wfh" getKey={(row) => String(row.id)} searchPlaceholder="Search WFH records…"
      filters={[{ key: 'status', label: 'Status', value: (row) => row.status }, { key: 'project', label: 'Project', value: (row) => row.project }]}
      dateFilter={{ label: 'Date range', value: (row) => row.start }} emptyTitle="No WFH records" emptyHint="Your WFH requests will appear here after you apply."
      emptyAction={user?.role === 'EMPLOYEE' ? <Tooltip title="Apply WFH"><IconButton aria-label="Apply WFH" onClick={() => setDialogOpen(true)} sx={{ color: '#fff', bgcolor: 'var(--gn-primary)' }}><PlusCircle size={20} /></IconButton></Tooltip> : undefined} />

    <FormDialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} onSubmit={submit} icon={House} title="Apply WFH" subtitle="Choose your dates and provide a reason." submitLabel={saving ? 'Submitting…' : 'Submit WFH'}>
      <TextField label="Start Date" type="date" required value={startDate} onChange={(event) => { setStartDate(event.target.value); if (!endDate || endDate < event.target.value) setEndDate(event.target.value); }} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField label="End Date" type="date" required value={endDate} onChange={(event) => setEndDate(event.target.value)} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: startDate } }} />
      <TextField label="Project Name (optional)" value={projectName} onChange={(event) => setProjectName(event.target.value)} />
      <TextField label="Reason" required value={reason} onChange={(event) => setReason(event.target.value)} />
    </FormDialog>
  </>;
}
