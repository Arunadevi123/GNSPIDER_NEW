import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Box, Button, Snackbar, TextField, Typography } from '@mui/material';
import { Award, BriefcaseBusiness, CalendarClock, GraduationCap, Megaphone, PartyPopper, Save, ScrollText, UserPlus, type LucideIcon } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { legacyModuleApi } from '../../api/authApi';
import { useLegacyModule } from '../../hooks/useLegacyModule';

const categories: { name: string; icon: LucideIcon; tone: string; hint: string }[] = [
  { name: 'Important Deadlines', icon: CalendarClock, tone: '#ef4444', hint: 'Submissions, cut-offs and due dates' },
  { name: 'Organization Achievements', icon: Award, tone: '#f59e0b', hint: 'Wins worth celebrating' },
  { name: 'Training Announcements', icon: GraduationCap, tone: 'var(--gn-t1)', hint: 'Sessions, courses and certifications' },
  { name: 'New Joiners Information', icon: UserPlus, tone: '#10b981', hint: 'Welcome new team members' },
  { name: 'Policies Changes', icon: ScrollText, tone: 'var(--gn-t3)', hint: 'What changed and from when' },
  { name: 'Upcoming Events', icon: PartyPopper, tone: '#ec4899', hint: 'Celebrations, meet-ups, town halls' },
  { name: 'New Openings', icon: BriefcaseBusiness, tone: '#06b6d4', hint: 'Roles open for referral' },
];
type AnnouncementValues = Record<string, string>;
const fieldByCategory: Record<string, string> = {
  'Important Deadlines': 'importantDeadlines', 'Organization Achievements': 'organizationAchievements',
  'Training Announcements': 'trainingAnnouncements', 'New Joiners Information': 'newJoinersInformation',
  'Policies Changes': 'policiesChanges', 'Upcoming Events': 'upcomingEvents', 'New Openings': 'newOpenings',
};

export default function AnnouncementsPage() {
  const { rows: savedRows, loading, error: loadError } = useLegacyModule<Record<string, unknown>>('announcements');
  const [values, setValues] = useState<AnnouncementValues>({});
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');
  useEffect(() => {
    const record = savedRows[0];
    if (!record) return;
    setValues(Object.fromEntries(categories.map(({ name }) => [name, String(record[fieldByCategory[name]] ?? '')])));
  }, [savedRows]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError('');
    try {
      await legacyModuleApi.saveAnnouncements(Object.fromEntries(categories.map(({ name }) => [fieldByCategory[name], values[name] ?? ''])));
      setSaved(true); setDirty(false);
    } catch (reason) { setSaveError(reason instanceof Error ? reason.message : 'Unable to save announcements.'); }
  };
  const filled = categories.filter((c) => (values[c.name] ?? '').trim()).length;

  return (
    <Box component="form" onSubmit={save}>
      <PageHeader icon={Megaphone} title="Announcements" subtitle={`${filled} of ${categories.length} boards have news. Click any card to write.`} tone="var(--gn-warning)"
        actions={<Button type="submit" variant="contained" startIcon={<Save size={17} />} disabled={!dirty}>{dirty ? 'Save changes' : 'All saved'}</Button>} />
      {(loadError || saveError) && <Alert severity="error" sx={{ mb: 2 }}>{saveError || loadError}</Alert>}
      {loading && <Typography sx={{ mb: 1.5, color: 'var(--gn-text-3)' }}>Loading announcements from the server…</Typography>}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))', xl: 'repeat(3,minmax(0,1fr))' }, gap: 2 }}>
        {categories.map(({ name, icon: Icon, tone, hint }, i) => {
          const text = values[name] ?? '';
          return (
            <Box key={name} sx={{ position: 'relative', p: 2, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', backdropFilter: 'blur(12px)', border: '1px solid var(--gn-border)', transition: 'all .2s', animation: 'gn-fade-up .45s ease both', animationDelay: `${i * 50}ms`, '&:focus-within': { borderColor: tone, boxShadow: `0 18px 34px -20px ${tone}` }, '&:hover': { transform: 'translateY(-2px)' } }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.3, mb: 1.5 }}>
                <Box sx={{ width: 42, height: 42, borderRadius: '13px', display: 'grid', placeItems: 'center', color: '#fff', background: `linear-gradient(140deg, ${tone}, color-mix(in srgb, ${tone} 55%, #0d1022))` }}><Icon size={19} /></Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography noWrap sx={{ fontWeight: 800, fontSize: 15 }}>{name}</Typography>
                  <Typography noWrap sx={{ fontSize: 12.5, color: 'var(--gn-text-3)' }}>{hint}</Typography>
                </Box>
                <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: text.trim() ? 'var(--gn-success)' : 'var(--gn-border-strong)' }} />
              </Box>
              <TextField fullWidth multiline minRows={3} placeholder={`Write about ${name.toLowerCase()}…`} value={text}
                onChange={(event) => { setValues((current) => ({ ...current, [name]: event.target.value })); setDirty(true); }}
                slotProps={{ htmlInput: { 'aria-label': name, maxLength: 600 } }} sx={{ '& .MuiOutlinedInput-root': { borderRadius: '14px', fontSize: 14, alignItems: 'flex-start' } }} />
              <Typography sx={{ mt: 0.6, textAlign: 'right', fontSize: 11.5, color: 'var(--gn-text-muted)' }}>{text.length}/600</Typography>
            </Box>
          );
        })}
      </Box>
      <Snackbar open={saved} autoHideDuration={2200} onClose={() => setSaved(false)} message="Announcements saved ✓" anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} />
    </Box>
  );
}
