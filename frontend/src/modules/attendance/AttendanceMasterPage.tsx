import { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import { Database } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'employee', label: 'Employee', value: (r) => r['employeeName'] ?? '' },
  { key: 'employeeId', label: 'Employee ID', value: (r) => r['employeeId'] ?? '' },
  { key: 'date', label: 'Date', value: (r) => r['date'] ?? '' },
  { key: 'login', label: 'Login', value: (r) => r['loginTime'] ?? '' },
  { key: 'logout', label: 'Logout', value: (r) => r['logoutTime'] ?? '' },
  { key: 'hours', label: 'Hours', value: (r) => r['workHours'] ?? '' },
  { key: 'mode', label: 'Work mode', value: (r) => r['workMode'] ?? '' },
];

export default function AttendanceMasterPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { workforceApi.attendance().then((data: WorkforceRecord[]) => setRows(data as Row[])).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load attendance.')).finally(() => setLoading(false)); }, []);
  
  return (
    <>
      <PageHeader icon={Database} title="Attendance master" subtitle="The complete attendance log for all employees." tone="var(--gn-primary)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="attendance-master"
        filters={[{ key: 'mode', label: 'Work mode', value: (r) => String(r['mode'] ?? '') }]} dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No attendance records" emptyHint="Pick a date range once records are available."  />
    </>
  );
}
