import { Box } from '@mui/material';
import { BatteryMedium, HeartPulse, Sun, Users } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';

interface BalanceRow { name: string; id: string; casual: number; sick: number; }
const balances: BalanceRow[] = [
  { name: 'Akshay KB', id: 'GNS-E-0251', casual: 6, sick: 4 },
  { name: 'Anand Xavier A', id: 'GNS-E-0173', casual: 9, sick: 2 },
  { name: 'Anandhu N', id: 'GNS-E-0282', casual: 12, sick: 3 },
  { name: 'Anushya Bharathi MD', id: 'GNS-E-0299', casual: 18, sick: 5 },
  { name: 'Arun Sharma M', id: 'GNS-E-0250', casual: 14, sick: 5 },
  { name: 'Arunkumar K', id: 'GNS-E-0202', casual: 18, sick: 5 },
  { name: 'Ashan Mohamed M', id: 'GNS-E-0308', casual: 14, sick: 4 },
  { name: 'Ashvanth A S', id: 'GNS-E-0217', casual: 18, sick: 5 },
  { name: 'Balaguru K', id: 'GNS-E-0230', casual: 18, sick: 5 },
  { name: 'Balasubramani S', id: 'GNS-E-0221', casual: 18, sick: 5 },
];

function Meter({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 140 }}>
      <Box sx={{ flex: 1, height: 7, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${Math.min(100, (value / max) * 100)}%`, height: '100%', borderRadius: 9, bgcolor: color }} /></Box>
      <Box sx={{ width: 26, textAlign: 'right', fontWeight: 800 }}>{value}</Box>
    </Box>
  );
}

const columns: Column<BalanceRow>[] = [
  { key: 'name', label: 'Employee', value: (r) => r.name, render: (r) => <NameCell name={r.name} sub={r.id} /> },
  { key: 'id', label: 'Employee ID', value: (r) => r.id, hidden: true },
  { key: 'casual', label: 'Casual leave', value: (r) => r.casual, render: (r) => <Meter value={r.casual} max={18} color="var(--gn-primary)" /> },
  { key: 'sick', label: 'Sick leave', value: (r) => r.sick, render: (r) => <Meter value={r.sick} max={5} color="var(--gn-accent)" /> },
  { key: 'total', label: 'Total', value: (r) => r.casual + r.sick, align: 'center', render: (r) => <Box component="span" sx={{ px: 1.2, py: 0.4, borderRadius: '8px', fontWeight: 800, bgcolor: 'var(--gn-primary-soft)', color: 'var(--gn-side-active-text)' }}>{r.casual + r.sick}</Box> },
];

export default function BalanceLeavesReportPage() {
  return (
    <>
      <PageHeader icon={BatteryMedium} title="Leave balances" subtitle="Remaining casual and sick leave for every employee." tone="var(--gn-success)" />
      <DataTable rows={balances} columns={columns} exportName="leave-balances" getKey={(r) => r.id}
        filters={[{ key: 'name', label: 'Employee', value: (r) => r.name }]}
        stats={[
          { label: 'Employees', icon: Users, tone: 'var(--gn-primary)' },
          { label: 'Avg casual left', icon: Sun, tone: 'var(--gn-warning)', value: (rs) => (rs.length ? (rs.reduce((s, r) => s + r.casual, 0) / rs.length).toFixed(1) : 0) },
          { label: 'Avg sick left', icon: HeartPulse, tone: 'var(--gn-accent)', value: (rs) => (rs.length ? (rs.reduce((s, r) => s + r.sick, 0) / rs.length).toFixed(1) : 0) },
          { label: 'Low balance (≤ 10)', icon: BatteryMedium, tone: 'var(--gn-danger)', match: (r) => r.casual + r.sick <= 10 },
        ]} />
    </>
  );
}
