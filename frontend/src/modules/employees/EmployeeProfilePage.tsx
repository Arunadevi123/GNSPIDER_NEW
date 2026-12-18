import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BriefcaseBusiness,
  Building2,
  CreditCard,
  FileText,
  HeartHandshake,
  UserRound,
  Users,
  Upload,
  Download,
  Eye,
  Mail,
  Phone,
  MapPin,
  Camera,
  ShieldCheck,
  HeartPulse,
  Clock3,
  Gem,
  Pencil,
  ChevronLeft,
  ChevronRight,
  Check,
  Copy,
  EyeOff,
  Plus,
  Sparkles,
  X,
  Wand2,
} from 'lucide-react';
import { employeeDetailsApi, employeeDocumentsApi, profileChangeRequestApi, type EmployeeDocumentInfo, type ProfileChangeRequest } from '../../api/authApi';
import { useAuth } from '../../contexts/useAuth';
import { panelSx, panelTitle } from '../../components/ui/smartKit';
interface ProfileEmployee {
  name: string;
  employeeId: string;
  email: string;
  contact: string;
  designation: string;
  image: string;
}
const tabs = [
  { label: 'Personal Details', icon: UserRound },
  { label: 'Job Details', icon: BriefcaseBusiness },
  { label: 'Banking Details', icon: CreditCard },
  { label: 'Legal Document', icon: FileText },
  { label: 'Employee Benefits', icon: HeartHandshake },
  { label: 'Work Experience', icon: Building2 },
  { label: 'Reporting Structure', icon: Users },
];
const benefitItems = [
  {
    label: 'Medical Insurance',
    description: 'Health cover for hospital stays and treatment costs',
    icon: ShieldCheck,
  },
  {
    label: 'Emergency Medical',
    description: 'Support for sudden or urgent medical needs',
    icon: HeartPulse,
  },
  { label: 'Retirement', description: 'Long-term savings and pension planning', icon: Clock3 },
  { label: 'Stock Equity', description: 'Company shares and ownership grants', icon: Gem },
];
/** Every field shown in each section, used for per-section completeness and suggestions. */
const sectionFields: Record<string, string[]> = {
  'Personal Details': ['First Name', 'Last Name', 'Date of Birth', 'Gender', 'Marital Status', 'Nationality', 'Email Address', 'Phone Number', 'Emergency Contact Name', 'Emergency Contact Number', 'Home Address', 'Permanent Address', 'Blood Group', 'Highest Degree', 'Major Domain', 'College / University Name', 'Year of Passout', 'Percentage / CGPA'],
  'Job Details': ['Employee ID', 'Job Title', 'Employment Type', 'Date of Joining', 'Department', 'Designation', 'Work Location', 'Business Travel', 'Base Location', 'Appraisal Cycle', 'Total Experience', 'Existing PF Number'],
  'Banking Details': ['Bank Name', 'Branch', 'Account Number', 'IFSC Code', 'Salary Details'],
  'Legal Document': ['PAN Number', 'Aadhaar Number', 'Passport Number', 'Aadhaar File', 'PAN File', 'Passport File', 'Profile Document', 'Documents'],
  'Employee Benefits': ['Medical Insurance', 'Emergency Medical', 'Retirement', 'Stock Equity'],
  'Work Experience': ['Organization Name', 'Experience Designation', 'From Date', 'To Date', 'Duration', 'Total Experience', 'Previous Organization', 'Old Experience'],
  'Reporting Structure': ['Reporting Manager', 'Department', 'Work Location', 'Employment Type', 'Business Travel'],
};
/** Fields HR needs most; suggested first when missing. */
const PRIORITY = ['Phone Number', 'Emergency Contact Number', 'Emergency Contact Name', 'Date of Birth', 'Date of Joining', 'Account Number', 'IFSC Code', 'PAN Number', 'Aadhaar Number', 'Blood Group', 'Reporting Manager', 'Department', 'Home Address'];
const SENSITIVE_FIELDS = new Set(['Account Number', 'Aadhaar Number', 'PAN Number', 'Passport Number', 'Salary Details', 'Existing PF Number']);
const mask = (v: string) => (v.length <= 4 ? '••••' : `${'•'.repeat(Math.min(8, v.length - 4))}${v.slice(-4)}`);
const sectionTitle: Record<string, string> = {
  'Personal Details': 'Personal details', 'Job Details': 'Employment information', 'Banking Details': 'Bank account', 'Legal Document': 'Identity & statutory documents',
  'Employee Benefits': 'Benefits', 'Work Experience': 'Work experience', 'Reporting Structure': 'Reporting line',
};
const profileLabels: Record<string, string> = {
  'First Name': 'First name',
  'Last Name': 'Last name',
  'Date of Birth': 'Date of birth',
  'Marital Status': 'Marital status',
  'Blood Group': 'Blood group',
  'Emergency Contact Name': 'Contact name',
  'Emergency Contact Number': 'Contact number',
  'Email Address': 'Email address',
  'Phone Number': 'Phone number',
  'Home Address': 'Home address',
  'Permanent Address': 'Permanent address',
  'Highest Degree': 'Highest degree',
  'Major Domain': 'Major domain',
  'College / University Name': 'College',
  'Year of Passout': 'Year of passout',
};
const profileFieldKeys: Record<string, string> = {
  'First Name': 'firstName',
  'Last Name': 'lastName',
  'Date of Birth': 'dob',
  Gender: 'gender',
  'Marital Status': 'maritalStatus',
  Nationality: 'nationality',
  'Email Address': 'email',
  'Phone Number': 'contact',
  'Emergency Contact Name': 'emergencyContactName',
  'Emergency Contact Number': 'emergencyContactNumber',
  'Home Address': 'homeAddress',
  'Permanent Address': 'permanentAddress',
  'Employee ID': 'employeeId',
  'Job Title': 'jobTitle',
  'Employment Type': 'employmentType',
  'Date of Joining': 'dateOfJoining',
  Department: 'department',
  Designation: 'designationName',
  'Work Location': 'workLocation',
  'Business Travel': 'businessTravel',
  'Base Location': 'baseLocation',
  'Appraisal Cycle': 'appraisalCycle',
  'Total Experience': 'totalExperience',
  'Existing PF Number': 'existingPfNumber',
  'Bank Name': 'bankName',
  Branch: 'bankBranch',
  'Account Number': 'bankAccountNumber',
  'IFSC Code': 'ifscCode',
  'Salary Details': 'salaryDetails',
  'PAN Number': 'panNumber',
  'Aadhaar Number': 'aadharNumber',
  'Passport Number': 'passportNumber',
  'Aadhaar File': 'aadharFilePath',
  'PAN File': 'panFilePath',
  'Passport File': 'passportFilePath',
  Documents: 'documents',
  'Medical Insurance': 'healthInsurance',
  'Emergency Medical': 'emergencyMedical',
  Retirement: 'retirement',
  'Stock Equity': 'stockEquity',
  'Organization Name': 'organizationName',
  'Experience Designation': 'designationName',
  'From Date': 'startDate',
  'To Date': 'endDate',
  Duration: 'duration',
  'Previous Organization': 'earlierOrganization',
  'Old Experience': 'oldExperience',
  'Reporting Manager': 'reportingManager',
  'Highest Degree': 'highestDegree',
  'Major Domain': 'majorDomain',
  'College / University Name': 'collegeUniversityName',
  'Year of Passout': 'yearOfPassout',
  'Percentage / CGPA': 'percentageCgpa',
  'Profile Document': 'profileDoc',
  'Blood Group': 'bloodGroup',
};
const fieldsFromRecord = (record: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(profileFieldKeys).map(([label, key]) => {
      const value = record[key] == null ? '' : String(record[key]);
      return [label, value.toLowerCase() === 'undefined' ? '' : value];
    }),
  );
const addMonths = (dateValue: string, months: number) => {
  const date = new Date(dateValue);
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  date.setDate(Math.min(day, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()));
  return date;
};
export default function EmployeeProfilePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isEmployee = user?.role === 'EMPLOYEE';
  const showTeamStructure = user?.role === 'ADMIN' || user?.role === 'MANAGER' || user?.role === 'TEAM_MANAGER' || user?.role === 'PROJECT_MANAGER' || user?.role === 'EMPLOYEE';
  const profileTabs = showTeamStructure ? tabs : tabs.filter(({ label }) => label !== 'Reporting Structure');
  const routeState = location.state as { employee?: ProfileEmployee; returnTo?: string } | null;
  const employee = routeState?.employee;
  const isOwnProfile = location.pathname === '/profile' && !employee;
  const [activeTab, setActiveTab] = useState('Personal Details');
  const [profileValues, setProfileValues] = useState<Record<string, string>>({});
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recordId, setRecordId] = useState<number | null>(null);
  const [detailError, setDetailError] = useState('');
  const [profileRequest, setProfileRequest] = useState<ProfileChangeRequest | null>(null);
  const [requestMessage, setRequestMessage] = useState('');
  const [resumeInfo, setResumeInfo] = useState<EmployeeDocumentInfo | null>(null);
  const [templateInfo, setTemplateInfo] = useState<EmployeeDocumentInfo | null>(null);
  const [documentBusy, setDocumentBusy] = useState(false);
  const [documentError, setDocumentError] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewType, setPreviewType] = useState('');
  const [resumePreviewOpen, setResumePreviewOpen] = useState(false);
  const requestedEmployeeId = decodeURIComponent(location.pathname.split('/').pop() ?? '');
  const person: ProfileEmployee = isOwnProfile
    ? {
        name: user?.name ?? 'Employee',
        employeeId: user?.id ?? '',
        email: user?.email ?? '',
        contact: '',
        designation: '',
        image: '',
      }
    : (employee ?? {
        name: 'Employee',
        employeeId: requestedEmployeeId,
        email: '',
        contact: '',
        designation: '',
        image: '',
      });
  const canUploadResume = (isOwnProfile && isEmployee) || user?.role === 'ADMIN' || user?.role === 'HR';
  const canManageResumeTemplate = user?.role === 'ADMIN' || user?.role === 'HR';
  const details =
    activeTab === 'Personal Details'
      ? [
          ['First Name', person.name],
          ['Last Name', ''],
          ['Date of Birth', ''],
          ['Gender', ''],
          ['Marital Status', ''],
          ['Nationality', ''],
          ['Email Address', person.email],
          ['Phone Number', person.contact],
          ['Emergency Contact Name', ''],
          ['Emergency Contact Number', ''],
          ['Home Address', ''],
          ['Permanent Address', ''],
          ['Blood Group', ''],
        ]
      : activeTab === 'Job Details'
        ? [
            ['Employee ID', person.employeeId],
            ['Job Title', ''],
            ['Employment Type', ''],
            ['Date of Joining', ''],
            ['Department', ''],
            ['Designation', person.designation],
            ['Work Location', ''],
            ['Business Travel', ''],
            ['Base Location', ''],
            ['Appraisal Cycle', ''],
            ['Total Experience', ''],
            ['Existing PF Number', ''],
          ]
        : activeTab === 'Banking Details'
          ? [
              ['Bank Name', ''],
              ['Branch', ''],
              ['Account Number', ''],
              ['IFSC Code', ''],
              ['Salary Details', ''],
            ]
          : activeTab === 'Legal Document'
            ? [
                ['PAN Number', ''],
                ['Aadhaar Number', ''],
                ['Passport Number', ''],
                ['Aadhaar File', ''],
                ['PAN File', ''],
                ['Passport File', ''],
                ['Profile Document', ''],
                ['Documents', ''],
              ]
            : activeTab === 'Employee Benefits'
              ? [
                  ['Medical Insurance', ''],
                  ['Emergency Medical', ''],
                  ['Retirement', ''],
                  ['Stock Equity', ''],
                ]
              : activeTab === 'Work Experience'
                ? [
                    ['Organization Name', ''],
                    ['Experience Designation', person.designation],
                    ['From Date', ''],
                    ['To Date', ''],
                    ['Duration', ''],
                    ['Total Experience', ''],
                    ['Previous Organization', ''],
                    ['Old Experience', ''],
                  ]
                : activeTab === 'Education Details'
                    ? [
                        ['Highest Degree', ''],
                        ['Major Domain', ''],
                        ['College / University Name', ''],
                        ['Year of Passout', ''],
                        ['Percentage / CGPA', ''],
                      ]
                    : activeTab === 'Reporting Structure'
                      ? [
                          ['Reporting Manager', profileValues['Reporting Manager'] || ''],
                          ['Department', profileValues.Department || ''],
                          ['Work Location', profileValues['Work Location'] || ''],
                          ['Employment Type', profileValues['Employment Type'] || ''],
                          ['Business Travel', profileValues['Business Travel'] || ''],
                        ]
                      : [];
  const extraFields =
    activeTab === 'Personal Details'
      ? [
          'Highest Degree',
          'Major Domain',
          'College / University Name',
          'Year of Passout',
          'Percentage / CGPA',
        ]
      : [];
  const editFields = [...details.map(([label]) => label), ...extraFields].filter(
    (label) => Boolean(profileFieldKeys[label]) && label !== 'Employee ID',
  );
  const openEdit = () => {
    const values = Object.fromEntries(
      editFields.map((label) => {
        const row = details.find(([field]) => field === label);
        return [label, profileValues[label] ?? row?.[1] ?? ''];
      }),
    );
    setEditValues(values);
    setIsEditing(true);
  };
  const saveEdit = async () => {
    if (recordId == null) {
      setDetailError('Employee details are still loading. Try saving again in a moment.');
      return;
    }
    const changes = Object.fromEntries(
      Object.entries(editValues)
        .filter(([label]) => profileFieldKeys[label])
        .map(([label, value]) => [profileFieldKeys[label], value]),
    );
    setSaving(true);
    try {
      if (isEmployee && isOwnProfile) {
        const submitted = await profileChangeRequestApi.submit(changes);
        setProfileRequest(submitted);
        setRequestMessage('Your profile changes were sent to HR for approval. They will appear on your profile after approval.');
      } else {
        const updated = await employeeDetailsApi.update(recordId, changes);
        setProfileValues(fieldsFromRecord(updated));
      }
      setIsEditing(false);
      setDetailError('');
    } catch (error) {
      setDetailError(error instanceof Error ? error.message : 'Unable to save employee details.');
    } finally {
      setSaving(false);
    }
  };
  const profileName =
    `${profileValues['First Name'] || person.name} ${profileValues['Last Name'] || ''}`
      .split(/\s+/)
      .filter((part) => part && part.toLowerCase() !== 'undefined')
      .join(' ');
  const activeBenefitCount = benefitItems.filter(({ label }) =>
    Boolean(profileValues[label]),
  ).length;
  useEffect(() => {
    if (previewUrl) return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);
  const documentEmployeeId = isOwnProfile ? (user?.id ?? '') : person.employeeId;
  useEffect(() => {
    employeeDocumentsApi.template().then(setTemplateInfo).catch(() => setTemplateInfo(null));
    if (!documentEmployeeId || !(isEmployee || user?.role === 'ADMIN' || user?.role === 'HR')) {
      setResumeInfo(null);
      return;
    }
    employeeDocumentsApi.resume(isEmployee ? undefined : documentEmployeeId).then(setResumeInfo).catch(() => setResumeInfo(null));
  }, [documentEmployeeId, isEmployee, user?.role]);
  const resumeReminder = useMemo(() => {
    if (!isEmployee || !isOwnProfile || !resumeInfo?.uploadedAt) return null;
    const uploaded = new Date(resumeInfo.uploadedAt);
    const reminderDate = addMonths(resumeInfo.uploadedAt, 2);
    const dueDate = addMonths(resumeInfo.uploadedAt, 3);
    const today = new Date();
    if (today >= dueDate) return `Your resume update is due. Please upload your new resume (last updated ${uploaded.toLocaleDateString()}).`;
    if (today >= reminderDate) return `One month left to update your resume. Please upload the latest version by ${dueDate.toLocaleDateString()}.`;
    return null;
  }, [isEmployee, isOwnProfile, resumeInfo]);
  const handleResumeUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setDocumentError('');
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['pdf', 'doc', 'docx'].includes(extension ?? '')) {
      setDocumentError('Upload a PDF, DOC, or DOCX resume.');
      event.target.value = '';
      return;
    }
    setDocumentBusy(true);
    try {
      const saved = await employeeDocumentsApi.uploadResume(file, isEmployee ? undefined : documentEmployeeId);
      setResumeInfo(saved);
    } catch (error) {
      setDocumentError(error instanceof Error ? error.message : 'Unable to upload the resume.');
    } finally {
      setDocumentBusy(false);
      event.target.value = '';
    }
  };
  const handleTemplateUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setDocumentError('');
    setDocumentBusy(true);
    try {
      setTemplateInfo(await employeeDocumentsApi.uploadTemplate(file));
    } catch (error) {
      setDocumentError(error instanceof Error ? error.message : 'Unable to upload the resume template.');
    } finally {
      setDocumentBusy(false);
      event.target.value = '';
    }
  };
  const downloadDocument = async (kind: 'resume' | 'template') => {
    setDocumentError('');
    try {
      const blob = kind === 'resume'
        ? await employeeDocumentsApi.downloadResume(isEmployee ? undefined : documentEmployeeId)
        : await employeeDocumentsApi.downloadTemplate();
      const fileName = kind === 'resume' ? resumeInfo?.fileName : templateInfo?.fileName;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName || (kind === 'resume' ? 'resume' : 'resume-template');
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setDocumentError(error instanceof Error ? error.message : 'Unable to download the file.');
    }
  };
  const previewResume = async () => {
    try {
      const blob = await employeeDocumentsApi.downloadResume(isEmployee ? undefined : documentEmployeeId);
      setPreviewUrl(URL.createObjectURL(blob));
      setPreviewType(blob.type);
      setResumePreviewOpen(true);
    } catch (error) {
      setDocumentError(error instanceof Error ? error.message : 'Unable to preview the resume.');
    }
  };
  useEffect(() => {
    const employeeId = isOwnProfile
      ? (user?.id ?? '')
      : (employee?.employeeId ?? requestedEmployeeId);
    if (!employeeId) return;
    setRecordId(null);
    setProfileValues({});
    setDetailError('');
    let active = true;
    employeeDetailsApi
      .getByEmployeeId(employeeId)
      .then((record) => {
        if (!active) return;
        setRecordId(Number(record.id));
        setProfileValues(fieldsFromRecord(record));
        setDetailError('');
      })
      .catch((error: unknown) => {
        const status = (error as { response?: { status?: number } } | null)?.response?.status;
        if (active) {
          setDetailError(
            status === 403
              ? 'You do not have permission to view full details for this employee.'
              : status === 404 && isOwnProfile
                ? 'No employee profile record is linked to this account. Basic account details are shown.'
              : error instanceof Error
                ? error.message
                : 'Unable to load employee details.',
          );
          if (status === 404 && isOwnProfile) setRecordId(null);
        }
      });
    return () => {
      active = false;
    };
  }, [employee?.employeeId, isOwnProfile, requestedEmployeeId, user?.id]);
  useEffect(() => {
    if (!isEmployee || !isOwnProfile) return;
    let active = true;
    const refreshRequest = async () => {
      try {
        const requests = await profileChangeRequestApi.listMine();
        if (!active) return;
        const latest = requests.find((request) => request.status === 'PENDING') ?? requests[0] ?? null;
        setProfileRequest(latest);
        if (latest?.status === 'APPROVED') {
          const updated = await employeeDetailsApi.getByEmployeeId(user?.id ?? '');
          if (!active) return;
          setProfileValues(fieldsFromRecord(updated));
          const acknowledged = window.localStorage.getItem(`profile-change-ack-${latest.id}`) === 'true';
          setRequestMessage(acknowledged ? '' : 'HR approved your profile changes. The updates are now applied.');
        } else if (latest?.status === 'REJECTED') {
          const acknowledged = window.localStorage.getItem(`profile-change-ack-${latest.id}`) === 'true';
          setRequestMessage(acknowledged ? '' : (latest.reviewComment
            ? `HR did not approve your profile changes: ${latest.reviewComment}`
            : 'HR did not approve your profile changes. You can edit your profile and submit a new request.'));
        } else {
          setRequestMessage('');
        }
      } catch {
        // Keep the profile usable if the request history service is temporarily unavailable.
      }
    };
    void refreshRequest();
    const interval = window.setInterval(() => void refreshRequest(), 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [isEmployee, isOwnProfile, user?.id]);
  /* ---------- Smart profile helpers ---------- */
  const [revealed, setRevealed] = useState<string[]>([]);
  const [copied, setCopied] = useState('');
  const [editAfterSwitch, setEditAfterSwitch] = useState(false);
  const personFallback: Record<string, string> = {
    'First Name': person.name, 'Email Address': person.email, 'Phone Number': person.contact,
    'Employee ID': person.employeeId, Designation: person.designation, 'Experience Designation': person.designation,
  };
  const valueOf = (label: string) => (profileValues[label] || personFallback[label] || '').trim();
  const sectionStats = useMemo(() => Object.fromEntries(profileTabs.map(({ label }) => {
    const fields = sectionFields[label] ?? [];
    const filled = fields.filter((f) => valueOf(f)).length;
    return [label, { filled, total: fields.length, pct: fields.length ? Math.round((filled / fields.length) * 100) : 100, missing: fields.filter((f) => !valueOf(f)) }];
  })), [profileValues, person.name, person.email, person.contact, person.employeeId, person.designation, profileTabs.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const allFields = [...new Set(Object.keys(sectionStats).flatMap((t) => sectionFields[t] ?? []))];
  const strength = allFields.length ? Math.round((allFields.filter((f) => valueOf(f)).length / allFields.length) * 100) : 0;
  const strengthLabel = strength >= 90 ? 'All-star profile' : strength >= 60 ? 'Strong profile' : strength >= 30 ? 'Getting there' : 'Just started';
  const suggestions = useMemo(() => {
    const missing = allFields.filter((f) => !valueOf(f));
    return [...missing].sort((a, b) => (PRIORITY.indexOf(a) === -1 ? 99 : PRIORITY.indexOf(a)) - (PRIORITY.indexOf(b) === -1 ? 99 : PRIORITY.indexOf(b))).slice(0, 4)
      .map((f) => ({ field: f, tab: Object.keys(sectionStats).find((t) => sectionFields[t]?.includes(f)) ?? 'Personal Details' }));
  }, [sectionStats]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabIndex = profileTabs.findIndex((t) => t.label === activeTab);
  const prevTab = profileTabs[tabIndex - 1];
  const nextTab = profileTabs[tabIndex + 1];
  const isManagerRole = user?.role === 'MANAGER' || user?.role === 'TEAM_MANAGER';
  const currentUserName = (user?.name ?? '').trim().toLowerCase();
  const reportingManagerName = (profileValues['Reporting Manager'] ?? '').trim().toLowerCase();
  const managerCanEditProfile = isOwnProfile || (Boolean(currentUserName) && reportingManagerName === currentUserName);
  const canEdit = Boolean(recordId) && (!isManagerRole || managerCanEditProfile)
    && !(isEmployee && isOwnProfile && profileRequest?.status === 'PENDING');
  const goTab = (label: string, edit = false) => { setActiveTab(label); setIsEditing(false); setEditAfterSwitch(edit); };
  useEffect(() => { if (editAfterSwitch) { setEditAfterSwitch(false); if (canEdit) openEdit(); } }, [activeTab, editAfterSwitch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isEditing) return;
      if (e.key === 'Escape') setIsEditing(false);
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void saveEdit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const copy = (label: string, v: string) => { void navigator.clipboard?.writeText(v); setCopied(label); window.setTimeout(() => setCopied(''), 1200); };
  const initialsOf = profileName.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  const editBar = isEditing ? (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
      <Typography sx={{ display: { xs: 'none', md: 'block' }, fontSize: 12, color: 'var(--gn-text-3)', fontWeight: 600 }}>Ctrl+Enter to save · Esc to cancel</Typography>
      <Button variant="outlined" size="small" startIcon={<X size={15} />} onClick={() => setIsEditing(false)}>Cancel</Button>
      <Button variant="contained" size="small" startIcon={<Check size={15} />} disabled={saving} onClick={() => void saveEdit()}>{saving ? 'Saving…' : isEmployee && isOwnProfile ? 'Send to HR' : 'Save'}</Button>
    </Box>
  ) : (
    <Tooltip title={!recordId ? 'No employee record is linked yet' : !canEdit ? 'A change request is waiting for HR' : ''}>
      <span><Button variant="outlined" size="small" startIcon={<Pencil size={14} />} onClick={openEdit} disabled={!canEdit}>Edit section</Button></span>
    </Tooltip>
  );

  const tile = (label: string) => {
    const v = valueOf(label);
    const editable = isEditing && editFields.includes(label);
    const sensitive = SENSITIVE_FIELDS.has(label);
    const shown = sensitive && !revealed.includes(label) ? mask(v) : v;
    return (
      <Box key={label} sx={{ position: 'relative', p: 1.5, minHeight: 70, borderRadius: '14px', border: '1px solid', borderColor: v || editable ? 'var(--gn-border)' : 'color-mix(in srgb, var(--gn-warning) 40%, var(--gn-border))', borderStyle: v || editable ? 'solid' : 'dashed', bgcolor: v ? 'var(--gn-surface)' : 'color-mix(in srgb, var(--gn-warning) 5%, var(--gn-surface))', transition: 'border-color .15s, transform .15s', '&:hover': { borderColor: 'var(--gn-primary)' }, '&:hover .gn-tile-act': { opacity: 1 } }}>
        <Typography sx={{ fontSize: 11.5, fontWeight: 700, color: 'var(--gn-text-3)', textTransform: 'uppercase', letterSpacing: '.05em', mb: 0.5 }}>{profileLabels[label] ?? label}</Typography>
        {editable ? (
          <TextField size="small" fullWidth autoFocus={editFields[0] === label} value={editValues[label] ?? ''} placeholder={`Add ${(profileLabels[label] ?? label).toLowerCase()}`}
            onChange={(e) => setEditValues((c) => ({ ...c, [label]: e.target.value }))} />
        ) : v ? (
          <Typography sx={{ fontSize: 15, fontWeight: 750, color: 'var(--gn-text)', overflowWrap: 'anywhere', fontVariantNumeric: sensitive ? 'tabular-nums' : undefined }}>{shown}</Typography>
        ) : (
          <Box component="button" type="button" disabled={!canEdit} onClick={openEdit} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5, p: 0, border: 0, bgcolor: 'transparent', fontFamily: 'inherit', fontSize: 13.5, fontWeight: 700, color: canEdit ? 'var(--gn-warning)' : 'var(--gn-text-muted)', cursor: canEdit ? 'pointer' : 'default' }}>
            {canEdit ? <><Plus size={14} /> Add</> : 'Not provided'}
          </Box>
        )}
        {!editable && v && (
          <Box className="gn-tile-act" sx={{ position: 'absolute', top: 8, right: 8, display: 'flex', gap: 0.3, opacity: { xs: 1, md: sensitive ? 1 : 0 }, transition: 'opacity .15s' }}>
            {sensitive && <Tooltip title={revealed.includes(label) ? 'Hide' : 'Reveal'}><IconButton size="small" sx={{ p: 0.4 }} onClick={() => setRevealed((r) => (r.includes(label) ? r.filter((x) => x !== label) : [...r, label]))}>{revealed.includes(label) ? <EyeOff size={14} /> : <Eye size={14} />}</IconButton></Tooltip>}
            <Tooltip title={copied === label ? 'Copied' : 'Copy'}><IconButton size="small" sx={{ p: 0.4 }} onClick={() => copy(label, v)}>{copied === label ? <Check size={14} color="var(--gn-success)" /> : <Copy size={14} />}</IconButton></Tooltip>
            {label === 'Emergency Contact Number' && <Tooltip title="Call"><IconButton size="small" sx={{ p: 0.4 }} component="a" href={`tel:${v}`}><Phone size={14} /></IconButton></Tooltip>}
          </Box>
        )}
      </Box>
    );
  };
  const grid = (labels: string[]) => <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', xl: 'repeat(3,1fr)' }, gap: 1.2 }}>{labels.map(tile)}</Box>;
  const stat = sectionStats[activeTab] ?? { filled: 0, total: 0, pct: 0, missing: [] as string[] };

  return (
    <Box sx={{ maxWidth: 1480, mx: 'auto' }}>
      {/* Hero */}
      <Box sx={{ position: 'relative', overflow: 'hidden', mb: 2.4, p: { xs: 2.4, md: 3 }, borderRadius: '26px', background: 'var(--gn-ph-bg, var(--gn-gradient))', color: 'var(--gn-ph-title, #fff)', boxShadow: 'var(--gn-shadow)' }} className="gn-page-header">
        <Box sx={{ position: 'absolute', right: -60, top: -80, width: 320, height: 320, borderRadius: '50%', border: '40px solid rgba(255,255,255,.12)' }} />
        <Box sx={{ position: 'relative', display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'auto 1fr auto' }, gap: { xs: 2, md: 3 }, alignItems: 'center' }}>
          <Box sx={{ position: 'relative', width: 112, height: 112 }}>
            <Box component="svg" viewBox="0 0 120 120" sx={{ position: 'absolute', inset: 0, transform: 'rotate(-90deg)' }}>
              <circle cx="60" cy="60" r="55" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth="6" />
              <Box component="circle" cx="60" cy="60" r="55" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(strength / 100) * 345.6} 345.6`} sx={{ transition: 'stroke-dasharray .8s ease' }} />
            </Box>
            <Avatar src={person.image || undefined} alt={profileName} sx={{ position: 'absolute', inset: 10, width: 92, height: 92, fontSize: 30, fontWeight: 800, bgcolor: '#fff', color: 'var(--gn-primary-strong)' }}>{initialsOf}</Avatar>
            <IconButton aria-label="Change profile photo" component="label" size="small" sx={{ position: 'absolute', right: 2, bottom: 2, bgcolor: '#fff', color: 'var(--gn-primary-strong)', boxShadow: 'var(--gn-shadow-sm)', '&:hover': { bgcolor: '#fff' } }}>
              <Camera size={14} /><input hidden type="file" accept="image/*" />
            </IconButton>
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontSize: { xs: 26, md: 32 }, fontWeight: 800, lineHeight: 1.1, letterSpacing: '-.02em' }}>{profileName || 'Employee'}</Typography>
            <Typography sx={{ mt: 0.6, fontWeight: 650, opacity: 0.92 }}>
              {profileValues.Designation || profileValues['Job Title'] || person.designation || (isOwnProfile && user?.role === 'ADMIN' ? 'Administrator' : 'Employee')} · ID {profileValues['Employee ID'] || person.employeeId || '—'}
            </Typography>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.8, mt: 1.6 }}>
              {[
                { icon: Mail, v: valueOf('Email Address'), href: (x: string) => `mailto:${x}`, empty: 'Add email' },
                { icon: Phone, v: valueOf('Phone Number'), href: (x: string) => `tel:${x}`, empty: 'Add phone' },
                { icon: MapPin, v: profileValues['Base Location'] || profileValues['Work Location'] || '', href: undefined, empty: 'Add location' },
              ].map(({ icon: I, v, href, empty }, i) => (
                <Box key={i} component={v && href ? 'a' : 'span'} href={v && href ? href(v) : undefined}
                  sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.7, px: 1.3, py: 0.6, borderRadius: '99px', fontSize: 13, fontWeight: 700, color: 'inherit', textDecoration: 'none', bgcolor: 'rgba(255,255,255,.2)', border: '1px solid rgba(255,255,255,.35)', opacity: v ? 1 : 0.75 }}>
                  <I size={14} />{v || empty}
                </Box>
              ))}
            </Box>
          </Box>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'row', md: 'column' }, alignItems: { xs: 'center', md: 'flex-end' }, gap: 1.2 }}>
            <Button onClick={() => (routeState?.returnTo ? navigate(routeState.returnTo) : navigate(-1))} startIcon={<ArrowLeft size={15} />} sx={{ bgcolor: '#fff !important', color: 'var(--gn-primary-strong) !important', borderRadius: '12px', fontWeight: 800, px: 2 }}>Back</Button>
            <Box sx={{ textAlign: { md: 'right' } }}>
              <Typography sx={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{strength}%</Typography>
              <Typography sx={{ fontSize: 12.5, fontWeight: 700, opacity: 0.9 }}>{strengthLabel}</Typography>
            </Box>
          </Box>
        </Box>
      </Box>

      {detailError && (
        <Alert severity={detailError.startsWith('Full private details') || detailError.startsWith('No employee profile') ? 'info' : 'error'} sx={{ mb: 2, borderRadius: '14px' }}>{detailError}</Alert>
      )}
      {requestMessage && (
        <Alert severity={profileRequest?.status === 'REJECTED' ? 'error' : profileRequest?.status === 'APPROVED' ? 'success' : 'info'} sx={{ mb: 2, borderRadius: '14px' }}
          action={profileRequest && (profileRequest.status === 'APPROVED' || profileRequest.status === 'REJECTED') ? (
            <Button color="inherit" size="small" onClick={() => { window.localStorage.setItem(`profile-change-ack-${profileRequest.id}`, 'true'); setRequestMessage(''); }}>OK</Button>
          ) : undefined}>{requestMessage}</Alert>
      )}
      {isEmployee && isOwnProfile && profileRequest?.status === 'PENDING' && (
        <Alert severity="info" sx={{ mb: 2, borderRadius: '14px' }}>Your profile change request is pending HR approval. Submitted changes will be applied after HR approves them.</Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: '300px 1fr' }, gap: 2.2, alignItems: 'start' }}>
        {/* Section navigator + smart suggestions */}
        <Box sx={{ display: 'grid', gap: 2, position: { lg: 'sticky' }, top: { lg: 12 } }}>
          <Box sx={{ ...panelSx, p: 1.2 }}>
            <Typography sx={{ ...panelTitle, px: 1, pt: 0.8 }}>Sections</Typography>
            {profileTabs.map(({ label, icon: TabIcon }) => {
              const st = sectionStats[label];
              const active = label === activeTab;
              const tone = st.pct === 100 ? 'var(--gn-success)' : st.pct >= 50 ? 'var(--gn-primary)' : 'var(--gn-warning)';
              return (
                <Box key={label} component="button" type="button" role="tab" aria-selected={active} onClick={() => goTab(label)}
                  sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1.2, p: 1.1, mb: 0.4, border: '1.5px solid', borderColor: active ? 'var(--gn-primary)' : 'transparent', borderRadius: '14px', bgcolor: active ? 'var(--gn-primary-soft)' : 'transparent', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', cursor: 'pointer', '&:hover': { bgcolor: active ? 'var(--gn-primary-soft)' : 'var(--gn-surface-2)' } }}>
                  <Box sx={{ width: 34, height: 34, flexShrink: 0, borderRadius: '10px', display: 'grid', placeItems: 'center', color: active ? '#fff' : 'var(--gn-primary-strong)', background: active ? 'var(--gn-gradient)' : 'var(--gn-surface-2)' }}><TabIcon size={16} /></Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: 13.5, fontWeight: active ? 800 : 700 }}>{label}</Typography>
                    <Box sx={{ mt: 0.5, height: 5, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${st.pct}%`, height: '100%', bgcolor: tone, borderRadius: 9, transition: 'width .6s ease' }} /></Box>
                  </Box>
                  <Typography sx={{ fontSize: 11.5, fontWeight: 800, color: tone, minWidth: 34, textAlign: 'right' }}>{st.pct === 100 ? <Check size={15} /> : `${st.filled}/${st.total}`}</Typography>
                </Box>
              );
            })}
          </Box>
          {suggestions.length > 0 && (
            <Box sx={{ ...panelSx, background: 'linear-gradient(160deg, color-mix(in srgb, var(--gn-primary) 10%, var(--gn-surface)), var(--gn-surface))' }}>
              <Typography sx={panelTitle}><Sparkles size={14} /> Smart suggestions</Typography>
              <Typography sx={{ fontSize: 13, color: 'var(--gn-text-2)', mb: 1.2, fontWeight: 600 }}>Adding these lifts the profile the most{strength < 100 ? ` — ${allFields.length - allFields.filter((f) => valueOf(f)).length} fields left.` : '.'}</Typography>
              <Box sx={{ display: 'grid', gap: 0.8 }}>
                {suggestions.map(({ field, tab }) => (
                  <Box key={field} component="button" type="button" disabled={!canEdit} onClick={() => goTab(tab, true)}
                    sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', fontFamily: 'inherit', textAlign: 'left', color: 'inherit', cursor: canEdit ? 'pointer' : 'default', '&:hover': canEdit ? { borderColor: 'var(--gn-primary)' } : undefined }}>
                    <Wand2 size={15} color="var(--gn-primary)" />
                    <Box sx={{ flex: 1, minWidth: 0 }}><Typography noWrap sx={{ fontSize: 13, fontWeight: 750 }}>{profileLabels[field] ?? field}</Typography><Typography noWrap sx={{ fontSize: 11.5, color: 'var(--gn-text-3)' }}>{tab}</Typography></Box>
                    {canEdit && <Plus size={15} color="var(--gn-text-3)" />}
                  </Box>
                ))}
              </Box>
              {!recordId && <Typography sx={{ mt: 1.2, fontSize: 12, color: 'var(--gn-text-3)' }}>Editing unlocks once an employee record is linked to this account.</Typography>}
            </Box>
          )}
        </Box>

        {/* Active section */}
        <Box sx={{ ...panelSx, p: 0, overflow: 'hidden' }}>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.5, px: { xs: 2, md: 2.8 }, py: 2, borderBottom: '1px solid var(--gn-border)' }}>
            <Box sx={{ flex: 1, minWidth: 200 }}>
              <Typography sx={{ fontSize: 12, fontWeight: 800, color: 'var(--gn-text-3)', letterSpacing: '.1em', textTransform: 'uppercase' }}>Step {tabIndex + 1} of {profileTabs.length}</Typography>
              <Typography sx={{ fontSize: 21, fontWeight: 800 }}>{sectionTitle[activeTab] ?? activeTab}</Typography>
              <Typography sx={{ fontSize: 13, color: 'var(--gn-text-3)', fontWeight: 600 }}>{stat.filled} of {stat.total} filled{stat.missing.length ? ` · missing ${stat.missing.slice(0, 2).map((m) => (profileLabels[m] ?? m).toLowerCase()).join(', ')}${stat.missing.length > 2 ? '…' : ''}` : ' · complete'}</Typography>
            </Box>
            {activeTab !== 'Employee Benefits' && editBar}
          </Box>

          <Box key={activeTab} sx={{ p: { xs: 2, md: 2.8 }, animation: 'gn-fade-up .35s ease both' }}>
            {activeTab === 'Personal Details' ? (
              <>
                {grid(sectionFields['Personal Details'].slice(0, 13))}
                <Typography sx={{ ...panelTitle, mt: 3, mb: 1.2 }}>Education</Typography>
                {grid(extraFields)}
                {resumeReminder && <Alert severity="warning" sx={{ mt: 3 }}>{resumeReminder}</Alert>}
                {documentError && <Alert severity="error" sx={{ mt: 2 }} onClose={() => setDocumentError('')}>{documentError}</Alert>}
                <Box sx={{ mt: 3, p: 1.6, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2, borderRadius: '16px', border: '1px dashed var(--gn-border-strong)', bgcolor: 'var(--gn-surface-2)' }}>
                  <FileText size={18} color="var(--gn-primary)" />
                  <Box sx={{ flex: 1, minWidth: 160 }}><Typography sx={{ fontWeight: 800, fontSize: 14 }}>Resume</Typography><Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{resumeInfo?.fileName ?? 'PDF or Word · update every 3 months'}{resumeInfo?.uploadedAt ? ` · Updated ${new Date(resumeInfo.uploadedAt).toLocaleDateString()}` : ''}</Typography></Box>
                  {resumeInfo && <>
                    <Tooltip title="Preview"><IconButton onClick={() => void previewResume()} aria-label="View resume"><Eye size={17} /></IconButton></Tooltip>
                    <Tooltip title="Download"><IconButton onClick={() => void downloadDocument('resume')} aria-label="Download resume"><Download size={17} /></IconButton></Tooltip>
                  </>}
                  {canUploadResume && <Button component="label" variant="outlined" size="small" disabled={documentBusy} startIcon={<Upload size={14} />}>{documentBusy ? 'Uploading…' : resumeInfo ? 'Replace resume' : 'Upload resume'}<input hidden type="file" accept=".pdf,.doc,.docx" onChange={(event) => void handleResumeUpload(event)} /></Button>}
                </Box>
                <Box sx={{ mt: 1.2, p: 1.6, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1.2, borderRadius: '16px', border: '1px dashed var(--gn-border-strong)', bgcolor: 'var(--gn-surface-2)' }}>
                  <FileText size={18} color="var(--gn-primary)" />
                  <Box sx={{ flex: 1, minWidth: 160 }}><Typography sx={{ fontWeight: 800, fontSize: 14 }}>Resume Template</Typography><Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{templateInfo?.fileName ?? 'Company resume template'}{templateInfo?.uploadedAt ? ` · Updated ${new Date(templateInfo.uploadedAt).toLocaleDateString()}` : ' · Not uploaded yet'}</Typography></Box>
                  {templateInfo && <Tooltip title="Download template"><IconButton onClick={() => void downloadDocument('template')} aria-label="Download resume template"><Download size={17} /></IconButton></Tooltip>}
                  {canManageResumeTemplate && <Button component="label" variant="outlined" size="small" disabled={documentBusy} startIcon={<Upload size={14} />}>{documentBusy ? 'Uploading…' : templateInfo ? 'Replace template' : 'Upload template'}<input hidden type="file" accept=".pdf,.doc,.docx" onChange={(event) => void handleTemplateUpload(event)} /></Button>}
                </Box>
              </>
            ) : activeTab === 'Employee Benefits' ? (
              <>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.4, mb: 2 }}>
                  <Typography sx={{ fontWeight: 800 }}>{activeBenefitCount} of {benefitItems.length} active</Typography>
                  <Box sx={{ flex: 1, height: 8, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}><Box sx={{ width: `${(activeBenefitCount / benefitItems.length) * 100}%`, height: '100%', background: 'var(--gn-gradient)', borderRadius: 9 }} /></Box>
                  {editBar}
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,1fr)' }, gap: 1.4 }}>
                  {benefitItems.map(({ label, description, icon: BenefitIcon }, i) => {
                    const v = profileValues[label];
                    return (
                      <Box key={label} sx={{ p: 2, borderRadius: '18px', border: '1.5px solid', borderColor: v ? 'color-mix(in srgb, var(--gn-success) 45%, var(--gn-border))' : 'var(--gn-border)', bgcolor: 'var(--gn-surface)', animation: 'gn-fade-up .4s ease both', animationDelay: `${i * 60}ms` }}>
                        <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1.4 }}>
                          <Box sx={{ width: 44, height: 44, flexShrink: 0, borderRadius: '13px', display: 'grid', placeItems: 'center', color: '#fff', background: v ? 'var(--gn-success)' : 'var(--gn-gradient)' }}><BenefitIcon size={20} /></Box>
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography sx={{ fontWeight: 800, fontSize: 15.5 }}>{label}</Typography>
                            <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{description}</Typography>
                          </Box>
                        </Box>
                        <Box sx={{ mt: 1.6 }}>
                          {isEditing ? (
                            <TextField size="small" fullWidth placeholder="Plan, policy or amount" value={editValues[label] ?? ''} onChange={(e) => setEditValues((c) => ({ ...c, [label]: e.target.value }))} />
                          ) : (
                            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                              <Box sx={{ px: 1.2, py: 0.4, borderRadius: '99px', fontSize: 12.5, fontWeight: 800, color: v ? 'var(--gn-success)' : 'var(--gn-text-3)', bgcolor: v ? 'color-mix(in srgb, var(--gn-success) 12%, transparent)' : 'var(--gn-surface-2)' }}>{v || 'Not enrolled'}</Box>
                              <Button size="small" variant={v ? 'outlined' : 'contained'} onClick={openEdit} disabled={!canEdit}>{v ? 'Change' : label === 'Stock Equity' ? 'Add' : 'Enroll'}</Button>
                            </Box>
                          )}
                        </Box>
                      </Box>
                    );
                  })}
                </Box>
              </>
            ) : activeTab === 'Reporting Structure' && showTeamStructure ? (
              grid(sectionFields['Reporting Structure'])
            ) : (
              grid(details.map(([label]) => label))
            )}
          </Box>

          {/* Previous / Next section */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: { xs: 2, md: 2.8 }, py: 1.6, borderTop: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)' }}>
            <Button variant="outlined" startIcon={<ChevronLeft size={17} />} disabled={!prevTab} onClick={() => prevTab && goTab(prevTab.label)} sx={{ maxWidth: '42%' }}>
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{prevTab ? prevTab.label : 'Previous'}</Box>
            </Button>
            <Box sx={{ flex: 1, display: 'flex', justifyContent: 'center', gap: 0.7 }}>
              {profileTabs.map(({ label }) => (
                <Tooltip key={label} title={label}><Box component="button" type="button" aria-label={label} onClick={() => goTab(label)} sx={{ width: label === activeTab ? 22 : 8, height: 8, p: 0, border: 0, borderRadius: 9, cursor: 'pointer', transition: 'width .2s', bgcolor: label === activeTab ? 'var(--gn-primary)' : sectionStats[label]?.pct === 100 ? 'var(--gn-success)' : 'var(--gn-border-strong)' }} /></Tooltip>
              ))}
            </Box>
            <Button variant="contained" endIcon={<ChevronRight size={17} />} disabled={!nextTab} onClick={() => nextTab && goTab(nextTab.label)} sx={{ maxWidth: '42%' }}>
              <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{nextTab ? nextTab.label : 'Next'}</Box>
            </Button>
          </Box>
        </Box>
      </Box>

      <Dialog open={resumePreviewOpen} onClose={() => setResumePreviewOpen(false)} fullWidth maxWidth="lg">
        <DialogTitle>{resumeInfo?.fileName ?? 'Resume preview'}</DialogTitle>
        <DialogContent sx={{ height: '75vh' }}>
          {previewType === 'application/pdf' ? (
            <Box component="iframe" src={previewUrl} title="Resume PDF preview" sx={{ width: '100%', height: '100%', border: '1px solid var(--gn-border)', borderRadius: '12px' }} />
          ) : (
            <Typography sx={{ color: 'var(--gn-text-2)', mt: 2 }}>Preview is available for PDF files. Use the download icon to open this file.</Typography>
          )}
        </DialogContent>
        <DialogActions><Button onClick={() => setResumePreviewOpen(false)}>Close</Button></DialogActions>
      </Dialog>
    </Box>
  );
}
