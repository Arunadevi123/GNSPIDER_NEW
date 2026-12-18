import { useEffect, useState } from 'react';
import { Alert, Button } from '@mui/material';
import { CalendarDays, CircleCheck, CircleX, Hourglass, Plane, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { workforceApi } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';

interface LeaveSummary { employee: string; start: string; end: string; type: string; paid: number; nonPaid: number; reason: string; status: string; available: number }

const columns: Column<LeaveSummary>[] = [
  { key: 'employee', label: 'Employee', value: (r) => r.employee, render: (r) => <NameCell name={r.employee} sub={r.type} /> },
  { key: 'dates', label: 'Dates', value: (r) => (r.start === r.end ? r.start : `${r.start} → ${r.end}`) },
  { key: 'type', label: 'Leave type', value: (r) => r.type, hidden: true },
  { key: 'paid', label: 'Paid', value: (r) => r.paid, align: 'center' },
  { key: 'nonPaid', label: 'Unpaid', value: (r) => r.nonPaid, align: 'center' },
  { key: 'status', label: 'Status', value: (r) => r.status, status: true },
  { key: 'available', label: 'Balance left', value: (r) => r.available, align: 'center' },
  { key: 'reason', label: 'Reason', value: (r) => r.reason, long: true, hidden: true },
];

const is = (s: string) => (r: LeaveSummary) => r.status.toLowerCase().includes(s);

export default function LeaveSummaryPage() {
  const navigate = useNavigate();
  const [rows, setRows] = useState<LeaveSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    workforceApi.leaveRequests().then((records) => {
      setRows(records.map((record) => {
        const days = Number(record.numberOfDays) || 0;
        const nonPaid = Number(record.nonPaidLeave) || 0;
        return {
          employee: String(record.employeeName ?? ''),
          start: String(record.startDate ?? '').slice(0, 10),
          end: String(record.endDate ?? record.startDate ?? '').slice(0, 10),
          type: String(record.leaveType ?? ''),
          paid: Math.max(0, days - nonPaid),
          nonPaid,
          reason: String(record.reason ?? ''),
          status: String(record.status ?? ''),
          available: Number(record.leavesAvailable) || 0,
        };
      }));
    }).catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Unable to load leave records.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <PageHeader icon={Plane} title="Leave summary" subtitle="Every leave request in one place — tap a row for full details."
        actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={() => navigate('/leave')}>Apply leave</Button>} />
      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      <DataTable
        rows={rows} columns={columns} loading={loading} exportName="leave-summary"
        getKey={(r, i) => `${r.employee}-${r.start}-${i}`}
        searchPlaceholder="Search name, reason…"
        filters={[{ key: 'employee', label: 'Employee', value: (r) => r.employee }, { key: 'type', label: 'Leave type', value: (r) => r.type }, { key: 'status', label: 'Status', value: (r) => r.status }]}
        dateFilter={{ label: 'Date range', value: (r) => r.start }}
        stats={[
          { label: 'All requests', icon: CalendarDays, tone: 'var(--gn-primary)' },
          { label: 'Approved', icon: CircleCheck, tone: 'var(--gn-success)', match: is('approv') },
          { label: 'Pending', icon: Hourglass, tone: 'var(--gn-warning)', match: is('pend') },
          { label: 'Rejected', icon: CircleX, tone: 'var(--gn-danger)', match: is('reject') },
        ]}
        emptyTitle="No leave requests yet" emptyHint="When leave is applied it will show up here with its status."
        emptyAction={<Button variant="contained" onClick={() => navigate('/leave')}>Apply leave</Button>}
      />
    </>
  );
}
