import { useEffect, useState } from 'react';
import { Alert } from '@mui/material';
import { MapPinned } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'employee', label: 'Employee', value: (r) => r['employeeName'] ?? '' },
  { key: 'mode', label: 'Work mode', value: (r) => r['workMode'] ?? '' },
  { key: 'login', label: 'Login', value: (r) => r['startTime'] ?? '' },
  { key: 'logout', label: 'Logout', value: (r) => r['endTime'] ?? '' },
  { key: 'startLocation', label: 'Start location', value: (r) => r['startLocation'] ?? '', hidden: true },
  { key: 'endLocation', label: 'End location', value: (r) => r['endLocation'] ?? '', hidden: true },
  { key: 'hours', label: 'Hours', value: (r) => r['workDuration'] ?? '' },
  { key: 'currentStatus', label: 'Current status', value: (r) => r['currentStatus'] ?? '', status: true },
];

export default function DailyAttendanceTrackerPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => { workforceApi.attendanceTracker().then((data: WorkforceRecord[]) => setRows(data as Row[])).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load attendance tracker.')).finally(() => setLoading(false)); }, []);
  
  return (
    <>
      <PageHeader icon={MapPinned} title="Daily tracker" subtitle="Who is in, where they are working from, and for how long — today." tone="var(--gn-accent)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="daily-tracker"
        filters={[{ key: 'mode', label: 'Work mode', value: (r) => String(r['mode'] ?? '') }]} 
        emptyTitle="Nobody has checked in yet" emptyHint="Live check-ins for today will appear here."  />
    </>
  );
}
