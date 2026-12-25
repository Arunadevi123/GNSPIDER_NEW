import axios from 'axios';
import { withReadCache } from '../../api/readCache';
import { API_BASE_URL } from '../../api/baseUrl';

/* Client + helpers for Project Management Tasks (talks to /api/project-tasks). */
const client = withReadCache(axios.create({ baseURL: `${API_BASE_URL}/project-tasks`, withCredentials: true, headers: { 'Content-Type': 'application/json' } }));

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

/** 'Pending Approval': the employee finished it; it becomes 'Completed' only when the project manager approves. */
export type TaskStatus = 'Assigned' | 'In-Progress' | 'Pending Approval' | 'Completed';
export const PENDING_APPROVAL: TaskStatus = 'Pending Approval';

export interface ProjectTask {
  id: number; projectRef: number; projectId?: string; projectName?: string; projectFullName?: string; projectManagers?: string;
  projectStart?: string; projectEnd?: string; projectStatus?: string; task: string; description?: string; employeeId: string; employeeName: string;
  projectManager?: string; priority: string; status: TaskStatus; startDate: string; dueDate: string; completedOn?: string;
  hours: number; daysWorked: number; leaveDays: number; mine: boolean; canManage: boolean; canApprove?: boolean; assignedBy?: string; dsrApproved?: number; projectClosed?: boolean;
  /** Why the project manager sent the task back. */
  reviewNote?: string;
  /** 'Milestone' or 'Project' activity, the milestone it belongs to, and when it was created (IST, "YYYY-MM-DD HH:mm"). */
  activityType?: string; milestone?: string; createdAt?: string;
  /** When the employee said it was finished and when the project manager closed it (IST, "YYYY-MM-DD HH:mm"). */
  finishedAt?: string; closedAt?: string; closedBy?: string;
  /** Activity ID like the execution plan's (PROJECT-M1-001) and what the task delivers. */
  activityCode?: string; deliverable?: string; resourceLoading?: string;
  /** Who the employee reports to (from their profile). */
  reportingManager?: string;
  /** DSR entries the employee filed on this task, and how many still wait for approval. */
  dsrCount?: number; dsrPending?: number;
  /**
   * Closing a finished task: the project manager sends it to the delivery manager (Requested), who approves it
   * (Approved: the project manager can close it) or says it is not completed (Rejected, with dmNote).
   */
  dmStatus?: 'Requested' | 'Approved' | 'Rejected' | null; dmRequestNote?: string; dmRequestedBy?: string; dmRequestedAt?: string;
  dmNote?: string; dmReviewedBy?: string; dmReviewedAt?: string;
  /** This person is a delivery manager who can approve or send back this completion. */
  canDmReview?: boolean;
}

export interface TaskFile { id: number; name: string; size: number }

export interface TaskLog {
  id: number; taskId: number; date: string; type: 'WORK' | 'LEAVE'; hours: number; summary: string; supportType?: string;
  projectRef: number; projectId?: string; projectName?: string; task: string; description?: string; startDate: string; dueDate: string; priority: string; taskStatus: TaskStatus;
  employeeId: string; employeeName: string; projectManager?: string; reportingManager?: string; assignedBy?: string; mine: boolean; files: TaskFile[];
  milestone?: string; activityType?: string; projectType?: string;
  /** Reporting manager's review of this update: Pending, Approved or Rejected (older entries: none). */
  reviewStatus?: 'Pending' | 'Approved' | 'Rejected' | null; reviewNote?: string; reviewedBy?: string; canApprove?: boolean;
  /** 'TASK' = an update on a project task; 'DSR' = a Daily Status Report entry (read-only here). */
  source?: 'TASK' | 'DSR';
}

interface DsrEntry {
  id: number; employeeId: string; employeeName: string; date: string; projectName?: string; projectId?: string; projectRef?: number;
  task?: string; summary?: string; hours?: string | number; status?: string; reportingManager?: string; projectManager?: string; assignedBy?: string; supportType?: string; projectType?: string;
}

/** A DSR entry shaped like a tracking entry, so both appear in Daily entries and the project totals. */
const fromDsr = (d: DsrEntry): TaskLog => ({
  id: -d.id, taskId: -1, date: d.date, type: 'WORK', hours: Number.parseFloat(String(d.hours ?? '0')) || 0, summary: d.summary ?? '',
  supportType: d.supportType, projectRef: d.projectRef ?? 0, projectId: d.projectId, projectName: d.projectName, task: d.task ?? 'DSR entry',
  startDate: '', dueDate: '', priority: '', taskStatus: (d.status || 'Submitted') as TaskStatus, employeeId: d.employeeId, employeeName: d.employeeName,
  projectManager: d.projectManager, reportingManager: d.reportingManager, assignedBy: d.assignedBy, projectType: d.projectType, mine: false, files: [], source: 'DSR',
});

export interface TaskProject {
  id: number; projectId?: string; projectName?: string; fullName?: string; projectManager?: string; milestonesJson?: string; status?: string;
  /** Name of the person who assigned (created) the project. */
  assignedBy?: string;
  startDate?: string; endDate?: string; taskCount: number;
  /** Milestones the delivery manager planned; for a project manager, only the ones given to them. */
  milestoneList?: TaskMilestone[];
}

export interface TaskMilestone { name: string; startDate?: string; endDate?: string; managers: string[]; deliverables?: string; status?: string; timeline?: string }

export interface TaskEmployee { employeeId: string; employeeName: string; designation?: string }
export interface PlannedActivity { projectRef: number; name: string; startDate?: string; endDate?: string }
export interface TaskOptions { projects: TaskProject[]; activities: PlannedActivity[]; employees: TaskEmployee[]; nightCutoff?: string; serverNow?: string }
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
  dsrEntries: async () => (await call(() => client.get<DsrEntry[]>('/dsr-entries'), 'Unable to load DSR entries.')).map(fromDsr),
  create: (body: { projectRef: number; activityType: 'Milestone' | 'Project'; milestone?: string; projectManager?: string; deliverable?: string; resourceLoading?: string; items: (TaskInput & { employeeId: string })[] }) =>
    call(() => client.post<{ created: number }>('', body), 'Unable to assign this task.'),
  update: (id: number, body: TaskInput & { status: TaskStatus }) => call(() => client.put<ProjectTask>(`/${id}`, body), 'Unable to save this task.'),
  remove: (id: number) => call(() => client.delete<void>(`/${id}`), 'Unable to delete this task.'),
  setStatus: (id: number, status: TaskStatus) => call(() => client.put<ProjectTask>(`/${id}/status`, { status }), 'Unable to change the status.'),
  approve: (id: number) => call(() => client.put<ProjectTask>(`/${id}/approve`), 'Unable to approve this task.'),
  reject: (id: number, reason: string) => call(() => client.put<ProjectTask>(`/${id}/reject`, { reason }), 'Unable to send this task back.'),
  /** Approves the employee's DSR entries on this task; they are approved in DSR and DSR Summary too. */
  approveDsr: (id: number) => call(() => client.put<ProjectTask>(`/${id}/approve-dsr`), 'Unable to approve these DSR entries.'),
  requestDm: (id: number, note: string) => call(() => client.put<ProjectTask>(`/${id}/request-dm`, { note }), 'Unable to send this to the delivery manager.'),
  dmApprove: (id: number, note: string) => call(() => client.put<ProjectTask>(`/${id}/dm-approve`, { note }), 'Unable to approve this completion.'),
  dmReject: (id: number, note: string) => call(() => client.put<ProjectTask>(`/${id}/dm-reject`, { note }), 'Unable to send this back.'),
  approveEntry: (logId: number) => call(() => client.put<{ dsrApproved?: number }>(`/logs/${logId}/approve`), 'Unable to approve this update.'),
  rejectEntry: (logId: number, reason: string) => call(() => client.put(`/logs/${logId}/reject`, { reason }), 'Unable to send this update back.'),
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
/** Current date and time in IST as "YYYY-MM-DD" and "HH:mm", whatever the browser's time zone. */
export function istNow() {
  const [date, time] = new Date().toLocaleString('sv-SE', { timeZone: 'Asia/Kolkata' }).split(' ');
  return { date, time: time.slice(0, 5) };
}
export const nextDay = (iso: string) => { const d = fromIso(iso); d.setDate(d.getDate() + 1); return toIso(d); };
/** "2026-12-23 21:05" → "23 Dec 2026, 09:05 PM". */
export const prettyStamp = (stamp?: string) => {
  if (!stamp) return '—';
  const [date, time = ''] = stamp.split(' ');
  const [h, m] = time.split(':').map(Number);
  return `${prettyDate(date)}${time ? `, ${String(((h + 11) % 12) + 1).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}` : ''}`;
};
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
/** The task's project is closed: it stays in the task rows (history) but leaves every project dropdown. */
export const projectClosed = (task: { projectStatus?: string }) => ['closed', 'completed'].includes((task.projectStatus ?? '').trim().toLowerCase());
export const isOverdue = (task: ProjectTask) => task.status !== 'Completed' && task.status !== 'Pending Approval' && task.dueDate < today();
export const statusTone = (status: string) => (status === 'Completed' ? 'success' : status === 'Pending Approval' ? 'violet' : status === 'In-Progress' ? 'warning' : 'info') as 'success' | 'warning' | 'info' | 'violet';
export const priorityTone = (priority: string) => (priority === 'High' ? 'danger' : priority === 'Low' ? 'neutral' : 'warning') as 'danger' | 'neutral' | 'warning';
export const PRIORITIES = ['Low', 'Medium', 'High'];
/** Which milestone or project activity a task belongs to, e.g. "Milestone: M1 - Design". */
export const activityLabel = (row: { milestone?: string; activityType?: string }) => (row.milestone ? `Milestone: ${row.milestone}` : row.activityType === 'Project' ? 'Project activity' : '');
export const projectLabel = (p: { projectId?: string; projectName?: string }) => [p.projectId, p.projectName].filter((v) => v?.trim()).join(' · ') || 'Project';
export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
const norm = (value?: string) => (value ?? '').trim().toLowerCase();
/** A DSR entry belongs to a task when it is the same employee, project (name or code) and task name. */
export const isDsrOfTask = (entry: TaskLog, task: ProjectTask) => entry.source === 'DSR'
  && norm(entry.employeeId) === norm(task.employeeId) && norm(entry.task) === norm(task.task)
  && [norm(task.projectName), norm(task.projectId)].filter(Boolean).includes(norm(entry.projectName));
