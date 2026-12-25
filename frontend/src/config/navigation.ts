import type { IconName } from './icons';

export type UserRole = 'ADMIN' | 'HR' | 'MANAGER' | 'TEAM_MANAGER' | 'PROJECT_MANAGER' | 'EMPLOYEE';

export interface NavigationItem {
  id: string;
  label: string;
  path?: string;
  icon: IconName;
  roles: UserRole[];
  children?: NavigationItem[];
}

const ALL: UserRole[] = ['ADMIN', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'];
const ALL_WITH_HR: UserRole[] = [...ALL, 'HR'];

export const navigation: NavigationItem[] = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', icon: 'dashboard', roles: ALL_WITH_HR },
  {
    id: 'employees',
    label: 'Employees',
    icon: 'employees',
    roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER'],
    children: [
      {
        id: 'employee-list',
        label: 'Employee Info',
        path: '/employees',
        icon: 'employees',
        roles: ['ADMIN', 'HR', 'MANAGER', 'PROJECT_MANAGER', 'EMPLOYEE'],
      },
      {
        id: 'employee-profile',
        label: 'My Profile',
        path: '/profile',
        icon: 'profile',
        roles: ALL_WITH_HR,
      },
      {
        id: 'profile-change-approvals',
        label: 'Profile Approvals',
        path: '/profile-change-approvals',
        icon: 'clipboard',
        roles: ['ADMIN', 'HR'],
      },
    ],
  },
  { id: 'reporting-structure', label: 'Reporting Structure', path: '/reporting-structure', icon: 'network', roles: ['ADMIN', 'MANAGER', 'PROJECT_MANAGER'] },
  {
    id: 'attendance',
    label: 'Attendance',
    icon: 'attendance',
    roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'],
    children: [
      { id: 'my-attendance', label: 'My Attendance', path: '/attendance', icon: 'clock', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'attendance-request', label: 'Attendance Request', path: '/attendance-request', icon: 'clipboard', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'attendance-daily-tracker', label: 'Att. Daily Tracker', path: '/attendance-daily-tracker', icon: 'employees', roles: ['ADMIN', 'HR', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'attendance-summary', label: 'Attendance Summary', path: '/attendance-summary', icon: 'reports', roles: ['ADMIN', 'HR', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'attendance-master', label: 'Attendance Master', path: '/attendance-master', icon: 'settings', roles: ['ADMIN'] },
    ],
  },
  {
    id: 'leave-wfh-management',
    label: 'Leave Management',
    icon: 'leave',
    roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'PROJECT_MANAGER'],
    children: [
      { id: 'leave-approvals', label: 'Leave Request', path: '/leave-approvals', icon: 'clipboard', roles: ['ADMIN', 'MANAGER'] },
      { id: 'leave-request', label: 'Apply Leave', path: '/leave', icon: 'leave', roles: ['ADMIN', 'HR', 'EMPLOYEE'] },
      { id: 'wfh-request', label: 'WFH', path: '/wfh-request', icon: 'attendance', roles: ['ADMIN', 'HR', 'EMPLOYEE'] },
      { id: 'wfh-approvals', label: 'WFH Request', path: '/wfh-approvals', icon: 'onboarding', roles: ['ADMIN', 'MANAGER'] },
      { id: 'leave-report', label: 'Leave Report', path: '/leave-lop', icon: 'reports', roles: ['ADMIN', 'HR', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'leave-summary', label: 'Leave Summary', path: '/leave-summary', icon: 'reports', roles: ['ADMIN', 'HR', 'EMPLOYEE'] },
      { id: 'wfh-summary', label: 'WFH Summary', path: '/wfh-summary', icon: 'reports', roles: ['ADMIN', 'HR', 'MANAGER', 'EMPLOYEE'] },
      { id: 'holiday-calendar', label: 'Holiday Calendar', path: '/holidays', icon: 'attendance', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER'] },
    ],
  },
  {
    id: 'onboarding',
    label: 'Onboarding',
    path: '/onboarding',
    icon: 'onboarding',
    roles: ['ADMIN'],
  },
  {
    id: 'project-management',
    label: 'Project Management',
    icon: 'projects',
    roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER', 'TEAM_MANAGER', 'HR'],
    children: [
      { id: 'create-project', label: 'Project', path: '/projects', icon: 'projects', roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER', 'TEAM_MANAGER'] },
      { id: 'project-execution-plan', label: 'Project Execution Plan', path: '/project-execution-plan', icon: 'projects', roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER', 'TEAM_MANAGER'] },
      // The old "Project Management Tasks" group is folded in here. Delivery managers reach the same page as Completion Approvals.
      { id: 'project-view-activity', label: 'Project View Activity', path: '/project-view-activity', icon: 'clipboard', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'PROJECT_MANAGER', 'TEAM_MANAGER'] },
      { id: 'resource-utilization', label: 'Project Tracking', path: '/project-utilization', icon: 'reports', roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER'] },
      // Project managers send finished tasks here; the delivery manager approves or says what is missing.
      { id: 'project-completion-approvals', label: 'Completion Approvals', path: '/project-view-activity', icon: 'clipboard', roles: ['MANAGER'] },
      { id: 'project-dsr-summary', label: '4. DSR Summary', path: '/dsr-summary', icon: 'dsr', roles: ['ADMIN'] },
      // Roles with the Resource Utilization Report see Project Tracking there; Employees and HR keep it here.
      { id: 'project-tracking', label: 'Project Tracking', path: '/project-tracking', icon: 'reports', roles: ['EMPLOYEE', 'HR'] },
    ],
  },
  { id: 'daily-status-report', label: 'Daily Status Report', path: '/reports', icon: 'reports', roles: ALL_WITH_HR },
  { id: 'daily-summary', label: 'Daily Summary', path: '/dsr-summary', icon: 'dsr', roles: ['ADMIN', 'HR', 'PROJECT_MANAGER', 'MANAGER'] },
  { id: 'policies', label: 'Policies', path: '/policies', icon: 'notebook', roles: ALL_WITH_HR },
  { id: 'announcements', label: 'Announcements', path: '/announcements', icon: 'megaphone', roles: ALL_WITH_HR },
  {
    id: 'recruitment',
    label: 'Recruitment Process',
    icon: 'recruitment',
    roles: ['ADMIN', 'HR', 'PROJECT_MANAGER', 'MANAGER'],
    children: [
      { id: 'raise-request', label: '1. Raise Request', path: '/resource-request', icon: 'recruitment', roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER'] },
      { id: 'resource-request', label: '2. Resource Request', path: '/job-opportunity', icon: 'business', roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER'] },
      { id: 'recruitment-report', label: '3. Recruitment Report', path: '/recruitment-report', icon: 'reports', roles: ['ADMIN', 'PROJECT_MANAGER', 'MANAGER'] },
      { id: 'ai-recruitment', label: '4. AI Recruitment', path: '/ai-recruitment', icon: 'sparkles', roles: ['ADMIN', 'HR'] },
      { id: 'hr-positions', label: 'Open Positions', path: '/job-opportunity', icon: 'business', roles: ['HR'] },
    ],
  },
  {
    id: 'performance',
    label: 'PMS',
    path: '/performance',
    icon: 'performance',
    roles: ['EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'],
  },
  {
    id: 'pms-management',
    label: 'PMS Management',
    icon: 'performance',
    roles: ['ADMIN', 'HR'],
    children: [
      { id: 'pms-main', label: '1. PMS', path: '/performance', icon: 'performance', roles: ['ADMIN', 'HR'] },
      { id: 'pms-report', label: '2. PMS Report', path: '/pms-report', icon: 'reports', roles: ['ADMIN', 'HR'] },
    ],
  },
  {
    id: 'help-desk',
    label: 'Help Desk',
    icon: 'headphones',
    roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'],
    children: [
      { id: 'create-ticket', label: '1. Create Ticket', path: '/create-ticket', icon: 'tickets', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'ticket-request', label: '2. Ticket Request', path: '/tickets', icon: 'tickets', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
      { id: 'ticket-summary', label: '3. Ticket Summary', path: '/ticket-summary', icon: 'reports', roles: ['ADMIN', 'HR', 'EMPLOYEE', 'MANAGER', 'TEAM_MANAGER', 'PROJECT_MANAGER'] },
    ],
  },
  { id: 'release-notes', label: 'Release Notes', path: '/manage-release-notes', icon: 'notebook', roles: ['ADMIN', 'HR', 'MANAGER', 'TEAM_MANAGER'] },
];

export function getNavigationForRole(role: UserRole): NavigationItem[] {
  if (role === 'EMPLOYEE') {
    const byId = new Map<string, NavigationItem>(navigation.flatMap((item) => [item, ...(item.children ?? [])]).map((item) => [item.id, item] as const));
    const employeeItem = (id: string, label?: string, path?: string): NavigationItem => {
      const item = byId.get(id)!;
      return { ...item, label: label ?? item.label, path: path ?? item.path, roles: ['EMPLOYEE'], children: undefined };
    };
    const group = (id: string, label: string, childIds: string[]): NavigationItem => {
      const item = byId.get(id)!;
      return {
        ...item,
        label,
        roles: ['EMPLOYEE'],
        children: (item.children ?? []).filter((child) => childIds.includes(child.id)).map((child) => ({ ...child, roles: ['EMPLOYEE'] })),
      };
    };
    const employeeChild = (id: string, label: string, path: string, icon: IconName): NavigationItem => ({ id, label, path, icon, roles: ['EMPLOYEE'] });
    const employeeGroup = (id: string, label: string, icon: IconName, children: NavigationItem[]): NavigationItem => ({ id, label, icon, roles: ['EMPLOYEE'], children });
    return [
      employeeItem('dashboard'),
      group('attendance', 'Attendance', ['my-attendance', 'attendance-request']),
      employeeItem('employee-profile', 'Employee', '/profile'),
      employeeItem('policies'),
      employeeGroup('project-management', 'Project Management', 'projects', [
        employeeChild('create-project', 'Projects', '/projects', 'projects'),
        employeeChild('project-view-activity', 'Project View Activity', '/project-view-activity', 'clipboard'),
        employeeChild('project-tracking', 'Project Tracking', '/project-tracking', 'reports'),
      ]),
      employeeItem('daily-status-report', 'DSR'),
      employeeItem('daily-summary', 'DSR Summary'),
      group('leave-wfh-management', 'Leaves/WFH', ['holiday-calendar', 'leave-request', 'wfh-request']),
      employeeGroup('help-desk', 'Help Desk', 'headphones', [
        employeeChild('create-ticket', '1. Create Ticket', '/create-ticket', 'tickets'),
        employeeChild('ticket-request', '2. Ticket Request', '/tickets', 'tickets'),
        employeeChild('ticket-summary', '3. Ticket Summary', '/ticket-summary', 'reports'),
      ]),
      employeeItem('performance', 'PMS'),
      employeeItem('announcements'),
      employeeItem('employee-list', 'Employees Info', '/employees'),
      employeeItem('release-notes', 'Release Notes', '/manage-release-notes'),
      employeeGroup('recruitment', 'Recruitment Process', 'recruitment', [
        employeeChild('job-opportunity', 'Job Opportunity', '/job-opportunity', 'business'),
        employeeChild('employee-referrals', 'Employee Referrals', '/employee-referrals', 'recruitment'),
        employeeChild('interview-process', 'Interview Process', '/interview-process', 'recruitment'),
      ]),
    ];
  }
  if (role === 'TEAM_MANAGER') {
    const byId = new Map<string, NavigationItem>(navigation.flatMap((item) => [item, ...(item.children ?? [])]).map((item) => [item.id, item] as const));
    const leaf = (id: string, label?: string, path?: string): NavigationItem => {
      const item = byId.get(id)!;
      return { ...item, label: label ?? item.label, path: path ?? item.path, roles: ['TEAM_MANAGER'], children: undefined };
    };
    const group = (id: string, label: string, childIds: string[]): NavigationItem => {
      const item = byId.get(id)!;
      return {
        ...item,
        label,
        roles: ['TEAM_MANAGER'],
        children: (item.children ?? []).filter((child) => childIds.includes(child.id)).map((child) => ({ ...child, roles: ['TEAM_MANAGER'] })),
      };
    };
    return [
      leaf('dashboard'),
      group('project-management', 'Project Management', ['create-project', 'project-execution-plan', 'resource-utilization', 'project-dsr-summary', 'project-view-activity']),
      group('leave-wfh-management', 'Leave / WFH', ['leave-approvals', 'wfh-approvals', 'leave-report', 'leave-summary', 'wfh-summary']),
      leaf('daily-status-report'),
      leaf('reporting-structure'),
      group('attendance', 'Attendance', ['my-attendance', 'attendance-request', 'attendance-daily-tracker', 'attendance-summary']),
      group('help-desk', 'Help Desk', ['create-ticket', 'ticket-request', 'ticket-summary']),
      leaf('performance', 'PMS'),
      leaf('employee-list', 'Employees Info', '/employees'),
      leaf('release-notes'),
      group('recruitment', 'Recruitment Process', ['raise-request', 'recruitment-report']),
    ];
  }
  const navigationRole = role;
  const items = navigation.reduce<NavigationItem[]>((result, item) => {
    if (!item.roles.includes(navigationRole)) return result;
    const children = item.children?.filter((child) => child.roles.includes(navigationRole));
    // Everyone sees the group as "Project Management" (project managers used to see it as "Project").
    const roleItem = item;
    const roleChildren = navigationRole === 'MANAGER'
      ? children?.map((child) => child.id === 'create-project' ? { ...child, label: 'Create Project' } : child)
      : children;
    result.push({ ...roleItem, children: roleChildren });
    return result;
  }, []);
  if (role === 'MANAGER') {
    const deliveryManagerModules = new Set(['dashboard', 'project-management', 'daily-status-report', 'daily-summary', 'recruitment', 'help-desk', 'attendance']);
    return items.filter((item) => deliveryManagerModules.has(item.id));
  }
  return items;
}


/** Navigation used by the legacy GNSpider super-admin account (EMP001). */
export const adminPortalNavigation: NavigationItem[] = (() => {
  const R: UserRole[] = ['ADMIN'];
  const leaf = (id: string, label: string, path: string, icon: IconName): NavigationItem => ({ id, label, path, icon, roles: R });
  const group = (id: string, label: string, icon: IconName, children: NavigationItem[]): NavigationItem => ({ id, label, icon, roles: R, children });
  return [
    leaf('a-dashboard', 'Dashboard', '/dashboard', 'dashboard'),
    group('a-employees', 'Employees', 'employees', [
      leaf('a-emp-dir', 'Employee Directory', '/employees', 'employees'),
      leaf('a-emp-info', 'Employee Info', '/profile', 'profile'),
      leaf('a-emp-approvals', 'Profile Approvals', '/profile-change-approvals', 'clipboard'),
    ]),
    group('a-projects', 'Project Management', 'projects', [
      leaf('a-proj', 'Projects', '/projects', 'projects'),
      leaf('a-proj-plan', 'Project Execution Plan', '/project-execution-plan', 'projects'),
      leaf('a-task-view', 'Project View Activity', '/project-view-activity', 'clipboard'),
      leaf('a-proj-util', 'Project Tracking', '/project-utilization', 'reports'),
      leaf('a-proj-dsr', 'DSR Summary', '/dsr-summary', 'dsr'),
    ]),
    leaf('a-dsr', 'Daily Status Report', '/reports', 'documents'),
    group('a-leave', 'Leave Management', 'leave', [
      leaf('a-leave-approvals', 'Leave Request', '/leave-approvals', 'clipboard'),
      leaf('a-apply-leave', 'Apply Leave', '/leave', 'leave'),
      leaf('a-wfh', 'WFH', '/wfh-request', 'attendance'),
      leaf('a-wfh-approvals', 'WFH Request', '/wfh-approvals', 'onboarding'),
      leaf('a-leave-report', 'Leave Report', '/leave-lop', 'reports'),
      leaf('a-leave-summary', 'Leave Summary', '/leave-summary', 'reports'),
      leaf('a-wfh-summary', 'WFH Summary', '/wfh-summary', 'reports'),
      leaf('a-holidays', 'Holiday Calendar', '/holidays', 'attendance'),
    ]),
    leaf('a-announcements', 'Announcements', '/announcements', 'megaphone'),
    group('a-helpdesk', 'Help Desk', 'headphones', [
      leaf('a-ticket', 'Ticket Request', '/tickets', 'tickets'),
      leaf('a-ticket-summary', 'Ticket Summary', '/ticket-summary', 'reports'),
    ]),
    group('a-pms', 'PMS Management', 'performance', [
      leaf('a-pms-main', '1. PMS', '/performance', 'performance'),
      leaf('a-pms-report', '2. PMS Report', '/pms-report', 'reports'),
    ]),
    leaf('a-reporting', 'Reporting Structure', '/reporting-structure', 'network'),
    leaf('a-release', 'Release Notes', '/manage-release-notes', 'notebook'),
    group('a-attendance', 'Attendance Mgmt.', 'clipboard', [
      leaf('a-att-my', 'My Attendance', '/attendance', 'clock'),
      leaf('a-att-req', 'Attendance Request', '/attendance-request', 'attendance'),
      leaf('a-att-daily', 'Att. Daily Tracker', '/attendance-daily-tracker', 'employees'),
      leaf('a-att-summary', 'Attendance Summary', '/attendance-summary', 'reports'),
      leaf('a-att-master', 'Attendance Master', '/attendance-master', 'settings'),
    ]),
    group('a-recruitment', 'Recruitment Process', 'recruitment', [
      leaf('a-raise', 'Raise Request', '/resource-request', 'recruitment'),
      leaf('a-rec-report', 'Recruitment Report', '/recruitment-report', 'reports'),
      leaf('a-ai-recruit', 'AI Recruitment', '/ai-recruitment', 'sparkles'),
    ]),
  ];
})();

/** Removes "1. " style numbering from labels for display. */
export function cleanLabel(label: string) {
  return label.replace(/^\s*\d+\.\s*/, '');
}

export interface FlatNavItem { id: string; label: string; path: string; icon: IconName; group?: string }

export function flattenNavigation(items: NavigationItem[]): FlatNavItem[] {
  const seen = new Set<string>();
  const out: FlatNavItem[] = [];
  for (const item of items) {
    const entries = item.children?.length ? item.children.map((child) => ({ child, group: cleanLabel(item.label) })) : [{ child: item, group: undefined }];
    for (const { child, group } of entries) {
      if (!child.path) continue;
      const key = `${child.path}|${child.label}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ id: child.id, label: cleanLabel(child.label), path: child.path, icon: child.icon, group });
    }
  }
  return out;
}



