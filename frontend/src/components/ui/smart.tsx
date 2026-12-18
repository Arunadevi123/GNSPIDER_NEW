import type { ReactNode } from 'react';
import { Box, IconButton, InputBase, Typography } from '@mui/material';
import { Sparkles, Wand2, X, type LucideIcon } from 'lucide-react';

import { monthLabel, type SmartToken } from './smartKit';

/* ---------- UI ---------- */
interface SmartSearchProps {
  query: string;
  onChange: (value: string) => void;
  tokens: SmartToken[];
  onRemove: (token: SmartToken) => void;
  matches: number;
  placeholder: string;
  examples?: string[];
}

/** Search box for page headers: shows how the query was understood, chip by chip. */
export function SmartSearch({ query, onChange, tokens, onRemove, matches, placeholder, examples = [] }: SmartSearchProps) {
  const describe = (t: SmartToken) => (t.key === 'month' ? monthLabel(t.value) : t.value);
  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, maxWidth: 780, height: 54, pl: 1, pr: 0.8, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow)', '&:focus-within': { boxShadow: '0 0 0 5px rgba(255,255,255,.35), var(--gn-shadow)' } }}>
        <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: '11px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)' }}><Wand2 size={18} /></Box>
        <InputBase value={query} onChange={(e) => onChange(e.target.value)} fullWidth placeholder={placeholder} inputProps={{ 'aria-label': 'Smart search' }} sx={{ fontSize: 15, color: 'var(--gn-text)' }} />
        {query && <IconButton size="small" onClick={() => onChange('')} aria-label="Clear"><X size={16} /></IconButton>}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.8, mt: 1.2, minHeight: 30 }}>
        {tokens.length > 0 ? (
          <>
            <Typography sx={{ fontSize: 12.5, fontWeight: 800, color: 'var(--gn-ph-sub)', display: 'flex', alignItems: 'center', gap: 0.5 }}><Sparkles size={13} /> Understood as</Typography>
            {tokens.map((t) => (
              <Box key={`${t.key}:${t.value}`} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, pl: 1.2, pr: 0.5, py: 0.4, borderRadius: '99px', bgcolor: 'var(--gn-surface)', color: 'var(--gn-text)', fontSize: 12.5, fontWeight: 700, boxShadow: 'var(--gn-shadow-sm)', animation: 'gn-pop .3s ease both' }}>
                <Box component="span" sx={{ color: 'var(--gn-text-3)' }}>{t.label}:</Box>{describe(t)}
                <IconButton size="small" onClick={() => onRemove(t)} aria-label={`Remove ${t.label}`} sx={{ p: 0.3 }}><X size={12} /></IconButton>
              </Box>
            ))}
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-ph-sub)' }}>→ {matches.toLocaleString()} match{matches === 1 ? '' : 'es'}</Typography>
          </>
        ) : examples.length > 0 && (
          <>
            <Typography sx={{ fontSize: 12.5, fontWeight: 700, color: 'var(--gn-ph-sub)' }}>Try:</Typography>
            {examples.map((ex) => (
              <Box key={ex} component="button" type="button" onClick={() => onChange(ex)} sx={{ px: 1.2, py: 0.4, border: '1px solid rgba(255,255,255,.5)', borderRadius: '99px', bgcolor: 'rgba(255,255,255,.18)', color: 'var(--gn-ph-title)', fontFamily: 'inherit', fontSize: 12.5, fontWeight: 700, cursor: 'pointer', ':root[data-theme="dark"] &': { borderColor: 'var(--gn-border)', bgcolor: 'var(--gn-surface)' }, '&:hover': { bgcolor: 'rgba(255,255,255,.3)' } }}>{ex}</Box>
            ))}
          </>
        )}
      </Box>
    </Box>
  );
}

/** Clickable insight card used on smart pages. */
export function InsightCard({ icon: Icon, tone, title, detail, active, onClick, children }: { icon: LucideIcon; tone: string; title: ReactNode; detail?: ReactNode; active?: boolean; onClick?: () => void; children?: ReactNode }) {
  return (
    <Box component={onClick ? 'button' : 'div'} type={onClick ? 'button' : undefined} onClick={onClick}
      sx={{ display: 'flex', gap: 1.4, p: 1.8, width: '100%', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', borderRadius: '18px', cursor: onClick ? 'pointer' : 'default', bgcolor: 'var(--gn-surface)', border: '1.5px solid', borderColor: active ? tone : 'var(--gn-border)', boxShadow: active ? `0 14px 28px -16px ${tone}` : 'var(--gn-shadow-sm)', transition: 'all .2s', animation: 'gn-fade-up .45s ease both', '&:hover': onClick ? { transform: 'translateY(-2px)', borderColor: tone } : undefined }}>
      <Box sx={{ width: 40, height: 40, flexShrink: 0, borderRadius: '12px', display: 'grid', placeItems: 'center', color: active ? '#fff' : tone, bgcolor: active ? tone : `color-mix(in srgb, ${tone} 14%, transparent)` }}><Icon size={19} /></Box>
      <Box sx={{ minWidth: 0, flex: 1 }}>
        <Typography sx={{ fontSize: 14.5, fontWeight: 800, color: 'var(--gn-text)', lineHeight: 1.3 }}>{title}</Typography>
        {detail && <Typography component="div" sx={{ mt: 0.3, fontSize: 12.5, color: 'var(--gn-text-3)' }}>{detail}</Typography>}
        {children}
      </Box>
    </Box>
  );
}

/** Horizontal bar list (e.g. hours by project); clicking a bar filters by it. */
export function BarList({ items, onPick, active, format = (v) => v.toLocaleString() }: { items: { label: string; value: number }[]; onPick?: (label: string) => void; active?: string; format?: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <Box sx={{ display: 'grid', gap: 0.9 }}>
      {items.map((i, idx) => (
        <Box key={i.label} component={onPick ? 'button' : 'div'} type={onPick ? 'button' : undefined} onClick={onPick ? () => onPick(i.label) : undefined}
          sx={{ display: 'grid', gridTemplateColumns: 'minmax(90px,140px) 1fr auto', alignItems: 'center', gap: 1.2, p: 0, border: 0, bgcolor: 'transparent', fontFamily: 'inherit', color: 'inherit', cursor: onPick ? 'pointer' : 'default', textAlign: 'left', '&:hover .gn-barfill': { filter: 'brightness(1.1)' } }}>
          <Typography noWrap sx={{ fontSize: 13, fontWeight: active === i.label ? 800 : 650, color: active === i.label ? 'var(--gn-primary-strong)' : 'var(--gn-text-2)' }}>{i.label}</Typography>
          <Box sx={{ height: 12, borderRadius: 9, bgcolor: 'var(--gn-surface-3)', overflow: 'hidden' }}>
            <Box className="gn-barfill" sx={{ width: `${(i.value / max) * 100}%`, height: '100%', borderRadius: 9, background: active && active !== i.label ? 'var(--gn-border-strong)' : 'var(--gn-gradient)', transformOrigin: 'left', animation: 'gn-bar-in .6s cubic-bezier(.2,.8,.2,1) both', animationDelay: `${idx * 50}ms`, '@keyframes gn-bar-in': { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(1)' } } }} />
          </Box>
          <Typography sx={{ fontSize: 13, fontWeight: 800, color: 'var(--gn-text)', minWidth: 52, textAlign: 'right' }}>{format(i.value)}</Typography>
        </Box>
      ))}
    </Box>
  );
}
