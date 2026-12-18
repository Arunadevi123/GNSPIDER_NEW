import { Alert } from '@mui/material';
import { Workflow } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { useLegacyModule } from '../../hooks/useLegacyModule';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'date', label: 'Date', value: (r) => r['date'] ?? '' },
  { key: 'candidate', label: 'Candidate', value: (r) => r['candidate'] ?? '' },
  { key: 'email', label: 'Email', value: (r) => r['email'] ?? '', hidden: true },
  { key: 'yoe', label: 'Experience', value: (r) => r['yoe'] ?? '' },
  { key: 'round', label: 'Round', value: (r) => r['interviewRound'] ?? '' },
  { key: 'interviewer', label: 'Interviewer', value: (r) => r['assignedEmployee'] ?? '' },
  { key: 'status', label: 'Status', value: (r) => r['status'] ?? '' },
];

export default function InterviewProcessPage() {
  const { rows, loading, error } = useLegacyModule<Row>('interview-process');
  
  return (
    <>
      <PageHeader icon={Workflow} title="Interview process" subtitle="Candidates moving through the interview pipeline." tone="var(--gn-primary)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="interview-process"
         dateFilter={{ label: 'Date range', value: (r) => r['date'] ?? '' }}
        emptyTitle="No candidates in process" emptyHint="Shortlisted candidates will show up here as interviews are scheduled."  />
    </>
  );
}
