import { Alert } from '@mui/material';
import { UserRoundPlus } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { useLegacyModule } from '../../hooks/useLegacyModule';

interface OnboardingRow extends Record<string, unknown> {
  id: number;
  candidateName: string;
  email: string;
  contact: string;
  designation: string;
  mailStatus: string;
  reportingManager: string;
  createdAt: string;
}

const columns: Column<OnboardingRow>[] = [
  { key: 'candidateName', label: 'Candidate', value: (row) => row.candidateName ?? '' },
  { key: 'email', label: 'Email', value: (row) => row.email ?? '' },
  { key: 'contact', label: 'Contact', value: (row) => row.contact ?? '' },
  { key: 'designation', label: 'Designation', value: (row) => row.designation ?? '' },
  { key: 'mailStatus', label: 'Mail status', value: (row) => row.mailStatus ?? '', status: true },
  { key: 'reportingManager', label: 'Reporting manager', value: (row) => row.reportingManager ?? '' },
  { key: 'createdAt', label: 'Added', value: (row) => String(row.createdAt ?? '').slice(0, 10), hidden: true },
];

export default function OnboardingPage() {
  const { rows, loading, error } = useLegacyModule<OnboardingRow>('onboarding');
  return (
    <>
      <PageHeader icon={UserRoundPlus} title="Onboarding" subtitle={`${rows.length} candidate records from MySQL.`} />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} exportName="onboarding" getKey={(row) => String(row.id)}
        searchPlaceholder="Search candidates…" dateFilter={{ label: 'Added date', value: (row) => String(row.createdAt ?? '').slice(0, 10) }}
        filters={[{ key: 'mailStatus', label: 'Mail status', value: (row) => row.mailStatus ?? '' }]}
        emptyTitle="No onboarding records" emptyHint="Candidate onboarding records from MySQL will appear here." />
    </>
  );
}
