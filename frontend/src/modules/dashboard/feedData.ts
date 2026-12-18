import { CalendarDays, ClipboardList, House, UserCog } from 'lucide-react';
import type { ProfileChangeRequest, WorkforceRecord } from '../../api/authApi';

/* One thing somebody did, turned into a sentence with a time. */
export interface FeedEvent { id: string; kind: 'leave' | 'wfh' | 'dsr' | 'profile'; who: string; text: string; detail: string; at: Date; status?: string; path?: string }

export const KIND = {
  leave: { icon: CalendarDays, tone: 'var(--gn-warning)', label: 'Leave' },
  wfh: { icon: House, tone: 'var(--gn-primary)', label: 'WFH' },
  dsr: { icon: ClipboardList, tone: 'var(--gn-success)', label: 'DSR' },
  profile: { icon: UserCog, tone: 'var(--gn-accent)', label: 'Profile' },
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
export function buildFeed(input: { leaves: WorkforceRecord[]; wfh: WorkforceRecord[]; dsr: WorkforceRecord[]; profiles: ProfileChangeRequest[]; selfName?: string; leavePath: string; wfhPath: string; dsrPath: string }): FeedEvent[] {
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
  return out.sort((a, b) => b.at.getTime() - a.at.getTime());
}

