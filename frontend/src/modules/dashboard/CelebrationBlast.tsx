import { useEffect, useRef } from 'react';
import { Box, Button, IconButton, Typography } from '@mui/material';
import { Cake, PartyPopper, Sparkles, Trophy, UserPlus, X } from 'lucide-react';
import { ordinal, QUOTES, quoteIndexFor, WELCOME_QUOTES, type Celebrations } from './celebrations';

/** Canvas confetti burst; stops by itself and respects "reduce motion". */
function Confetti({ big, huge = false }: { big: boolean; huge?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);
    const colors = ['#16d0e8', '#f59e0b', '#ec4899', '#10b981', '#8b5cf6', '#ef4444', '#facc15'];
    const count = huge ? 480 : big ? 260 : 150;
    const frames = huge ? 420 : 260;
    const pieces = Array.from({ length: count }, (_, i) => {
      // Company day: a third burst from the bottom centre plus a later second wave.
      const side = huge ? i % 3 : i % 2;
      const fromLeft = side === 0;
      const centre = side === 2;
      const angle = (centre ? -90 : fromLeft ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * (centre ? 1.4 : 0.9);
      const speed = (centre ? 14 : 9) + Math.random() * 11;
      const delay = huge && i % 2 === 1 ? 70 : 0;
      return {
        delay, x: centre ? canvas.width / 2 : fromLeft ? 0 : canvas.width, y: centre ? canvas.height : canvas.height * 0.75, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        w: 6 + Math.random() * 7, h: 8 + Math.random() * 10, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        color: colors[i % colors.length], round: Math.random() < 0.25,
      };
    });
    let frame = 0;
    let id = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of pieces) {
        if (frame < p.delay) continue;
        p.vy += 0.22; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - frame / frames);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.color;
        if (p.round) { ctx.beginPath(); ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r)));
        ctx.restore();
      }
      if (frame < frames) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(id); window.removeEventListener('resize', resize); };
  }, [big, huge]);
  return <Box component="canvas" ref={ref} aria-hidden sx={{ position: 'fixed', inset: 0, pointerEvents: 'none', zIndex: 2 }} />;
}

interface Line { icon: typeof Cake; tone: string; text: string }

/** Full-screen welcome after login: motivation + today's birthdays, work anniversaries and company anniversary. */
export default function CelebrationBlast({ data, onClose }: { data: Celebrations; onClose: () => void }) {
  const first = data.name.split(/\s+/)[0] || data.name;
  const newcomer = data.myJoining;
  const quote = newcomer ? WELCOME_QUOTES[quoteIndexFor(data.today) % WELCOME_QUOTES.length] : QUOTES[quoteIndexFor(data.today)];
  const todayBirthdays = data.birthdays.filter((b) => b.daysUntil === 0);
  const todayAnniversaries = data.anniversaries.filter((a) => a.daysUntil === 0);
  const companyToday = data.company?.daysUntil === 0;
  const special = data.myBirthday || Boolean(data.myAnniversary) || companyToday || Boolean(newcomer);

  let headline = `Welcome back, ${first}!`;
  let emoji = '🚀';
  const company = companyToday ? data.company : undefined;
  if (company) { headline = company.years ? `Happy ${ordinal(company.years)} Anniversary, ${company.name}!` : `Happy Company Anniversary, ${company.name}!`; emoji = '🎊'; }
  else if (data.myBirthday) { headline = `Happy Birthday, ${first}!`; emoji = '🎂'; }
  else if (data.myAnniversary) { headline = `Happy ${ordinal(data.myAnniversary.years)} work anniversary, ${first}!`; emoji = '🏆'; }
  else if (newcomer) { headline = `Welcome to GenNext, ${first}!`; emoji = '🎉'; }

  const lines: Line[] = [
    ...(company && data.myBirthday ? [{ icon: Cake, tone: '#ec4899', text: `And happy birthday to you, ${first}! A double celebration today 🎂` }] : []),
    ...(company && data.myAnniversary ? [{ icon: Trophy, tone: '#f59e0b', text: `And happy ${ordinal(data.myAnniversary.years)} work anniversary to you, ${first}!` }] : []),
    ...(company && newcomer ? [{ icon: UserPlus, tone: '#10b981', text: `What a day to join, ${first} — welcome to the family!` }] : []),
    ...todayBirthdays.filter((b) => !data.myBirthday || b.name !== data.name).map((b) => ({ icon: Cake, tone: '#ec4899', text: `It’s ${b.name}’s birthday today — send your wishes!` })),
    ...todayAnniversaries.filter((a) => a.employeeId !== data.myAnniversary?.employeeId).map((a) => ({ icon: Trophy, tone: '#f59e0b', text: `${a.name} completes ${a.years} year${a.years === 1 ? '' : 's'} at GenNext today!` })),
    ...(data.newJoiners ?? []).filter((j) => j.employeeId !== newcomer?.employeeId).map((j) => ({ icon: UserPlus, tone: '#10b981',
      text: `Please welcome ${j.name}${j.designation ? ` (${j.designation})` : ''}, who joined ${j.daysAgo === 0 ? 'today' : j.daysAgo === 1 ? 'yesterday' : `${j.daysAgo} days ago`}!` })),
  ];
  const celebrating = special || lines.length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const t = window.setTimeout(onClose, company ? 20_000 : celebrating ? 14_000 : 8_000);
    return () => { window.removeEventListener('keydown', onKey); window.clearTimeout(t); };
  }, [onClose, celebrating, company]);

  return (
    <Box role="dialog" aria-modal aria-label={headline} onClick={onClose}
      sx={{ position: 'fixed', inset: 0, zIndex: 1500, display: 'grid', placeItems: 'center', p: 2, bgcolor: 'rgba(4,16,29,.55)', backdropFilter: 'blur(6px)', animation: 'gn-blast-fade .3s ease both', '@keyframes gn-blast-fade': { from: { opacity: 0 }, to: { opacity: 1 } } }}>
      <Confetti big={celebrating} huge={Boolean(company)} />
      <Box onClick={(e) => e.stopPropagation()}
        sx={{ position: 'relative', zIndex: 3, width: company ? 'min(620px, 100%)' : 'min(560px, 100%)', borderRadius: '28px', overflow: 'hidden', bgcolor: 'var(--gn-surface)', boxShadow: '0 40px 90px -20px rgba(0,0,0,.5)',
          animation: 'gn-blast-pop .55s cubic-bezier(.3,1.6,.5,1) both', '@keyframes gn-blast-pop': { from: { transform: 'scale(.7) translateY(30px)', opacity: 0 }, to: { transform: 'none', opacity: 1 } } }}>
        <Box sx={{ position: 'relative', px: 3, pt: 3.5, pb: 3, textAlign: 'center', color: '#fff', background: company ? 'linear-gradient(120deg,#0e7490,#6366f1 45%,#ec4899 80%,#f59e0b)' : special ? 'linear-gradient(120deg,#f59e0b,#ec4899 55%,#6366f1)' : 'var(--gn-gradient)' }}>
          <IconButton onClick={onClose} aria-label="Close" sx={{ position: 'absolute', top: 12, right: 12, color: '#fff', bgcolor: 'rgba(255,255,255,.18)' }}><X size={18} /></IconButton>
          <Box sx={{ fontSize: company ? 72 : 58, lineHeight: 1, animation: 'gn-blast-bounce 1.2s ease-in-out infinite', '@keyframes gn-blast-bounce': { '50%': { transform: 'translateY(-8px) rotate(-6deg)' } } }}>{emoji}</Box>
          <Typography sx={{ mt: 1.4, fontSize: company ? { xs: 26, sm: 34 } : { xs: 24, sm: 30 }, fontWeight: 800, letterSpacing: '-0.03em', lineHeight: 1.15 }}>{headline}</Typography>
          <Typography sx={{ mt: 0.6, fontSize: 14, fontWeight: 600, opacity: 0.92 }}>
            {company ? `Thank you, ${first}, for being part of our journey. Every success of ${company.name} is built by you — let’s celebrate together!`
              : data.myBirthday ? 'The whole GenNext family wishes you a wonderful year ahead.'
              : data.myAnniversary ? 'Thank you for every year of great work. Here’s to many more!'
              : newcomer ? `We’re thrilled to have you${newcomer.designation ? ` as our new ${newcomer.designation}` : ''}. Your journey with us starts now — welcome aboard!`
              : 'Let’s make today count.'}
          </Typography>
        </Box>
        <Box sx={{ p: 3, display: 'grid', gap: 1.6 }}>
          {lines.map((l) => (
            <Box key={l.text} sx={{ display: 'flex', alignItems: 'center', gap: 1.2, p: 1.3, borderRadius: '14px', bgcolor: `color-mix(in srgb, ${l.tone} 10%, var(--gn-surface))`, border: `1px solid color-mix(in srgb, ${l.tone} 30%, transparent)` }}>
              <Box sx={{ width: 34, height: 34, flexShrink: 0, borderRadius: '10px', display: 'grid', placeItems: 'center', color: '#fff', bgcolor: l.tone }}><l.icon size={18} /></Box>
              <Typography sx={{ fontWeight: 750, fontSize: 14, color: 'var(--gn-text)' }}>{l.text}</Typography>
            </Box>
          ))}
          <Box sx={{ p: 2, borderRadius: '16px', bgcolor: 'var(--gn-surface-2)', border: '1px solid var(--gn-border)' }}>
            <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.6, fontSize: 11.5, fontWeight: 800, letterSpacing: '.1em', color: 'var(--gn-text-3)' }}><Sparkles size={13} /> {newcomer ? 'A THOUGHT FOR YOUR FIRST WEEK' : 'TODAY’S MOTIVATION'}</Typography>
            <Typography sx={{ mt: 0.8, fontSize: 17, fontWeight: 800, color: 'var(--gn-text)', lineHeight: 1.35 }}>“{quote.text}”</Typography>
            <Typography sx={{ mt: 0.4, fontSize: 13, fontWeight: 600, color: 'var(--gn-text-3)' }}>— {quote.author}</Typography>
          </Box>
          <Button variant="contained" size="large" onClick={onClose} startIcon={<PartyPopper size={18} />} sx={{ height: 48, borderRadius: '14px', fontWeight: 800 }}>
            {company ? 'Let’s celebrate together! 🎉' : newcomer ? 'Let’s get started!' : celebrating ? 'Let’s celebrate & start the day' : 'Let’s go!'}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
