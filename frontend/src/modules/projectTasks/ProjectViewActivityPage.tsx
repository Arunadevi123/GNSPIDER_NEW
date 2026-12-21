import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Alert, Box, Button, CircularProgress, MenuItem, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Tab, Tabs, TextField, Typography,
} from '@mui/material';
import { AlarmClock, CircleCheck, ClipboardCheck, FolderKanban, ListChecks } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import PageHeader from '../../components/ui/PageHeader';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { InsightCard } from '../../components/ui/smart';
import { panelSx } from '../../components/ui/smartKit';
import { splitManagers } from '../projects/projectManagers';
import TeamOverview from './TeamOverview';
import {
  errorMessage, finishedOnTime, isOverdue, plural, prettyDate, priorityTone, projectLabel, projectTaskApi, statusTone, workingDays, type ProjectTask, type TaskProject,
} from './projectTaskApi';

type Focus = '' | 'open' | 'overdue' | 'done';

export default function ProjectViewActivityPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const employeeView = user?.role === 'EMPLOYEE';
  const [tasks, setTasks] = useState<ProjectTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState(() => (location.state as { message?: string } | null)?.message ?? '');
  const [project, setProject] = useState('');
  const [employee, setEmployee] = useState('');
  const [focus, setFocus] = useState<Focus>('');
  const [manager, setManager] = useState('');
  const [tab, setTab] = useState<'tasks' | 'teams'>('tasks');
  const [allProjects, setAllProjects] = useState<TaskProject[]>([]);
  const seesAllManagers = user?.role === 'ADMIN' || user?.role === 'MANAGER';

  const load = useCallback(() => Promise.all([projectTaskApi.tasks(), employeeView ? null : projectTaskApi.options()])
    .then(([nextTasks, options]) => { setTasks(nextTasks); setAllProjects(options?.projects ?? []); })
    .catch((reason: unknown) => setError(errorMessage(reason, 'Unable to load project tasks.')))
    .finally(() => setLoading(false)), [employeeView]);
  useEffect(() => { void load(); }, [load]);

  const teamsTab = tab === 'teams';
  // The teams tab also lists projects and managers that have no tasks yet.
  const projects = useMemo(() => [...new Map([...(teamsTab ? allProjects.map((p): [number, string] => [p.id, projectLabel(p)]) : []), ...tasks.map((t): [number, string] => [t.projectRef, projectLabel(t)])]).entries()], [tasks, allProjects, teamsTab]);
  const employees = useMemo(() => [...new Map(tasks.map((t) => [t.employeeId, t.employeeName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [tasks]);
  const managers = useMemo(() => [...new Set([...(teamsTab ? allProjects : []), ...tasks].flatMap((row) => splitManagers(row.projectManager)))].filter((name) => /\p{L}/u.test(name)).sort((a, b) => a.localeCompare(b)), [tasks, allProjects, teamsTab]);
  const changeTab = (next: typeof tab) => { setTab(next); setProject(''); setManager(''); setEmployee(''); };
  const scoped = tasks.filter((t) => (!manager || splitManagers(t.projectManager).includes(manager)) && (!project || String(t.projectRef) === project) && (!employee || t.employeeId === employee));
  const shown = scoped.filter((t) => focus === '' || (focus === 'open' ? t.status !== 'Completed' : focus === 'done' ? t.status === 'Completed' : isOverdue(t)));
  const groups = new Map<number, ProjectTask[]>();
  shown.forEach((t) => groups.set(t.projectRef, [...(groups.get(t.projectRef) ?? []), t]));
  const toggle = (next: Focus) => setFocus((current) => (current === next ? '' : next));

  return (
    <>
      <PageHeader icon={ListChecks} title="Project View Activity" subtitle={employeeView ? 'Tasks your project managers gave you, project by project' : 'Tasks given to employees, project by project'}
        actions={<Button variant="contained" onClick={() => void navigate('/project-tracking')}>{employeeView ? 'Update my work' : 'Open tracking'}</Button>} />
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>{error}</Alert>}

      {!employeeView && (
        <Tabs value={tab} onChange={(_, value: typeof tab) => changeTab(value)} sx={{ mb: 1.6 }}>
          <Tab value="tasks" label="Tasks" />
          <Tab value="teams" label={seesAllManagers ? 'Managers & teams' : 'My projects & teams'} />
        </Tabs>
      )}
      {!teamsTab && <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4,1fr)' }, gap: 1.6, mb: 2 }}>
        <InsightCard icon={FolderKanban} tone="var(--gn-primary)" title={plural(new Set(scoped.map((t) => t.projectRef)).size, 'project')} detail={`${scoped.length} tasks in total`} active={!focus} onClick={() => setFocus('')} />
        <InsightCard icon={ClipboardCheck} tone="var(--gn-warning)" title={`${scoped.filter((t) => t.status !== 'Completed').length} open`} detail="Assigned or in progress" active={focus === 'open'} onClick={() => toggle('open')} />
        <InsightCard icon={AlarmClock} tone="var(--gn-danger)" title={`${scoped.filter(isOverdue).length} overdue`} detail="Past the completion date" active={focus === 'overdue'} onClick={() => toggle('overdue')} />
        <InsightCard icon={CircleCheck} tone="var(--gn-success)" title={`${scoped.filter((t) => t.status === 'Completed').length} completed`} detail="Finished tasks" active={focus === 'done'} onClick={() => toggle('done')} />
      </Box>}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.4, mb: 2 }}>
        <TextField select size="small" label="Project" value={project} onChange={(e) => setProject(e.target.value)} sx={{ minWidth: 240, bgcolor: 'var(--gn-surface)' }}>
          <MenuItem value="">All projects</MenuItem>
          {projects.map(([id, label]) => <MenuItem key={id} value={String(id)}>{label}</MenuItem>)}
        </TextField>
        {seesAllManagers && (
          <TextField select size="small" label="Project manager" value={manager} onChange={(e) => setManager(e.target.value)} sx={{ minWidth: 220, bgcolor: 'var(--gn-surface)' }}>
            <MenuItem value="">All project managers</MenuItem>
            {managers.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
          </TextField>
        )}
        {!employeeView && (
          <TextField select size="small" label="Employee" value={employee} onChange={(e) => setEmployee(e.target.value)} sx={{ minWidth: 220, bgcolor: 'var(--gn-surface)' }}>
            <MenuItem value="">All employees</MenuItem>
            {employees.map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
          </TextField>
        )}
      </Box>

      {loading ? <Box sx={{ py: 8, display: 'grid', placeItems: 'center' }}><CircularProgress size={28} /></Box> : teamsTab ? (
        <TeamOverview projects={allProjects} tasks={scoped} manager={seesAllManagers ? manager : user?.name.trim() ?? ''} project={project} employee={employee} />
      ) : groups.size === 0 ? (
        <Box sx={{ ...panelSx, py: 7, textAlign: 'center' }}>
          <Typography sx={{ fontSize: 17, fontWeight: 800 }}>{tasks.length ? 'No tasks match these filters' : 'No project tasks yet'}</Typography>
          <Typography sx={{ mt: 0.5, color: 'var(--gn-text-3)' }}>{tasks.length ? 'Clear a filter to see more.' : employeeView ? 'Your project manager’s tasks will appear here.' : 'Assign a task in Project Activity to see it here.'}</Typography>
        </Box>
      ) : [...groups.entries()].map(([ref, rows]) => {
        const first = rows[0];
        const all = scoped.filter((t) => t.projectRef === ref);
        return (
          <Box key={ref} sx={{ ...panelSx, p: 0, mb: 2, overflow: 'hidden' }}>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, p: 2 }}>
              <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
                <Typography sx={{ fontSize: 17, fontWeight: 800 }}>{first.projectFullName?.trim() || first.projectName || 'Project'}</Typography>
                <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)' }}>{projectLabel(first)}</Typography>
              </Box>
              <Box><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Project manager</Typography><Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{first.projectManagers || first.projectManager || '—'}</Typography></Box>
              <Box><Typography sx={{ fontSize: 11.5, fontWeight: 800, color: 'var(--gn-text-3)' }}>Project start and end</Typography><Typography sx={{ fontSize: 13.5, fontWeight: 700 }}>{prettyDate(first.projectStart)} → {prettyDate(first.projectEnd)}</Typography></Box>
              <StatusChip label={`${all.filter((t) => t.status === 'Completed').length} of ${all.length} completed`} tone={all.every((t) => t.status === 'Completed') ? 'success' : 'info'} />
            </Box>
            <TableContainer>
              <Table size="small" sx={{ minWidth: 1180, '& th': { bgcolor: 'var(--gn-brand-fill)', color: 'var(--gn-text)', fontWeight: 800, whiteSpace: 'nowrap' }, '& td': { borderColor: 'var(--gn-border)', verticalAlign: 'top' }}}>
                <TableHead><TableRow>{['Employee', 'Project task', 'Description', 'Given by', 'Start', 'Complete on', 'Days', 'Priority', 'Status', 'Worked'].map((h, i) => <TableCell key={i}>{h}</TableCell>)}</TableRow></TableHead>
                <TableBody>
                  {rows.map((t) => (
                    <TableRow key={t.id} hover>
                      <TableCell><NameCell name={t.employeeName} sub={t.employeeId} /></TableCell>
                      <TableCell sx={{ minWidth: 150, maxWidth: 220, fontWeight: 750, overflowWrap: 'anywhere' }}>{t.task}</TableCell>
                      <TableCell sx={{ minWidth: 200, maxWidth: 280, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.description || '—'}</TableCell>
                      <TableCell>{t.projectManager || '—'}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{prettyDate(t.startDate)}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{prettyDate(t.dueDate)}{isOverdue(t) && <Box sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-danger)' }}>Overdue</Box>}</TableCell>
                      <TableCell>{workingDays(t.startDate, t.dueDate)}</TableCell>
                      <TableCell><StatusChip label={t.priority} tone={priorityTone(t.priority)} /></TableCell>
                      <TableCell><StatusChip label={t.status} tone={statusTone(t.status)} />{t.completedOn && <Box sx={{ mt: 0.4, fontSize: 12, color: 'var(--gn-text-3)' }}>{prettyDate(t.completedOn)}<Box sx={{ fontWeight: 800, color: finishedOnTime(t) ? 'var(--gn-success)' : 'var(--gn-danger)' }}>{finishedOnTime(t) ? 'On time' : 'Late'}</Box></Box>}</TableCell>
                      <TableCell sx={{ whiteSpace: 'nowrap' }}>{t.daysWorked} day{t.daysWorked === 1 ? '' : 's'} · {t.hours}h{t.leaveDays > 0 && <Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{t.leaveDays} on leave</Box>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        );
      })}
    </>
  );
}
