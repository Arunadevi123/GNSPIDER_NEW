import { Box } from '@mui/material';
import type { Column } from '../../components/ui/DataTable';
import { prettyDate, prettyStamp, type ProjectTask } from './projectTaskApi';

/** When the employee said the task was finished (older tasks only have the day). */
const finished = (t: ProjectTask) => (t.finishedAt ? prettyStamp(t.finishedAt) : t.completedOn ? prettyDate(t.completedOn) : '');

const cell = (text: string, sub?: string) => (
  <Box sx={{ whiteSpace: 'nowrap', fontSize: 13 }}>
    {text || '—'}
    {sub && <Box sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{sub}</Box>}
  </Box>
);

/** Created, finished by the employee, and closed by the project manager: the three moments of a task. */
export function taskTimeColumns(): Column<ProjectTask>[] {
  return [
    { key: 'created', label: 'Created on', value: (t) => t.createdAt ?? '', render: (t) => cell(t.createdAt ? prettyStamp(t.createdAt) : '', t.assignedBy ? `by ${t.assignedBy}` : undefined) },
    { key: 'finished', label: 'Finished on', value: (t) => finished(t), render: (t) => cell(finished(t), finished(t) ? `by ${t.employeeName}` : undefined) },
    { key: 'closed', label: 'Closed on', value: (t) => (t.closedAt ? prettyStamp(t.closedAt) : ''), render: (t) => cell(t.closedAt ? prettyStamp(t.closedAt) : '', t.closedAt && t.closedBy ? `by ${t.closedBy}` : undefined) },
  ];
}
