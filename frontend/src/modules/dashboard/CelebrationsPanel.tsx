import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Tooltip, Typography } from '@mui/material';
import { Cake, ChevronLeft, ChevronRight, PartyPopper, Quote, Trophy, UserPlus } from 'lucide-react';
import CelebrationBlast from './CelebrationBlast';
import { useAuth } from '../../contexts/useAuth';
import { claimDailyBlast, initials, loadCelebrations, ordinal, QUOTES, quoteIndexFor, shortDate, type Celebrations, type Person } from './celebrations';

const card = { position: 'relative', overflow: 'hidden', p: { xs: 1.2, sm: 1.3 }, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow-sm)', display: 'flex', flexDirection: 'column', height: 150 } as const;
const label = { fontSize: 10.5, fontWeight: 800, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--gn-text-3)', display: 'flex', alignItems: 'center', gap: 0.8 } as const;

/** Dashboard row: motivation, birthdays, work anniversaries and the company anniversary. Shows the welcome blast at the first login of the day. */
export default function CelebrationsPanel() {
  const { user } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<Celebrations | null>(null);
  const [quoteIndex, setQuoteIndex] = useState<number | null>(null);
  const [blast, setBlast] = useState(false);
  const [list, setList] = useState<'birthdays' | 'anniversaries' | null>(null);

  useEffect(() => {
    let active = true;
    loadCelebrations().then((d) => {
      if (!active) return;
      setData(d);
      if (userId && claimDailyBlast(userId, d.today)) setBlast(true);
    }).catch(() => { /* celebrations are optional */ });
    return () => { active = false; };
  }, [userId]);
  const closeBlast = useCallback(() => setBlast(false), []);

  if (!data) return null;
  const index = quoteIndex ?? quoteIndexFor(data.today);
  const quote = QUOTES[index];
  const birthdays = data.birthdays.filter((b) => b.daysUntil <= 30);
  const anniversaries = data.anniversaries.filter((a) => a.daysUntil <= 30);
  const company = data.company;
  const span = { gridColumn: { lg: 'span 4' } };

  const joiners = data.newJoiners ?? [];
  return (
    <>
      {/* Company anniversary: only on the day itself */}
      {company?.daysUntil === 0 && (
        <Box sx={{ gridColumn: { lg: 'span 12' }, display: 'flex', alignItems: 'center', gap: 1.4, flexWrap: 'wrap', px: 1.8, py: 1.2, borderRadius: '16px', color: '#fff', background: 'linear-gradient(110deg,#0e7490,#6366f1 45%,#ec4899 80%,#f59e0b)', boxShadow: 'var(--gn-shadow)' }}>
          <Box sx={{ fontSize: 28, lineHeight: 1 }}>🎊</Box>
          <Box sx={{ flex: '1 1 260px' }}>
            <Typography sx={{ fontSize: 10, fontWeight: 800, letterSpacing: '.1em', opacity: 0.9 }}>COMPANY ANNIVERSARY</Typography>
            <Typography sx={{ fontSize: 15, fontWeight: 800 }}>{company.years ? `Happy ${ordinal(company.years)} Anniversary, ${company.name}!` : `Happy Company Anniversary, ${company.name}!`} Thank you all for being part of the journey.</Typography>
          </Box>
          <Button size="small" onClick={() => setBlast(true)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', '&:hover': { bgcolor: 'rgba(255,255,255,.28)' } }}>🎉 Celebrate again</Button>
        </Box>
      )}

      {/* New joiners (first 7 days) */}
      {joiners.length > 0 && (
        <Box sx={{ gridColumn: { lg: 'span 12' }, display: 'flex', alignItems: 'center', gap: 1.4, flexWrap: 'wrap', px: 1.6, py: 1, borderRadius: '16px', color: '#fff', background: 'linear-gradient(110deg, #059669, #10b981 45%, #0bb8d4)', boxShadow: 'var(--gn-shadow)' }}>
          <Box sx={{ width: 32, height: 32, borderRadius: '10px', display: 'grid', placeItems: 'center', bgcolor: 'rgba(255,255,255,.2)' }}><UserPlus size={16} /></Box>
          <Box sx={{ flex: '1 1 220px' }}>
            <Typography sx={{ fontSize: 10, fontWeight: 800, letterSpacing: '.1em', opacity: 0.9 }}>{data.myJoining ? 'WELCOME TO THE TEAM!' : 'NEW JOINERS THIS WEEK'}</Typography>
            <Typography sx={{ fontSize: 14, fontWeight: 800 }}>{data.myJoining ? `Welcome aboard, ${data.myJoining.name}! We’re glad you’re here.` : 'Say hello and help them settle in 👋'}</Typography>
          </Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
            {joiners.map((j) => (
              <Box key={j.employeeId} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, px: 0.9, py: 0.4, borderRadius: '10px', bgcolor: 'rgba(255,255,255,.18)', border: '1px solid rgba(255,255,255,.3)' }}>
                <Box sx={{ width: 24, height: 24, borderRadius: '7px', display: 'grid', placeItems: 'center', bgcolor: '#fff', color: '#059669', fontSize: 10, fontWeight: 800 }}>{initials(j.name)}</Box>
                <Box>
                  <Typography sx={{ fontSize: 12.5, fontWeight: 800, lineHeight: 1.2 }}>{j.name}</Typography>
                  <Typography sx={{ fontSize: 10.5, opacity: 0.9 }}>{j.designation || j.department || 'New team member'} · {j.daysAgo === 0 ? 'joined today' : `joined ${shortDate(j.date)}`}</Typography>
                </Box>
              </Box>
            ))}
          </Box>
        </Box>
      )}

      {/* Motivation */}
      <Box sx={{ ...card, ...span, color: '#fff', border: 0, background: 'linear-gradient(140deg, #0e7490, #0bb8d4 55%, #16d0e8)' }}>
        <Quote size={34} style={{ position: 'absolute', right: -2, top: -4, opacity: 0.15 }} />
        <Typography sx={{ ...label, color: 'rgba(255,255,255,.85)' }}><PartyPopper size={14} /> Motivation of the day</Typography>
        <Typography key={index} sx={{ mt: 0.6, fontSize: 13.5, fontWeight: 800, lineHeight: 1.3, flex: 1, overflow: 'hidden', animation: 'gn-fade-up .4s ease both' }}>“{quote.text}”</Typography>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, mt: 0.5 }}>
          <Typography noWrap sx={{ flex: 1, fontSize: 11.5, fontWeight: 700, opacity: 0.9 }}>— {quote.author}</Typography>
          <Tooltip title="Replay welcome"><IconButton size="small" onClick={() => setBlast(true)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', p: 0.4, fontSize: 13 }}>🎉</IconButton></Tooltip>
          <Tooltip title="Previous"><IconButton size="small" onClick={() => setQuoteIndex((index - 1 + QUOTES.length) % QUOTES.length)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', p: 0.4 }}><ChevronLeft size={14} /></IconButton></Tooltip>
          <Tooltip title="Next"><IconButton size="small" onClick={() => setQuoteIndex((index + 1) % QUOTES.length)} sx={{ color: '#fff', bgcolor: 'rgba(255,255,255,.18)', p: 0.4 }}><ChevronRight size={14} /></IconButton></Tooltip>
        </Box>
      </Box>

      {/* Birthdays */}
      <Box sx={{ ...card, ...span }}>
        <Header icon={<Cake size={14} />} title="Birthdays" action={<Button size="small" onClick={() => setList('birthdays')}>All ({data.birthdays.length})</Button>} />
        <PeopleList people={birthdays} empty="No birthdays in the next 30 days." tone="var(--gn-pink)" todayTag="🎂 Today!" />
      </Box>

      {/* Work anniversaries */}
      <Box sx={{ ...card, ...span }}>
        <Header icon={<Trophy size={14} />} title="Work anniversaries" action={<Button size="small" onClick={() => setList('anniversaries')}>All ({data.anniversaries.length})</Button>} />
        <PeopleList people={anniversaries} empty="No work anniversaries in the next 30 days." tone="var(--gn-warning)" todayTag="🏆 Today!"
          sub={(p) => { const y = (p as Person & { years: number }).years; return `${ordinal(y)} year`; }} />
      </Box>

      <Dialog open={list !== null} onClose={() => setList(null)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 800 }}>{list === 'birthdays' ? '🎂 All birthdays' : '🏆 All work anniversaries'}</DialogTitle>
        <DialogContent>
          <PeopleList people={list === 'birthdays' ? data.birthdays : data.anniversaries} empty="Nothing to show." tone={list === 'birthdays' ? 'var(--gn-pink)' : 'var(--gn-warning)'}
            todayTag={list === 'birthdays' ? '🎂 Today!' : '🏆 Today!'} sub={list === 'anniversaries' ? (p) => `${ordinal((p as Person & { years: number }).years)} year · joined ${(p as Person & { joined: string }).joined}` : undefined} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={() => setList(null)}>Close</Button></DialogActions>
      </Dialog>

      {blast && <CelebrationBlast data={data} onClose={closeBlast} />}
    </>
  );
}

function Header({ icon, title, action }: { icon: ReactNode; title: string; action?: ReactNode }) {
  return <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.4, minHeight: 22 }}><Typography sx={label}>{icon} {title}</Typography>{action}</Box>;
}

function PeopleList({ people, empty, tone, todayTag, sub }: { people: Person[]; empty: string; tone: string; todayTag: string; sub?: (p: Person) => string }) {
  if (!people.length) return <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}><Typography sx={{ fontSize: 13, color: 'var(--gn-text-muted)', textAlign: 'center' }}>{empty}</Typography></Box>;
  return (
    <Box sx={{ display: 'grid', alignContent: 'start', gap: 0.45, flex: 1, minHeight: 0, maxHeight: 420, overflowY: 'auto', pr: 0.3 }}>
      {people.slice(0, 50).map((p) => {
        const today = p.daysUntil === 0;
        return (
          <Box key={p.employeeId} sx={{ display: 'flex', alignItems: 'center', gap: 0.8, px: 0.7, py: 0.3, borderRadius: '9px', border: '1px solid', borderColor: today ? `color-mix(in srgb, ${tone} 45%, transparent)` : 'var(--gn-border)', bgcolor: today ? `color-mix(in srgb, ${tone} 10%, var(--gn-surface))` : 'var(--gn-surface-2)' }}>
            <Box sx={{ width: 22, height: 22, flexShrink: 0, borderRadius: '7px', display: 'grid', placeItems: 'center', fontSize: 9.5, fontWeight: 800, color: '#fff', background: `linear-gradient(135deg, ${tone}, color-mix(in srgb, ${tone} 55%, #0d1022))` }}>{initials(p.name)}</Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography noWrap sx={{ fontWeight: 800, fontSize: 12, lineHeight: 1.2, color: 'var(--gn-text)' }}>{p.name}</Typography>
              <Typography noWrap sx={{ fontSize: 10.5, lineHeight: 1.2, color: 'var(--gn-text-3)' }}>{sub ? sub(p) : p.designation || p.location || '—'}</Typography>
            </Box>
            {today
              ? <Box sx={{ px: 1, py: 0.3, borderRadius: '99px', bgcolor: tone, color: '#fff', fontSize: 10.5, fontWeight: 800, whiteSpace: 'nowrap' }}>{todayTag}</Box>
              : <Box sx={{ textAlign: 'right', flexShrink: 0 }}>
                  <Typography sx={{ fontWeight: 800, fontSize: 11.5, lineHeight: 1.25, color: 'var(--gn-primary-strong)' }}>{shortDate(p.date)}</Typography>
                  <Typography sx={{ fontSize: 10, lineHeight: 1.25, color: 'var(--gn-text-muted)' }}>in {p.daysUntil}d</Typography>
                </Box>}
          </Box>
        );
      })}
    </Box>
  );
}
