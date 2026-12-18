import { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import { CalendarCheck, CircleCheck, Clock, Hourglass } from 'lucide-react';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';

const text = (v: unknown) => (v == null ? '' : String(v));
const columns: Column<WorkforceRecord>[] = [
  { key: 'employeeName', label: 'Employee', value: (r) => text(r.employeeName), render: (r) => <NameCell name={text(r.employeeName)} sub={text(r.date).slice(0, 10)} /> },
  { key: 'date', label: 'Date', value: (r) => text(r.date).slice(0, 10), hidden: true },
  { key: 'workMode', label: 'Work mode', value: (r) => text(r.workMode) },
  { key: 'time', label: 'In → Out', value: (r) => `${text(r.loginTime) || '—'} → ${text(r.logoutTime) || '—'}` },
  { key: 'workHours', label: 'Hours', value: (r) => text(r.workHours), align: 'center' },
  { key: 'status', label: 'Status', value: (r) => text(r.status), status: true },
];

export default function AttendanceRequestPage() {
  const [rows, setRows] = useState<WorkforceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    workforceApi.attendance().then(setRows)
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Unable to load attendance records.'))
      .finally(() => setLoading(false));
  }, []);
  return (
    <>
      <PageHeader icon={CalendarCheck} title="Attendance" subtitle="Your check-ins, work mode and hours, day by day." tone="var(--gn-success)" />
      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} exportName="attendance" getKey={(r) => String(r.id)}
        filters={[{ key: 'workMode', label: 'Work mode', value: (r) => text(r.workMode) }, { key: 'status', label: 'Status', value: (r) => text(r.status) }]}
        dateFilter={{ label: 'Date range', value: (r) => text(r.date) }}
        stats={[
          { label: 'Records', icon: CalendarCheck, tone: 'var(--gn-success)' },
          { label: 'Approved', icon: CircleCheck, tone: 'var(--gn-primary)', match: (r) => /approv|present/i.test(text(r.status)) },
          { label: 'Pending', icon: Hourglass, tone: 'var(--gn-warning)', match: (r) => /pend/i.test(text(r.status)) },
          { label: 'Total hours', icon: Clock, tone: 'var(--gn-violet)', value: (rs) => rs.reduce((s, r) => s + (Number(r.workHours) || 0), 0) },
        ]}
        emptyTitle="No attendance records yet" emptyHint="Your attendance requests will appear here as soon as they are recorded." />
    </>
  );
}
