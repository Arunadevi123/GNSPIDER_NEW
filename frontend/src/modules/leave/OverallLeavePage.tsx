import { useEffect, useState } from 'react';
import { Alert, Box, Tooltip } from '@mui/material';
import { CalendarRange, Flame, Users } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';
import { workforceApi, type WorkforceRecord } from '../../api/authApi';

interface OverallLeaveRow { employee: string; months: number[]; }
const months = ['December', 'November', 'October', 'September', 'August', 'July', 'June', 'May', 'April', 'March', 'February', 'January'];
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
const order = [...months].reverse();

function Heat({ values }: { values: number[] }) {
  const ordered = [...values].reverse();
  return (
    <Box sx={{ display: 'flex', gap: 0.5 }}>
      {ordered.map((v, i) => (
        <Tooltip key={order[i]} title={`${order[i]}: ${v} day${v === 1 ? '' : 's'}`}>
          <Box sx={{ width: 22, height: 22, borderRadius: '6px', display: 'grid', placeItems: 'center', fontSize: 10, fontWeight: 800, color: v >= 3 ? '#fff' : 'var(--gn-text-2)', bgcolor: v === 0 ? 'var(--gn-surface-3)' : `color-mix(in srgb, var(--gn-primary) ${Math.min(100, 18 + v * 14)}%, var(--gn-surface))`, transition: 'transform .15s', '&:hover': { transform: 'scale(1.25)' } }}>{v || ''}</Box>
        </Tooltip>
      ))}
    </Box>
  );
}

export default function OverallLeavePage() {
  const [rows, setRows] = useState<OverallLeaveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    workforceApi.leaveRequests().then((records: WorkforceRecord[]) => {
      const currentYear = new Date().getFullYear();
      const grouped = new Map<string, number[]>();
      records.filter((record) => /^approved/i.test(String(record.status ?? '')) && String(record.startDate ?? '').startsWith(String(currentYear))).forEach((record) => {
        const employee = String(record.employeeName ?? 'Unknown');
        const values = grouped.get(employee) ?? Array(12).fill(0) as number[];
        const monthIndex = Number(String(record.startDate).slice(5, 7)) - 1;
        if (monthIndex >= 0 && monthIndex < 12) values[monthIndex] += Number(record.numberOfDays ?? 0);
        grouped.set(employee, values);
      });
      setRows([...grouped.entries()].map(([employee, values]) => ({ employee, months: [...values].reverse() })));
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'Unable to load leave summary.')).finally(() => setLoading(false));
  }, []);
  const columns: Column<OverallLeaveRow>[] = [
    { key: 'employee', label: 'Employee', value: (r) => r.employee, render: (r) => <NameCell name={r.employee} /> },
    { key: 'heat', label: 'Jan → Dec', value: (r) => r.months.join(' '), render: (r) => <Heat values={r.months} /> },
    { key: 'total', label: 'Total days', value: (r) => total(r.months), align: 'center', render: (r) => <Box component="span" sx={{ fontWeight: 800, fontSize: 15 }}>{total(r.months)}</Box> },
    ...months.map((m, i) => ({ key: m, label: m, value: (r: OverallLeaveRow) => r.months[i], hidden: true, align: 'center' as const })),
  ];
  return (
    <>
      <PageHeader icon={CalendarRange} title="Overall leave" subtitle="A year at a glance — darker squares mean more days off that month." tone="var(--gn-violet)" />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} exportName="overall-leave" getKey={(r) => r.employee}
        stats={[
          { label: 'Employees', icon: Users, tone: 'var(--gn-primary)' },
          { label: 'Total leave days', icon: CalendarRange, tone: 'var(--gn-violet)', value: (rs) => rs.reduce((s, r) => s + total(r.months), 0) },
          { label: '20+ days this year', icon: Flame, tone: 'var(--gn-danger)', match: (r) => total(r.months) >= 20 },
        ]} />
    </>
  );
}
