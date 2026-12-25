const routeLoaders: Record<string, () => Promise<unknown>> = {
  '/login': () => import('../modules/auth/LoginPage'),
  '/dashboard': () => import('../modules/dashboard/DashboardPage'),
  '/employees': () => import('../modules/employees/EmployeeListPage'),
  '/employee-profile': () => import('../modules/employees/EmployeeProfilePage'),
  '/profile': () => import('../modules/employees/EmployeeProfilePage'),
  '/profile-change-approvals': () => import('../modules/employees/ProfileChangeApprovalsPage'),
  '/reporting-structure': () => import('../modules/employees/ReportingStructurePage'),
  '/reports': () => import('../modules/reports/DailyStatusReportPage'),
  '/dsr': () => import('../modules/reports/DailyStatusReportPage'),
  '/dsr-summary': () => import('../modules/reports/DsrSummaryPage'),
  '/holidays': () => import('../modules/leave/HolidaysCalendarPage'),
  '/leave': () => import('../modules/leave/ApplyLeavePage'),
  '/wfh': () => import('../modules/leave/WfhRequestPage'),
  '/wfh-request': () => import('../modules/leave/ApplyWfhPage'),
  '/leave-approvals': () => import('../modules/leave/LeaveApprovalsPage'),
  '/wfh-approvals': () => import('../modules/leave/WfhApprovalsPage'),
  '/credit-leaves': () => import('../modules/leave/CreditLeavesPage'),
  '/balance-leaves': () => import('../modules/leave/BalanceLeavesReportPage'),
  '/leave-lop': () => import('../modules/leave/LeaveLopReportPage'),
  '/leave-summary': () => import('../modules/leave/LeaveSummaryPage'),
  '/wfh-summary': () => import('../modules/leave/WfhSummaryPage'),
  '/overall-leave': () => import('../modules/leave/OverallLeavePage'),
  '/edit-leaves': () => import('../modules/leave/EditLeavesPage'),
  '/policies': () => import('../modules/policies/PoliciesPage'),
  '/announcements': () => import('../modules/announcements/AnnouncementsPage'),
  '/create-ticket': () => import('../modules/tickets/CreateTicketPage'),
  '/tickets': () => import('../modules/tickets/TicketRequestPage'),
  '/ticket-summary': () => import('../modules/tickets/TicketSummaryPage'),
  '/performance': () => import('../modules/performance/PmsPage'),
  '/pms-report': () => import('../modules/performance/PmsReportPage'),
  '/projects': () => import('../modules/projects/ProjectAccessPage'),
  '/project-utilization': () => import('../modules/projects/ResourceUtilizationPage'),
  '/project-execution-plan': () => import('../modules/projects/ExecutionPlanPage'),
  '/project-view-activity': () => import('../modules/projectTasks/ProjectViewActivityPage'),
  '/project-tracking': () => import('../modules/projectTasks/ProjectTrackingPage'),
  '/settings': () => import('../modules/settings/ReleaseNotesPage'),
  '/attendance': () => import('../modules/attendance/MyAttendancePage'),
  '/attendance-request': () => import('../modules/attendance/AttendanceRequestPage'),
  '/attendance-daily-tracker': () => import('../modules/attendance/DailyAttendanceTrackerPage'),
  '/attendance-summary': () => import('../modules/attendance/AttendanceSummaryPage'),
  '/attendance-master': () => import('../modules/attendance/AttendanceMasterPage'),
  '/resource-request': () => import('../modules/recruitment/ResourceRequestPage'),
  '/ai-recruitment': () => import('../modules/recruitment/AiRecruitmentPage'),
  '/job-opportunity': () => import('../modules/recruitment/JobOpportunityPage'),
  '/employee-referrals': () => import('../modules/recruitment/EmployeeReferralsPage'),
  '/interview-process': () => import('../modules/recruitment/InterviewProcessPage'),
  '/interview-feedback': () => import('../modules/recruitment/InterviewFeedbackPage'),
  '/selected-candidate': () => import('../modules/recruitment/SelectedCandidatePage'),
  '/recruitment-report': () => import('../modules/recruitment/RecruitmentReportPage'),
};

export function prefetchRoute(path?: string) {
  if (!path) return;
  const route = path.split('?')[0].replace(/\/$/, '') || '/';
  const routeKey = routeLoaders[route]
    ? route
    : route.startsWith('/employee-profile/')
      ? '/employee-profile'
      : undefined;
  if (routeKey) void routeLoaders[routeKey]().catch(() => undefined);
  if (routeKey === '/dashboard') {
    void import('./AppShell').catch(() => undefined);
    void import('../components/layout/AdminPortalShell').catch(() => undefined);
  }
}



/** Downloads every page's code in the background (one at a time, when the browser is idle) so opening a page never waits for it. */
export function prefetchAllRoutes() {
  const loaders = Object.values(routeLoaders);
  const idle = (cb: () => void) => (typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 200));
  const next = (i: number) => {
    if (i >= loaders.length) return;
    idle(() => { void loaders[i]().catch(() => undefined).finally(() => next(i + 1)); });
  };
  window.setTimeout(() => next(0), 1500);
}
