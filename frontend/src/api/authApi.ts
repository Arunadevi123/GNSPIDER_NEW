import axios, { type AxiosRequestConfig, type AxiosResponse } from 'axios';
import { withReadCache } from './readCache';
import { API_BASE_URL } from './baseUrl';
import type { AuthUser } from '../contexts/auth-context';
import type { UserRole } from '../config/navigation';

const client = withReadCache(axios.create({ baseURL: API_BASE_URL, withCredentials: true, headers: { 'Content-Type': 'application/json' } }));
const READ_CACHE_MS = 12_000;
const readCache = new Map<string, { expiresAt: number; promise: Promise<AxiosResponse<unknown>> }>();

function cachedGet<T>(url: string, config?: AxiosRequestConfig): Promise<AxiosResponse<T>> {
  const key = `${url}:${JSON.stringify(config?.params ?? {})}`;
  const cached = readCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.promise as Promise<AxiosResponse<T>>;
  if (cached) readCache.delete(key);

  const promise = client.request<T>({ ...config, url, method: 'get' });
  const entry = { expiresAt: Number.POSITIVE_INFINITY, promise: promise as Promise<AxiosResponse<unknown>> };
  readCache.set(key, entry);
  promise.then(() => { entry.expiresAt = Date.now() + READ_CACHE_MS; }).catch(() => {
    if (readCache.get(key) === entry) readCache.delete(key);
  });
  return promise;
}

client.interceptors.response.use((response) => {
  if (response.config.method && response.config.method.toLowerCase() !== 'get') readCache.clear();
  return response;
});

interface ApiErrorBody { message?: string; detail?: string; title?: string }

function messageFrom(error: unknown, fallback: string) {
  if (axios.isAxiosError<ApiErrorBody>(error)) return error.response?.data?.message ?? fallback;
  return fallback;
}

export const authApi = {
  async login(employeeId: string, password: string) {
    try {
      const response = await client.post<AuthUser>('/auth/login', { employeeId, password });
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to sign in. Check that the API is running.'));
    }
  },
  async currentUser() {
    const response = await client.get<AuthUser>('/auth/me');
    return response.data;
  },
  async switchRole(role: UserRole) {
    const response = await client.post<AuthUser>('/auth/switch-role', { role });
    return response.data;
  },
  async logout() {
    await client.post('/auth/logout');
  },
  async resetPassword(email: string, newPassword: string, confirmPassword: string) {
    try {
      const response = await client.post<{ message: string }>('/auth/password-reset', { email, newPassword, confirmPassword });
      return response.data.message;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to reset the password. Check that the API is running.'));
    }
  },
};

export interface CreateEmployeeRequest {
  employeeId: string;
  name: string;
  email: string;
  password: string;
  department: string;
  designation: string;
  location: string;
  role?: UserRole;
  /** Every role the account holds; the highest is the one they sign in with. */
  roles?: UserRole[];
  /** Name of the person they report to (employee_details.reporting_manager). */
  reportingManager?: string;
  /** yyyy-mm-dd; today when left out. */
  dateOfJoining?: string;
}

export interface CreatedEmployee {
  employeeId: string;
  name: string;
  email: string;
  role?: string;
  department: string;
  designation: string;
  location: string;
}

interface EmployeeDetailsRecord extends Record<string, unknown> {
  id: number;
  first_name?: string | null;
  last_name?: string | null;
  employee_id?: string | null;
  email_address?: string | null;
  phone_number?: string | null;
  job_title?: string | null;
  designation_name?: string | null;
  department?: string | null;
  work_location?: string | null;
  profile_image?: string | null;
}

function textField(record: EmployeeDetailsRecord, field: string) {
  const value = record[field];
  return value == null || String(value).toLowerCase() === 'undefined' ? '' : String(value);
}

function employeeDetailsRow(record: EmployeeDetailsRecord): EmployeeDetailsRow {
  const name = [textField(record, 'first_name'), textField(record, 'last_name')]
    .filter((part) => part && part.toLowerCase() !== 'undefined')
    .join(' ')
    .trim() || textField(record, 'name');
  return {
    ...record,
    id: Number(record.id),
    name,
    employeeId: textField(record, 'employeeId') || textField(record, 'employee_id'),
    email: textField(record, 'email') || textField(record, 'email_address'),
    contact: textField(record, 'contact') || textField(record, 'phone_number'),
    designation: textField(record, 'designation') || textField(record, 'designation_name') || textField(record, 'job_title'),
    image: textField(record, 'image') || textField(record, 'profile_image'),
  };
}

export const employeeApi = {
  async list() {
    const response = await cachedGet<EmployeeDetailsRecord[]>('/employees');
    return response.data.map((record) => {
      const profile = employeeDetailsRow(record);
      return {
        employeeId: profile.employeeId,
        name: profile.name,
        email: profile.email,
        role: 'EMPLOYEE',
        department: textField(record, 'department'),
        designation: profile.designation,
        location: textField(record, 'workLocation') || textField(record, 'work_location'),
      };
    });
  },
  async create(request: CreateEmployeeRequest) {
    try {
      const response = await client.post<CreatedEmployee>('/employees', request);
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to add the employee. Check that the API is running.'));
    }
  },
};

export interface EmployeeDetailsRow {
  id: number;
  name: string;
  employeeId: string;
  email: string;
  contact: string;
  designation: string;
  image: string;
  [field: string]: unknown;
}

export type EmployeeDetails = EmployeeDetailsRow & Record<string, unknown>;

export interface ReportingTeamMember {
  employeeId: string;
  employeeName: string;
  designation: string;
  projectName: string;
}

export interface ReportingStructure {
  managers: string[];
  selectedManager: string;
  reportsTo: string;
  reportsToDetails: ReportingTeamMember[];
  team: ReportingTeamMember[];
}

export interface ProfileChangeRequest {
  id: number;
  employeeId: string;
  employeeName: string;
  changes: Record<string, string>;
  currentValues: Record<string, string>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  submittedAt: string;
  reviewedAt?: string;
  reviewerName?: string;
  reviewComment?: string;
}

export const profileChangeRequestApi = {
  async listMine() {
    const response = await cachedGet<ProfileChangeRequest[]>('/employee-profile-change-requests/mine');
    return response.data;
  },
  async listPending() {
    const response = await cachedGet<ProfileChangeRequest[]>('/employee-profile-change-requests');
    return response.data;
  },
  async submit(changes: Record<string, string>) {
    const response = await client.post<ProfileChangeRequest>('/employee-profile-change-requests', { changes });
    return response.data;
  },
  async review(id: number, status: 'APPROVED' | 'REJECTED', reviewComment = '') {
    const response = await client.put<ProfileChangeRequest>(`/employee-profile-change-requests/${id}`, { status, reviewComment });
    return response.data;
  },
};

export const reportingStructureApi = {
  async get(manager?: string) {
    const response = await cachedGet<ReportingStructure>('/reporting-structure', {
      params: manager ? { manager } : {},
    });
    return response.data;
  },
};

export interface HolidayRecord {
  id: number;
  date: string;
  day: string;
  name: string;
  restricted: string;
  region: string;
}

/** One thing that happened in the company, for the dashboard's Live Activity (who, what, when; no private text). */
export interface ActivityFeedRow {
  id: number; kind: 'leave' | 'wfh' | 'dsr' | 'profile' | 'project'; who?: string; at: number; status?: string;
  leaveType?: string; startDate?: string; endDate?: string; days?: string | number; project?: string; projectId?: string;
  date?: string; hours?: string; fields?: number; step?: 'assigned' | 'finished' | 'closed'; task?: string; employee?: string;
  assignedBy?: string; milestone?: string; dueDate?: string;
}
export const activityFeedApi = {
  /** Never cached: the feed is meant to be live. */
  async list() {
    const response = await client.get<ActivityFeedRow[]>('/activity-feed');
    return response.data;
  },
};

/** A message waiting for the signed-in person: shown once in a popup when they open the portal. */
export interface LoginPopupRow { id: number; title: string; message?: string; path?: string; createdAt?: string }
export const popupApi = {
  async mine() {
    const response = await client.get<LoginPopupRow[]>('/popups');
    return response.data;
  },
  async markSeen() {
    await client.put('/popups/seen');
  },
};

export const holidayApi = {
  async list(year: number, region: string) {
    const response = await cachedGet<HolidayRecord[]>('/holidays', { params: { year, region } });
    return response.data;
  },
};

export const employeeDetailsApi = {
  async directory() {
    const response = await cachedGet<EmployeeDetailsRecord[]>('/employee-details/directory');
    return response.data.map(employeeDetailsRow);
  },
  async list() {
    const response = await cachedGet<EmployeeDetailsRecord[]>('/employee-details');
    return response.data.map(employeeDetailsRow);
  },
  async getById(recordId: number) {
    const response = await cachedGet<EmployeeDetails>(`/employee-details/${recordId}`);
    return response.data;
  },
  async getByEmployeeId(employeeId: string) {
    const response = await cachedGet<EmployeeDetails>(`/employee-details/by-employee/${encodeURIComponent(employeeId)}`);
    return response.data;
  },
  async markResigned(employeeId: string, lastWorkingDay: string) {
    try {
      await client.put(`/employee-details/by-employee/${encodeURIComponent(employeeId)}/exit`, { lastWorkingDay });
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to save the resignation.'), { cause: error });
    }
  },
  async markWorking(employeeId: string) {
    try {
      await client.delete(`/employee-details/by-employee/${encodeURIComponent(employeeId)}/exit`);
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to change this employee back to working.'), { cause: error });
    }
  },
  async update(recordId: number, changes: Record<string, string>) {
    try {
      const response = await client.put<EmployeeDetails>(`/employee-details/${recordId}`, changes);
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to save employee details.'));
    }
  },
};

export interface EmployeeDocumentInfo {
  fileName: string;
  contentType: string;
  uploadedAt: string;
}

export const employeeDocumentsApi = {
  async resume(employeeId?: string) {
    const response = await client.get<EmployeeDocumentInfo | null>('/employee-documents/resume', { params: employeeId ? { employeeId } : undefined });
    return response.data;
  },
  async uploadResume(file: File, employeeId?: string) {
    const form = new FormData();
    form.append('file', file);
    const response = await client.post<EmployeeDocumentInfo>('/employee-documents/resume', form, { params: employeeId ? { employeeId } : undefined, headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data;
  },
  async downloadResume(employeeId?: string) {
    const response = await client.get<Blob>('/employee-documents/resume/download', { params: employeeId ? { employeeId } : undefined, responseType: 'blob' });
    return response.data;
  },
  async template() {
    const response = await client.get<EmployeeDocumentInfo | null>('/employee-documents/template');
    return response.data;
  },
  async uploadTemplate(file: File) {
    const form = new FormData();
    form.append('file', file);
    const response = await client.post<EmployeeDocumentInfo>('/employee-documents/template', form, { headers: { 'Content-Type': 'multipart/form-data' } });
    return response.data;
  },
  async downloadTemplate() {
    const response = await client.get<Blob>('/employee-documents/template/download', { responseType: 'blob' });
    return response.data;
  },
};

export interface AssignedProject {
  id: number;
  projectId?: string;
  projectName?: string;
  projectManager?: string;
  customerName?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  engagementType?: string;
  projectType?: string;
  sowNumber?: string;
  fullName?: string;
  contactPerson?: string;
  phoneNumber?: string;
  emailAddress?: string;
  milestonesJson?: string;
  risksJson?: string;
  wfhEligible?: string;
  /** The day the project was created (yyyy-MM-dd). */
  createdOn?: string;
}

export interface ProjectPayload {
  projectId: string;
  projectName: string;
  customerName: string;
  projectManager: string;
  location: string;
  engagementType: string;
  status: string;
  projectType: string;
  sowNumber: string;
  fullName: string;
  startDate: string;
  endDate: string;
  contactPerson: string;
  phoneNumber: string;
  emailAddress: string;
  milestonesJson: string;
  risksJson: string;
  wfhEligible: string;
}

export interface ProjectTeamMember {
  employeeId?: string;
  employeeName?: string;
  designation?: string;
}

export interface ProjectExecutionActivity {
  milestoneNumber?: string;
  milestoneName?: string;
  activityId?: string;
  activity?: string;
  teamMember?: string;
  deliverable?: string;
  startDate?: string;
  endDate?: string;
  resourceLoading?: string;
  delay?: string;
  activityStatus?: string;
}

export interface ProjectExecutionPlan {
  id: number;
  projectId?: string;
  projectName?: string;
  startDate?: string;
  endDate?: string;
  projectManager?: string;
  milestones?: string;
  activities: ProjectExecutionActivity[];
}

export const projectApi = {
  async projectManagers() {
    const response = await cachedGet<{ employeeId: string; employeeName: string }[]>('/projects/project-managers');
    return response.data;
  },
  /** Projects linked to the signed-in person (all projects for admins). */
  async mine() {
    try {
      const response = await cachedGet<AssignedProject[]>('/projects/mine');
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to load your projects.'), { cause: error });
    }
  },
  async assigned() {
    try {
      const response = await cachedGet<AssignedProject[]>('/projects/assigned');
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to load projects.'), { cause: error });
    }
  },
  /** All projects (newest first) that any signed-in user may pick, including just-created ones. */
  async selectable() {
    const response = await cachedGet<AssignedProject[]>('/projects/selectable');
    return response.data;
  },
  async team(projectId: number) {
    const response = await cachedGet<ProjectTeamMember[]>(`/projects/${projectId}/team`);
    return response.data;
  },
  async executionPlan(projectId: number) {
    try {
      const response = await cachedGet<ProjectExecutionPlan>(`/projects/${projectId}/execution-plan`);
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to load the project execution plan.'));
    }
  },
  async saveExecutionPlan(projectId: number, activities: ProjectExecutionActivity[]) {
    try {
      const response = await client.put<ProjectExecutionPlan>(`/projects/${projectId}/execution-plan`, { activities });
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to save the project execution plan.'), { cause: error });
    }
  },
  async create(project: ProjectPayload) {
    try {
      const response = await client.post<AssignedProject>('/projects', project);
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to save the project. Check the backend response and required project details.'));
    }
  },
  async update(id: number, project: ProjectPayload) {
    try {
      const response = await client.put<AssignedProject>(`/projects/${id}`, project);
      return response.data;
    } catch (error) {
      throw new Error(messageFrom(error, 'Unable to save the project. Check the backend response and required project details.'));
    }
  },
  async delete(id: number) {
    await client.delete(`/projects/${id}`);
  },
};

export interface WorkforceRecord extends Record<string, unknown> {
  id: number;
  employeeId: string;
  employeeName: string;
  status?: string;
}

export type LegacyModule = 'announcements' | 'tickets' | 'referrals' | 'interview-process' | 'interview-feedback' | 'selected-candidates' | 'job-opportunities' | 'resource-requests' | 'performance' | 'release-notes' | 'onboarding';

export const legacyModuleApi = {
  async list<T extends Record<string, unknown> = Record<string, unknown>>(module: LegacyModule) {
    const response = await cachedGet<T[]>(`/legacy/${module}`);
    return response.data;
  },
  async create<T extends Record<string, unknown> = Record<string, unknown>>(module: LegacyModule, values: Record<string, string>) {
    const response = await client.post<T>(`/legacy/${module}`, values);
    return response.data;
  },
  async update<T extends Record<string, unknown> = Record<string, unknown>>(module: LegacyModule, id: number, values: Record<string, string>) {
    const response = await client.put<T>(`/legacy/${module}/${id}`, values);
    return response.data;
  },
  async assignTicket<T extends Record<string, unknown> = Record<string, unknown>>(id: number, employeeId: string) {
    const response = await client.put<T>(`/legacy/tickets/${id}/assign`, { employeeId });
    return response.data;
  },
  async updateTicketHrRemarks<T extends Record<string, unknown> = Record<string, unknown>>(id: number, hrRemarks: string) {
    const response = await client.put<T>('/legacy/tickets/' + id + '/hr-remarks', { hrRemarks });
    return response.data;
  },
  async solveTicket<T extends Record<string, unknown> = Record<string, unknown>>(id: number) {
    const response = await client.put<T>(`/legacy/tickets/${id}/solve`);
    return response.data;
  },
  async remove(module: LegacyModule, id: number) {
    await client.delete(`/legacy/${module}/${id}`);
  },
  async saveAnnouncements(values: Record<string, string>) {
    const response = await client.put<Record<string, unknown>>('/legacy/announcements', values);
    return response.data;
  },
};

export type DsrAttendanceStatus = 'PRESENT' | 'NOT_PUNCHED_IN' | 'LEAVE' | 'NOT_TRACKED';

export interface DsrFormOptions {
  projects: string[];
  tasks: string[];
  reportingManager: string;
  /** Hours worked that day from attendance; null when there is no punch-in. */
  attendanceHours?: number | null;
  /** PRESENT, NOT_PUNCHED_IN (today), LEAVE (no punch-in on an earlier day) or NOT_TRACKED (before automatic leave started). */
  attendanceStatus?: DsrAttendanceStatus;
  /** Hours this report gets: attendance (at most 9) less the person's other DSRs that day. */
  availableHours?: number | null;
  /** Most hours a DSR day can carry (9). */
  maxHours?: number;
}

export interface ResourceUtilizationRecord {
  project: string;
  employeeId: string;
  employeeName: string;
  reportMonth: string;
  daysReported: number;
  totalHours: number;
}

export interface DsrReminder {
  overdue: boolean;
  lastSubmitted: string;
  daysSinceSubmission: number | null;
  message: string;
}

export function getDsrReminderFromReports(records: WorkforceRecord[]): DsrReminder {
  const submittedDates = records
    .map((record) => String(record.createdDate || record.date || '').slice(0, 10))
    .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    .sort();
  const lastSubmitted = submittedDates[submittedDates.length - 1] ?? '';
  let daysSinceSubmission: number | null = null;
  if (lastSubmitted) {
    const [year, month, day] = lastSubmitted.split('-').map(Number);
    const lastUtc = Date.UTC(year, month - 1, day);
    const now = new Date();
    const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    daysSinceSubmission = Math.floor((todayUtc - lastUtc) / 86_400_000);
  }
  const overdue = daysSinceSubmission === null || daysSinceSubmission >= 7;
  return {
    overdue,
    lastSubmitted,
    daysSinceSubmission,
    message: overdue
      ? 'Your DSR is overdue. Submit your report now; DSRs must be submitted within 7 days.'
      : 'Your DSR is up to date.',
  };
}

export const workforceApi = {
  async leaveLopReport(month?: string) {
    const response = await cachedGet<Record<string, unknown>[]>('/workforce/leave-lop-report', month ? { params: { month } } : undefined);
    return response.data;
  },
  async attendance() {
    const response = await cachedGet<WorkforceRecord[]>('/workforce/attendance');
    return response.data;
  },
  async attendanceTracker() {
    const response = await cachedGet<WorkforceRecord[]>('/workforce/attendance-tracker');
    return response.data;
  },
  async dsr(month?: string) {
    const response = await cachedGet<WorkforceRecord[]>('/workforce/dsr', { params: month ? { month } : {} });
    return response.data;
  },
  async dsrTimesheetMonths() {
    const response = await client.get<{ month: string; entryCount: number; approvedCount: number }[]>('/workforce/dsr/timesheet/months');
    return response.data;
  },
  /** Monthly timesheet; by = 'task' or 'project' gives one sheet per project task or project (same format). */
  async exportDsrTimesheet(month: string, by?: 'daily' | 'task' | 'project') {
    try {
      const response = by
        ? await client.get<Blob>('/workforce/dsr/timesheet/view', { params: { month, by }, responseType: 'blob' })
        : await client.get<Blob>('/workforce/dsr/timesheet', { params: { month }, responseType: 'blob' });
      const disposition = String(response.headers['content-disposition'] ?? '');
      const filename = disposition.match(/filename="?([^";]+)"?/i)?.[1] ?? `timesheet-${month}.xlsx`;
      return { blob: response.data, filename };
    } catch (error) {
      let message = 'Unable to download this timesheet.';
      if (axios.isAxiosError(error)) {
        const payload = error.response?.data;
        if (payload instanceof Blob) {
          const text = await payload.text();
          try {
            const body = JSON.parse(text) as ApiErrorBody;
            message = body.message ?? body.detail ?? body.title ?? message;
          } catch {
            if (text.trim()) message = text.trim();
          }
        } else if (typeof payload === 'string' && payload.trim()) {
          message = payload.trim();
        }
        if (message === 'Unable to download this timesheet.' && error.response?.status) {
          message += ` (server returned ${error.response.status}).`;
        } else if (message === 'Unable to download this timesheet.' && !error.response) {
          message = 'The timesheet service is not reachable. Make sure the backend is running and try again.';
        }
      }
      throw new Error(message);
    }
  },
  async resourceUtilization(filters: { project?: string; fromDate?: string; toDate?: string; month?: string } = {}) {
    const response = await cachedGet<ResourceUtilizationRecord[]>('/workforce/resource-utilization', { params: filters });
    return response.data;
  },
  /** Projects (and the project's tasks) for a DSR on this date: a closed project shows only up to its closing month. */
  async dsrOptions(project?: string, date?: string) {
    const response = await cachedGet<DsrFormOptions>('/workforce/dsr/options', { params: { ...(project ? { project } : {}), ...(date ? { date } : {}) } });
    return response.data;
  },
  /** Attendance hours for one day, read fresh (not cached) so an open punch-in counts up to now. */
  async dsrAttendanceHours(date: string, reportId?: number) {
    const response = await client.get<DsrFormOptions>('/workforce/dsr/options', { params: { date, ...(reportId != null ? { reportId } : {}) } });
    return {
      hours: response.data.attendanceHours ?? null,
      available: response.data.availableHours ?? null,
      max: response.data.maxHours ?? 9,
      status: response.data.attendanceStatus ?? 'NOT_TRACKED',
    };
  },
  async submitDsr(body: Record<string, string>) {
    const response = await client.post<WorkforceRecord>('/workforce/dsr', body);
    return response.data;
  },
  async updateDsr(reportId: number, body: Record<string, string>) {
    const response = await client.put<WorkforceRecord>(`/workforce/dsr/${reportId}`, body);
    return response.data;
  },
  async deleteDsr(reportId: number) {
    await client.delete(`/workforce/dsr/${reportId}`);
  },
  async decideDsr(reportId: number, status: 'APPROVED' | 'REJECTED', reason = '') {
    const response = await client.put<WorkforceRecord>(`/workforce/dsr/${reportId}/decision`, { status, reason });
    return response.data;
  },
  async leaveRequests(month?: string) {
    const response = await cachedGet<WorkforceRecord[]>('/workforce/leave-requests', month ? { params: { month } } : undefined);
    return response.data;
  },
  async leaveBalances() {
    const response = await cachedGet<WorkforceRecord[]>('/workforce/leave-balances');
    return response.data;
  },
  async submitLeave(body: Record<string, string>) {
    const response = await client.post<WorkforceRecord>('/workforce/leave-requests', body);
    return response.data;
  },
  async updateLeave(requestId: number, body: Record<string, string>) {
    const response = await client.put<WorkforceRecord>(`/workforce/leave-requests/${requestId}`, body);
    return response.data;
  },
  async cancelLeave(requestId: number) {
    await client.delete(`/workforce/leave-requests/${requestId}`);
  },
  async wfhRequests() {
    const response = await cachedGet<WorkforceRecord[]>('/workforce/wfh-requests');
    return response.data;
  },
  async submitWfh(body: Record<string, string>) {
    const response = await client.post<WorkforceRecord>('/workforce/wfh-requests', body);
    return response.data;
  },
  async updateWfh(requestId: number, body: Record<string, string>) {
    const response = await client.put<WorkforceRecord>(`/workforce/wfh-requests/${requestId}`, body);
    return response.data;
  },
  async withdrawWfh(requestId: number) {
    await client.delete(`/workforce/wfh-requests/${requestId}`);
  },
  async decideLeave(requestId: number, status: 'APPROVED' | 'REJECTED', reason = '') {
    const response = await client.put<WorkforceRecord>(`/workforce/leave-requests/${requestId}/decision`, { status, reason });
    return response.data;
  },
  async decideWfh(requestId: number, status: 'APPROVED' | 'REJECTED', rejectReason = '') {
    const response = await client.put<WorkforceRecord>(`/workforce/wfh-requests/${requestId}/decision`, { status, rejectReason });
    return response.data;
  },
};
