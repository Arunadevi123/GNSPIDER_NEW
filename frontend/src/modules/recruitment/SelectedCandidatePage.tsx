import { Alert } from '@mui/material';
import { Award } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { useLegacyModule } from '../../hooks/useLegacyModule';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'candidate', label: 'Candidate', value: (r) => r['candidate'] ?? '' },
  { key: 'email', label: 'Email', value: (r) => r['email'] ?? '' },
  { key: 'contact', label: 'Contact', value: (r) => r['contact'] ?? '' },
  { key: 'yoe', label: 'Experience', value: (r) => r['yoe'] ?? '' },
];

export default function SelectedCandidatePage() {
  const { rows, loading, error } = useLegacyModule<Row>('selected-candidates');
  
  return (
    <>
      <PageHeader icon={Award} title="Selected candidates" subtitle="Candidates who cleared all rounds, ready for onboarding." tone="var(--gn-success)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="selected-candidates"
         
        emptyTitle="No selections yet" emptyHint="Candidates appear here once they clear the final round."  />
    </>
  );
}
