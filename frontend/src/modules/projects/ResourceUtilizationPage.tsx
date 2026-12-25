import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Box, Tooltip, Typography } from '@mui/material';
import { BatteryLow, CheckCircle2, Clock, Flame, Gauge, Trophy, Users } from 'lucide-react';
import { workforceApi, type ResourceUtilizationRecord } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import { BarList, InsightCard, SmartSearch } from '../../components/ui/smart';
import { panelSx, panelTitle, understandQuery, type SmartToken } from '../../components/ui/smartKit';
import ProjectTrackingPage, { type TrackingSummary } from '../projectTasks/ProjectTrackingPage';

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
export default function ResourceUtilizationPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [removed, setRemoved] = useState<string[]>([]);
  const [quick, setQuick] = useState<'' | 'low' | 'over' | 'full'>('');
  const [tracking, setTracking] = useState<TrackingSummary | null>(null);
  /** Project chosen while there are no DSR rows to search in (bars or the Project box), by name. */
  const [focusProject, setFocusProject] = useState('');
  const takeTracking = useCallback((s: TrackingSummary) => setTracking(s), []);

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
  // One page: when no DSR hours are in view, the cards and the project bars show the project tracking totals instead.
  const fromTracking = !loading && !shown.length && !!tracking && (tracking.tasks > 0 || tracking.hours > 0);
  const cardHours = fromTracking ? tracking.hours : totalHours;
  const cardPeople = fromTracking ? tracking.people : people;
  const taskLine = tracking && tracking.tasks ? `${tracking.completed} of ${tracking.tasks} tasks completed` : 'No tasks in this view';
  // No hours anywhere yet: the charts count tasks instead, so they still show what the tables below hold.
  const countTasks = fromTracking && !tracking.hours;
  const projectBars = !fromTracking ? byProject : countTasks ? tracking.tasksByProject : tracking.byProject;
  const monthBars = !fromTracking ? byMonth : countTasks ? tracking.tasksByMonth : tracking.hoursByMonth;
  const unit = (v: number) => (countTasks ? `${v} task${v === 1 ? '' : 's'}` : `${Math.round(v)}h`);
  const monthMax = Math.max(1, ...monthBars.map(([, v]) => v));
  const focused = activeProject || focusProject;

  const pickProject = (p: string) => {
    setRemoved([]);
    if (fromTracking) { setFocusProject((c) => (c === p ? '' : p)); return; }
    setQuery(activeProject === p ? '' : p.toLowerCase());
  };
  // The Project box below picked a project: focus the report on it too.
  const projectChosen = (name: string) => {
    setRemoved([]);
    setSelectedProject('');
    setFocusProject(name);
    setQuery(name && rows.some((r) => r.project.toLowerCase() === name.toLowerCase()) ? name.toLowerCase() : '');
  };
  const toggleQuick = (q: 'low' | 'over' | 'full') => { setQuick((c) => (c === q ? '' : q)); };

  return (
    <>
      <PageHeader icon={Gauge} title="Project Tracking" subtitle={loading ? 'Crunching DSR hours…' : rows.length || !tracking?.tasks ? `${rows.length} employee-months · built from daily status reports` : `No DSR hours yet · showing ${tracking.tasks} project task${tracking.tasks === 1 ? '' : 's'} from tracking`}>
        <SmartSearch query={query} onChange={(v) => { setQuery(v); setRemoved([]); }} tokens={tokens} matches={shown.length}
          onRemove={(t: SmartToken) => setRemoved((r) => [...r, `${t.key}:${t.value}`])}
          placeholder="Ask in plain words — e.g. “ARDC october” or “under-utilised”"
          examples={['under-utilised', 'overloaded', rows[0] ? `${rows[0].project.toLowerCase()} ${new Date(rows[0].reportMonth + '-01').toLocaleDateString('en', { month: 'long' }).toLowerCase()}` : 'october']} />
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(5,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={Clock} tone="var(--gn-primary)" title={countTasks ? `${tracking.tasks} task${tracking.tasks === 1 ? '' : 's'} assigned` : `${Math.round(cardHours).toLocaleString()} hours logged`}
          detail={countTasks ? `${cardPeople} ${cardPeople === 1 ? 'person' : 'people'} · no hours logged yet` : fromTracking ? `${cardPeople} people · ${tracking.days} days worked · from task updates` : `${people} people · ${avgDay.toFixed(1)}h per reported day`} />
        <InsightCard icon={CheckCircle2} tone="var(--gn-success)" title={tracking ? `${tracking.projects} project${tracking.projects === 1 ? '' : 's'} tracked` : 'Tracking…'} detail={tracking ? `${taskLine} · ${tracking.leaveDays} leave days` : 'Loading project tasks'} />
        {fromTracking ? (
          <>
            <InsightCard icon={BatteryLow} tone="var(--gn-warning)" title={`${tracking.open} open task${tracking.open === 1 ? '' : 's'}`} detail="Not completed yet · see the Tasks tab" />
            <InsightCard icon={Flame} tone="var(--gn-danger)" title={`${tracking.overdue} overdue`} detail="Past the complete-by date" />
            <InsightCard icon={Trophy} tone="var(--gn-violet)" title={tracking.topPerson ? `${tracking.topPerson[0]} · ${tracking.topPerson[1]} task${tracking.topPerson[1] === 1 ? '' : 's'}` : 'No tasks yet'} detail="Most tasks in this view" />
          </>
        ) : (
          <>
            <InsightCard icon={BatteryLow} tone="var(--gn-warning)" title={`${lowCount} under-utilised`} detail="Reported on less than half the working days" active={activeQuick === 'low'} onClick={() => toggleQuick('low')} />
            <InsightCard icon={Flame} tone="var(--gn-danger)" title={`${overCount} overloaded`} detail="Averaging more than 9 hours a day" active={activeQuick === 'over'} onClick={() => toggleQuick('over')} />
            <InsightCard icon={Trophy} tone="var(--gn-violet)" title={topPerson ? `${topPerson[0]} · ${Math.round(topPerson[1])}h` : 'No data yet'} detail={`Most hours in this view · avg utilisation ${Math.round(avgUtil)}%`} onClick={topPerson ? () => { setRemoved([]); setQuery(topPerson[0].toLowerCase()); } : undefined} />
          </>
        )}
      </Box>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '3fr 2fr' }, gap: 2, mb: 2.4 }}>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Users size={14} /> {countTasks ? 'Tasks' : 'Hours'} by project · click to focus</Typography>
          {projectBars.length ? <BarList items={projectBars} active={focused} onPick={pickProject} format={unit} /> : <Typography sx={{ color: 'var(--gn-text-3)' }}>No hours in this view.</Typography>}
        </Box>
        <Box sx={panelSx}>
          <Typography sx={panelTitle}><Clock size={14} /> {countTasks ? 'Tasks by start month' : 'Hours by month'}</Typography>
          <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 1.4, height: 190 }}>
            {monthBars.map(([ym, v], i) => (
              <Tooltip key={ym} title={`${monthName(ym)}: ${unit(v)}`}>
                <Box sx={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 0.6 }}>
                  <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-2)' }}>{Math.round(v)}</Typography>
                  <Box sx={{ width: '100%', maxWidth: 44, height: `${Math.max(4, (v / monthMax) * 100)}%`, borderRadius: '10px 10px 5px 5px', background: i === monthBars.length - 1 ? 'var(--gn-gradient)' : 'color-mix(in srgb, var(--gn-primary) 45%, var(--gn-surface-3))', transformOrigin: 'bottom', animation: 'gn-grow .6s ease both', animationDelay: `${i * 60}ms`, '@keyframes gn-grow': { from: { transform: 'scaleY(0)' }, to: { transform: 'scaleY(1)' } } }} />
                  <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>{monthName(ym).split(' ')[0]}</Typography>
                </Box>
              </Tooltip>
            ))}
            {!monthBars.length && <Typography sx={{ color: 'var(--gn-text-3)' }}>No months in this view.</Typography>}
          </Box>
        </Box>
      </Box>

      {/* Project Tracking is part of this report (it used to be its own page). One project choice drives both:
          a project picked above (bar, search or table filter) filters the tracking below, and the other way round. */}
      <Box sx={{ mt: 2.4 }}>
        <ProjectTrackingPage embedded linkedProject={focused || selectedProject} onSummary={takeTracking}
          onProjectChange={projectChosen} />
      </Box>
    </>
  );
}
