import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, Tooltip, Typography } from '@mui/material';
import { BatteryLow, Clock, Flame, Gauge, Trophy, Users } from 'lucide-react';
import { projectApi, workforceApi, type ResourceUtilizationRecord } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { NameCell } from '../../components/ui/StatusChip';
import { BarList, InsightCard, SmartSearch } from '../../components/ui/smart';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';

type Row = ResourceUtilizationRecord & { workdays: number; utilization: number; avgPerDay: number };

/** Weekdays in a YYYY-MM month. */
function weekdays(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return 22;
  const days = new Date(y, m, 0).getDate();
  let n = 0;
  for (let d = 1; d <= days; d++) { const w = new Date(y, m - 1, d).getDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}
const monthName = (ym: string) => { const [y, m] = ym.split('-').map(Number); return y && m ? new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : ym; };
const toneFor = (u: number) => (u >= 85 ? 'var(--gn-success)' : u >= 50 ? 'var(--gn-primary)' : 'var(--gn-warning)');

function Meter({ value, tone }: { value: number; tone: string }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 150 }}>
      <Box sx={{ flex: 1, height: 8, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${Math.min(100, value)}%`, height: '100%', borderRadius: 9, bgcolor: tone }} /></Box>
      <Box sx={{ width: 40, textAlign: 'right', fontWeight: 800, color: tone }}>{Math.round(value)}%</Box>
    </Box>
  );
}

export default function ResourceUtilizationPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [projectOptions, setProjectOptions] = useState<string[]>([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [quick, setQuick] = useState<'' | 'low' | 'over' | 'full'>('');

  useEffect(() => {
    let active = true;
    projectApi.assigned().then((projects) => {
      if (!active) return;
      setProjectOptions([...new Set(projects.map((project) => String(project.projectName ?? '').trim()).filter(Boolean))]
        .sort((a, b) => a.localeCompare(b)));
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load projects.');
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    workforceApi.resourceUtilization(selectedProject ? { project: selectedProject } : {}).then((records) => {
      if (!active) return;
      setRows(records.map((record) => {
        const workdays = weekdays(record.reportMonth);
        const daysReported = Number(record.daysReported) || 0;
        const totalHours = Number(record.totalHours) || 0;
        return {
          ...record,
          daysReported,
          totalHours,
          workdays,
          utilization: Math.min(100, (daysReported / workdays) * 100),
          avgPerDay: daysReported ? totalHours / daysReported : 0,
        };
      }).sort((a, b) => b.reportMonth.localeCompare(a.reportMonth) || a.project.localeCompare(b.project) || a.employeeName.localeCompare(b.employeeName)));
    }).catch((reason) => {
      if (active) setError(reason instanceof Error ? reason.message : 'Unable to load resource utilization.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [selectedProject]);

  const tokens = useMemo(() => understandQuery(query, [
    { key: 'project', label: 'Project', values: rows.map((r) => r.project) },
    { key: 'employee', label: 'Employee', values: rows.map((r) => r.employeeName), firstNameMatch: true },
  ], [
    { re: /\b(under ?utili[sz]ed|low|idle|bench|few days)\b/, key: 'quick', label: 'Show', value: 'Under-utilised' },
    { re: /\b(over ?loaded|overtime|overworked|long hours)\b/, key: 'quick', label: 'Show', value: 'Overloaded' },
    { re: /\b(fully utili[sz]ed|full|busy)\b/, key: 'quick', label: 'Show', value: 'Fully utilised' },
  ], true).filter((t) => !removed.includes(`${t.key}:${t.value}`)), [query, rows, removed]);

  const quickFromTokens = tokens.find((t) => t.key === 'quick')?.value;
  const activeQuick = quick || (quickFromTokens === 'Under-utilised' ? 'low' : quickFromTokens === 'Overloaded' ? 'over' : quickFromTokens === 'Fully utilised' ? 'full' : '');

  const shown = useMemo(() => rows.filter((r) => tokens.every((t) => {
    switch (t.key) {
      case 'project': return r.project === t.value;
      case 'employee': return r.employeeName === t.value;
      case 'month': return r.reportMonth.slice(5, 7) === t.value;
      case 'yearMonth': return r.reportMonth === t.value;
      case 'quick': return true;
      default: return `${r.project} ${r.employeeName} ${r.employeeId} ${r.reportMonth}`.toLowerCase().includes(t.value);
    }
  }) && (activeQuick === 'low' ? r.utilization < 50 : activeQuick === 'over' ? r.avgPerDay > 9 : activeQuick === 'full' ? r.utilization >= 85 : true)), [rows, tokens, activeQuick]);

  const totalHours = shown.reduce((s, r) => s + r.totalHours, 0);
  const people = new Set(shown.map((r) => r.employeeId || r.employeeName)).size;
  const totalDays = shown.reduce((s, r) => s + r.daysReported, 0);
  const avgDay = totalDays ? totalHours / totalDays : 0;
  const avgUtil = shown.length ? shown.reduce((s, r) => s + r.utilization, 0) / shown.length : 0;
  const byProject = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((r) => m.set(r.project || '—', (m.get(r.project || '—') ?? 0) + r.totalHours));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value }));
  }, [shown]);
  const byMonth = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((r) => m.set(r.reportMonth, (m.get(r.reportMonth) ?? 0) + r.totalHours));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).slice(-6);
  }, [shown]);
  const topPerson = useMemo(() => {
    const m = new Map<string, number>();
    shown.forEach((r) => m.set(r.employeeName, (m.get(r.employeeName) ?? 0) + r.totalHours));
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  }, [shown]);
  const lowCount = shown.filter((r) => r.utilization < 50).length;
  const overCount = shown.filter((r) => r.avgPerDay > 9).length;
  const activeProject = tokens.find((t) => t.key === 'project')?.value;
  const monthMax = Math.max(1, ...byMonth.map(([, v]) => v));

  const pickProject = (p: string) => { setRemoved([]); setQuery(activeProject === p ? '' : p.toLowerCase()); };
  const toggleQuick = (q: 'low' | 'over' | 'full') => { setQuick((c) => (c === q ? '' : q)); };

  const columns: Column<Row>[] = [
    { key: 'employee', label: 'Employee', value: (r) => r.employeeName, render: (r) => <NameCell name={r.employeeName || '—'} sub={r.employeeId} /> },
    { key: 'project', label: 'Project', value: (r) => r.project, render: (r) => <Box sx={{ fontWeight: 800 }}>{r.project || '—'}</Box> },
    { key: 'month', label: 'Month', value: (r) => r.reportMonth, render: (r) => monthName(r.reportMonth) },
    { key: 'days', label: 'Days reported', value: (r) => r.daysReported, align: 'center', render: (r) => <span><b>{r.daysReported}</b><Box component="span" sx={{ color: 'var(--gn-text-muted)' }}> / {r.workdays}</Box></span> },
    { key: 'util', label: 'Utilisation', value: (r) => Math.round(r.utilization), render: (r) => <Meter value={r.utilization} tone={toneFor(r.utilization)} /> },
    { key: 'hours', label: 'Total hours', value: (r) => r.totalHours.toFixed(2), align: 'right', render: (r) => <Box sx={{ fontWeight: 800 }}>{r.totalHours.toFixed(1)}</Box> },
    { key: 'avg', label: 'Avg / day', value: (r) => r.avgPerDay.toFixed(1), align: 'right', render: (r) => <Box sx={{ fontWeight: 700, color: r.avgPerDay > 9 ? 'var(--gn-danger)' : 'var(--gn-text-2)' }}>{r.avgPerDay.toFixed(1)}h</Box> },
    { key: 'id', label: 'Employee ID', value: (r) => r.employeeId, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={Gauge} title="Resource utilisation" subtitle={loading ? 'Crunching DSR hours…' : `${rows.length} employee-months · built from daily status reports`}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “ARDC october” or “under-utilised”"
          examples={['under-utilised', 'overloaded', rows[0] ? `${rows[0].project.toLowerCase()} ${new Date(rows[0].reportMonth + '-01').toLocaleDateString('en', { month: 'long' }).toLowerCase()}` : 'october']} />
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Clock} tone="var(--gn-primary)" title={`${Math.round(totalHours).toLocaleString()} hours logged`} detail={`${people} people · ${avgDay.toFixed(1)}h per reported day`} />
        <InsightCard icon={BatteryLow} tone="var(--gn-warning)" title={`${lowCount} under-utilised`} detail="Reported on less than half the working days" active={activeQuick === 'low'} onClick={() => toggleQuick('low')} />
        <InsightCard icon={Flame} tone="var(--gn-danger)" title={`${overCount} overloaded`} detail="Averaging more than 9 hours a day" active={activeQuick === 'over'} onClick={() => toggleQuick('over')} />
        <InsightCard icon={Trophy} tone="var(--gn-success)" title={topPerson ? `${topPerson[0]} · ${Math.round(topPerson[1])}h` : 'No data yet'} detail={`Most hours in this view · avg utilisation ${Math.round(avgUtil)}%`} onClick={topPerson ? () => { setRemoved([]); setQuery(topPerson[0].toLowerCase()); } : undefined} />
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Users size={14} /> Hours by project · click to focus</Typography>
          {byProject.length ? <BarList items={byProject} active={activeProject} onPick={pickProject} format={(v) => `${Math.round(v)}h`} /> : <Typography sx={{ color: 'var(--gn-text-3)' }}>No hours in this view.</Typography>}
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Clock size={14} /> Hours by month</Typography>
          <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.4, height: 190 }}>
            {byMonth.map(([ym, v], i) => (
              <Tooltip key={ym} title={`${monthName(ym)}: ${Math.round(v)}h`}>
                <Box sx={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 0.6 }}>
                  <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-2)' }}>{Math.round(v)}</Typography>
                  <Box sx={{ width: '100%', maxWidth: 44, height: `${Math.max(4, (v / monthMax) * 100)}%`, borderRadius: '10px 10px 5px 5px', background: i === byMonth.length - 1 ? 'var(--gn-gradient)' : 'color-mix(in srgb, var(--gn-primary) 45%, var(--gn-surface-3))', transformOrigin: 'bottom', animation: 'gn-grow .6s ease both', animationDelay: `${i * 60}ms`, '@keyframes gn-grow': { from: { transform: 'scaleY(0)' }, to: { transform: 'scaleY(1)' } } }} />
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>{monthName(ym).split(' ')[0]}</Typography>
                </Box>
              </Tooltip>
            ))}
            {!byMonth.length && <Typography sx={{ color: 'var(--gn-text-3)' }}>No months in this view.</Typography>}
          </Box>
        </Box>
      </Box>

      <DataTable rows={shown} columns={columns} loading={loading} exportName="resource-utilisation" getKey={(r, i) => `${r.project}-${r.employeeId}-${r.reportMonth}-${i}`}
        filters={[{ key: 'project', label: 'Project', value: (r) => r.project, options: projectOptions }, { key: 'month', label: 'Month', value: (r) => monthName(r.reportMonth) }]} onFilterChange={(key, value) => { if (key === 'project') setSelectedProject(value); }}
        emptyTitle="No utilisation data yet" emptyHint="Hours appear here as employees submit their daily status reports." />
    </>
  );
}
