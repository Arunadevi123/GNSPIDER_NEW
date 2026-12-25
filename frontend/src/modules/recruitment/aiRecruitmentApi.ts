import axios from 'axios';
import { API_BASE_URL } from '../../api/baseUrl';

/* Client for /api/recruitment: AI resume screening, interviews, invitations and Excel reports (HR and Admin). */
const client = axios.create({ baseURL: `${API_BASE_URL}/recruitment`, withCredentials: true });

async function call<T>(run: () => Promise<{ data: T }>, fallback: string): Promise<T> {
  try {
    return (await run()).data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const data = error.response?.data as { message?: string; detail?: string } | Blob | undefined;
      if (data && !(data instanceof Blob)) throw new Error(data.message || data.detail || fallback, { cause: error });
      if (!error.response) throw new Error(`${fallback} Check that the API is running.`, { cause: error });
    }
    throw new Error(fallback, { cause: error });
  }
}

export type CandidateStatus = 'NEW' | 'SHORTLISTED' | 'REJECTED' | 'INTERVIEWING' | 'SELECTED' | 'NOT_SELECTED';
export type AiStatus = 'PENDING' | 'RUNNING' | 'DONE' | 'FAILED' | 'SKIPPED';
export type RoundResult = 'PENDING' | 'CLEARED' | 'SELECTED' | 'REJECTED' | 'NO_SHOW';

export interface RecruitConfig {
  aiConfigured: boolean; shortlistScore: number; senders: string[]; defaultSender?: string; companyName: string;
  me: { employeeId: string; name: string; email: string; designation: string };
}
export interface Job {
  id: number; requestId?: string; date?: string; role: string; yoe?: string; skills?: string; responsibilities?: string; location?: string; status?: string;
  counts: { total?: number; shortlisted?: number; rejected?: number; selected?: number; toReview?: number };
}
export interface Interview {
  id: number; candidateId: number; roundNo: number; roundName: string; scheduledAt: string; durationMinutes: number; mode: string;
  meetingLink?: string; venue?: string; interviewer?: string; result: RoundResult; feedback?: string; invitesSent: number; scheduledBy?: string; resultBy?: string;
}
export interface Candidate {
  id: number; jobId: number; jobRole?: string; name?: string; email?: string; phone?: string; experienceYears?: number; currentCompany?: string;
  currentLocation?: string; skills: string[]; matchedSkills: string[]; missingSkills: string[]; aiScore?: number; aiRecommendation?: 'SHORTLIST' | 'REJECT';
  aiSummary?: string; aiReasons: string[]; aiStatus: AiStatus; aiError?: string; status: CandidateStatus; decisionNote?: string; decidedBy?: string;
  decidedAt?: string; duplicateOf?: number; resumeFileName?: string; uploadedBy?: string; createdAt?: string; interviews: Interview[]; emailsSent: number;
}
export interface EmailLog { id: number; kind: string; fromEmail: string; fromName?: string; toEmail: string; subject: string; body: string; status: string; error?: string; sentAt: string }
export interface InterviewInput { roundName: string; scheduledAt: string; durationMinutes: number; mode: string; meetingLink?: string; venue?: string; interviewer?: string }

export const STATUS_LABEL: Record<CandidateStatus, string> = {
  NEW: 'Pending HR review', SHORTLISTED: 'Shortlisted', REJECTED: 'Rejected', INTERVIEWING: 'Interviewing', SELECTED: 'Selected', NOT_SELECTED: 'Not selected',
};
export const RESULT_LABEL: Record<RoundResult, string> = { PENDING: 'Result pending', CLEARED: 'Cleared', SELECTED: 'Selected', REJECTED: 'Rejected', NO_SHOW: 'No show' };

async function download(path: string, params: Record<string, unknown>, fileName: string, fallback: string) {
  const blob = await call(() => client.get<Blob>(path, { params, responseType: 'blob' }), fallback);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${fileName}-${new Date().toISOString().slice(0, 10)}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const recruitmentApi = {
  config: () => call(() => client.get<RecruitConfig>('/config'), 'Unable to load recruitment settings.'),
  jobs: () => call(() => client.get<Job[]>('/jobs'), 'Unable to load positions.'),
  candidates: (jobId?: number) => call(() => client.get<Candidate[]>('/candidates', { params: jobId ? { jobId } : {} }), 'Unable to load candidates.'),
  upload: (jobId: number, files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return call(() => client.post<(Candidate | { skipped: string[] })[]>(`/jobs/${jobId}/resumes`, form), 'Unable to upload the resumes.');
  },
  acceptAi: (jobId: number) => call(() => client.post<{ shortlisted: number; rejected: number }>(`/jobs/${jobId}/accept-ai`), 'Unable to apply the AI recommendations.'),
  decide: (ids: number[], decision: 'SHORTLISTED' | 'REJECTED' | 'NEW', note?: string) =>
    call(() => client.post<Candidate[]>('/candidates/decision', { ids, decision, note }), 'Unable to save the decision.'),
  rescreen: (id: number) => call(() => client.post<Candidate>(`/candidates/${id}/rescreen`), 'Unable to screen again.'),
  updateContact: (id: number, body: { name: string; email: string; phone: string }) => call(() => client.put<Candidate>(`/candidates/${id}/contact`, body), 'Unable to save the contact details.'),
  remove: (id: number) => call(() => client.delete(`/candidates/${id}`), 'Unable to delete the candidate.'),
  resumeUrl: (id: number) => `${API_BASE_URL}/recruitment/candidates/${id}/resume`,
  emails: (id: number) => call(() => client.get<EmailLog[]>(`/candidates/${id}/emails`), 'Unable to load the emails.'),
  schedule: (candidateId: number, body: InterviewInput) => call(() => client.post<Interview>(`/candidates/${candidateId}/interviews`, body), 'Unable to schedule the interview.'),
  reschedule: (id: number, body: InterviewInput) => call(() => client.put<Interview>(`/interviews/${id}`, body), 'Unable to update the interview.'),
  draftInvite: (id: number, note?: string) => call(() => client.post<{ subject: string; body: string; to: string }>(`/interviews/${id}/draft-invite`, { note }), 'Unable to write the email.'),
  sendInvite: (id: number, body: { from: string; to: string; subject: string; body: string }) => call(() => client.post<Interview>(`/interviews/${id}/send-invite`, body), 'Unable to send the email.'),
  recordResult: (id: number, result: RoundResult, feedback: string) => call(() => client.put<Interview>(`/interviews/${id}/result`, { result, feedback }), 'Unable to save the result.'),
  exportScreening: (jobId?: number) => download('/export/screening', jobId ? { jobId } : {}, 'screening-results', 'Unable to download the screening results.'),
  exportInterviews: (jobId?: number) => download('/export/interviews', jobId ? { jobId } : {}, 'interview-report', 'Unable to download the interview report.'),
};
