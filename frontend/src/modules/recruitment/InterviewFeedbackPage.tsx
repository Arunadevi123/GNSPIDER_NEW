import { Alert } from '@mui/material';
import { MessageSquareText } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { useLegacyModule } from '../../hooks/useLegacyModule';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'date', label: 'Interview date', value: (r) => r['date'] ?? '' },
  { key: 'candidate', label: 'Candidate', value: (r) => r['candidate'] ?? '' },
  { key: 'link', label: 'Meeting link', value: (r) => r['meetingLink'] ?? '', hidden: true },
  { key: 'yoe', label: 'Experience', value: (r) => r['yoe'] ?? '', hidden: true },
  { key: 'feedback', label: 'Interviewer feedback', value: (r) => r['feedback'] ?? '' },
  { key: 'round', label: 'Round & result', value: (r) => `${r['interviewRound'] ?? ''} ${r['resultStatus'] ?? ''}`.trim() },
  { key: 'hrRound', label: 'HR round', value: (r) => r['hrRound'] ?? '', hidden: true },
  { key: 'hrResult', label: 'HR result', value: (r) => r['finalHrResult'] ?? r['hrStatus'] ?? '', status: true },
];

export default function InterviewFeedbackPage() {
  const { rows, loading, error } = useLegacyModule<Row>('interview-feedback');
  
  return (
    <>
      <PageHeader icon={MessageSquareText} title="Interview feedback" subtitle="Feedback and results from every interview round." tone="var(--gn-accent)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="interview-feedback"
         dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No feedback recorded" emptyHint="Interview feedback will appear here after each round."  />
    </>
  );
}
