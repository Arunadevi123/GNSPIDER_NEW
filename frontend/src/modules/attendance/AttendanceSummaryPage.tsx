import { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import { ChartColumn } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'employee', label: 'Employee', value: (r) => r['employeeName'] ?? '' },
  { key: 'employeeId', label: 'Employee ID', value: (r) => r['employeeId'] ?? '', hidden: true },
  { key: 'supportType', label: 'Work mode', value: (r) => r['workMode'] ?? '' },
  { key: 'date', label: 'Date', value: (r) => r['date'] ?? '' },
  { key: 'login', label: 'Login', value: (r) => r['loginTime'] ?? '' },
  { key: 'logout', label: 'Logout', value: (r) => r['logoutTime'] ?? '' },
  { key: 'hours', label: 'Hours', value: (r) => r['workHours'] ?? '' },
  { key: 'status', label: 'Status', value: (r) => r['status'] ?? '', status: true },
];

export default function AttendanceSummaryPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { workforceApi.attendance().then((data: WorkforceRecord[]) => setRows(data as Row[])).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load attendance summary.')).finally(() => setLoading(false)); }, []);
  
  return (
    <>
      <PageHeader icon={ChartColumn} title="Attendance summary" subtitle="Team attendance with work mode and hours." tone="var(--gn-success)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="attendance-summary"
        filters={[{ key: 'employee', label: 'Employee', value: (r) => String(r['employee'] ?? '') }]} dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No attendance to summarise" emptyHint="Attendance records for the selected period will appear here."  />
    </>
  );
}
