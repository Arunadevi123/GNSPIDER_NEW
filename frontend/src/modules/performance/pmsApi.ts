import axios from 'axios';
import { withReadCache } from '../../api/readCache';
import { API_BASE_URL } from '../../api/baseUrl';

/* Client for /api/pms/me: the signed-in employee's own appraisal, plus AI drafts (never saved until the employee saves). */
const client = withReadCache(axios.create({ baseURL: `${API_BASE_URL}/pms/me`, withCredentials: true }));

async function call<T>(run: () => Promise<{ data: T }>, fallback: string): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const data = error.response?.data as { message?: string; detail?: string } | undefined;
      if (data?.message || data?.detail) throw new Error(data.message || data.detail, { cause: error });
      if (!error.response) throw new Error(`${fallback} Check that the API is running.`, { cause: error });
    }
    throw new Error(fallback, { cause: error });
  }
}

export interface Project { projectName: string; customerName: string; achievements: string; billing: string }
export interface Goal { description: string; timeline: string }
export interface Goals { id: number | null; status: string; personal: Goal[]; organization: Goal[] }
export interface Rating {
  ratings: Record<string, number>; selfRating?: number; selfReview: string; managerRating?: number; finalRating?: number; feedback?: string; status: string;
}
export interface PmsOverview {
  profile: { name: string; email: string; designation: string; reportingManager: string; employeeId: string };
  aiConfigured: boolean;
  cycle: { month: string; year: number; label: string; period: string; months: string[] };
  years: number[];
  timelines: string[];
  competencies: string[];
  evaluations: Record<string, Project[]>;
  goals: Goals;
  rating: Rating | null;
  status: { stage: string; editable: boolean; monthsDone: number; goalsDone: number; ratingsDone: number; reviewDone: boolean; finalRating: number | string };
}
export interface CompetencySuggestion { competency: string; rating: number; reason: string }

export interface CycleQuery { cycle?: string; year?: number }

export const pmsApi = {
  overview: (q: CycleQuery) => call<PmsOverview>(() => client.get('', { params: q }), 'Could not load your appraisal.'),
  saveMonth: (q: CycleQuery, month: string, projects: Project[]) =>
    call<PmsOverview>(() => client.put('/evaluation', { month, projects }, { params: q }), 'Could not save the month.'),
  saveGoals: (q: CycleQuery, personal: Goal[], organization: Goal[]) =>
    call<PmsOverview>(() => client.put('/goals', { personal, organization }, { params: q }), 'Could not save your goals.'),
  saveRating: (q: CycleQuery, ratings: Record<string, number>, selfReview: string) =>
    call<PmsOverview>(() => client.put('/rating', { ratings, selfReview }, { params: q }), 'Could not save your self-assessment.'),
  submit: (q: CycleQuery) => call<PmsOverview>(() => client.post('/submit', null, { params: q }), 'Could not submit your appraisal.'),
  aiMonth: (month: string) => call<{ projects: Project[] }>(() => client.post('/ai/month', { month }), 'The AI could not draft this month.'),
  aiPolish: (kind: 'achievement' | 'goal', text: string) => call<{ text: string }>(() => client.post('/ai/polish', { kind, text }), 'The AI could not polish this.'),
  aiGoals: (q: CycleQuery) =>
    call<{ personalGoals: Goal[]; organizationGoals: Goal[] }>(() => client.post('/ai/goals', null, { params: q }), 'The AI could not suggest goals.'),
  aiSelfReview: (q: CycleQuery) =>
    call<{ review: string; ratings: CompetencySuggestion[] }>(() => client.post('/ai/self-review', null, { params: q }), 'The AI could not draft your review.'),
};

export const COMPETENCY_LABEL: Record<string, string> = {
  technical_skills: 'Technical skills', problem_solving: 'Problem solving', communication_skills: 'Communication', adaptability: 'Adaptability',
  teamwork: 'Teamwork', time_management: 'Time management', customer_centric: 'Customer focus', quality_attention: 'Attention to quality',
  continuous_learning: 'Continuous learning', goal_orientation: 'Goal orientation',
};

export const STAGES = ['Draft', 'Submitted by Employee', 'Reviewed by Manager', 'PMS Done'];
export const CYCLE_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/* ---------- Manager: my team ---------- */

const team = withReadCache(axios.create({ baseURL: `${API_BASE_URL}/pms/team`, withCredentials: true }));

export interface TeamMember {
  employeeId: string; name: string; designation: string; monthsDone: number; goalsDone: number; selfRating?: number; managerRating?: number;
  hasSummary: boolean; designationChange: string; stage: string;
}
export interface TeamOverview {
  manager: { name: string; employeeId: string }; aiConfigured: boolean;
  cycle: { month: string; year: number; label: string; period: string }; years: number[];
  counts: { pending: number; reviewed: number; done: number; notSubmitted: number };
  members: TeamMember[];
}
export interface ManagerReview {
  scores: Record<string, number>; managerRating?: number; summary: string; designationChange: string; levelChange: string;
  reviewedAt: string; stage: string; editable: boolean;
}
export type MemberView = PmsOverview & { review: ManagerReview };
export interface ManagerBrief {
  snapshot: string; strengths: string[]; growthAreas: string[]; suggestedRatings: CompetencySuggestion[]; selfVsEvidence: string; conversationQuestions: string[];
}
export interface ReviewInput { scores: Record<string, number>; summary: string; designationChange: string; levelChange: string; submit: boolean }

export const pmsTeamApi = {
  overview: (q: CycleQuery) => call<TeamOverview>(() => team.get('', { params: q }), 'Could not load your team.'),
  member: (id: string, q: CycleQuery) => call<MemberView>(() => team.get(`/${encodeURIComponent(id)}`, { params: q }), 'Could not load this appraisal.'),
  saveReview: (id: string, q: CycleQuery, input: ReviewInput) =>
    call<MemberView>(() => team.put(`/${encodeURIComponent(id)}/review`, input, { params: q }), 'Could not save your review.'),
  aiBrief: (id: string, q: CycleQuery) => call<ManagerBrief>(() => team.post(`/${encodeURIComponent(id)}/ai/brief`, null, { params: q }), 'The AI could not prepare the brief.'),
  aiSummary: (id: string, q: CycleQuery, body: { scores: Record<string, number>; notes: string; designationChange: string }) =>
    call<{ summary: string }>(() => team.post(`/${encodeURIComponent(id)}/ai/summary`, body, { params: q }), 'The AI could not draft the summary.'),
  export: async (q: CycleQuery) => {
    const blob = await call<Blob>(() => team.get('/export', { params: q, responseType: 'blob' }), 'Could not download the team report.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Team-PMS-${q.cycle ?? ''}-${q.year ?? ''}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};

export const COMPETENCY_DESC: Record<string, string> = {
  technical_skills: 'Proficiency in industry-relevant tools, languages and software systems.',
  problem_solving: 'Capability to analyse and break down complex issues.',
  communication_skills: 'Clear and concise verbal and written communication.',
  adaptability: 'Willingness to adapt to new tools, processes and challenges.',
  teamwork: 'Effective collaboration with others across teams.',
  time_management: 'Effective prioritisation of tasks and meeting deadlines.',
  customer_centric: 'Anticipating customer needs and ensuring their satisfaction.',
  quality_attention: 'Delivering work that meets or exceeds quality standards.',
  continuous_learning: 'Commitment to continuous professional development.',
  goal_orientation: 'Setting and achieving personal and professional goals.',
};

/* ---------- HR / Admin: whole organisation ---------- */

const hr = withReadCache(axios.create({ baseURL: `${API_BASE_URL}/pms/hr`, withCredentials: true }));

export interface HrMember extends TeamMember { managerName: string; email: string; finalRating?: number; levelChange: string; salaryRevisionDate: string; managerSummary: string }
export interface HrOverview {
  aiConfigured: boolean; cycle: { month: string; year: number; label: string; period: string }; years: number[];
  stages: Record<string, number>;
  managers: { manager: string; total: number; submitted: number; reviewed: number; done: number }[];
  distribution: { band: string; count: number }[];
  members: HrMember[]; message?: string; senders: string[];
}
export type HrMemberView = PmsOverview & { review: ManagerReview & { finalRating?: number; salaryRevisionDate: string } };
export interface Calibration { headline: string; insights: { title: string; detail: string; level: string; people: string[] }[]; nextSteps: string[] }
export interface FinalRecommendation { finalRating: number; designationChange: string; levelChange: string; rationale: string; checks: string[] }
export interface FinalizeInput { finalRating: string; designationChange: string; levelChange: string; salaryRevisionDate: string; action: 'save' | 'done' | 'back-to-manager' | 'reopen' }

export interface PmsRecord {
  employeeId: string; name: string; email: string; phone: string; designation: string; department: string; managerName: string; joiningDate: string;
  gennextExperience: string; overallExperience: string; stage: string; startDate: string; endDate: string; notifiedAt: string;
  cycle: { month: string; year: number; label: string; period: string }; senders: string[]; aiConfigured: boolean; hr: { name: string; designation: string; email: string };
  message?: string; mailError?: string;
}
export interface RecordInput {
  phone: string; department: string; gennextExperience: string; overallExperience: string; startDate: string; endDate: string;
  notify: boolean; from: string; subject: string; body: string;
}
export interface CycleReport { executiveSummary: string; highlights: string[]; risks: string[]; recommendations: string[] }

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const HR_STAGES = ['Not initiated', 'Initiated by HR', 'Submitted by Employee', 'Reviewed by Manager', 'PMS Done'];

export const pmsHrApi = {
  overview: (q: CycleQuery) => call<HrOverview>(() => hr.get('', { params: q }), 'Could not load the PMS overview.'),
  initiate: (q: CycleQuery, body: { all: boolean; employeeIds: string[]; startDate: string; endDate: string }) =>
    call<HrOverview>(() => hr.post('/initiate', body, { params: q }), 'Could not open the appraisal.'),
  member: (id: string, q: CycleQuery) => call<HrMemberView>(() => hr.get(`/${encodeURIComponent(id)}`, { params: q }), 'Could not load this appraisal.'),
  finalize: (id: string, q: CycleQuery, input: FinalizeInput) =>
    call<HrMemberView>(() => hr.put(`/${encodeURIComponent(id)}/finalize`, input, { params: q }), 'Could not save.'),
  aiCalibration: (q: CycleQuery) => call<Calibration>(() => hr.post('/ai/calibration', null, { params: q }), 'The AI could not prepare insights.'),
  record: (id: string, q: CycleQuery) => call<PmsRecord>(() => hr.get(`/${encodeURIComponent(id)}/record`, { params: q }), 'Could not load the employee details.'),
  saveRecord: (id: string, q: CycleQuery, input: RecordInput) =>
    call<PmsRecord>(() => hr.put(`/${encodeURIComponent(id)}/record`, input, { params: q }), 'Could not save the PMS.'),
  aiInvite: (id: string, q: CycleQuery, body: { startDate: string; endDate: string; note: string }) =>
    call<{ subject: string; body: string }>(() => hr.post(`/${encodeURIComponent(id)}/ai/invite`, body, { params: q }), 'The AI could not write the email.'),
  aiReport: (q: CycleQuery) => call<CycleReport>(() => hr.post('/ai/report', null, { params: q }), 'The AI could not write the report.'),
  exportEmployee: async (id: string, name: string, q: CycleQuery) => {
    const blob = await call<Blob>(() => hr.get(`/${encodeURIComponent(id)}/export`, { params: q, responseType: 'blob' }), 'Could not download this appraisal.');
    save(blob, `PMS-${name.replace(/\s+/g, '-')}-${q.cycle ?? ''}-${q.year ?? ''}.xlsx`);
  },
  aiFinal: (id: string, q: CycleQuery) => call<FinalRecommendation>(() => hr.post(`/${encodeURIComponent(id)}/ai/final`, null, { params: q }), 'The AI could not prepare a recommendation.'),
  export: async (q: CycleQuery) => {
    const blob = await call<Blob>(() => hr.get('/export', { params: q, responseType: 'blob' }), 'Could not download the PMS report.');
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PMS-report-${q.cycle ?? ''}-${q.year ?? ''}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
