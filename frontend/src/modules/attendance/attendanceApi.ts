import axios from 'axios';
import { withReadCache } from '../../api/readCache';
import { API_BASE_URL } from '../../api/baseUrl';

/* Shared client + helpers for the Attendance module (talks to /api/attendance). */
const client = withReadCache(axios.create({ baseURL: `${API_BASE_URL}/attendance`, withCredentials: true, headers: { 'Content-Type': 'application/json' } }));

function errorText(error: unknown, fallback: string) {
  if (axios.isAxiosError<{ message?: string }>(error)) return error.response?.data?.message ?? fallback;
  return error instanceof Error ? error.message : fallback;
}

async function call<T>(run: () => Promise<{ data: T }>, fallback: string): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    throw new Error(errorText(error, fallback), { cause: error });
  }
}

export type WorkMode = 'Office' | 'Onsite' | 'WFH';

export interface RequestInfo {
  loginTime?: string; logoutTime?: string; reason?: string; mode?: string; location?: string;
  previousStatus?: string; previousLogin?: string; previousLogout?: string;
  requestedAt?: string; decision?: 'PENDING' | 'APPROVED' | 'REJECTED'; decisionRemark?: string; decidedBy?: string; decidedAt?: string; legacy?: boolean;
}

export interface AttendanceRow {
  id: number; employeeId: string; employeeName: string; date: string;
  loginTime?: string; logoutTime?: string; workHours?: string; mode?: string; location?: string; note?: string;
  checkInGps?: string; checkOutLocation?: string; checkOutGps?: string; checkInAddress?: string; checkOutAddress?: string;
  status?: string; editCount?: string; changeLog?: string; minutes?: number; late?: boolean; weekday?: string; dayStatus: string;
  requestInfo?: RequestInfo; canDecide?: boolean;
}

export interface Settings { fullDayHours: number; halfDayHours: number; autoPunchOutHours?: number; lateAfter: string; timezone: string; today: string; serverTime: string }
export interface LatePattern { count: number; topWeekday?: string; byWeekday?: Record<string, number>; message: string }

export interface MyAttendance {
  profile: { employeeId: string; name: string; designation?: string };
  month: string; today?: AttendanceRow; log: AttendanceRow[]; missedPunchOut?: AttendanceRow; latePattern: LatePattern;
  defaults: { location?: string; mode?: string; locations?: string[] }; settings: Settings;
  counters: { openTasks: number; openTickets: number; pendingLeaves: number; profileStatus: string };
  birthdays: Birthday[];
}

export interface Birthday { employeeId: string; name: string; designation?: string; location?: string; date: string; daysUntil: number }

/* One thought per day for the hero banner. */
const QUOTES = [
  'Quality is not an act, it is a habit.', 'Small daily improvements lead to stunning results.', 'Done is better than perfect — then make it better.',
  'Clarity first, speed second.', 'Great teams are built one honest update at a time.', 'Focus on the next right step.',
  'Measure twice, ship once.', 'Own the outcome, not just the task.', 'Consistency beats intensity.', 'Ask early, learn fast.',
];
export const quoteOfDay = (iso: string) => QUOTES[Math.floor(new Date(`${iso}T00:00:00`).getTime() / 86_400_000) % QUOTES.length];

export interface TrackerPerson {
  employeeId: string; employeeName: string; designation?: string; location?: string; mode?: string; checkInGps?: string; checkOutLocation?: string; checkOutGps?: string; checkInAddress?: string; checkOutAddress?: string;
  loginTime?: string; logoutTime?: string; late: boolean; missedPunchOuts30: number; status: string; minutes?: number;
}
export interface Tracker { date: string; isToday: boolean; weekend: boolean; people: TrackerPerson[]; settings: Settings }

export interface SummaryPerson {
  employeeId: string; employeeName: string; designation?: string;
  /** Where they worked from most this month (else their profile location); every place used is in locations. */
  location?: string; locations?: string[]; daysRecorded: number; present: number; halfDay: number; absent: number;
  office: number; onsite: number; wfh: number; lateDays: number; lateInsight: string; missedPunchOut: number; pending: number; totalMinutes: number; avgMinutes: number;
}
export interface Summary { month: string; people: SummaryPerson[]; settings: Settings }
export interface StaffMember { employeeId: string; name: string; designation?: string; location?: string }

export interface RecordInput { employeeId?: string; employeeName?: string; date: string; mode: string; loginTime: string; logoutTime?: string; location: string; note?: string }

/** The device position as "latitude,longitude,accuracy", or undefined if it is blocked, unavailable or slow. Browsers give it only on HTTPS or localhost. */
export function readGps(): Promise<string | undefined> {
  if (!window.isSecureContext || !navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    // The browser's own timeout does not run while its permission question is open.
    const giveUp = window.setTimeout(() => resolve(undefined), 20_000);
    const finish = (value?: string) => { window.clearTimeout(giveUp); resolve(value); };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => finish(`${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)},${Math.round(coords.accuracy)}`),
      () => finish(), { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 });
  });
}

export const attendanceApi = {
  me: (month?: string) => call(() => client.get<MyAttendance>('/me', { params: month ? { month } : {} }), 'Unable to load your attendance.'),
  punchIn: (body: { mode: WorkMode; location: string; gps?: string; note?: string }) => call(() => client.post<AttendanceRow>('/punch-in', body), 'Unable to punch in.'),
  punchOut: (body: { location: string; gps?: string; note?: string }) => call(() => client.post<AttendanceRow>('/punch-out', body), 'Unable to punch out.'),
  requests: () => call(() => client.get<AttendanceRow[]>('/requests'), 'Unable to load attendance requests.'),
  createRequest: (body: { date: string; loginTime: string; logoutTime: string; reason: string; mode?: string; location?: string }) =>
    call(() => client.post<AttendanceRow>('/requests', body), 'Unable to send the request.'),
  decide: (id: number, decision: 'APPROVED' | 'REJECTED', remark: string) =>
    call(() => client.put<AttendanceRow>(`/requests/${id}/decision`, { decision, remark }), 'Unable to save the decision.'),
  address: (gps: string) => call(() => client.get<{ address?: string }>('/address', { params: { gps } }), 'Unable to find the address.'),
  tracker: (date?: string) => call(() => client.get<Tracker>('/tracker', { params: date ? { date } : {} }), 'Unable to load the live tracker.'),
  summary: (month: string) => call(() => client.get<Summary>('/summary', { params: { month } }), 'Unable to load the summary.'),
  async exportSummary(month: string) {
    const blob = await call(() => client.get<Blob>('/summary/export', { params: { month }, responseType: 'blob' }), 'Unable to export the summary.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `attendance-summary-${month}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
  employees: () => call(() => client.get<StaffMember[]>('/employees'), 'Unable to load employees.'),
  records: (params: { from?: string; to?: string; employeeId?: string }) => call(() => client.get<AttendanceRow[]>('/records', { params }), 'Unable to load attendance records.'),
  addRecord: (body: RecordInput) => call(() => client.post<AttendanceRow>('/records', body), 'Unable to save the punch.'),
  updateRecord: (id: number, body: RecordInput) => call(() => client.put<AttendanceRow>(`/records/${id}`, body), 'Unable to save the timing.'),
  deleteRecord: (id: number) => call(() => client.delete(`/records/${id}`), 'Unable to delete the record.'),
};

/* ---------- Formatting helpers ---------- */
export const MODES: { value: WorkMode; label: string; hint: string }[] = [
  { value: 'Office', label: 'Office', hint: 'At a GenNext office' },
  { value: 'Onsite', label: 'Client / Onsite', hint: 'At a customer site' },
  { value: 'WFH', label: 'WFH', hint: 'Working from home' },
];

export const modeTone = (mode?: string) => (mode === 'WFH' ? 'var(--gn-violet)' : mode === 'Onsite' ? 'var(--gn-warning)' : 'var(--gn-info)');

/** "09:28:00" → "09:28 am". */
export function time12(value?: string | null) {
  if (!value) return '—';
  const [h, m] = value.split(':').map(Number);
  if (Number.isNaN(h)) return '—';
  const suffix = h >= 12 ? 'pm' : 'am';
  return `${String(h % 12 || 12).padStart(2, '0')}:${String(m || 0).padStart(2, '0')} ${suffix}`;
}

/** 553 → "9h 13m". */
export function duration(minutes?: number | null) {
  if (minutes == null) return '—';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** "HH:MM" from "HH:MM:SS" for <input type="time">. */
export const hhmm = (value?: string | null) => (value ? value.slice(0, 5) : '');

export function istNow() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}:${parts.second}`, seconds: Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second) };
}

export function secondsOf(value?: string | null) {
  if (!value) return 0;
  const [h, m, s] = value.split(':').map(Number);
  return (h || 0) * 3600 + (m || 0) * 60 + (s || 0);
}

export const clock = (seconds: number) => [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map((n) => String(Math.max(0, n)).padStart(2, '0')).join(':');

export function prettyDate(iso: string, withYear = true) {
  if (!iso) return '—';
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
}

export const monthName = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

export function shiftMonth(ym: string, delta: number) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'violet' {
  switch (status) {
    case 'Present': case 'Working': case 'Approved': return 'success';
    case 'Half Day': case 'Request Pending': case 'Pending': return 'warning';
    case 'Absent': case 'Missed Punch-out': case 'No Punch-out': case 'Rejected': return 'danger';
    case 'Logged Out': return 'info';
    default: return 'neutral';
  }
}
