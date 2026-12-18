import { Alert } from '@mui/material';
import { ChartLine } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import { useLegacyModule } from '../../hooks/useLegacyModule';

type Row = Record<string, string>;
const columns: Column<Row>[] = [
  { key: 'name', label: 'Employee', value: (r) => r['employeeName'] ?? '' },
  { key: 'empId', label: 'Employee ID', value: (r) => r['employeeId'] ?? '', hidden: true },
  { key: 'designation', label: 'Designation', value: (r) => r['designation'] ?? '' },
  { key: 'year', label: 'Year', value: (r) => r['assessmentYear'] ?? '' },
  { key: 'cycle', label: 'Cycle', value: (r) => r['appraisalCycle'] ?? '' },
  { key: 'rm', label: 'Reporting manager', value: (r) => r['manager'] ?? '' },
  { key: 'summary', label: 'Manager summary', value: (r) => r['rating'] ?? '', hidden: true },
  { key: 'dcr', label: 'DCR', value: (r) => r['dcr'] ?? '', hidden: true },
  { key: 'stage', label: 'Stage status', value: (r) => r['stage'] ?? '' },
];

export default function PmsReportPage() {
  const { rows, loading, error } = useLegacyModule<Row>('performance');
  
  return (
    <>
      <PageHeader icon={ChartLine} title="PMS report" subtitle="Appraisal progress for every employee and cycle." tone="var(--gn-violet)"  />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <DataTable rows={rows} columns={columns} loading={loading} getKey={(r, i) => r.__id ?? String(r.id ?? i)} exportName="pms-report"
        filters={[{ key: 'year', label: 'Year', value: (r) => String(r['year'] ?? '') }, { key: 'cycle', label: 'Cycle', value: (r) => String(r['cycle'] ?? '') }, { key: 'rm', label: 'Manager', value: (r) => String(r['rm'] ?? '') }]} 
        emptyTitle="No appraisals in this view" emptyHint="Once a PMS cycle is initiated, every employee’s progress shows up here."  />
    </>
  );
}
