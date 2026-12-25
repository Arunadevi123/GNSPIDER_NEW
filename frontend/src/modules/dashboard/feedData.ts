import { CalendarDays, ClipboardList, FolderKanban, House, UserCog } from 'lucide-react';
import type { ActivityFeedRow, ProfileChangeRequest, WorkforceRecord } from '../../api/authApi';
import type { ProjectTask } from '../projectTasks/projectTaskApi';

/* One thing somebody did, turned into a sentence with a time. */
export interface FeedEvent { id: string; kind: 'leave' | 'wfh' | 'dsr' | 'profile' | 'project'; who: string; text: string; detail: string; at: Date; status?: string; path?: string }

export const KIND = {
  leave: { icon: CalendarDays, tone: 'var(--gn-warning)', label: 'Leave' },
  wfh: { icon: House, tone: 'var(--gn-primary)', label: 'WFH' },
  dsr: { icon: ClipboardList, tone: 'var(--gn-success)', label: 'DSR' },
  profile: { icon: UserCog, tone: 'var(--gn-accent)', label: 'Profile' },
  project: { icon: FolderKanban, tone: 'var(--gn-violet)', label: 'Project' },
} as const;

const s = (v: unknown) => String(v ?? '').trim();
const day = (v: unknown) => s(v).slice(0, 10);
const when = (v: unknown) => {
  // The API may send a timestamp as epoch milliseconds or as text.
  if (typeof v === 'number' || /^\d{11,}$/.test(s(v))) { const d = new Date(Number(v)); return Number.isNaN(d.getTime()) ? null : d; }
  const raw = s(v); if (!raw) return null; const d = new Date(raw.includes('T') || raw.length > 10 ? raw.replace(' ', 'T') : `${raw}T09:00:00`); return Number.isNaN(d.getTime()) ? null : d; };
const short = (iso: string) => (iso ? new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');
const range = (a: string, b: string) => (!b || a === b ? short(a) : `${short(a)} – ${short(b)}`);
export const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
export const statusWord = (st: string) => (/reject/i.test(st) ? 'rejected' : /pend/i.test(st) ? 'pending' : st ? 'approved' : '');

export function ago(d: Date, now = new Date()) {
  const mins = Math.round((now.getTime() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}

/** Builds the feed from the lists the dashboard already loads. `self` turns "Jai applied" into "You applied". */
export function buildFeed(input: { leaves: WorkforceRecord[]; wfh: WorkforceRecord[]; dsr: WorkforceRecord[]; profiles: ProfileChangeRequest[]; tasks?: ProjectTask[]; selfName?: string; leavePath: string; wfhPath: string; dsrPath: string }): FeedEvent[] {
  const me = (input.selfName ?? '').toLowerCase();
  const name = (n: string) => (n && n.toLowerCase() === me ? 'You' : n || 'Someone');
  const out: FeedEvent[] = [];
  input.leaves.forEach((r) => {
    const at = when(r.createdAt) ?? when(r.startDate); if (!at) return;
    const days = Number.parseFloat(s(r.numberOfDays)) || 0;
    out.push({ id: `l${r.id}`, kind: 'leave', who: s(r.employeeName), at, status: s(r.status), path: input.leavePath,
      text: `${name(s(r.employeeName))} applied ${s(r.leaveType).toLowerCase() || 'leave'}`,
      detail: `${range(day(r.startDate), day(r.endDate))}${days ? ` · ${days === 0.5 ? '½' : days} day${days === 1 ? '' : 's'}` : ''}` });
  });
  input.wfh.forEach((r) => {
    const at = when(r.createdAt) ?? when(r.startDate); if (!at) return;
    out.push({ id: `w${r.id}`, kind: 'wfh', who: s(r.employeeName), at, status: s(r.status), path: input.wfhPath,
      text: `${name(s(r.employeeName))} requested work from home`,
      detail: `${range(day(r.startDate), day(r.endDate))}${s(r.projectName) ? ` · ${s(r.projectName)}` : ''}` });
  });
  input.dsr.forEach((r) => {
    const at = when(r.createdDate) ?? when(r.date); if (!at) return;
    const hrs = Number.parseFloat(s(r.workHours)) || 0;
    out.push({ id: `d${r.id}`, kind: 'dsr', who: s(r.employeeName), at, status: s(r.status), path: input.dsrPath,
      text: `${name(s(r.employeeName))} submitted a DSR`,
      detail: `${short(day(r.date))}${s(r.project) ? ` · ${s(r.project)}` : ''}${hrs ? ` · ${hrs}h` : ''}` });
  });
  input.profiles.forEach((r) => {
    const at = when(r.submittedAt); if (!at) return;
    const n = Object.keys(r.changes ?? {}).length;
    out.push({ id: `p${r.id}`, kind: 'profile', who: s(r.employeeName), at, status: 'Pending', path: '/profile-change-approvals',
      text: `${name(s(r.employeeName))} asked to update their profile`, detail: `${n} field${n === 1 ? '' : 's'} to review` });
  });
  // Project tasks: who assigned what to whom, on which project.
  (input.tasks ?? []).forEach((t) => {
    const at = when(t.createdAt) ?? when(t.startDate); if (!at) return;
    const to = name(s(t.employeeName));
    const by = s(t.assignedBy) || s(t.projectManager) || 'A manager';
    const project = [s(t.projectId), s(t.projectName)].filter(Boolean).join(' · ');
    const activity = s(t.milestone) ? `Milestone ${s(t.milestone)}` : s(t.activityType) === 'Project' ? 'Project activity' : '';
    out.push({ id: `t${t.id}`, kind: 'project', who: by, at, path: '/project-tracking',
      status: t.status === 'Pending Approval' ? 'Pending' : t.status === 'Completed' ? 'Completed' : undefined,
      text: `${name(by)} assigned "${s(t.task)}" to ${to === 'You' ? 'you' : to}`,
      detail: [project, activity, t.dueDate ? `due ${short(day(t.dueDate))}` : ''].filter(Boolean).join(' · ') });
  });
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}


/** The company-wide feed from the server, as the same sentences: everyone sees what everyone did. */
export function feedFromServer(rows: ActivityFeedRow[], opts: { selfName?: string; leavePath: string; wfhPath: string; dsrPath: string; profilePath: string }): FeedEvent[] {
  const me = (opts.selfName ?? '').toLowerCase();
  const name = (n: string) => (n && n.toLowerCase() === me ? 'You' : n || 'Someone');
  return rows.map((r): FeedEvent | null => {
    const at = new Date(r.at); if (Number.isNaN(at.getTime())) return null;
    const who = s(r.who);
    if (r.kind === 'leave') {
      const days = Number.parseFloat(s(r.days)) || 0;
      return { id: `l${r.id}`, kind: 'leave', who, at, status: s(r.status), path: opts.leavePath,
        text: `${name(who)} applied ${s(r.leaveType).toLowerCase() || 'leave'}`,
        detail: `${range(day(r.startDate), day(r.endDate))}${days ? ` · ${days === 0.5 ? '½' : days} day${days === 1 ? '' : 's'}` : ''}` };
    }
    if (r.kind === 'wfh') return { id: `w${r.id}`, kind: 'wfh', who, at, status: s(r.status), path: opts.wfhPath,
      text: `${name(who)} requested work from home`, detail: `${range(day(r.startDate), day(r.endDate))}${s(r.project) ? ` · ${s(r.project)}` : ''}` };
    if (r.kind === 'dsr') {
      const hrs = Number.parseFloat(s(r.hours)) || 0;
      return { id: `d${r.id}`, kind: 'dsr', who, at, status: s(r.status), path: opts.dsrPath,
        text: `${name(who)} submitted a DSR`, detail: `${short(day(r.date))}${s(r.project) ? ` · ${s(r.project)}` : ''}${hrs ? ` · ${hrs}h` : ''}` };
    }
    if (r.kind === 'profile') {
      const n = Number(r.fields) || 0;
      return { id: `p${r.id}`, kind: 'profile', who, at, status: /approv/i.test(s(r.status)) ? 'Approved' : /reject/i.test(s(r.status)) ? 'Rejected' : 'Pending', path: opts.profilePath,
        text: `${name(who)} asked to update their profile`, detail: n ? `${n} field${n === 1 ? '' : 's'}` : '' };
    }
    const project = [s(r.projectId), s(r.project)].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ');
    const detail = [project, s(r.milestone) ? `Milestone ${s(r.milestone)}` : '', r.step === 'assigned' && r.dueDate ? `due ${short(day(r.dueDate))}` : ''].filter(Boolean).join(' · ');
    const to = name(s(r.employee));
    const text = r.step === 'finished' ? `${name(who)} finished "${s(r.task)}"`
      : r.step === 'closed' ? `${name(who)} closed "${s(r.task)}" for ${to === 'You' ? 'you' : to}`
        : `${name(who)} assigned "${s(r.task)}" to ${to === 'You' ? 'you' : to}`;
    return { id: `t${r.id}-${r.step ?? 'assigned'}`, kind: 'project', who, at, path: '/project-view-activity', text, detail,
      status: r.step === 'finished' ? 'Pending' : r.step === 'closed' ? 'Completed' : undefined };
  }).filter((e): e is FeedEvent => e !== null).sort((a, b) => b.at.getTime() - a.at.getTime());
}
