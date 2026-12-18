import { useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react';
import { Alert, Box, Button, Tooltip, Typography } from '@mui/material';
import {
  Activity, AlarmClock, ArrowRight, BriefcaseBusiness, CalendarDays, CalendarHeart, CircleCheck, ClipboardCheck,
  FileText, FolderKanban, History, Hourglass, Lightbulb, Megaphone, NotebookText, Pin, Plane, TicketCheck, TrendingUp,
  UserRoundX, UsersRound, type LucideIcon,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/useAuth';
import { employeeDocumentsApi, getDsrReminderFromReports, holidayApi, profileChangeRequestApi, projectApi, workforceApi, type DsrReminder, type HolidayRecord, type WorkforceRecord } from '../../api/authApi';
import { readRecentPaths, useNavItems } from '../../contexts/nav-context';
import ActivityFeed from './ActivityFeed';
import { buildFeed } from './feedData';
import type { ProfileChangeRequest } from '../../api/authApi';
import { flattenNavigation } from '../../config/navigation';
import { iconRegistry } from '../../config/icons';
import { firstName, roleLabel } from '../../components/layout/userDisplay';
import { togglePin, usePins } from '../../contexts/ui-context';
import { NameCell } from '../../components/ui/StatusChip';

type DashboardTile = { title: string; icon: LucideIcon; path: string };

function getResumeReminder(uploadedAt: string): string | null {
  const uploaded = new Date(uploadedAt);
  const addMonths = (months: number) => {
    const date = new Date(uploaded);
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + months);
    date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
    return date;
  };
  const reminderDate = addMonths(2);
  const dueDate = addMonths(3);
  const today = new Date();
  if (today >= dueDate) return `Your resume update is due. Please upload your new resume.`;
  if (today >= reminderDate) return `One month left to update your resume. Please upload the latest version by ${dueDate.toLocaleDateString()}.`;
  return null;
}

const adminTiles: DashboardTile[] = [
  { title: 'Employee Details', icon: UsersRound, path: '/employees' },
  { title: 'Leave Request', icon: Plane, path: '/leave-approvals' },
  { title: 'WFH Request', icon: BriefcaseBusiness, path: '/wfh-approvals' },
  { title: 'DSR', icon: FileText, path: '/reports' },
  { title: 'Leave Balance Report', icon: CalendarDays, path: '/balance-leaves' },
  { title: 'DSR Summary', icon: ClipboardCheck, path: '/dsr-summary' },
  { title: 'Leave / LOP Report', icon: CalendarDays, path: '/leave-lop' },
  { title: 'Ticket Request', icon: TicketCheck, path: '/tickets' },
  { title: 'Ticket Summary', icon: TicketCheck, path: '/ticket-summary' },
  { title: 'Announcements', icon: Megaphone, path: '/announcements' },
  { title: 'PMS', icon: Activity, path: '/performance' },
];

const employeeTiles: DashboardTile[] = [
  { title: 'My Profile', icon: UsersRound, path: '/profile' },
  { title: 'Projects', icon: FolderKanban, path: '/projects' },
  { title: 'Apply Leave', icon: Plane, path: '/leave' },
  { title: 'WFH', icon: BriefcaseBusiness, path: '/wfh-request' },
  { title: 'Leave Summary', icon: CalendarDays, path: '/leave-summary' },
  { title: 'DSR Summary', icon: ClipboardCheck, path: '/dsr-summary' },
  { title: 'Daily Status Report', icon: FileText, path: '/reports' },
  { title: 'Create Ticket', icon: TicketCheck, path: '/create-ticket' },
  { title: 'Ticket Request', icon: TicketCheck, path: '/tickets' },
  { title: 'Ticket Summary', icon: TicketCheck, path: '/ticket-summary' },
  { title: 'PMS', icon: Activity, path: '/performance' },
  { title: 'My Attendance', icon: CalendarDays, path: '/attendance' },
  { title: 'Policies', icon: NotebookText, path: '/policies' },
  { title: 'Release Notes', icon: NotebookText, path: '/settings' },
  { title: 'Resource Request', icon: BriefcaseBusiness, path: '/resource-request' },
  { title: 'Recruitment Report', icon: FileText, path: '/recruitment-report' },
  { title: 'Employee Info', icon: UsersRound, path: '/employees' },
];

const deliveryManagerTiles: DashboardTile[] = [
  { title: 'Leave Request', icon: Plane, path: '/leave-approvals' },
  { title: 'WFH Request', icon: BriefcaseBusiness, path: '/wfh-approvals' },
  { title: 'Projects', icon: FolderKanban, path: '/projects' },
  { title: 'Resource Utilization', icon: Activity, path: '/project-utilization' },
  { title: 'Daily Status Report', icon: FileText, path: '/reports' },
  { title: 'DSR Review', icon: FileText, path: '/dsr' },
  { title: 'Daily Summary', icon: ClipboardCheck, path: '/dsr-summary' },
  { title: 'Recruitment Process', icon: UsersRound, path: '/recruitment' },
  { title: 'Resource Request', icon: BriefcaseBusiness, path: '/resource-request' },
  { title: 'Recruitment Report', icon: FileText, path: '/recruitment-report' },
  { title: 'Ticket Request', icon: TicketCheck, path: '/tickets' },
  { title: 'Announcements', icon: Megaphone, path: '/announcements' },
];

const projectManagerTiles: DashboardTile[] = [
  { title: 'Projects', icon: FolderKanban, path: '/projects' },
  { title: 'Resource Utilization', icon: Activity, path: '/project-utilization' },
  { title: 'Daily Status Report', icon: FileText, path: '/reports' },
  { title: 'Daily Summary', icon: ClipboardCheck, path: '/dsr-summary' },
  { title: 'Recruitment Process', icon: UsersRound, path: '/recruitment' },
  { title: 'Raise Request', icon: BriefcaseBusiness, path: '/resource-request' },
  { title: 'Resource Request', icon: UsersRound, path: '/job-opportunity' },
  { title: 'Recruitment Report', icon: FileText, path: '/recruitment-report' },
  { title: 'Announcements', icon: Megaphone, path: '/announcements' },
];

const hrTiles: DashboardTile[] = [
  { title: 'Profile Change Approvals', icon: ClipboardCheck, path: '/profile-change-approvals' },
  { title: 'Apply Leave', icon: Plane, path: '/leave' },
  { title: 'Leave / LOP Report', icon: CalendarDays, path: '/leave-lop' },
  { title: 'Leave Summary', icon: CalendarDays, path: '/leave-summary' },
  { title: 'WFH', icon: BriefcaseBusiness, path: '/wfh-request' },
  { title: 'Ticket Request', icon: TicketCheck, path: '/tickets' },
  { title: 'Ticket Summary', icon: TicketCheck, path: '/ticket-summary' },
];

const descriptions: Record<string, string> = {
  '/employees': 'Browse the employee directory',
  '/profile': 'View and update your details',
  '/projects': 'Projects you are part of',
  '/leave': 'Apply for leave in seconds',
  '/leave-approvals': 'Approve or reject team leave',
  '/wfh-approvals': 'Approve or reject WFH requests',
  '/wfh-request': 'Request work from home',
  '/leave-summary': 'Your leave history & balance',
  '/dsr-summary': 'Daily status at a glance',
  '/reports': "Log today's work",
  '/dsr': 'Review team submissions',
  '/create-ticket': 'Raise an IT / HR ticket',
  '/tickets': 'View your ticket requests',
  '/ticket-summary': 'Track your open tickets',
  '/performance': 'Goals & performance reviews',
  '/attendance': 'Attendance requests & log',
  '/policies': 'Company policies and guidance',
  '/announcements': 'Company news & policies',
  '/settings': "What's new in GNSpider",
  '/resource-request': 'Request new resources',
  '/recruitment-report': 'Hiring pipeline report',
  '/recruitment': 'Manage the hiring process',
  '/job-opportunity': 'Open resource requests',
  '/project-utilization': 'Team allocation & hours',
  '/balance-leaves': 'Leave balances by employee',
  '/leave-lop': 'Leave & loss-of-pay report',
  '/profile-change-approvals': 'Pending profile updates',
};

/** Accent palette cycled across tiles: [fg, soft bg]. */
const accents: [string, string][] = [1, 2, 3, 4, 5, 6].map((i) => [`var(--gn-t${i})`, `color-mix(in srgb, var(--gn-t${i}) 13%, transparent)`]);

function greeting(hour: number) {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}


/* ---------------- helpers ---------------- */
const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86400000);
const statusOf = (r: WorkforceRecord) => String(r.status ?? '').toLowerCase();
const isPending = (r: WorkforceRecord) => statusOf(r).includes('pend');
const isApproved = (r: WorkforceRecord) => statusOf(r).includes('approv');
const isRejected = (r: WorkforceRecord) => statusOf(r).includes('reject') || statusOf(r).includes('cancel');

const bento = { position: 'relative', overflow: 'hidden', p: { xs: 2, sm: 2.6 }, borderRadius: '26px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow-sm)' } as const;
const label = { fontSize: 12, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gn-text-3)', display: 'flex', alignItems: 'center', gap: 0.8 } as const;

/** Ring showing how much of the 9:00-18:00 workday has passed. */
function DayRing({ now }: { now: Date }) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const pct = Math.max(0, Math.min(1, (minutes - 540) / 540));
  const r = 70; const c = 2 * Math.PI * r;
  const ticks = Array.from({ length: 36 }, (_, i) => i);
  return (
    <Box sx={{ position: 'relative', width: 180, height: 180, flexShrink: 0 }}>
      <svg width="180" height="180" viewBox="0 0 180 180">
        <defs>
          <linearGradient id="gnRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: 'var(--gn-g1)' }} /><stop offset=".55" style={{ stopColor: 'var(--gn-g2)' }} /><stop offset="1" style={{ stopColor: 'var(--gn-g3)' }} /></linearGradient>
        </defs>
        {ticks.map((i) => {
          const a = (i / 36) * Math.PI * 2 - Math.PI / 2;
          return <line key={i} x1={90 + Math.cos(a) * 84} y1={90 + Math.sin(a) * 84} x2={90 + Math.cos(a) * (i % 9 === 0 ? 76 : 80)} y2={90 + Math.sin(a) * (i % 9 === 0 ? 76 : 80)} stroke="var(--gn-border-strong)" strokeWidth={i % 9 === 0 ? 2 : 1} />;
        })}
        <circle cx="90" cy="90" r={r} fill="none" stroke="var(--gn-surface-3)" strokeWidth="12" />
        <circle cx="90" cy="90" r={r} fill="none" stroke="url(#gnRing)" strokeWidth="12" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} transform="rotate(-90 90 90)" style={{ transition: 'stroke-dashoffset 1s ease' }} />
        {pct > 0 && pct < 1 && <circle cx={90 + Math.cos(pct * Math.PI * 2 - Math.PI / 2) * r} cy={90 + Math.sin(pct * Math.PI * 2 - Math.PI / 2) * r} r="9" fill="#fff" stroke="var(--gn-g2)" strokeWidth="4" />}
      </svg>
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
        <Box>
          <Typography sx={{ fontSize: 30, fontWeight: 800, letterSpacing: '-0.04em', lineHeight: 1, color: 'var(--gn-text)', fontVariantNumeric: 'tabular-nums' }}>{now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}</Typography>
          <Typography sx={{ mt: 0.6, fontSize: 11.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>{pct <= 0 ? 'Workday not started' : pct >= 1 ? 'Workday complete' : `${Math.round(pct * 100)}% of workday`}</Typography>
        </Box>
      </Box>
    </Box>
  );
}

/** Donut of approved / pending / rejected. */
function StatusDonut({ approved, pending, rejected }: { approved: number; pending: number; rejected: number }) {
  const total = approved + pending + rejected;
  const parts = [
    { label: 'Approved', value: approved, color: 'var(--gn-success)' },
    { label: 'Pending', value: pending, color: 'var(--gn-warning)' },
    { label: 'Rejected', value: rejected, color: 'var(--gn-danger)' },
  ];
  const r = 52; const c = 2 * Math.PI * r;
  let offset = 0;
  const [hover, setHover] = useState<number | null>(null);
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 2.5, flexWrap: 'wrap' }}>
      <Box sx={{ position: 'relative', width: 140, height: 140 }}>
        <svg width="140" height="140" viewBox="0 0 140 140" style={{ transform: 'rotate(-90deg)' }}>
          <circle cx="70" cy="70" r={r} fill="none" stroke="var(--gn-surface-3)" strokeWidth="16" />
          {total > 0 && parts.map((p, i) => {
            const len = (p.value / total) * c;
            const el = <circle key={p.label} cx="70" cy="70" r={r} fill="none" stroke={p.color} strokeWidth={hover === i ? 20 : 16} strokeDasharray={`${Math.max(0, len - 3)} ${c}`} strokeDashoffset={-offset} style={{ transition: 'stroke-width .2s', cursor: 'pointer' }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />;
            offset += len;
            return el;
          })}
        </svg>
        <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          <Box>
            <Typography sx={{ fontSize: 26, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1, color: 'var(--gn-text)' }}>{hover !== null ? parts[hover].value : total}</Typography>
            <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gn-text-3)' }}>{hover !== null ? parts[hover].label : 'requests'}</Typography>
          </Box>
        </Box>
      </Box>
      <Box sx={{ display: 'grid', gap: 1.1, flex: 1, minWidth: 140 }}>
        {parts.map((p, i) => (
          <Box key={p.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} sx={{ display: 'flex', alignItems: 'center', gap: 1, cursor: 'default' }}>
            <Box sx={{ width: 10, height: 10, borderRadius: '3px', bgcolor: p.color }} />
            <Typography sx={{ flex: 1, fontSize: 13.5, fontWeight: 650, color: 'var(--gn-text-2)' }}>{p.label}</Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 800, color: 'var(--gn-text)' }}>{p.value}</Typography>
            <Typography sx={{ width: 40, textAlign: 'right', fontSize: 12, fontWeight: 700, color: 'var(--gn-text-muted)' }}>{total ? Math.round((p.value / total) * 100) : 0}%</Typography>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

/** Last six months of leave requests as bars. */
function TrendBars({ data }: { data: { key: string; label: string; value: number; current: boolean }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: { xs: 1, sm: 1.6 }, height: 230, pt: 2 }}>
      {data.map((d, i) => (
        <Tooltip key={d.key} title={`${d.label}: ${d.value} request${d.value === 1 ? '' : 's'}`} placement="top">
          <Box sx={{ flex: 1, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center', gap: 0.8, cursor: 'default', '&:hover .gn-bar': { filter: 'brightness(1.12)', transform: 'scaleY(1.03)' } }}>
            <Typography sx={{ fontSize: 12, fontWeight: 800, color: d.current ? 'var(--gn-side-active-text)' : 'var(--gn-text-3)' }}>{d.value}</Typography>
            <Box className="gn-bar" sx={{
              width: '100%', maxWidth: 46, height: `${Math.max(4, (d.value / max) * 100)}%`, borderRadius: '12px 12px 6px 6px', transformOrigin: 'bottom',
              background: d.current ? 'var(--gn-gradient)' : 'color-mix(in srgb, var(--gn-primary) 50%, var(--gn-surface-3))',
              boxShadow: d.current ? 'var(--gn-shadow-primary)' : 'none',
              animation: 'gn-grow .7s cubic-bezier(.2,.8,.2,1) both', animationDelay: `${i * 70}ms`, transition: 'filter .2s, transform .2s',
              '@keyframes gn-grow': { from: { transform: 'scaleY(0)' }, to: { transform: 'scaleY(1)' } },
            }} />
            <Typography sx={{ fontSize: 12, fontWeight: 700, color: d.current ? 'var(--gn-text)' : 'var(--gn-text-muted)' }}>{d.label}</Typography>
          </Box>
        </Tooltip>
      ))}
    </Box>
  );
}

function MonthCalendar({ today, holidays, onOpen }: { today: Date; holidays: HolidayRecord[]; onOpen?: () => void }) {
  const year = today.getFullYear(); const month = today.getMonth();
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const holidayMap = new Map(holidays.filter((h) => parseDay(h.date).getMonth() === month && parseDay(h.date).getFullYear() === year).map((h) => [parseDay(h.date).getDate(), h.name]));
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  return (
    <Box>
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 0.5, textAlign: 'center' }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <Typography key={`${d}${i}`} sx={{ fontSize: 11, fontWeight: 800, color: 'var(--gn-text-muted)', py: 0.4 }}>{d}</Typography>)}
        {cells.map((day, i) => {
          const isToday = day === today.getDate();
          const holiday = day ? holidayMap.get(day) : undefined;
          const weekend = i % 7 === 0 || i % 7 === 6;
          const cell = (
            <Box key={i} onClick={holiday ? onOpen : undefined} sx={{
              position: 'relative', aspectRatio: '1', display: 'grid', placeItems: 'center', borderRadius: '10px', fontSize: 12.5, fontWeight: isToday || holiday ? 800 : 600, cursor: holiday ? 'pointer' : 'default',
              color: isToday ? '#fff' : !day ? 'transparent' : holiday ? 'var(--gn-pink)' : weekend ? 'var(--gn-text-muted)' : 'var(--gn-text-2)',
              background: isToday ? 'var(--gn-gradient)' : holiday ? 'color-mix(in srgb, var(--gn-pink) 12%, transparent)' : 'transparent',
              transition: 'background-color .15s', '&:hover': day && !isToday ? { bgcolor: 'var(--gn-surface-hover)' } : undefined,
            }}>
              {day ?? '.'}
              {holiday && !isToday && <Box sx={{ position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: '50%', bgcolor: 'var(--gn-pink)' }} />}
            </Box>
          );
          return holiday ? <Tooltip key={i} title={holiday}>{cell}</Tooltip> : cell;
        })}
      </Box>
    </Box>
  );
}

interface Insight { key: string; icon: LucideIcon; tone: string; title: ReactNode; detail: ReactNode; action?: { label: string; path: string }; extra?: ReactNode }

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const navItems = useNavItems();
  const pins = usePins();
  const [now, setNow] = useState(() => new Date());
  const [leaves, setLeaves] = useState<WorkforceRecord[] | null>(null);
  const [dsrReminder, setDsrReminder] = useState<DsrReminder | null>(null);
  const [pendingDsr, setPendingDsr] = useState<number | null>(null);
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [wfhPending, setWfhPending] = useState<number | null>(null);
  const [wfhRows, setWfhRows] = useState<WorkforceRecord[]>([]);
  const [dsrRows, setDsrRows] = useState<WorkforceRecord[]>([]);
  const [profileRows, setProfileRows] = useState<ProfileChangeRequest[]>([]);
  const [profilePending, setProfilePending] = useState<number | null>(null);
  const [overdueProjects, setOverdueProjects] = useState<number | null>(null);
  const [balance, setBalance] = useState<{ casual: number; sick: number } | null>(null);
  const [resumeReminder, setResumeReminder] = useState<string | null>(null);

  const role = user?.role ?? 'EMPLOYEE';
  const isManager = role === 'MANAGER' || role === 'TEAM_MANAGER' || role === 'PROJECT_MANAGER';

  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 30_000); return () => window.clearInterval(t); }, []);
  useEffect(() => {
    if (role !== 'EMPLOYEE') return;
    employeeDocumentsApi.resume().then((resume) => setResumeReminder(resume?.uploadedAt ? getResumeReminder(resume.uploadedAt) : null)).catch(() => setResumeReminder(null));
  }, [role]);
  useEffect(() => {
    workforceApi.leaveRequests().then(setLeaves).catch(() => setLeaves([]));
    workforceApi.dsr().then((rows) => {
      setDsrRows(rows);
      if (role === 'EMPLOYEE') setDsrReminder(getDsrReminderFromReports(rows));
      else setPendingDsr(rows.filter((row) => { const s = String(row.status ?? '').trim().toLowerCase(); return s !== '' && !s.startsWith('approved') && !s.startsWith('rejected'); }).length);
    }).catch(() => undefined);
    // Extra counts for the brief; each only for roles that can act on it.
    workforceApi.wfhRequests().then((rows) => { setWfhRows(rows); setWfhPending(rows.filter((r) => /pend/i.test(String(r.status ?? ''))).length); }).catch(() => setWfhPending(null));
    if (role === 'ADMIN' || role === 'HR') profileChangeRequestApi.listPending().then((rows) => { setProfileRows(rows); setProfilePending(rows.length); }).catch(() => setProfilePending(null));
    if (role === 'ADMIN' || role === 'PROJECT_MANAGER') {
      const todayIso = isoDay(new Date());
      projectApi.assigned().then((rows) => setOverdueProjects(rows.filter((p) => {
        const end = String(p.endDate ?? '').slice(0, 10);
        return end && end < todayIso && !/complete|closed|done/i.test(String(p.status ?? ''));
      }).length)).catch(() => setOverdueProjects(null));
    }
    if (role === 'EMPLOYEE') {
      workforceApi.leaveBalances().then((rows) => {
        const mine = rows.find((r) => String(r.employeeId ?? '').trim().toLowerCase() === (user?.id ?? '').toLowerCase());
        if (mine) setBalance({ casual: Number(mine.casualLeave ?? 0), sick: Number(mine.sickLeave ?? 0) });
      }).catch(() => undefined);
    }
    let region = 'India South';
    try { region = localStorage.getItem('gnspider-holiday-region') || region; } catch { /* ignore */ }
    const year = new Date().getFullYear();
    Promise.all([holidayApi.list(year, region), holidayApi.list(year + 1, region).catch(() => [] as HolidayRecord[])])
      .then(([a, b]) => setHolidays([...a, ...b].sort((x, y) => x.date.localeCompare(y.date)))).catch(() => undefined);
  }, [role, user?.id]);

  const tiles = role === 'EMPLOYEE' ? employeeTiles : isManager ? (role === 'PROJECT_MANAGER' ? projectManagerTiles : deliveryManagerTiles) : role === 'HR' ? hrTiles : adminTiles;
  const flat = useMemo(() => flattenNavigation(navItems), [navItems]);
  const canOpen = (path: string) => path === '/dashboard' || flat.some((i) => i.path === path);
  const leavePath = canOpen('/leave-approvals') ? '/leave-approvals' : canOpen('/leave-summary') ? '/leave-summary' : '/leave';

  /* ---------- derived facts ---------- */
  const today = isoDay(now);
  const facts = useMemo(() => {
    const rows = leaves ?? [];
    const pending = rows.filter(isPending);
    const outToday = rows.filter((r) => !isRejected(r) && String(r.startDate ?? '').slice(0, 10) <= today && String(r.endDate ?? r.startDate ?? '').slice(0, 10) >= today);
    const oldestPending = pending.map((r) => String(r.startDate ?? '').slice(0, 10)).filter(Boolean).sort()[0];
    const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return { key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, label: d.toLocaleDateString(undefined, { month: 'short' }), value: 0, current: i === 5 }; });
    rows.forEach((r) => { const k = String(r.startDate ?? '').slice(0, 7); const m = months.find((x) => x.key === k); if (m) m.value += 1; });
    const busiest = [...months].sort((a, b) => b.value - a.value)[0];
    const byPerson = new Map<string, number>();
    rows.filter((r) => String(r.startDate ?? '').slice(0, 7) === today.slice(0, 7) && !isRejected(r)).forEach((r) => byPerson.set(String(r.employeeName ?? ''), (byPerson.get(String(r.employeeName ?? '')) ?? 0) + 1));
    return { total: rows.length, approved: rows.filter(isApproved).length, pending: pending.length, rejected: rows.filter(isRejected).length, outToday, oldestPending, months, busiest };
  }, [leaves, today, now]);
  const nextHoliday = holidays.find((h) => h.date.slice(0, 10) >= today);
  const holidayIn = nextHoliday ? daysBetween(parseDay(today), parseDay(nextHoliday.date)) : null;

  /* ---------- today's brief (chips) ---------- */
  const brief: { text: string; tone: string; path?: string }[] = [];
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const wfhPath = canOpen('/wfh-summary') ? '/wfh-summary' : '/wfh-request';
  if (role === 'EMPLOYEE') {
    // Things an employee can act on: their DSR, their open requests and what they have left.
    if (dsrReminder) brief.push(dsrReminder.overdue ? { text: 'Your DSR is pending', tone: 'var(--gn-warning)', path: '/reports' } : { text: 'DSR up to date', tone: 'var(--gn-success)', path: '/reports' });
    if (facts.pending) brief.push({ text: `${plural(facts.pending, 'leave request')} awaiting approval`, tone: 'var(--gn-warning)', path: '/leave' });
    if (wfhPending) brief.push({ text: `${plural(wfhPending, 'WFH request')} awaiting approval`, tone: 'var(--gn-warning)', path: '/wfh-request' });
    if (balance) brief.push({ text: `${balance.casual} casual and ${balance.sick} sick leave left`, tone: 'var(--gn-primary)', path: '/leave' });
  } else {
    // Approvers see only what is waiting on them.
    if (pendingDsr) brief.push({ text: `${plural(pendingDsr, 'DSR')} to review`, tone: 'var(--gn-primary)', path: isManager ? '/dsr' : '/dsr-summary' });
    if (facts.pending) brief.push({ text: `${plural(facts.pending, 'leave request')} to approve`, tone: 'var(--gn-warning)', path: leavePath });
    if (wfhPending) brief.push({ text: `${plural(wfhPending, 'WFH request')} to approve`, tone: 'var(--gn-warning)', path: wfhPath });
    if (profilePending) brief.push({ text: `${plural(profilePending, 'profile change')} to approve`, tone: 'var(--gn-accent)', path: '/profile-change-approvals' });
    if (overdueProjects) brief.push({ text: `${plural(overdueProjects, 'project')} past end date`, tone: 'var(--gn-danger)', path: '/projects' });
    if (facts.outToday.length) brief.push({ text: `${plural(facts.outToday.length, 'person', 'people')} on leave today`, tone: 'var(--gn-accent)', path: leavePath });
  }
  if (nextHoliday && holidayIn !== null) brief.push({ text: holidayIn === 0 ? `Today is ${nextHoliday.name}!` : `${nextHoliday.name} in ${holidayIn} day${holidayIn > 1 ? 's' : ''}`, tone: 'var(--gn-pink)', path: canOpen('/holidays') ? '/holidays' : undefined });

  /* ---------- insights ---------- */
  const insights: Insight[] = [];
  if (role === 'EMPLOYEE' && dsrReminder?.overdue) insights.push({ key: 'dsr', icon: AlarmClock, tone: 'var(--gn-warning)', title: 'Your daily status report is pending', detail: dsrReminder.lastSubmitted ? `Last submitted on ${dsrReminder.lastSubmitted}. A quick update keeps your manager in the loop.` : 'No DSR on record yet - it takes about a minute.', action: { label: 'Submit DSR', path: '/reports' } });
  if (role !== 'EMPLOYEE' && pendingDsr) insights.push({ key: 'dsr-review', icon: ClipboardCheck, tone: 'var(--gn-primary)', title: `${pendingDsr} DSR entries are waiting for a decision`, detail: 'Approving them promptly keeps monthly reporting accurate.', action: { label: 'Review', path: isManager ? '/dsr' : '/dsr-summary' } });
  if (facts.pending) insights.push({ key: 'pending', icon: Hourglass, tone: 'var(--gn-warning)', title: `${facts.pending} leave request${facts.pending > 1 ? 's are' : ' is'} still pending`, detail: facts.oldestPending ? `The oldest has been waiting since ${parseDay(facts.oldestPending).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} (${Math.max(0, daysBetween(parseDay(facts.oldestPending), parseDay(today)))} days).` : 'Pending requests need a decision.', action: { label: 'Open', path: leavePath } });
  if (facts.outToday.length) insights.push({ key: 'out', icon: UserRoundX, tone: 'var(--gn-accent)', title: `${facts.outToday.length} ${facts.outToday.length > 1 ? 'people are' : 'person is'} on leave today`, detail: 'Plan meetings and hand-offs around them.',
    extra: <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.2 }}>{facts.outToday.slice(0, 4).map((r, i) => <Box key={i} sx={{ px: 1, py: 0.6, borderRadius: '12px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}><NameCell name={String(r.employeeName ?? '')} sub={String(r.leaveType ?? '')} /></Box>)}{facts.outToday.length > 4 && <Box sx={{ alignSelf: 'center', fontSize: 13, fontWeight: 700, color: 'var(--gn-text-3)' }}>+{facts.outToday.length - 4} more</Box>}</Box> });
  if (nextHoliday && holidayIn !== null && holidayIn <= 45) insights.push({ key: 'holiday', icon: CalendarHeart, tone: 'var(--gn-pink)', title: holidayIn === 0 ? `Happy ${nextHoliday.name}!` : `${nextHoliday.name} is ${holidayIn} day${holidayIn > 1 ? 's' : ''} away`, detail: `${nextHoliday.day}, ${parseDay(nextHoliday.date).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}. Good time to plan leave around it.`, action: canOpen('/holidays') ? { label: 'Calendar', path: '/holidays' } : undefined });
  if (facts.busiest && facts.busiest.value > 0 && facts.total > 5) insights.push({ key: 'trend', icon: TrendingUp, tone: 'var(--gn-violet)', title: `${facts.busiest.label} was the busiest month for leave`, detail: `${facts.busiest.value} requests - useful for project planning.` });
  if (insights.length === 0 && leaves) insights.push({ key: 'calm', icon: CircleCheck, tone: 'var(--gn-success)', title: 'All clear', detail: 'Nothing needs your attention right now. Enjoy the calm.' });

  const feed = useMemo(() => buildFeed({
    leaves: leaves ?? [], wfh: wfhRows, dsr: dsrRows, profiles: profileRows, selfName: user?.name,
    leavePath, wfhPath: canOpen('/wfh-approvals') ? '/wfh-approvals' : canOpen('/wfh-summary') ? '/wfh-summary' : '/wfh-request',
    dsrPath: role === 'EMPLOYEE' ? '/reports' : isManager ? '/dsr' : '/dsr-summary',
  }), [leaves, wfhRows, dsrRows, profileRows, user?.name, leavePath, role, isManager]); // eslint-disable-line react-hooks/exhaustive-deps

  const recent = readRecentPaths().map((p) => flat.find((i) => i.path === p)).filter((i): i is NonNullable<typeof i> => Boolean(i)).slice(0, 5);
  const dateLine = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0,1fr)', lg: 'repeat(12,minmax(0,1fr))' }, gap: { xs: 2, md: 2.4 } }}>

      {role === 'EMPLOYEE' && resumeReminder && <Alert severity="warning" sx={{ gridColumn: { lg: 'span 12' }, alignItems: 'center' }} action={<Button color="inherit" size="small" onClick={() => navigate('/profile')}>Update resume</Button>}>{resumeReminder}</Alert>}

      {/* ===== Brief ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 8' }, p: { xs: 2.4, sm: 3.2 }, display: 'flex', alignItems: 'center', gap: 3, flexWrap: { xs: 'wrap', md: 'nowrap' }, background: 'radial-gradient(500px 220px at 0% 0%, var(--gn-aurora-1), transparent 70%), radial-gradient(420px 220px at 100% 100%, var(--gn-aurora-3), transparent 70%), var(--gn-surface)', animation: 'gn-fade-up .5s ease both' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={label}>{roleLabel(role)} | {dateLine}</Typography>
          <Typography component="h1" sx={{ mt: 1.4, fontSize: { xs: 30, sm: 40, md: 46 }, fontWeight: 800, letterSpacing: '-0.05em', lineHeight: 1.02, color: 'var(--gn-text)' }}>
            {greeting(now.getHours())},<br /><span className="gn-gradient-text">{firstName(user?.name)}.</span>
          </Typography>
          <Typography sx={{ mt: 1.6, mb: 1.2, fontSize: 14, fontWeight: 700, color: 'var(--gn-text-3)', display: 'flex', alignItems: 'center', gap: 0.8 }}><Lightbulb size={15} color="var(--gn-warning)" /> Today's brief</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {brief.length === 0 && <Box sx={{ height: 34, width: 260, borderRadius: '99px', background: 'linear-gradient(90deg,var(--gn-surface-2) 25%,var(--gn-surface-3) 50%,var(--gn-surface-2) 75%)', backgroundSize: '200% 100%', animation: 'gn-shimmer 1.3s linear infinite' }} />}
            {brief.map((b, i) => (
              <Box key={b.text} component={b.path ? 'button' : 'span'} type={b.path ? 'button' : undefined} onClick={b.path ? () => navigate(b.path!) : undefined}
                sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.8, height: 36, px: 1.5, borderRadius: '99px', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, cursor: b.path ? 'pointer' : 'default',
                  color: 'var(--gn-text)', bgcolor: `color-mix(in srgb, ${b.tone} 12%, var(--gn-surface))`, border: `1px solid color-mix(in srgb, ${b.tone} 30%, transparent)`,
                  animation: 'gn-fade-up .4s ease both', animationDelay: `${150 + i * 80}ms`, transition: 'transform .15s, box-shadow .15s',
                  '&:hover': b.path ? { transform: 'translateY(-2px)', boxShadow: `0 10px 20px -12px ${b.tone}` } : undefined }}>
                <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: b.tone, boxShadow: `0 0 0 3px color-mix(in srgb, ${b.tone} 25%, transparent)` }} />
                {b.text}
                {b.path && <ArrowRight size={14} />}
              </Box>
            ))}
          </Box>
        </Box>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, mx: 'auto' }}><DayRing now={now} /></Box>
      </Box>

      {/* ===== Leave status donut ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 4' }, animation: 'gn-fade-up .5s .08s ease both' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
          <Typography sx={label}><Plane size={14} /> Leave requests</Typography>
          <Box component="button" type="button" onClick={() => navigate(leavePath)} sx={{ border: 0, bgcolor: 'transparent', color: 'var(--gn-primary)', fontFamily: 'inherit', fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 0.4 }}>Details <ArrowRight size={14} /></Box>
        </Box>
        {leaves ? <StatusDonut approved={facts.approved} pending={facts.pending} rejected={facts.rejected} /> : <Box sx={{ height: 140, borderRadius: '18px', bgcolor: 'var(--gn-surface-2)' }} />}
      </Box>

      {/* ===== Live activity ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 12' }, p: { xs: 2, sm: 2.6 } }}>
        <ActivityFeed events={feed} holidays={holidays} onOpen={(path) => navigate(canOpen(path) ? path : '/dashboard')} />
      </Box>

      {/* ===== Launchpad ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 12' }, animation: 'gn-fade-up .5s .14s ease both' }}>
        <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', mb: 2 }}>
          <Typography sx={label}>Launchpad</Typography>
          <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-muted)' }}>Right-click an app to pin it</Typography>
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'repeat(3,1fr)', sm: 'repeat(auto-fit,minmax(86px,1fr))' }, gap: { xs: 1.5, sm: 1.2 } }}>
          {tiles.map(({ title, icon: Icon, path }, i) => {
            const [fg] = accents[i % accents.length];
            const pinned = pins.includes(path);
            return (
              <Tooltip key={`${title}-${path}`} title={descriptions[path] ?? title} placement="bottom">
                <Box component="button" type="button" onClick={() => navigate(path)} onContextMenu={(e: MouseEvent) => { e.preventDefault(); togglePin(path); }}
                  sx={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, p: 1, border: 0, borderRadius: '18px', bgcolor: 'transparent', color: 'inherit', fontFamily: 'inherit', cursor: 'pointer',
                    animation: 'gn-pop .45s cubic-bezier(.3,1.5,.5,1) both', animationDelay: `${180 + i * 30}ms`, transition: 'background-color .2s',
                    '&:hover': { bgcolor: 'var(--gn-surface-hover)' }, '&:hover .gn-app': { transform: 'translateY(-4px) scale(1.06)', boxShadow: `0 16px 26px -12px ${fg}` }, '&:active .gn-app': { transform: 'scale(.94)' } }}>
                  <Box className="gn-app" sx={{ position: 'relative', width: 60, height: 60, borderRadius: '19px', display: 'grid', placeItems: 'center', color: '#fff',
                    background: `linear-gradient(145deg, color-mix(in srgb, ${fg} 75%, #fff), ${fg} 45%, color-mix(in srgb, ${fg} 70%, #0d1022))`,
                    boxShadow: `0 8px 18px -10px ${fg}, inset 0 1px 0 rgba(255,255,255,.35)`, transition: 'transform .25s cubic-bezier(.3,1.5,.5,1), box-shadow .25s' }}>
                    <Icon size={26} strokeWidth={2} />
                    {pinned && <Box sx={{ position: 'absolute', top: -4, right: -4, width: 20, height: 20, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: 'var(--gn-surface)', color: 'var(--gn-violet)', boxShadow: 'var(--gn-shadow-sm)' }}><Pin size={11} /></Box>}
                  </Box>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 650, lineHeight: 1.25, textAlign: 'center', color: 'var(--gn-text-2)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{title}</Typography>
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      </Box>

      {/* ===== Insights ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 7' }, animation: 'gn-fade-up .5s .2s ease both' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.6 }}>
          <Typography sx={label}><Lightbulb size={14} /> Smart insights</Typography>
          <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-text-muted)' }}>From your live data</Typography>
        </Box>
        <Box sx={{ display: 'grid', gap: 1.2 }}>
          {!leaves && Array.from({ length: 3 }, (_, i) => <Box key={i} sx={{ height: 74, borderRadius: '18px', background: 'linear-gradient(90deg,var(--gn-surface-2) 25%,var(--gn-surface-3) 50%,var(--gn-surface-2) 75%)', backgroundSize: '200% 100%', animation: 'gn-shimmer 1.3s linear infinite' }} />)}
          {insights.map(({ key, icon: Icon, tone, title, detail, action, extra }, i) => (
            <Box key={key} sx={{ display: 'flex', gap: 1.6, p: 1.6, borderRadius: '18px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)', borderLeft: `4px solid ${tone}`, animation: 'gn-fade-up .4s ease both', animationDelay: `${250 + i * 70}ms`, transition: 'transform .2s, box-shadow .2s', '&:hover': { transform: 'translateX(3px)', boxShadow: 'var(--gn-shadow-sm)' } }}>
              <Box sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: '12px', display: 'grid', placeItems: 'center', color: tone, bgcolor: `color-mix(in srgb, ${tone} 14%, transparent)` }}><Icon size={19} /></Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--gn-text)' }}>{title}</Typography>
                <Typography sx={{ mt: 0.3, fontSize: 13, color: 'var(--gn-text-3)', lineHeight: 1.5 }}>{detail}</Typography>
                {extra}
              </Box>
              {action && canOpen(action.path) && (
                <Box component="button" type="button" onClick={() => navigate(action.path)} sx={{ alignSelf: 'center', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 0.5, height: 34, px: 1.4, border: 0, borderRadius: '10px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 750, color: '#fff', bgcolor: tone, transition: 'transform .15s', '&:hover': { transform: 'translateY(-1px)' } }}>{action.label}<ArrowRight size={14} /></Box>
              )}
            </Box>
          ))}
        </Box>
      </Box>

      {/* ===== Trend ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 5' }, animation: 'gn-fade-up .5s .26s ease both' }}>
        <Typography sx={label}><Activity size={14} /> Leave trend | last 6 months</Typography>
        <Typography sx={{ mt: 1, fontSize: 28, fontWeight: 800, letterSpacing: '-0.03em', color: 'var(--gn-text)' }}>
          {facts.months.reduce((sum, m) => sum + m.value, 0)}<Box component="span" sx={{ ml: 1, fontSize: 14, fontWeight: 700, color: 'var(--gn-text-3)' }}>requests | {facts.months[5]?.value ?? 0} this month</Box>
        </Typography>
        <TrendBars data={facts.months} />
      </Box>

      {/* ===== Calendar ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 4' }, animation: 'gn-fade-up .5s .3s ease both' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.4 }}>
          <Typography sx={label}><CalendarDays size={14} /> {now.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Typography>
          {nextHoliday && <Typography sx={{ fontSize: 12, fontWeight: 700, color: 'var(--gn-pink)' }}>Holiday</Typography>}
        </Box>
        <MonthCalendar today={now} holidays={holidays} onOpen={canOpen('/holidays') ? () => navigate('/holidays') : undefined} />
      </Box>

      {/* ===== Pinned & recent ===== */}
      <Box sx={{ ...bento, gridColumn: { lg: 'span 8' }, animation: 'gn-fade-up .5s .34s ease both' }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: 2.5 }}>
          {[['Pinned', Pin, pins.map((p) => flat.find((i) => i.path === p)).filter((i): i is NonNullable<typeof i> => Boolean(i)), 'Right-click an app in the Launchpad to pin it here.'] as const,
            ['Recently visited', History, recent, 'Pages you open will appear here.'] as const].map(([title, TitleIcon, list, empty]) => (
            <Box key={title}>
              <Typography sx={{ ...label, mb: 1.2 }}><TitleIcon size={14} /> {title}</Typography>
              {list.length === 0 ? <Typography sx={{ fontSize: 13.5, color: 'var(--gn-text-3)', py: 1 }}>{empty}</Typography> : list.map((item) => {
                const Icon = iconRegistry[item.icon] ?? iconRegistry.dashboard;
                return (
                  <Box key={item.path} component="button" type="button" onClick={() => navigate(item.path)}
                    sx={{ display: 'flex', alignItems: 'center', gap: 1.3, width: '100%', p: 1, mx: -1, border: 0, borderRadius: '12px', bgcolor: 'transparent', color: 'inherit', fontFamily: 'inherit', textAlign: 'left', cursor: 'pointer', '&:hover': { bgcolor: 'var(--gn-surface-hover)' }, '&:hover .gn-go': { opacity: 1, transform: 'none' } }}>
                    <Box sx={{ width: 32, height: 32, display: 'grid', placeItems: 'center', borderRadius: '10px', color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' }}><Icon size={16} /></Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography noWrap sx={{ fontSize: 13.5, fontWeight: 650, color: 'var(--gn-text)' }}>{item.label}</Typography>
                      {item.group && <Typography noWrap sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{item.group}</Typography>}
                    </Box>
                    <Box className="gn-go" sx={{ display: 'grid', opacity: 0, transform: 'translateX(-4px)', transition: 'all .2s', color: 'var(--gn-primary)' }}><ArrowRight size={15} /></Box>
                  </Box>
                );
              })}
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}



