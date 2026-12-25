import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Button, CircularProgress, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import { AlarmClock, ChartColumn, ChevronLeft, ChevronRight, FileSpreadsheet, House, Sparkles, Timer, TriangleAlert, Users } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';
import { BarList, InsightCard } from '../../components/ui/smart';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
import { attendanceApi, duration, istNow, monthName, shiftMonth, type Summary, type SummaryPerson } from './attendanceApi';

type Focus = '' | 'late' | 'missed' | 'pending' | 'none';

/** Ways to order the table; each compares two people. */
const SORTS: { key: string; label: string; compare: (a: SummaryPerson, b: SummaryPerson) => number }[] = [
  { key: 'name', label: 'Name (A → Z)', compare: (a, b) => a.employeeName.localeCompare(b.employeeName) },
  { key: 'name-desc', label: 'Name (Z → A)', compare: (a, b) => b.employeeName.localeCompare(a.employeeName) },
  { key: 'location', label: 'Location (A → Z)', compare: (a, b) => (a.location || '~').localeCompare(b.location || '~') || a.employeeName.localeCompare(b.employeeName) },
  { key: 'present', label: 'Most days present', compare: (a, b) => b.present - a.present },
  { key: 'days', label: 'Most days recorded', compare: (a, b) => b.daysRecorded - a.daysRecorded },
  { key: 'avg-high', label: 'Highest average hours', compare: (a, b) => b.avgMinutes - a.avgMinutes },
  { key: 'avg-low', label: 'Lowest average hours', compare: (a, b) => (a.avgMinutes || Infinity) - (b.avgMinutes || Infinity) },
  { key: 'late', label: 'Most late days', compare: (a, b) => b.lateDays - a.lateDays },
  { key: 'absent', label: 'Most absent days', compare: (a, b) => b.absent - a.absent },
  { key: 'missed', label: 'Most missed punch-outs', compare: (a, b) => b.missedPunchOut - a.missedPunchOut },
];

/** The current month and the 23 before it, newest first, as YYYY-MM. */
const recentMonths = () => Array.from({ length: 24 }, (_, i) => shiftMonth(istNow().date.slice(0, 7), -i));

const num = (value: number, tone?: string) => <Box sx={{ fontWeight: 800, color: value ? tone ?? 'var(--gn-text)' : 'var(--gn-text-muted)' }}>{value}</Box>;

export default function AttendanceSummaryPage() {
  const [month, setMonth] = useState(() => istNow().date.slice(0, 7));
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [focus, setFocus] = useState<Focus>('');
  const [sort, setSort] = useState('name');

  const load = useCallback((m: string) => {
    return attendanceApi.summary(m).then((s) => { setData(s); setError(''); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load the summary.')).finally(() => setLoading(false));
  }, []);
  useEffect(() => { void load(month); }, [month, load]);

  const people = useMemo(() => data?.people ?? [], [data]);
  const active = people.filter((p) => p.daysRecorded > 0);
  const shown = useMemo(() => people.filter((p) => {
    switch (focus) {
      case 'late': return p.lateDays > 0;
      case 'missed': return p.missedPunchOut > 0;
      case 'pending': return p.pending > 0;
      case 'none': return p.daysRecorded === 0;
      default: return true;
    }
  }).sort(SORTS.find((s) => s.key === sort)?.compare ?? SORTS[0].compare), [people, focus, sort]);

  const totals = useMemo(() => {
    const worked = active.filter((p) => p.avgMinutes > 0);
    return {
      avg: worked.length ? Math.round(worked.reduce((s, p) => s + p.avgMinutes, 0) / worked.length) : 0,
      late: people.reduce((s, p) => s + p.lateDays, 0),
      missed: people.reduce((s, p) => s + p.missedPunchOut, 0),
      pending: people.reduce((s, p) => s + p.pending, 0),
      modes: [
        { label: 'Office', value: people.reduce((s, p) => s + p.office, 0) },
        { label: 'Client / Onsite', value: people.reduce((s, p) => s + p.onsite, 0) },
        { label: 'WFH', value: people.reduce((s, p) => s + p.wfh, 0) },
      ],
    };
  }, [people, active]);
  const lateLeaders = [...people].filter((p) => p.lateDays > 0).sort((a, b) => b.lateDays - a.lateDays).slice(0, 5);

  const exportExcel = async () => {
    setExporting(true);
    try { await attendanceApi.exportSummary(month); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to export.'); } finally { setExporting(false); }
  };

  const columns: Column<SummaryPerson>[] = [
    { key: 'employee', label: 'Employee', value: (p) => p.employeeName, render: (p) => <NameCell name={p.employeeName} sub={`${p.employeeId}${p.designation ? ` · ${p.designation}` : ''}`} /> },
    { key: 'location', label: 'Location', value: (p) => p.location ?? '', render: (p) => <Tooltip title={(p.locations ?? []).length > 1 ? `Also: ${(p.locations ?? []).filter((l) => l !== p.location).join(', ')}` : ''}><Box sx={{ minWidth: 110, maxWidth: 200, whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{p.location || '—'}</Box></Tooltip> },
    { key: 'days', label: 'Days', value: (p) => p.daysRecorded, align: 'center', render: (p) => num(p.daysRecorded) },
    { key: 'present', label: 'Present', value: (p) => p.present, align: 'center', render: (p) => num(p.present, 'var(--gn-success)') },
    { key: 'office', label: 'Office', value: (p) => p.office, align: 'center', render: (p) => num(p.office, 'var(--gn-info)') },
    { key: 'wfh', label: 'WFH', value: (p) => p.wfh, align: 'center', render: (p) => num(p.wfh, 'var(--gn-violet)') },
    { key: 'onsite', label: 'Onsite', value: (p) => p.onsite, align: 'center', render: (p) => num(p.onsite, 'var(--gn-warning)') },
    { key: 'half', label: 'Half day', value: (p) => p.halfDay, align: 'center', render: (p) => num(p.halfDay, 'var(--gn-warning)') },
    { key: 'absent', label: 'Absent', value: (p) => p.absent, align: 'center', render: (p) => num(p.absent, 'var(--gn-danger)') },
    { key: 'late', label: 'Late days', value: (p) => p.lateDays, align: 'center', render: (p) => <Tooltip title={p.lateInsight}><span>{num(p.lateDays, 'var(--gn-warning)')}</span></Tooltip> },
    { key: 'avg', label: 'Avg hours', value: (p) => duration(p.avgMinutes || null), render: (p) => <Box sx={{ fontWeight: 800, color: p.avgMinutes && p.avgMinutes < (data?.settings.fullDayHours ?? 8) * 60 ? 'var(--gn-warning)' : 'var(--gn-primary-strong)' }}>{p.avgMinutes ? duration(p.avgMinutes) : '—'}</Box> },
    { key: 'missed', label: 'Missed out', value: (p) => p.missedPunchOut, align: 'center', render: (p) => num(p.missedPunchOut, 'var(--gn-danger)') },
    { key: 'pending', label: 'Pending', value: (p) => p.pending, align: 'center', hidden: true },
    { key: 'insight', label: 'Late pattern', value: (p) => p.lateInsight, long: true, width: 200 },
    { key: 'total', label: 'Total hours', value: (p) => duration(p.totalMinutes || null), hidden: true },
  ];

  return (
    <>
      <PageHeader icon={ChartColumn} title="Attendance Summary" tone="var(--gn-success)"
        subtitle={`${monthName(month)} · ${active.length} of ${people.length} people punched in at least once`}
        actions={<>
          <Button variant="contained" startIcon={<ChevronLeft size={16} />} onClick={() => { setLoading(true); setMonth((m) => shiftMonth(m, -1)); }}>Previous</Button>
          <Button variant="contained" endIcon={<ChevronRight size={16} />} disabled={month >= istNow().date.slice(0, 7)} onClick={() => { setLoading(true); setMonth((m) => shiftMonth(m, 1)); }}>Next</Button>
          <Button variant="contained" color="success" disabled={exporting || loading} onClick={() => void exportExcel()} startIcon={exporting ? <CircularProgress size={15} color="inherit" /> : <FileSpreadsheet size={17} />}>Export to Excel</Button>
        </>} />

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Timer} tone="var(--gn-primary)" title={`${duration(totals.avg || null)} team average`} detail={`Full day ≥ ${data?.settings.fullDayHours ?? 8}h · half day ≥ ${data?.settings.halfDayHours ?? 4}h`} active={focus === ''} onClick={() => setFocus('')} />
        <InsightCard icon={AlarmClock} tone="var(--gn-warning)" title={`${totals.late} late arrivals`} detail={`After ${data?.settings.lateAfter ?? '09:45'} IST · click to filter`} active={focus === 'late'} onClick={() => setFocus((f) => (f === 'late' ? '' : 'late'))} />
        <InsightCard icon={TriangleAlert} tone="var(--gn-danger)" title={`${totals.missed} missed punch-outs`} detail={`${totals.pending} correction${totals.pending === 1 ? '' : 's'} pending`} active={focus === 'missed'} onClick={() => setFocus((f) => (f === 'missed' ? '' : 'missed'))} />
        <InsightCard icon={Users} tone="var(--gn-text-3)" title={`${people.length - active.length} with no punches`} detail="Not punched in this month" active={focus === 'none'} onClick={() => setFocus((f) => (f === 'none' ? '' : 'none'))} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 1.6, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><House size={14} /> Work mode split (days)</Typography>
          <BarList items={totals.modes} />
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Sparkles size={14} /> Late patterns</Typography>
          {lateLeaders.length ? lateLeaders.map((p, i) => (
            <Box key={p.employeeId} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.6, borderTop: i ? '1px dashed var(--gn-border)' : 0 }}>
              <Typography sx={{ fontWeight: 750, fontSize: 13.5, color: 'var(--gn-text)' }}>{p.employeeName}</Typography>
              <Typography sx={{ fontSize: 13, color: 'var(--gn-warning)', fontWeight: 700, textAlign: 'right' }}>{p.lateInsight}</Typography>
            </Box>)) : <Typography sx={{ fontSize: 13, color: 'var(--gn-text-muted)' }}>Nobody was late this month.</Typography>}
        </Box>
      </Box>

      <DataTable rows={shown} columns={columns} loading={loading} getKey={(p) => p.employeeId} exportName={`attendance-summary-${month}`} exportLabel="CSV"
        filters={[{ key: 'designation', label: 'Designation', value: (p) => p.designation ?? '' }, { key: 'location', label: 'Location', value: (p) => p.location ?? '' }]} pageSizes={[25, 50, 100]}
        toolbarExtra={<>
          <TextField select size="small" label="Month" value={month} onChange={(e) => { setLoading(true); setMonth(e.target.value); }} sx={{ minWidth: 150 }}>
            {recentMonths().map((m) => <MenuItem key={m} value={m}>{monthName(m)}</MenuItem>)}
          </TextField>
          <TextField select size="small" label="Sort by" value={sort} onChange={(e) => setSort(e.target.value)} sx={{ minWidth: 200 }}>
            {SORTS.map((o) => <MenuItem key={o.key} value={o.key}>{o.label}</MenuItem>)}
          </TextField>
        </>}
        searchPlaceholder="Search employee, designation or location…" emptyTitle="No attendance for this month" emptyHint="Use Previous to look at an earlier month." />
    </>
  );
}
