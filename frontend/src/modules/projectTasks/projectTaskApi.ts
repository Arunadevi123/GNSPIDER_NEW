import axios from 'axios';

/* Client + helpers for Project Management Tasks (talks to /api/project-tasks). */
const client = axios.create({ baseURL: '/api/project-tasks', withCredentials: true, headers: { 'Content-Type': 'application/json' } });

async function call<T>(run: () => Promise<{ data: T }>, fallback: string): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    let message = fallback;
    if (axios.isAxiosError<{ message?: string } | Blob>(error) && error.response) {
      const data = error.response.data;
      try {
        const body = data instanceof Blob ? JSON.parse(await data.text()) as { message?: string } : data;
        message = body?.message ?? fallback;
      } catch { /* Not a JSON error body. */ }
    }
    throw new Error(message, { cause: error });
  }
}

export type TaskStatus = 'Assigned' | 'In-Progress' | 'Completed';

export interface ProjectTask {
  id: number; projectRef: number; projectId?: string; projectName?: string; projectFullName?: string; projectManagers?: string;
  projectStart?: string; projectEnd?: string; task: string; description?: string; employeeId: string; employeeName: string;
  projectManager?: string; priority: string; status: TaskStatus; startDate: string; dueDate: string; completedOn?: string;
  hours: number; daysWorked: number; leaveDays: number; mine: boolean; canManage: boolean;
}

export interface TaskFile { id: number; name: string; size: number }

export interface TaskLog {
  id: number; taskId: number; date: string; type: 'WORK' | 'LEAVE'; hours: number; summary: string; supportType?: string;
  projectRef: number; projectId?: string; projectName?: string; task: string; description?: string; startDate: string; dueDate: string; priority: string; taskStatus: TaskStatus;
  employeeId: string; employeeName: string; projectManager?: string; mine: boolean; files: TaskFile[];
}

export interface TaskProject {
  id: number; projectId?: string; projectName?: string; fullName?: string; projectManager?: string; milestonesJson?: string; status?: string;
  startDate?: string; endDate?: string; taskCount: number;
}

export interface TaskEmployee { employeeId: string; employeeName: string; designation?: string }
export interface PlannedActivity { projectRef: number; name: string; startDate?: string; endDate?: string }
export interface TaskOptions { projects: TaskProject[]; activities: PlannedActivity[]; employees: TaskEmployee[] }
export interface TaskInput { task: string; description: string; priority: string; startDate: string; dueDate: string }
export interface LogInput { date: string; type: 'WORK' | 'LEAVE'; hours: number; summary: string; supportType: string; completed: boolean; removeFiles: number[] }

/** The entry and its new files travel in one request. */
function logForm(entry: LogInput, files: File[]) {
  const form = new FormData();
  form.append('entry', new Blob([JSON.stringify(entry)], { type: 'application/json' }));
  files.forEach((file) => form.append('files', file));
  return form;
}
const MULTIPART = { headers: { 'Content-Type': 'multipart/form-data' } };

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

export const projectTaskApi = {
  options: () => call(() => client.get<TaskOptions>('/options'), 'Unable to load your projects.'),
  tasks: () => call(() => client.get<ProjectTask[]>(''), 'Unable to load project tasks.'),
  logs: () => call(() => client.get<TaskLog[]>('/logs'), 'Unable to load project tracking.'),
  create: (body: { projectRef: number; items: (TaskInput & { employeeId: string })[] }) =>
    call(() => client.post<{ created: number }>('', body), 'Unable to assign this task.'),
  update: (id: number, body: TaskInput & { status: TaskStatus }) => call(() => client.put<ProjectTask>(`/${id}`, body), 'Unable to save this task.'),
  remove: (id: number) => call(() => client.delete<void>(`/${id}`), 'Unable to delete this task.'),
  setStatus: (id: number, status: TaskStatus) => call(() => client.put<ProjectTask>(`/${id}/status`, { status }), 'Unable to change the status.'),
  addLog: (taskId: number, body: LogInput, files: File[]) => call(() => client.post<ProjectTask>(`/${taskId}/logs`, logForm(body, files), MULTIPART), 'Unable to save this update.'),
  updateLog: (logId: number, body: LogInput, files: File[]) => call(() => client.put<ProjectTask>(`/logs/${logId}`, logForm(body, files), MULTIPART), 'Unable to save this update.'),
  removeLog: (logId: number) => call(() => client.delete<void>(`/logs/${logId}`), 'Unable to delete this entry.'),
  async downloadExcel(ids: number[]) {
    const blob = await call(() => client.post<Blob>('/logs/export', { ids }, { responseType: 'blob' }), 'Unable to download the Excel file.');
    saveBlob(blob, `project-tracking-${today()}.xlsx`);
  },
  async downloadFile(file: TaskFile) {
    saveBlob(await call(() => client.get<Blob>(`/files/${file.id}`, { responseType: 'blob' }), 'Unable to download this file.'), file.name);
  },
};

export const errorMessage = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback);

/* ---------- Dates ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (iso: string) => new Date(`${iso}T00:00:00`);
const isWeekend = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
export const today = () => toIso(new Date());
export const prettyDate = (iso?: string) => (iso ? fromIso(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');

/** Monday–Friday days from start to end, both included. */
export function workingDays(start?: string, end?: string): number {
  if (!start || !end || end < start) return 0;
  const total = Math.round((fromIso(end).getTime() - fromIso(start).getTime()) / 86400000) + 1;
  if (!Number.isFinite(total)) return 0;
  const weeks = Math.floor(total / 7);
  let days = weeks * 5;
  const cursor = fromIso(start);
  for (let i = 0; i < total % 7; i++) { if (!isWeekend(cursor)) days++; cursor.setDate(cursor.getDate() + 1); }
  return days;
}

/** The date on which the given number of working days is reached. */
export function dueAfter(start: string, days: number): string {
  const cursor = fromIso(start);
  let left = Math.min(Math.max(1, Math.floor(days)), 2000);
  while (true) {
    if (!isWeekend(cursor)) left--;
    if (left === 0) return toIso(cursor);
    cursor.setDate(cursor.getDate() + 1);
  }
}

/** Whether a finished task met its completion date; undefined while it is open. */
export const finishedOnTime = (task: ProjectTask) => (task.status === 'Completed' && task.completedOn ? task.completedOn <= task.dueDate : undefined);
export const isOverdue = (task: ProjectTask) => task.status !== 'Completed' && task.dueDate < today();
export const statusTone = (status: string) => (status === 'Completed' ? 'success' : status === 'In-Progress' ? 'warning' : 'info') as 'success' | 'warning' | 'info';
export const priorityTone = (priority: string) => (priority === 'High' ? 'danger' : priority === 'Low' ? 'neutral' : 'warning') as 'danger' | 'neutral' | 'warning';
export const PRIORITIES = ['Low', 'Medium', 'High'];
export const projectLabel = (p: { projectId?: string; projectName?: string }) => [p.projectId, p.projectName].filter((v) => v?.trim()).join(' · ') || 'Project';
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
