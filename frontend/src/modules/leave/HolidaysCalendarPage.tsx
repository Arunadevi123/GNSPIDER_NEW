import { useEffect, useMemo, useState } from 'react';
import { Alert, Box, FormControl, MenuItem, Select, Typography } from '@mui/material';
import { CalendarHeart, MapPin, PartyPopper, Sparkles } from 'lucide-react';
import { holidayApi, type HolidayRecord } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';

const thisYear = new Date().getFullYear();
const years = Array.from({ length: Math.max(2033, thisYear) - thisYear + 1 }, (_, index) => String(thisYear + index));
const regions = ['India North/West', 'India South', 'Netherlands', 'Germany'];
const REGION_KEY = 'gnspider-holiday-region';
const tones = ['var(--gn-t1)', 'var(--gn-t2)', 'var(--gn-t3)', 'var(--gn-t4)', 'var(--gn-t5)', 'var(--gn-t6)'];

function parse(date: string) { const [y, m, d] = date.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); }
function daysUntil(date: string) { const t = new Date(); t.setHours(0, 0, 0, 0); return Math.round((parse(date).getTime() - t.getTime()) / 86400000); }

function Segment({ items, value, onChange }: { items: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, p: 0.5, borderRadius: '14px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
      {items.map((item) => (
        <Box key={item} component="button" type="button" onClick={() => onChange(item)}
          sx={{ px: 1.6, height: 34, border: 0, borderRadius: '10px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13, fontWeight: 700, transition: 'all .18s',
            color: value === item ? '#fff' : 'var(--gn-text-2)', background: value === item ? 'var(--gn-gradient)' : 'transparent', boxShadow: value === item ? 'var(--gn-shadow-primary)' : 'none',
            '&:hover': { color: value === item ? '#fff' : 'var(--gn-primary)' } }}>{item}</Box>
      ))}
    </Box>
  );
}

export default function HolidaysCalendarPage() {
  const [year, setYear] = useState(years.includes(String(thisYear)) ? String(thisYear) : years[0]);
  const [region, setRegion] = useState(() => { try { return localStorage.getItem(REGION_KEY) || 'India South'; } catch { return 'India South'; } });
  const [holidays, setHolidays] = useState<HolidayRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    try { localStorage.setItem(REGION_KEY, region); } catch { /* ignore */ }
    holidayApi.list(Number(year), region)
      .then((list) => { if (alive) { setHolidays([...list].sort((a, b) => a.date.localeCompare(b.date))); setError(''); } })
      .catch((reason: unknown) => { if (alive) setError(reason instanceof Error ? reason.message : 'Unable to load holidays.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [year, region]);

  const next = useMemo(() => holidays.find((h) => daysUntil(h.date) >= 0), [holidays]);
  const byMonth = useMemo(() => {
    const map = new Map<string, HolidayRecord[]>();
    holidays.forEach((h) => { const key = parse(h.date).toLocaleDateString(undefined, { month: 'long' }); map.set(key, [...(map.get(key) ?? []), h]); });
    return [...map.entries()];
  }, [holidays]);

  return (
    <>
      <PageHeader icon={CalendarHeart} title="Holiday calendar" subtitle="Plan ahead — every public holiday for your region." tone="var(--gn-pink)">
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.2, alignItems: 'center' }}>
          <FormControl size="small" sx={{ minWidth: 94 }}>
            <Select value={year} onChange={(event) => { setLoading(true); setYear(event.target.value); }} aria-label="Holiday calendar year"
              sx={{ height: 38, borderRadius: '12px', bgcolor: 'var(--gn-surface-2)', fontSize: 13, fontWeight: 700, '& .MuiOutlinedInput-notchedOutline': { borderColor: 'var(--gn-border)' } }}>
              {years.map((item) => <MenuItem key={item} value={item}>{item}</MenuItem>)}
            </Select>
          </FormControl>
          <Segment items={regions} value={region} onChange={(v) => { setLoading(true); setRegion(v); }} />
        </Box>
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {next && !loading && (
        <Box sx={{ position: 'relative', overflow: 'hidden', mb: 2.5, p: { xs: 2.2, sm: 3 }, borderRadius: '24px', color: '#fff', background: 'var(--gn-gradient)', boxShadow: 'var(--gn-shadow-primary)', display: 'flex', alignItems: 'center', gap: 2.5, flexWrap: 'wrap', animation: 'gn-fade-up .5s ease both' }}>
          <Box aria-hidden sx={{ position: 'absolute', right: -30, top: -30, width: 200, height: 200, borderRadius: '50%', border: '1px solid rgba(255,255,255,.25)', boxShadow: '0 0 0 30px rgba(255,255,255,.05)' }} />
          <Box sx={{ width: 76, height: 84, borderRadius: '18px', bgcolor: '#fff', color: 'var(--gn-primary-strong)', display: 'grid', placeItems: 'center', textAlign: 'center', boxShadow: '0 12px 24px rgba(0,0,0,.2)', flexShrink: 0 }}>
            <Box><Box sx={{ fontSize: 12, fontWeight: 800, textTransform: 'uppercase', color: '#ec4899' }}>{parse(next.date).toLocaleDateString(undefined, { month: 'short' })}</Box><Box sx={{ fontSize: 32, fontWeight: 800, lineHeight: 1 }}>{parse(next.date).getDate()}</Box></Box>
          </Box>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.8, fontSize: 12.5, fontWeight: 800, letterSpacing: '.08em', textTransform: 'uppercase', opacity: 0.9 }}><PartyPopper size={15} /> Next holiday</Typography>
            <Typography sx={{ fontSize: { xs: 24, sm: 30 }, fontWeight: 800, letterSpacing: '-0.03em' }}>{next.name}</Typography>
            <Typography sx={{ opacity: 0.88 }}>{next.day} · {region}</Typography>
          </Box>
          <Box sx={{ textAlign: 'center', px: 2.5, py: 1.4, borderRadius: '18px', bgcolor: 'rgba(255,255,255,.16)', border: '1px solid rgba(255,255,255,.25)' }}>
            <Typography sx={{ fontSize: 34, fontWeight: 800, lineHeight: 1 }}>{daysUntil(next.date) === 0 ? '🎉' : daysUntil(next.date)}</Typography>
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, opacity: 0.9 }}>{daysUntil(next.date) === 0 ? 'Today!' : daysUntil(next.date) === 1 ? 'day to go' : 'days to go'}</Typography>
          </Box>
        </Box>
      )}

      {loading ? (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: 1.5 }}>
          {Array.from({ length: 6 }, (_, i) => <Box key={i} sx={{ height: 92, borderRadius: '18px', background: 'linear-gradient(90deg,var(--gn-surface-2) 25%,var(--gn-surface-3) 50%,var(--gn-surface-2) 75%)', backgroundSize: '200% 100%', animation: 'gn-shimmer 1.3s linear infinite' }} />)}
        </Box>
      ) : holidays.length === 0 ? (
        <Box sx={{ py: 8, textAlign: 'center', borderRadius: '22px', border: '1px dashed var(--gn-border-strong)' }}>
          <Sparkles size={34} color="var(--gn-primary)" />
          <Typography sx={{ mt: 1, fontSize: 17, fontWeight: 800 }}>No holidays published yet</Typography>
          <Typography sx={{ color: 'var(--gn-text-3)' }}>Holidays for {region} in {year} will appear here once HR publishes them.</Typography>
        </Box>
      ) : (
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))', gap: 2, alignItems: 'start' }}>
          {byMonth.map(([month, list], mi) => (
            <Box key={month} sx={{ p: 1.6, borderRadius: '22px', bgcolor: 'var(--gn-surface-glass)', border: '1px solid var(--gn-border)' }}>
              <Typography sx={{ mb: 1.2, px: 0.4, display: 'flex', justifyContent: 'space-between', fontSize: 13, fontWeight: 800, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--gn-text-3)' }}>{month}<Box component="span" sx={{ letterSpacing: 0, color: 'var(--gn-text-muted)' }}>{list.length} holiday{list.length > 1 ? 's' : ''}</Box></Typography>
              <Box sx={{ display: 'grid', gap: 1.2 }}>
                {list.map((h, i) => {
                  const d = daysUntil(h.date); const past = d < 0; const tone = tones[(mi + i) % tones.length];
                  return (
                    <Box key={h.id} sx={{ display: 'flex', alignItems: 'center', gap: 1.6, p: 1.4, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', opacity: past ? 0.55 : 1, transition: 'all .2s', animation: 'gn-fade-up .4s ease both', animationDelay: `${(mi * 3 + i) * 40}ms`, '&:hover': { transform: 'translateY(-3px)', borderColor: tone, boxShadow: `0 16px 30px -18px ${tone}` } }}>
                      <Box sx={{ width: 54, height: 58, flexShrink: 0, borderRadius: '14px', display: 'grid', placeItems: 'center', textAlign: 'center', color: '#fff', background: `linear-gradient(150deg, ${tone}, color-mix(in srgb, ${tone} 55%, #0d1022))` }}>
                        <Box><Box sx={{ fontSize: 10.5, fontWeight: 800, textTransform: 'uppercase', opacity: 0.9 }}>{parse(h.date).toLocaleDateString(undefined, { weekday: 'short' })}</Box><Box sx={{ fontSize: 22, fontWeight: 800, lineHeight: 1 }}>{parse(h.date).getDate()}</Box></Box>
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography noWrap sx={{ fontWeight: 800, fontSize: 15 }}>{h.name}</Typography>
                        <Typography sx={{ fontSize: 12.5, color: 'var(--gn-text-3)', display: 'flex', alignItems: 'center', gap: 0.5 }}><MapPin size={12} /> {h.region || region}{h.restricted && h.restricted !== 'No' ? ' · Restricted' : ''}</Typography>
                      </Box>
                      <Box sx={{ fontSize: 11.5, fontWeight: 800, px: 1, py: 0.4, borderRadius: '8px', whiteSpace: 'nowrap', color: past ? 'var(--gn-text-muted)' : d <= 14 ? 'var(--gn-warning)' : 'var(--gn-text-3)', bgcolor: past ? 'transparent' : 'var(--gn-surface-2)' }}>{past ? 'Done' : d === 0 ? 'Today' : `in ${d}d`}</Box>
                    </Box>
                  );
                })}
              </Box>
            </Box>
          ))}
        </Box>
      )}
    </>
  );
}
