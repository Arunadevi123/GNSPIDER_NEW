import { Alert, Box, TextField } from '@mui/material';
import { useEffect, useState } from 'react';
import axios from 'axios';
import { CircleAlert, FileBarChart, Users, Wallet } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';
import { workforceApi } from '../../api/authApi';

interface LeaveLopRow { name: string; id: string; paid: number; lop: number; }

const first = (record: Record<string, unknown>, keys: string[]) => keys.map((key) => record[key]).find((value) => value !== undefined && value !== null);
const number = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const toRows = (records: Record<string, unknown>[]): LeaveLopRow[] => records.map((record, index) => ({
  name: String(first(record, ['employeeName', 'name', 'fullName']) ?? 'Employee'),
  id: String(first(record, ['employeeId', 'employeeCode', 'id']) ?? `employee-${index}`),
  paid: number(first(record, ['paidLeaveDays', 'paidLeave', 'paidDays', 'paid'])),
  lop: number(first(record, ['lopDays', 'lossOfPayDays', 'lossOfPay', 'lop'])),
}));

function Split({ paid, lop }: { paid: number; lop: number }) {
  const total = paid + lop || 1;
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, minWidth: 180 }}>
      <Box sx={{ flex: 1, display: 'flex', height: 8, borderRadius: 9, overflow: 'hidden', bgcolor: 'var(--gn-surface-3)' }}>
        <Box sx={{ width: `${(paid / total) * 100}%`, bgcolor: 'var(--gn-success)', transition: 'width .5s' }} />
        <Box sx={{ width: `${(lop / total) * 100}%`, bgcolor: 'var(--gn-danger)', transition: 'width .5s' }} />
      </Box>
      <Box sx={{ fontSize: 12, fontWeight: 700, color: lop ? 'var(--gn-danger)' : 'var(--gn-text-3)', width: 38, textAlign: 'right' }}>{Math.round((lop / total) * 100)}%</Box>
    </Box>
  );
}

const columns: Column<LeaveLopRow>[] = [
  { key: 'name', label: 'Employee', value: (r) => r.name, render: (r) => <NameCell name={r.name} sub={r.id} /> },
  { key: 'id', label: 'Employee ID', value: (r) => r.id, hidden: true },
  { key: 'paid', label: 'Paid leave', value: (r) => r.paid, align: 'center' },
  { key: 'lop', label: 'Loss of pay', value: (r) => r.lop, align: 'center', render: (r) => <Box component="span" sx={{ fontWeight: 800, color: r.lop ? 'var(--gn-danger)' : 'var(--gn-text-3)' }}>{r.lop}</Box> },
  { key: 'split', label: 'Paid vs LOP', value: (r) => `${r.paid}/${r.lop}`, render: (r) => <Split paid={r.paid} lop={r.lop} /> },
];

export default function LeaveLopReportPage() {
  const [rows, setRows] = useState<LeaveLopRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [month, setMonth] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    workforceApi.leaveLopReport(month || undefined)
      .then((records) => { if (active) setRows(toRows(Array.isArray(records) ? records : [])); })
      .catch((reason: unknown) => {
        if (!active) return;
        const message = axios.isAxiosError<{ message?: string }>(reason)
          ? reason.response?.data?.message ?? (reason.response?.status === 403
            ? 'Your account needs an Admin, HR, Manager, Delivery Manager, or Project Manager role to view this report.'
            : reason.response?.status
              ? `Leave report API returned HTTP ${reason.response.status}. Check the backend response.`
              : 'Cannot reach the backend API. Check that the backend is running.')
          : reason instanceof Error ? reason.message : 'Could not load leave report data.';
        setError(message);
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [month]);

  return (
    <>
      <PageHeader icon={FileBarChart} title="Leave & LOP report" subtitle="Paid leave against loss of pay for each employee." tone="var(--gn-danger)" />
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 1.5 }}>
        <TextField type="month" size="small" label="Select month" value={month} onChange={(event) => setMonth(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} emptyTitle="No leave report data" emptyHint="Leave and loss of pay records from MySQL will appear here." exportName="leave-lop-report" getKey={(r) => r.id}
        filters={[{ key: 'name', label: 'Employee', value: (r) => r.name }]}
        stats={[
          { label: 'Employees', icon: Users, tone: 'var(--gn-primary)', hint: 'Employees included in this report.' },
          { label: 'Paid leave days', icon: Wallet, tone: 'var(--gn-success)', value: (rs) => rs.reduce((s, r) => s + r.paid, 0), hint: 'Approved leave days counted as paid.' },
          { label: 'With LOP', icon: CircleAlert, tone: 'var(--gn-danger)', match: (r) => r.lop > 0, hint: 'Select to show employees with loss of pay.' },
          { label: 'LOP days', icon: FileBarChart, tone: 'var(--gn-warning)', value: (rs) => rs.reduce((s, r) => s + r.lop, 0), hint: 'Approved leave days recorded as loss of pay.' },
        ]} />
    </>
  );
}
