import { useState } from 'react';
import { Box, ButtonBase, Typography } from '@mui/material';
import { ChevronDown, ChevronRight } from 'lucide-react';
import StatusChip, { NameCell } from '../../components/ui/StatusChip';
import { panelSx } from '../../components/ui/smartKit';
import { splitManagers } from '../projects/projectManagers';
import { isOverdue, plural, prettyDate, projectLabel, statusTone, type ProjectTask, type TaskProject } from './projectTaskApi';

interface ProjectTeam { ref: number; label: string; name: string; status: string; start?: string; end?: string; tasks: ProjectTask[] }
interface ManagerTeams { manager: string; projects: ProjectTeam[] }

const isFinished = (status: string) => /complet|closed/i.test(status);

/** Every project manager with their projects, and the team and tasks they have in each one. */
function managerTeams(projects: TaskProject[], tasks: ProjectTask[]): ManagerTeams[] {
  const managers = new Map<string, { manager: string; projects: Map<number, ProjectTeam> }>();
  const entry = (manager: string) => {
    const key = manager.toLowerCase();
    if (!managers.has(key)) managers.set(key, { manager, projects: new Map() });
    return managers.get(key)!;
  };
  projects.forEach((p) => splitManagers(p.projectManager).filter((name) => /\p{L}/u.test(name)).forEach((name) => entry(name).projects.set(p.id, {
    ref: p.id, label: projectLabel(p), name: p.fullName?.trim() || p.projectName || 'Project', status: p.status ?? '', start: p.startDate, end: p.endDate, tasks: [],
  })));
  tasks.forEach((t) => splitManagers(t.projectManager).forEach((name) => {
    const teams = entry(name).projects;
    // A manager who left the project keeps showing against the tasks they gave.
    if (!teams.has(t.projectRef)) {
      teams.set(t.projectRef, { ref: t.projectRef, label: projectLabel(t), name: t.projectFullName?.trim() || t.projectName || 'Project', status: '', start: t.projectStart, end: t.projectEnd, tasks: [] });
    }
    teams.get(t.projectRef)!.tasks.push(t);
  }));
  return [...managers.values()].map(({ manager, projects: teams }) => ({
    manager, projects: [...teams.values()].sort((a, b) => b.tasks.length - a.tasks.length || a.label.localeCompare(b.label)),
  })).sort((a, b) => a.manager.localeCompare(b.manager));
}

const people = (tasks: ProjectTask[]) => [...new Map(tasks.map((t) => [t.employeeId, t])).values()];

interface Props {
  projects: TaskProject[];
  tasks: ProjectTask[];
  /** Filters from the page; empty means everything. */
  manager: string;
  project: string;
  employee: string;
}

export default function TeamOverview({ projects, tasks, manager, project, employee }: Props) {
  const [toggled, setToggled] = useState<string[]>([]);
  const groups = managerTeams(projects, tasks)
    .filter((group) => !manager || group.manager.toLowerCase() === manager.toLowerCase())
    .map((group) => ({ ...group, projects: group.projects.filter((p) => (!project || String(p.ref) === project) && (!employee || p.tasks.length > 0)) }))
    .filter((group) => group.projects.length > 0);

  if (!groups.length) {
    return <Box sx={{ ...panelSx, py: 7, textAlign: 'center' }}><Typography sx={{ fontSize: 17, fontWeight: 800 }}>No project teams match these filters</Typography></Box>;
  }
  return groups.map((group) => {
    // One manager opens straight away; a long list starts closed.
    const open = (groups.length === 1) !== toggled.includes(group.manager);
    const all = group.projects.flatMap((p) => p.tasks);
    const working = group.projects.filter((p) => !isFinished(p.status)).length;
    return (
      <Box key={group.manager} sx={{ ...panelSx, p: 0, mb: 1.6, overflow: 'hidden' }}>
        <ButtonBase aria-expanded={open} onClick={() => setToggled((current) => (current.includes(group.manager) ? current.filter((name) => name !== group.manager) : [...current, group.manager]))}
          sx={{ width: '100%', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, p: 2, textAlign: 'left', fontFamily: 'inherit' }}>
          {open ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
          <Box sx={{ flex: '1 1 220px', minWidth: 0 }}><NameCell name={group.manager} sub="Project manager" /></Box>
          {[['Working projects', working], ['Finished projects', group.projects.length - working], ['Team members', people(all).length], ['Tasks', all.length], ['Completed tasks', all.filter((t) => t.status === 'Completed').length]].map(([label, value]) => (
            <Box key={label} sx={{ minWidth: 92 }}>
              <Typography sx={{ fontSize: 18, fontWeight: 800, lineHeight: 1.2 }}>{value}</Typography>
              <Typography sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{label}</Typography>
            </Box>
          ))}
        </ButtonBase>
        {open && (
          <Box sx={{ display: 'grid', gap: 1.4, p: 2, pt: 0 }}>
            {group.projects.map((p) => (
              <Box key={p.ref} sx={{ border: '1px solid var(--gn-border)', borderRadius: '16px', overflow: 'hidden' }}>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.4, p: 1.6, bgcolor: 'var(--gn-surface-2)' }}>
                  <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{p.name}</Typography>
                    <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{p.label} · {prettyDate(p.start)} → {prettyDate(p.end)}</Typography>
                  </Box>
                  {p.status && <StatusChip label={p.status} tone={isFinished(p.status) ? 'success' : 'warning'} />}
                  <Typography sx={{ fontSize: 13, fontWeight: 700 }}>{p.tasks.length ? `${plural(people(p.tasks).length, 'team member')} · ${plural(p.tasks.length, 'task')}` : 'No team selected yet'}</Typography>
                </Box>
                {people(p.tasks).map((person) => (
                  <Box key={person.employeeId} sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '230px 1fr' }, gap: 1.4, p: 1.6, borderTop: '1px solid var(--gn-border)' }}>
                    <NameCell name={person.employeeName} sub={person.employeeId} />
                    <Box sx={{ display: 'grid', gap: 1 }}>
                      {p.tasks.filter((t) => t.employeeId === person.employeeId).map((t) => (
                        <Box key={t.id} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 1.6, rowGap: 0.4 }}>
                          <Typography sx={{ flex: '1 1 220px', minWidth: 0, fontSize: 14, fontWeight: 700, overflowWrap: 'anywhere' }}>{t.task}</Typography>
                          <Typography sx={{ fontSize: 12.5, color: isOverdue(t) ? 'var(--gn-danger)' : 'var(--gn-text-3)' }}>{isOverdue(t) ? 'Overdue since' : 'Complete on'} {prettyDate(t.dueDate)}</Typography>
                          <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-2)' }}>{plural(t.daysWorked, 'day')} · {t.hours}h</Typography>
                          <StatusChip label={t.status} tone={statusTone(t.status)} />
                        </Box>
                      ))}
                    </Box>
                  </Box>
                ))}
              </Box>
            ))}
          </Box>
        )}
      </Box>
    );
  });
}
