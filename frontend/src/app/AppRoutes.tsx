import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { Box, CircularProgress } from '@mui/material';
const AppShell = lazy(() => import('./AppShell'));
const AdminPortalShell = lazy(() => import('../components/layout/AdminPortalShell'));
const DashboardPage = lazy(() => import('../modules/dashboard/DashboardPage'));
const LoginPage = lazy(() => import('../modules/auth/LoginPage'));
const EmployeeListPage = lazy(() => import('../modules/employees/EmployeeListPage'));
const EmployeeProfilePage = lazy(() => import('../modules/employees/EmployeeProfilePage'));
const ProfileChangeApprovalsPage = lazy(() => import('../modules/employees/ProfileChangeApprovalsPage'));
const DailyStatusReportPage = lazy(() => import('../modules/reports/DailyStatusReportPage'));
const DsrSummaryPage = lazy(() => import('../modules/reports/DsrSummaryPage'));
const HolidaysCalendarPage = lazy(() => import('../modules/leave/HolidaysCalendarPage'));
const CreditLeavesPage = lazy(() => import('../modules/leave/CreditLeavesPage'));
const BalanceLeavesReportPage = lazy(() => import('../modules/leave/BalanceLeavesReportPage'));
const LeaveLopReportPage = lazy(() => import('../modules/leave/LeaveLopReportPage'));
const LeaveSummaryPage = lazy(() => import('../modules/leave/LeaveSummaryPage'));
const WfhSummaryPage = lazy(() => import('../modules/leave/WfhSummaryPage'));
const OverallLeavePage = lazy(() => import('../modules/leave/OverallLeavePage'));
const EditLeavesPage = lazy(() => import('../modules/leave/EditLeavesPage'));
const ApplyLeavePage = lazy(() => import('../modules/leave/ApplyLeavePage'));
const ApplyWfhPage = lazy(() => import('../modules/leave/ApplyWfhPage'));
const WfhApprovalsPage = lazy(() => import('../modules/leave/WfhApprovalsPage'));
const LeaveApprovalsPage = lazy(() => import('../modules/leave/LeaveApprovalsPage'));
const AnnouncementsPage = lazy(() => import('../modules/announcements/AnnouncementsPage'));
const PoliciesPage = lazy(() => import('../modules/policies/PoliciesPage'));
const TicketRequestPage = lazy(() => import('../modules/tickets/TicketRequestPage'));
const CreateTicketPage = lazy(() => import('../modules/tickets/CreateTicketPage'));
const TicketSummaryPage = lazy(() => import('../modules/tickets/TicketSummaryPage'));
const PmsPage = lazy(() => import('../modules/performance/PmsPage'));
const PmsReportPage = lazy(() => import('../modules/performance/PmsReportPage'));
const ReleaseNotesPage = lazy(() => import('../modules/settings/ReleaseNotesPage'));
const MyAttendancePage = lazy(() => import('../modules/attendance/MyAttendancePage'));
const AttendanceRequestPage = lazy(() => import('../modules/attendance/AttendanceRequestPage'));
const DailyAttendanceTrackerPage = lazy(() => import('../modules/attendance/DailyAttendanceTrackerPage'));
const AttendanceSummaryPage = lazy(() => import('../modules/attendance/AttendanceSummaryPage'));
const AttendanceMasterPage = lazy(() => import('../modules/attendance/AttendanceMasterPage'));
const ResourceRequestPage = lazy(() => import('../modules/recruitment/ResourceRequestPage'));
const AiRecruitmentPage = lazy(() => import('../modules/recruitment/AiRecruitmentPage'));
const JobOpportunityPage = lazy(() => import('../modules/recruitment/JobOpportunityPage'));
const EmployeeReferralsPage = lazy(() => import('../modules/recruitment/EmployeeReferralsPage'));
const InterviewProcessPage = lazy(() => import('../modules/recruitment/InterviewProcessPage'));
const InterviewFeedbackPage = lazy(() => import('../modules/recruitment/InterviewFeedbackPage'));
const SelectedCandidatePage = lazy(() => import('../modules/recruitment/SelectedCandidatePage'));
const RecruitmentReportPage = lazy(() => import('../modules/recruitment/RecruitmentReportPage'));
const OnboardingPage = lazy(() => import('../modules/employees/OnboardingPage'));
const ProjectAccessPage = lazy(() => import('../modules/projects/ProjectAccessPage'));
const ResourceUtilizationPage = lazy(() => import('../modules/projects/ResourceUtilizationPage'));
const ExecutionPlanPage = lazy(() => import('../modules/projects/ExecutionPlanPage'));
const ProjectViewActivityPage = lazy(() => import('../modules/projectTasks/ProjectViewActivityPage'));
const ProjectTrackingPage = lazy(() => import('../modules/projectTasks/ProjectTrackingPage'));
const ReportingStructurePage = lazy(() => import('../modules/employees/ReportingStructurePage'));
import { useAuth } from '../contexts/useAuth';

function ProtectedLayout() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress />
      </Box>
    );
  if (!user) return <Navigate to="/login" replace />;
  const path = location.pathname;
  const home = '/dashboard';
  const rolePages: Record<string, string[]> = {
    EMPLOYEE: [
      '/dashboard', '/profile', '/employees', '/create-ticket', '/announcements', '/policies', '/create-ticket', '/attendance', '/holidays', '/leave', '/wfh-request', '/attendance-request',
      '/leave-summary', '/wfh-summary', '/tickets', '/ticket-summary', '/performance', '/dsr-summary',
      '/reports', '/settings', '/manage-release-notes', '/projects', '/resource-request', '/recruitment-report', '/job-opportunity',
      '/employee-referrals', '/interview-process', '/project-view-activity', '/project-tracking',
    ],
    HR: ['/dashboard', '/employees', '/reports', '/dsr-summary', '/performance', '/pms-report', '/ai-recruitment', '/job-opportunity', '/profile', '/create-ticket', '/tickets', '/ticket-summary', '/employee-profile', '/profile-change-approvals', '/holidays', '/leave', '/wfh-request', '/leave-lop', '/leave-summary', '/wfh-summary', '/tickets', '/ticket-summary', '/announcements', '/policies', '/manage-release-notes', '/attendance', '/attendance-request', '/attendance-daily-tracker', '/attendance-summary'],
    MANAGER: ['/dashboard', '/performance', '/create-ticket', '/tickets', '/ticket-summary', '/employees', '/employee-profile', '/leave-approvals', '/wfh-approvals', '/wfh-summary', '/holidays', '/leave-lop', '/projects', '/project-execution-plan', '/project-utilization', '/reporting-structure', '/announcements', '/policies', '/dsr', '/reports', '/dsr-summary', '/resource-request', '/job-opportunity', '/recruitment-report', '/manage-release-notes', '/attendance', '/attendance-request', '/attendance-daily-tracker', '/attendance-summary', '/project-view-activity', '/project-tracking'],
    TEAM_MANAGER: ['/project-activity', '/project-view-activity', '/project-tracking', '/dashboard', '/create-ticket', '/tickets', '/ticket-summary', '/projects', '/project-execution-plan', '/project-utilization', '/dsr-summary', '/leave-approvals', '/wfh-approvals', '/leave-lop', '/leave-summary', '/wfh-summary', '/reports', '/reporting-structure', '/tickets', '/ticket-summary', '/performance', '/employees', '/employee-profile', '/manage-release-notes', '/resource-request', '/recruitment-report', '/attendance', '/attendance-request', '/attendance-daily-tracker', '/attendance-summary'],
    PROJECT_MANAGER: ['/performance', '/project-activity', '/project-view-activity', '/project-tracking', '/dashboard', '/create-ticket', '/tickets', '/ticket-summary', '/leave-lop', '/projects', '/project-execution-plan', '/project-utilization', '/reporting-structure', '/announcements', '/policies', '/dsr', '/reports', '/dsr-summary', '/resource-request', '/job-opportunity', '/recruitment-report', '/attendance', '/attendance-request', '/attendance-daily-tracker', '/attendance-summary'],
  };
  if (user.role !== 'ADMIN') {
    const allowed = (rolePages[user.role] ?? []).some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    );
    if (!allowed || (user.role === 'EMPLOYEE' && path.startsWith('/employee-profile/'))) return <Navigate to={home} replace />;
  }
  const isLegacyGnSpiderAdmin = user.role === 'ADMIN' && user.id.trim().toUpperCase() === 'EMP001';
  const Shell = isLegacyGnSpiderAdmin ? AdminPortalShell : AppShell;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

/**
 * Project Tracking: managers open the merged report (cards, charts and tracking). Employees get the same page here,
 * showing only their own work (the server scopes DSR hours and tasks to them). HR keeps the plain tracking page.
 */
function ProjectTrackingRoute() {
  const { user } = useAuth();
  const role = user?.role ?? '';
  if (['ADMIN', 'PROJECT_MANAGER', 'MANAGER', 'TEAM_MANAGER'].includes(role)) return <Navigate to="/project-utilization" replace />;
  return role === 'EMPLOYEE' ? <ResourceUtilizationPage /> : <ProjectTrackingPage />;
}

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading)
    return (
      <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <CircularProgress />
      </Box>
    );
  return user ? (
    <Navigate to="/dashboard" replace />
  ) : (
    <LoginPage />
  );
}

function ProfileRoute() {
  return <EmployeeProfilePage />;
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<Box sx={{ minHeight: '45vh', display: 'grid', placeItems: 'center' }}><CircularProgress size={30} /></Box>}>
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/employees" element={<EmployeeListPage />} />
        <Route path="/reports" element={<DailyStatusReportPage />} />
        <Route path="/dsr" element={<DailyStatusReportPage />} />
        <Route path="/dsr-summary" element={<DsrSummaryPage />} />
        <Route path="/leave" element={<ApplyLeavePage />} />
        <Route path="/wfh-request" element={<ApplyWfhPage />} />
        <Route path="/wfh-approvals" element={<WfhApprovalsPage />} />
        <Route path="/leave-approvals" element={<LeaveApprovalsPage />} />
        <Route path="/project-execution-plan" element={<ExecutionPlanPage />} />
        <Route path="/holidays" element={<HolidaysCalendarPage />} />
        <Route path="/credit-leaves" element={<CreditLeavesPage />} />
        <Route path="/balance-leaves" element={<BalanceLeavesReportPage />} />
        <Route path="/leave-lop" element={<LeaveLopReportPage />} />
        <Route path="/leave-summary" element={<LeaveSummaryPage />} />
        <Route path="/wfh-summary" element={<WfhSummaryPage />} />
        <Route path="/overall-leave" element={<OverallLeavePage />} />
        <Route path="/edit-leaves" element={<EditLeavesPage />} />
        <Route path="/policies" element={<PoliciesPage />} />
        <Route path="/announcements" element={<AnnouncementsPage />} />
        <Route path="/create-ticket" element={<CreateTicketPage />} />
        <Route path="/tickets" element={<TicketRequestPage />} />
        <Route path="/ticket-summary" element={<TicketSummaryPage />} />
        <Route path="/performance" element={<PmsPage />} />
        <Route path="/pms-report" element={<HrOrAdmin><PmsReportPage /></HrOrAdmin>} />
        <Route path="/profile" element={<ProfileRoute />} />
        <Route path="/profile-change-approvals" element={<HrOrAdmin><ProfileChangeApprovalsPage /></HrOrAdmin>} />
        <Route path="/projects" element={<ProjectAccessPage />} />
        {/* Project Activity is now part of the Project Execution Plan page. */}
        <Route path="/project-activity" element={<Navigate to="/project-execution-plan" replace />} />
        <Route path="/project-view-activity" element={<ProjectViewActivityPage />} />
        <Route path="/project-tracking" element={<ProjectTrackingRoute />} />
        <Route path="/project-utilization" element={<ResourceUtilizationPage />} />
        <Route path="/employee-profile/:employeeId" element={<EmployeeProfilePage />} />
        <Route path="/reporting-structure" element={<ReportingStructurePage />} />
        <Route path="/settings" element={<ReleaseNotesPage />} />
        <Route path="/manage-release-notes" element={<ReleaseNotesPage />} />
        <Route path="/attendance" element={<MyAttendancePage />} />
        <Route path="/attendance-request" element={<AttendanceRequestPage />} />
        <Route path="/attendance-daily-tracker" element={<DailyAttendanceTrackerPage />} />
        <Route path="/attendance-summary" element={<AttendanceSummaryPage />} />
        <Route path="/attendance-master" element={<AdminOnly><AttendanceMasterPage /></AdminOnly>} />
        <Route path="/resource-request" element={<ResourceRequestPage />} />
        <Route path="/ai-recruitment" element={<HrOrAdmin><AiRecruitmentPage /></HrOrAdmin>} />
        <Route path="/job-opportunity" element={<JobOpportunityPage />} />
        <Route path="/employee-referrals" element={<EmployeeReferralsPage />} />
        <Route path="/interview-process" element={<InterviewProcessPage />} />
        <Route path="/interview-feedback" element={<InterviewFeedbackPage />} />
        <Route path="/selected-candidate" element={<SelectedCandidatePage />} />
        <Route path="/recruitment-report" element={<RecruitmentReportPage />} />
        <Route path="/recruitment" element={<RecruitmentReportPage />} />
        <Route path="/onboarding" element={<HrOrAdmin><OnboardingPage /></HrOrAdmin>} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
    </Suspense>
  );
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user?.role === 'ADMIN' ? <>{children}</> : <Navigate to="/attendance" replace />;
}

function HrOrAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user?.role === 'ADMIN' || user?.role === 'HR' ? <>{children}</> : <Navigate to="/dashboard" replace />;
}



