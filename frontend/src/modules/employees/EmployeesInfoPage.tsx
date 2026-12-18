import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Alert, Avatar, Box, Button, IconButton, TextField, Tooltip, Typography } from '@mui/material';
import { Contact, Eye, ImageOff, Pencil, Phone, Plus, Trash2, Upload, UserCheck } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import DataTable, { type Column } from '../../components/ui/DataTable';
import FormDialog from '../../components/ui/FormDialog';
import { InsightCard } from '../../components/ui/smart';
import { useNavigate } from 'react-router-dom';
import { employeeDetailsApi, type EmployeeDetailsRow } from '../../api/authApi';

interface EmployeeInfo extends EmployeeDetailsRow {}
const emptyForm = { name: '', employeeId: '', email: '', contact: '', designation: '', image: '' };

export default function EmployeesInfoPage() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState<EmployeeInfo[]>([]);
  const [focus, setFocus] = useState<'' | 'contact' | 'photo' | 'complete'>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [form, setForm] = useState(emptyForm);
  useEffect(() => {
    employeeDetailsApi.list()
      .then(setEmployees)
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : 'Unable to load employee details.'))
      .finally(() => setLoading(false));
  }, []);
  const openAdd = () => { setEditing(null); setForm(emptyForm); setDialogOpen(true); };
  const openEdit = (row: EmployeeInfo) => { setEditing(row.id); setForm({ name: row.name, employeeId: row.employeeId, email: row.email, contact: row.contact, designation: row.designation, image: row.image }); setDialogOpen(true); };
  const uploadImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setForm((current) => ({ ...current, image: typeof reader.result === 'string' ? reader.result : '' }));
    reader.readAsDataURL(file);
    event.target.value = '';
  };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const row: EmployeeInfo = { ...form, id: editing ?? Date.now() };
    setEmployees((current) => editing ? current.map((item) => item.id === editing ? row : item) : [row, ...current]);
    setDialogOpen(false); setEditing(null); setForm(emptyForm);
  };
  const remove = (id: number) => setEmployees((current) => current.filter((row) => row.id !== id));

  const blankish = (v: unknown) => !String(v ?? '').trim();
  const completeness = (r: EmployeeInfo) => Math.round(([r.name, r.employeeId, r.email, r.contact, r.designation, r.image].filter((v) => !blankish(v)).length / 6) * 100);
  const noContact = employees.filter((r) => blankish(r.contact)).length;
  const noPhoto = employees.filter((r) => blankish(r.image)).length;
  const complete = employees.filter((r) => completeness(r) === 100).length;
  const shown = useMemo(() => employees.filter((r) => focus === 'contact' ? blankish(r.contact) : focus === 'photo' ? blankish(r.image) : focus === 'complete' ? completeness(r) === 100 : true), [employees, focus]);
  const toggle = (f: typeof focus) => setFocus((c) => (c === f ? '' : f));

  const columns: Column<EmployeeInfo>[] = [
    { key: 'name', label: 'Employee', value: (r) => r.name, render: (r) => (
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2 }}>
        <Avatar src={r.image || undefined} alt={r.name} sx={{ width: 38, height: 38, fontSize: 13, fontWeight: 800, background: 'var(--gn-gradient)' }}>{r.name.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase()}</Avatar>
        <Box sx={{ minWidth: 0 }}><Box sx={{ fontWeight: 800 }}>{r.name}</Box><Box sx={{ fontSize: 12, color: 'var(--gn-text-3)' }}>{r.employeeId}</Box></Box>
      </Box>) },
    { key: 'email', label: 'Email', value: (r) => r.email },
    { key: 'contact', label: 'Contact', value: (r) => r.contact, render: (r) => r.contact || <Box component="span" sx={{ color: 'var(--gn-warning)', fontWeight: 700 }}>Missing</Box> },
    { key: 'designation', label: 'Designation', value: (r) => r.designation },
    { key: 'complete', label: 'Profile', value: (r) => completeness(r), render: (r) => {
      const p = completeness(r); const tone = p === 100 ? 'var(--gn-success)' : p >= 67 ? 'var(--gn-primary)' : 'var(--gn-warning)';
      return <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 120 }}><Box sx={{ flex: 1, height: 7, borderRadius: 9, bgcolor: 'var(--gn-surface-3)' }}><Box sx={{ width: `${p}%`, height: '100%', borderRadius: 9, bgcolor: tone }} /></Box><Box sx={{ fontWeight: 800, fontSize: 12.5, color: tone }}>{p}%</Box></Box>;
    } },
    { key: 'id', label: 'Employee ID', value: (r) => r.employeeId, hidden: true },
  ];

  return (
    <>
      <PageHeader icon={Contact} title="Employee info" subtitle={loading ? 'Loading employee details…' : `${employees.length} records · ${complete} complete profiles`}
        actions={<Button variant="contained" startIcon={<Plus size={17} />} onClick={openAdd}>Add employee info</Button>} />
      {loadError && <Alert severity="error" sx={{ mb: 2 }}>{loadError}</Alert>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' }, gap: 1.6, mb: 2.4 }}>
        <InsightCard icon={UserCheck} tone="var(--gn-success)" title={`${complete} complete profiles`} detail="Every field and a photo" active={focus === 'complete'} onClick={() => toggle('complete')} />
        <InsightCard icon={Phone} tone="var(--gn-warning)" title={`${noContact} without a contact number`} detail="Click to list them" active={focus === 'contact'} onClick={() => toggle('contact')} />
        <InsightCard icon={ImageOff} tone="var(--gn-t4, var(--gn-primary))" title={`${noPhoto} without a photo`} detail="Initials are shown instead" active={focus === 'photo'} onClick={() => toggle('photo')} />
      </Box>
      <DataTable rows={shown} columns={columns} loading={loading} exportName="employee-info" getKey={(r) => String(r.id)}
        filters={[{ key: 'designation', label: 'Designation', value: (r) => r.designation }]}
        searchPlaceholder="Search name, ID, email or phone…"
        rowActions={(r) => (
          <Box sx={{ display: 'flex', gap: 0.4 }}>
            <Tooltip title="View profile"><IconButton size="small" onClick={() => navigate(`/employee-profile/${encodeURIComponent(r.employeeId)}`, { state: { employee: r } })}><Eye size={16} /></IconButton></Tooltip>
            <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(r)}><Pencil size={16} /></IconButton></Tooltip>
            <Tooltip title="Remove"><IconButton size="small" color="error" onClick={() => remove(r.id)}><Trash2 size={16} /></IconButton></Tooltip>
          </Box>
        )}
        emptyTitle="No employee info yet" emptyAction={<Button variant="contained" startIcon={<Plus size={16} />} onClick={openAdd}>Add employee info</Button>} />

      <FormDialog open={dialogOpen} onClose={() => setDialogOpen(false)} onSubmit={save} icon={Contact} title={editing ? 'Edit employee info' : 'Add employee info'} subtitle="Name, contact and designation" submitLabel={editing ? 'Save changes' : 'Add employee'}>
        <Box sx={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 2 }}>
          <Avatar src={form.image || undefined} sx={{ width: 64, height: 64, background: 'var(--gn-gradient)', fontWeight: 800 }}>{form.name ? form.name[0].toUpperCase() : '?'}</Avatar>
          <Button component="label" variant="outlined" startIcon={<Upload size={17} />}>{form.image ? 'Change photo' : 'Upload photo'}<input hidden type="file" accept="image/*" onChange={uploadImage} /></Button>
          <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>Optional · JPG or PNG</Typography>
        </Box>
        <TextField label="Employee name" required fullWidth value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <TextField label="Employee ID" required fullWidth value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} />
        <TextField label="Email address" type="email" required fullWidth value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <TextField label="Contact number" required fullWidth value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} />
        <TextField label="Designation" required fullWidth value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
      </FormDialog>
    </>
  );
}
