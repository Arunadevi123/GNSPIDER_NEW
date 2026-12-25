import { useEffect, useState, type CSSProperties, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, IconButton, InputAdornment, TextField, Tooltip, Typography } from '@mui/material';
import {
  ArrowRight, BadgeCheck, CalendarCheck2, CheckCircle2, CircleX, Eye, EyeOff, Headphones, IdCard, KeyRound,
  LifeBuoy, LockKeyhole, Mail, Sparkles, TrendingUp, X, Zap,
} from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import type { AuthUser } from '../../contexts/auth-context';
import type { UserRole } from '../../config/navigation';
import { authApi } from '../../api/authApi';
import { prefetchRoute } from '../../app/routePrefetch';
import ParticleField from '../../components/effects/ParticleField';
import ThemeToggle from '../../components/common/ThemeToggle';
import './LoginPage.css';

const REMEMBER_KEY = 'gnspider-remember-id';
const LAST_LOGIN_KEY = 'gnspider-last-login';
/** Recognises the two ID formats in use: GNS-E-0123 and EMP001. */
const ID_PATTERN = /^(GNS-E-\d{3,5}|EMP\d{3,5})$/i;

function readLastLogin(): { id: string; at: string } | null {
  try { return JSON.parse(localStorage.getItem(LAST_LOGIN_KEY) ?? 'null'); } catch { return null; }
}
function sinceLabel(iso: string) {
  const then = new Date(iso); const mins = Math.round((Date.now() - then.getTime()) / 60000);
  if (Number.isNaN(mins)) return '';
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const days = Math.floor(mins / 1440);
  const time = then.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `today, ${time}`;
  if (days === 1) return `yesterday, ${time}`;
  return `${then.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${time}`;
}
function readRememberedId() {
  try { return localStorage.getItem(REMEMBER_KEY) ?? ''; } catch { return ''; }
}

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

const ROTATING = ['leaves made simple.', 'DSRs done faster.', 'approvals in one click.', 'your workday, organised.'];
const FEATURES = [
  { icon: CalendarCheck2, title: 'Leaves & WFH', text: 'Apply and track in seconds' },
  { icon: TrendingUp, title: 'Daily status reports', text: 'Log work, see summaries' },
  { icon: BadgeCheck, title: 'Smart approvals', text: 'Review requests in one place' },
];

/** Types, pauses, deletes and cycles through words. */
function Typewriter({ words }: { words: string[] }) {
  const [index, setIndex] = useState(0);
  const [text, setText] = useState('');
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    const word = words[index % words.length];
    let delay = deleting ? 35 : 70;
    if (!deleting && text === word) delay = 1800;
    if (deleting && text === '') delay = 250;
    const timer = window.setTimeout(() => {
      if (!deleting && text === word) setDeleting(true);
      else if (deleting && text === '') { setDeleting(false); setIndex((i) => i + 1); }
      else setText(deleting ? word.slice(0, text.length - 1) : word.slice(0, text.length + 1));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [text, deleting, index, words]);
  return <>{text}<span className="gn-caret" /></>;
}

/** Cycles through what people do in GNSpider, shown as a live-feeling notification stack. */
function ActivityTicker() {
  const items = [
    { icon: '?', title: 'Leave request approved', sub: 'Leaves & WFH' },
    { icon: '??', title: 'Daily status report submitted', sub: 'DSR' },
    { icon: '???', title: 'Upcoming holiday synced', sub: 'Holiday Calendar' },
    { icon: '??', title: 'Help-desk ticket resolved', sub: 'Help desk' },
  ];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % items.length), 2600);
    return () => window.clearInterval(timer);
  }, [items.length]);
  return (
    <div className="login-ticker">
      {[2, 1, 0].map((offset) => {
        const item = items[(index + offset) % items.length];
        return (
          <div key={`${index}-${offset}`} className={`login-ticker__card is-${offset}`}>
            <span className="login-ticker__icon">{item.icon}</span>
            <span><strong>{item.title}</strong><small>{item.sub}</small></span>
            {offset === 0 && <span className="login-ticker__time">now</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Celebration particles on successful sign-in. */
function Burst() {
  const colors = ['#16d0e8', '#0891b2', '#22d3ee', '#f472b6', '#34d399', '#fbbf24'];
  return (
    <div className="login-burst" aria-hidden="true">
      {Array.from({ length: 26 }, (_, i) => {
        const angle = (i / 26) * Math.PI * 2;
        const dist = 120 + (i % 5) * 28;
        return <i key={i} style={{ '--x': `${Math.cos(angle) * dist}px`, '--y': `${Math.sin(angle) * dist}px`, background: colors[i % colors.length], animationDelay: `${(i % 4) * 30}ms` } as CSSProperties} />;
      })}
    </div>
  );
}

export default function LoginPage() {
  const navigate = useNavigate();
  const { verifyLogin, enterAs } = useAuth();
  /** Set when the password was right and the person has several roles: they choose which one to enter as. */
  const now = useClock();
  const rememberedId = readRememberedId();

  const [employeeId, setEmployeeId] = useState(rememberedId);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [failures, setFailures] = useState(0);
  const [lastLogin] = useState(readLastLogin);
  const [switching, setSwitching] = useState(false);

  const [resetOpen, setResetOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ title: string; message: string; success?: boolean } | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const signedIn = await verifyLogin(employeeId.trim(), password);
      try {
        if (rememberMe) localStorage.setItem(REMEMBER_KEY, employeeId.trim());
        else localStorage.removeItem(REMEMBER_KEY);
        localStorage.setItem(LAST_LOGIN_KEY, JSON.stringify({ id: employeeId.trim(), at: new Date().toISOString() }));
      } catch { /* storage unavailable */ }
      prefetchRoute('/dashboard');
      // People with several roles sign in with their main (highest) role; they can switch from their name in the menu.
      await enter(signedIn, signedIn.role);
    } catch (reason) {
      const raw = reason instanceof Error ? reason.message : '';
      setError(/size must be between/i.test(raw) ? 'Passwords are 8 to 72 characters long — please check and try again.'
        : raw || 'Unable to sign in. Check your details and try again.');
      setFailures((n) => n + 1);
      setSubmitting(false);
    }
  };

  /** Enters the app in the chosen role; each role opens only its own menus and pages. */
  const enter = async (signedIn: AuthUser, role: UserRole) => {
    await enterAs(signedIn, role);
    setSuccess(true);
    window.setTimeout(() => navigate('/dashboard', { replace: true }), 250);
  };


  const detectCaps = (event: KeyboardEvent<HTMLDivElement>) => {
    if (typeof event.getModifierState === 'function') setCapsLock(event.getModifierState('CapsLock'));
  };

  const handleReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!resetEmail.trim().toLowerCase().endsWith('@gennextplm.com')) {
      setResetFeedback({ title: 'Invalid Email', message: 'Please use your GenNext email ID (@gennextplm.com).' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setResetFeedback({ title: 'Passwords Do Not Match', message: 'Please enter the same password in both password fields.' });
      return;
    }
    setResetBusy(true);
    try {
      const message = await authApi.resetPassword(resetEmail, newPassword, confirmPassword);
      setResetFeedback({ title: 'Password Updated', message, success: true });
      setResetOpen(false);
      setNewPassword('');
      setConfirmPassword('');
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to reset your password.';
      setResetFeedback({ title: message.includes('GenNext email') ? 'Invalid Email' : 'Password Reset Failed', message });
    } finally {
      setResetBusy(false);
    }
  };

  const strength = (() => {
    let score = 0;
    if (newPassword.length >= 8) score += 1;
    if (/[A-Z]/.test(newPassword) && /[a-z]/.test(newPassword)) score += 1;
    if (/\d/.test(newPassword)) score += 1;
    if (/[^A-Za-z0-9]/.test(newPassword)) score += 1;
    return score;
  })();
  const strengthLabel = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][strength];
  const strengthColor = ['var(--gn-danger)', 'var(--gn-danger)', 'var(--gn-warning)', 'var(--gn-info)', 'var(--gn-success)'][strength];

  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const timeLabel = now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

  const onTilt = (event: MouseEvent<HTMLDivElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width - 0.5;
    const py = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--rx', `${(-py * 6).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(px * 8).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };
  const resetTilt = (event: MouseEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty('--rx', '0deg');
    event.currentTarget.style.setProperty('--ry', '0deg');
  };
  const magnet = (event: MouseEvent<HTMLButtonElement>) => {
    const el = event.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.transform = `translate(${(event.clientX - rect.left - rect.width / 2) * 0.08}px, ${(event.clientY - rect.top - rect.height / 2) * 0.18}px)`;
  };

  return (
    <main className="login login--reference">
      <ParticleField className="login-particles" />
      <div className="login-aurora" aria-hidden="true"><span /><span /><span /></div>

      {/* ---------- Top bar ---------- */}
      <header className="login-top">
        <div className="login-brand">
          <span className="login-brand__mark"><img src={`${import.meta.env.BASE_URL}gnspider-mark.svg`} alt="" /></span>
          <span className="login-brand__word"><span className="gnspider-gn"><span className="gnspider-g">G</span>N</span><span className="gnspider-spider">Spider</span> <i>2.0</i></span>
        </div>
        <div className="login-top__actions">
          <span className="login-status"><span className="login-dot" /> All systems operational</span>
          <button type="button" className="login-help-btn" onClick={() => setHelpOpen(true)}><LifeBuoy size={16} /> Help</button>
          <ThemeToggle />
        </div>
      </header>

      <div className="login-stage">
        {/* ---------- Story ---------- */}
        <section className="login-story" aria-label="About GNSpider">
          
          <h1 className="login-title">
            <span className="login-title__welcome">Your workday,</span>
            <span className="login-title__brand"><Typewriter words={ROTATING} /></span>
          </h1>
          <p className="login-lead">Leaves, DSRs, attendance, projects and approvals — all in one place, with smart insights that show what needs your attention the moment you sign in.</p>

          <div aria-hidden="true"><ActivityTicker /></div>

          <div className="login-features">
            {FEATURES.map(({ icon: Icon, title, text }, index) => (
              <div key={title} className="login-feature" style={{ animationDelay: `${0.2 + index * 0.1}s` }}>
                <span><Icon size={18} /></span>
                <div><strong>{title}</strong><small>{text}</small></div>
              </div>
            ))}
          </div>
        </section>

        {/* ---------- Sign-in card ---------- */}
        <section className="login-card-wrap" aria-label="Sign in">
          <div className="login-card gn-glow-border" onMouseMove={onTilt} onMouseLeave={resetTilt}>
            <div className="login-card__shine" aria-hidden="true" />
            {success && <Burst />}
            <h2 className="login-card__brand"><span>Gen</span>Next</h2>
            <p className="login-card__sub">Welcome back! Use your Employee ID and password.</p>
            {rememberedId && !switching && (
              <div className="login-known">
                <span className="login-known__avatar">{rememberedId.replace(/[^A-Za-z0-9]/g, '').slice(-2).toUpperCase()}</span>
                <span className="login-known__text"><strong>Welcome back, {rememberedId}</strong><small>{lastLogin && lastLogin.id === rememberedId ? `Last signed in here ${sinceLabel(lastLogin.at)}` : 'Remembered on this device'}</small></span>
                <button type="button" className="login-link" onClick={() => { setSwitching(true); setEmployeeId(''); }}>Not you?</button>
              </div>
            )}

            {error && <Alert severity="error" className="login-alert" onClose={() => setError('')}>{error}</Alert>}

            <Box component="form" onSubmit={handleSubmit} className="login-form">
              <Box sx={{ display: rememberedId && !switching ? 'none' : 'block' }}>
              <label className="login-label" htmlFor="login-employee-id">Employee ID</label>
              <TextField
                id="login-employee-id" fullWidth autoFocus={!rememberedId} value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value.replace(/\s+/g, ''))} placeholder="e.g. GNS-E-0123" autoComplete="username" required className="login-input"
                slotProps={{ input: {
                  startAdornment: <InputAdornment position="start"><IdCard size={19} /></InputAdornment>,
                  endAdornment: ID_PATTERN.test(employeeId.trim()) ? <InputAdornment position="end"><CheckCircle2 size={18} className="login-ok" /></InputAdornment> : undefined,
                } }}
              />
              {employeeId.trim().length >= 3 && (
                <div className={`login-hint${ID_PATTERN.test(employeeId.trim()) ? ' is-ok' : ''}`}>
                  {ID_PATTERN.test(employeeId.trim()) ? <><CheckCircle2 size={13} /> Looks like a valid Employee ID</> : /^GNS/i.test(employeeId) && !/^GNS-E-/i.test(employeeId)
                    ? <><Zap size={13} /> Did you mean <button type="button" className="login-link" onClick={() => setEmployeeId(`GNS-E-${employeeId.replace(/\D/g, '').padStart(4, '0')}`)}>GNS-E-{employeeId.replace(/\D/g, '').padStart(4, '0')}</button>?</>
                    : <><Sparkles size={13} /> Employee IDs usually look like GNS-E-0123</>}
                </div>
              )}
              </Box>

              <div className="login-label-row">
                <label className="login-label" htmlFor="login-password">Password</label>
                <button type="button" className="login-link" onClick={() => setResetOpen(true)}>Forgot password?</button>
              </div>
              <TextField
                id="login-password" fullWidth autoFocus={Boolean(rememberedId)} type={showPassword ? 'text' : 'password'} value={password}
                onChange={(event) => setPassword(event.target.value)} onKeyUp={detectCaps} onKeyDown={detectCaps}
                placeholder="Enter your password" autoComplete="current-password" required className="login-input"
                slotProps={{ input: {
                  startAdornment: <InputAdornment position="start"><LockKeyhole size={19} /></InputAdornment>,
                  endAdornment: (
                    <InputAdornment position="end">
                      <Tooltip title={showPassword ? 'Hide password' : 'Show password'}>
                        <IconButton aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((visible) => !visible)} edge="end" size="small">
                          {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </IconButton>
                      </Tooltip>
                    </InputAdornment>
                  ),
                } }}
              />
              {capsLock && <div className="login-caps"><Zap size={13} /> Caps Lock is on</div>}
              {failures >= 2 && (
                <div className="login-tips">
                  <strong>Still not working? Quick checks:</strong>
                  <span>• Caps Lock is {capsLock ? <b>on</b> : 'off'} · ID is {ID_PATTERN.test(employeeId.trim()) ? 'in the usual format' : <b>not in the usual GNS-E-0123 format</b>}</span>
                  <span>• <button type="button" className="login-link" onClick={() => setResetOpen(true)}>Reset your password</button> with your GenNext email</span>
                </div>
              )}

              <label className="login-remember">
                <Checkbox checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} size="small" />
                Remember my Employee ID
              </label>

              <Button
                type="submit" fullWidth variant="contained" size="large"
                disabled={submitting || !employeeId.trim() || !password}
                className={`login-submit${success ? ' is-success' : ''}`}
                onMouseMove={magnet} onMouseLeave={(event) => { event.currentTarget.style.transform = ''; }}
                endIcon={submitting || success ? undefined : <ArrowRight size={19} className="login-submit__arrow" />}
              >
                {success ? <><CheckCircle2 size={19} style={{ marginRight: 8 }} /> Welcome back!</> : submitting ? <><CircularProgress size={18} color="inherit" sx={{ mr: 1.2 }} /> Verifying…</> : 'Sign in securely'}
              </Button>
            </Box>

            <button type="button" className="login-support" onClick={() => setHelpOpen(true)}>
              <span className="login-support__icon"><Headphones size={18} /></span>
              <span><strong>Trouble signing in?</strong><small>Contact HR / IT support</small></span>
              <ArrowRight size={16} />
            </button>
          </div>
        </section>
      </div>

      <footer className="login-foot">
        <span>© {now.getFullYear()} GenNext PLM Solutions</span>
        <span className="login-foot__tag">Solutions That Matter · Together for a smarter tomorrow</span>
        <span>{dateLabel} <span aria-hidden="true">·</span> {timeLabel}</span>
      </footer>

      {/* ---------------- Help dialog ---------------- */}
      <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} maxWidth="xs" fullWidth>
        <Box sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 2 }}>
            <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', color: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' }}><LifeBuoy size={22} /></Box>
            <IconButton aria-label="Close" onClick={() => setHelpOpen(false)} size="small"><X size={18} /></IconButton>
          </Box>
          <Typography sx={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>Need help signing in?</Typography>
          <Typography sx={{ mt: 1, color: 'text.secondary', fontSize: 14.5, lineHeight: 1.6 }}>
            Your Employee ID is printed on your ID card and offer letter. If your account is locked or you never received a password, contact your HR administrator or the IT help desk.
          </Typography>
          <Box sx={{ mt: 2.5, display: 'grid', gap: 1 }}>
            {[
              { icon: <Mail size={17} />, title: 'Email HR', text: 'hr@gennextplm.com' },
              { icon: <KeyRound size={17} />, title: 'Forgot your password?', text: 'Reset it with your GenNext email', action: () => { setHelpOpen(false); setResetOpen(true); } },
            ].map((row) => (
              <Box key={row.title} component={row.action ? 'button' : 'div'} type={row.action ? 'button' : undefined} onClick={row.action}
                sx={{ display: 'flex', alignItems: 'center', gap: 1.5, p: 1.5, textAlign: 'left', borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface-2)', color: 'inherit', cursor: row.action ? 'pointer' : 'default', transition: 'all .18s', '&:hover': row.action ? { borderColor: 'var(--gn-primary)', bgcolor: 'var(--gn-primary-soft)' } : undefined }}>
                <Box sx={{ color: 'var(--gn-primary)', display: 'grid' }}>{row.icon}</Box>
                <Box><Typography sx={{ fontWeight: 700, fontSize: 14 }}>{row.title}</Typography><Typography sx={{ color: 'text.secondary', fontSize: 13 }}>{row.text}</Typography></Box>
              </Box>
            ))}
          </Box>
          <Button fullWidth variant="contained" sx={{ mt: 2.5 }} onClick={() => setHelpOpen(false)}>Got it</Button>
        </Box>
      </Dialog>


      {/* ---------------- Reset password ---------------- */}
      <Dialog open={resetOpen} onClose={() => !resetBusy && setResetOpen(false)} maxWidth="xs" fullWidth>
        <Box component="form" onSubmit={handleReset} sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', mb: 2 }}>
            <Box sx={{ width: 46, height: 46, borderRadius: '14px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)', boxShadow: 'var(--gn-shadow-primary)' }}><KeyRound size={21} /></Box>
            <IconButton aria-label="Close reset password dialog" onClick={() => setResetOpen(false)} size="small"><X size={18} /></IconButton>
          </Box>
          <Typography component="h2" sx={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.02em' }}>Reset your password</Typography>
          <Typography sx={{ mt: 0.5, mb: 2.5, color: 'text.secondary', fontSize: 14 }}>Use your GenNext email (@gennextplm.com) and choose a new password.</Typography>
          <Box sx={{ display: 'grid', gap: 1.6 }}>
            <TextField type="email" required fullWidth label="Work email" placeholder="name@gennextplm.com" value={resetEmail} onChange={(event) => setResetEmail(event.target.value)}
              slotProps={{ input: { startAdornment: <InputAdornment position="start"><Mail size={18} /></InputAdornment> } }} />
            <TextField type={showResetPassword ? 'text' : 'password'} required fullWidth label="New password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)}
              slotProps={{ input: { endAdornment: <InputAdornment position="end"><IconButton size="small" edge="end" aria-label="Toggle password visibility" onClick={() => setShowResetPassword((v) => !v)}>{showResetPassword ? <EyeOff size={17} /> : <Eye size={17} />}</IconButton></InputAdornment> } }} />
            {newPassword && (
              <Box sx={{ mt: -0.6 }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 0.6 }}>
                  {[1, 2, 3, 4].map((step) => <Box key={step} sx={{ height: 5, borderRadius: 9, bgcolor: step <= strength ? strengthColor : 'var(--gn-surface-3)', transition: 'background-color .25s' }} />)}
                </Box>
                <Typography sx={{ mt: 0.6, fontSize: 12, fontWeight: 600, color: strengthColor }}>{strengthLabel}</Typography>
              </Box>
            )}
            <TextField type={showResetPassword ? 'text' : 'password'} required fullWidth label="Confirm password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}
              error={Boolean(confirmPassword) && confirmPassword !== newPassword}
              helperText={confirmPassword && confirmPassword !== newPassword ? 'Passwords do not match' : ' '} />
          </Box>
          <Box sx={{ display: 'flex', gap: 1.2, mt: 0.5 }}>
            <Button fullWidth variant="outlined" onClick={() => setResetOpen(false)} disabled={resetBusy}>Cancel</Button>
            <Button fullWidth type="submit" variant="contained" disabled={resetBusy}>{resetBusy ? <CircularProgress size={18} color="inherit" /> : 'Update password'}</Button>
          </Box>
        </Box>
      </Dialog>

      <Dialog open={Boolean(resetFeedback)} onClose={() => setResetFeedback(null)} maxWidth="xs" fullWidth>
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1.5, p: 4 }}>
          <Box sx={{ width: 76, height: 76, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: resetFeedback?.success ? 'var(--gn-success-soft)' : 'var(--gn-danger-soft)', color: resetFeedback?.success ? 'var(--gn-success)' : 'var(--gn-danger)', animation: 'gn-fade-up .35s ease both' }}>
            {resetFeedback?.success ? <CheckCircle2 size={40} /> : <CircleX size={40} />}
          </Box>
          <Typography component="h2" sx={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em' }}>{resetFeedback?.title}</Typography>
          <Typography sx={{ color: 'text.secondary' }}>{resetFeedback?.message}</Typography>
          <Button onClick={() => setResetFeedback(null)} variant="contained" sx={{ mt: 1, minWidth: 140 }}>OK</Button>
        </Box>
      </Dialog>
    </main>
  );
}
