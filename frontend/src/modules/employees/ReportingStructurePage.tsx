import { useEffect, useMemo, useState } from 'react';
import { Alert, Avatar, Box, InputBase, Skeleton, Tooltip, Typography } from '@mui/material';
import { ArrowUp, Briefcase, ChevronRight, Network, Search, Users } from 'lucide-react';
import { useAuth } from '../../contexts/useAuth';
import { reportingStructureApi, type ReportingStructure, type ReportingTeamMember } from '../../api/authApi';
import PageHeader from '../../components/ui/PageHeader';
import { panelSx, panelTitle } from '../../components/ui/smartKit';

const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
// Hide the stray encoded suffix present on some imported employee names.
const displayName = (name: string) => (name || '').replace(/\s+T\u00c2\s+G\s*$/i, '').trim();
const tones = ['var(--gn-t1)', 'var(--gn-t2)', 'var(--gn-t3)', 'var(--gn-t4)', 'var(--gn-t5)', 'var(--gn-t6)'];
const toneOf = (n: string) => tones[[...n].reduce((s, c) => s + c.charCodeAt(0), 0) % tones.length];

function PersonNode({ name, sub, meta, big, onClick, hint }: { name: string; sub?: string; meta?: string; big?: boolean; onClick?: () => void; hint?: string }) {
  const shownName = displayName(name);
  const tone = toneOf(shownName || '?');
  return (
    <Tooltip title={hint ?? ''}>
      <Box component={onClick ? 'button' : 'div'} type={onClick ? 'button' : undefined} onClick={onClick}
        sx={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', gap: 1.3, p: big ? 1.8 : 1.3, pr: big ? 2.4 : 1.6, minWidth: big ? 300 : 0, width: big ? 'auto' : '100%', textAlign: 'left', fontFamily: 'inherit', color: 'inherit', borderRadius: '18px', border: big ? '2px solid var(--gn-primary)' : '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', boxShadow: big ? '0 16px 34px -18px var(--gn-primary)' : 'var(--gn-shadow-sm)', cursor: onClick ? 'pointer' : 'default', transition: 'transform .18s, border-color .18s', animation: 'gn-pop .35s ease both', '&:hover': onClick ? { transform: 'translateY(-2px)', borderColor: tone } : undefined }}>
        <Avatar sx={{ width: big ? 52 : 40, height: big ? 52 : 40, fontSize: big ? 18 : 14, fontWeight: 800, bgcolor: big ? undefined : tone, background: big ? 'var(--gn-gradient)' : undefined, color: '#fff' }}>{initials(shownName)}</Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontWeight: 800, fontSize: big ? 17 : 14 }}>{shownName || '—'}</Typography>
          {sub && <Typography noWrap sx={{ fontSize: 12.5, color: 'var(--gn-text-3)', fontWeight: 600 }}>{sub}</Typography>}
          {meta && <Typography noWrap sx={{ fontSize: meta.startsWith('Projects:') ? 12.5 : 11.5, color: meta.startsWith('Projects:') ? 'var(--gn-primary-strong)' : 'var(--gn-text-muted)', fontWeight: meta.startsWith('Projects:') ? 800 : 700 }}>{meta}</Typography>}
        </Box>
        {onClick && !big && <ChevronRight size={16} color="var(--gn-text-muted)" />}
      </Box>
    </Tooltip>
  );
}

const splitProjects = (v: string) => (v || '').split(',').map((x) => x.trim()).filter(Boolean);

const Stem = ({ h = 28 }: { h?: number }) => <Box sx={{ width: 2, height: h, mx: 'auto', background: 'linear-gradient(var(--gn-primary), color-mix(in srgb, var(--gn-primary) 30%, transparent))' }} />;

export default function ReportingStructurePage({ embedded = false, initialManager = '' }: { embedded?: boolean; initialManager?: string }) {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const canBrowseAllTeams = isAdmin || user?.role === 'MANAGER' || user?.role === 'TEAM_MANAGER';
  const canDrillDown = canBrowseAllTeams;
  const [manager, setManager] = useState(initialManager);
  const [structure, setStructure] = useState<ReportingStructure | null>(null);
  const [managers, setManagers] = useState<string[]>([]);
  const [trail, setTrail] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [group, setGroup] = useState<'role' | 'none'>('role');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => { if (initialManager && initialManager !== manager) setManager(initialManager); }, [initialManager]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    reportingStructureApi.get(manager || undefined)
      .then((data) => {
        if (!active) return;
        setStructure(data);
        setManagers(data.managers ?? []);
        if (canBrowseAllTeams && !manager && (data.selectedManager || data.managers.length)) setManager(data.selectedManager || data.managers[0]);
        else if (!canBrowseAllTeams && data.selectedManager && data.selectedManager !== manager) setManager(data.selectedManager);
      })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Unable to load reporting structure.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [canBrowseAllTeams, isAdmin, manager]);

  const selected = structure?.selectedManager || manager;
  const team = useMemo(() => {
    const self = (structure?.selectedManager || '').trim().toLowerCase();
    return Array.from(new Map((structure?.team ?? []).filter((m) => m.employeeName.trim().toLowerCase() !== self).map((m) => [`${m.employeeId || m.employeeName}|${m.projectName}`, m])).values());
  }, [structure]);
  const people = useMemo(() => Array.from(new Map(team.map((m) => [m.employeeId || m.employeeName, m])).values()), [team]);
  const boss = structure?.reportsToDetails?.[0];
  const rawBoss = boss?.employeeName || structure?.reportsTo || '';
  const bossName = rawBoss.trim().toLowerCase() === (structure?.selectedManager || manager).trim().toLowerCase() ? '' : rawBoss;
  const term = filter.trim().toLowerCase();
  const visible = term ? team.filter((m) => `${m.employeeName} ${m.employeeId} ${m.designation} ${m.projectName}`.toLowerCase().includes(term)) : team;
  const groups = useMemo(() => {
    // One card per person; their projects are merged and shown on the card.
    const byPerson = new Map<string, ReportingTeamMember>();
    visible.forEach((m) => {
      const k = m.employeeId || m.employeeName;
      const prev = byPerson.get(k);
      const merged = [...new Set([...(prev ? splitProjects(prev.projectName) : []), ...splitProjects(m.projectName)])].join(', ');
      byPerson.set(k, { ...m, projectName: merged });
    });
    const g = new Map<string, ReportingTeamMember[]>();
    [...byPerson.values()].sort((a, b) => a.employeeName.localeCompare(b.employeeName)).forEach((m) => { const k = group === 'role' ? m.designation || 'Role not set' : 'Team'; g.set(k, [...(g.get(k) ?? []), m]); });
    return [...g.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [visible, group]);
  const projects = new Set(team.flatMap((m) => splitProjects(m.projectName))).size;
  const designations = new Set(people.map((m) => m.designation).filter(Boolean)).size;
  const goTo = (name: string, push = true) => {
    if (!canDrillDown || !name) return;
    if (push && selected) setTrail((t) => [...t, selected]);
    setFilter('');
    setManager(name);
  };
  const back = (index: number) => { const name = trail[index]; setTrail((t) => t.slice(0, index)); setManager(name); };
  const pickedManagers = managers.filter((m) => !term || m.toLowerCase().includes(term));

  const chart = (
    <Box sx={{ ...panelSx, p: { xs: 2, md: 3 }, position: 'relative', overflow: 'hidden', backgroundImage: 'radial-gradient(color-mix(in srgb, var(--gn-primary) 16%, transparent) 1px, transparent 1px)', backgroundSize: '22px 22px' }}>
      {trail.length > 0 && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 0.6, mb: 2, fontSize: 13, fontWeight: 700 }}>
          {trail.map((t, i) => (
            <Box key={`${t}-${i}`} sx={{ display: 'flex', alignItems: 'center', gap: 0.6 }}>
              <Box component="button" type="button" onClick={() => back(i)} sx={{ border: 0, bgcolor: 'var(--gn-surface-2)', borderRadius: '99px', px: 1.2, py: 0.4, fontFamily: 'inherit', fontWeight: 700, color: 'var(--gn-primary-strong)', cursor: 'pointer' }}>{displayName(t)}</Box>
              <ChevronRight size={14} color="var(--gn-text-muted)" />
            </Box>
          ))}
          <Box component="span">{displayName(selected)}</Box>
        </Box>
      )}
      {loading ? <Box sx={{ display: 'grid', justifyItems: 'center', gap: 2 }}><Skeleton variant="rounded" width={300} height={80} sx={{ borderRadius: '18px' }} /><Skeleton variant="rounded" width="100%" height={180} sx={{ borderRadius: '18px' }} /></Box> : (
        <>
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            {bossName && (
              <>
                <Box sx={{ width: { xs: '100%', sm: 300 } }}>
                  <PersonNode name={bossName} sub={boss?.designation || 'Reporting manager'} meta="Reports to ↑" onClick={canBrowseAllTeams ? () => goTo(bossName) : undefined} hint={canBrowseAllTeams ? `View ${displayName(bossName)}'s team` : ''} />
                </Box>
                <Stem />
              </>
            )}
            {selected ? <PersonNode big name={selected} sub={`${people.length} direct report${people.length === 1 ? '' : 's'} · ${projects} project${projects === 1 ? '' : 's'}`} meta={bossName ? `Reports to ${displayName(bossName)}` : 'Top of this chart'} />
              : <Typography sx={{ color: 'var(--gn-text-3)', py: 4 }}>Choose a manager to draw the chart.</Typography>}
            {groups.length > 0 && <Stem h={30} />}
          </Box>
          {groups.length > 0 && (
            <Box sx={{ position: 'relative', pt: 2.4, borderTop: '2px solid color-mix(in srgb, var(--gn-primary) 40%, transparent)', borderRadius: '24px 24px 0 0' }}>
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: `repeat(${Math.min(groups.length, embedded ? 2 : 3)}, minmax(0,1fr))` }, gap: 2 }}>
                {groups.map(([name, members], gi) => (
                  <Box key={name} sx={{ p: 1.4, borderRadius: '18px', bgcolor: 'color-mix(in srgb, var(--gn-surface-2) 85%, transparent)', border: '1px solid var(--gn-border)', animation: 'gn-fade-up .4s ease both', animationDelay: `${gi * 60}ms` }}>
                    {group === 'role' && <Typography sx={{ display: 'flex', alignItems: 'center', gap: 0.7, mb: 1.1, px: 0.4, fontSize: 12.5, fontWeight: 800, color: 'var(--gn-text-2)', textTransform: 'uppercase', letterSpacing: '.06em' }}><Briefcase size={14} color="var(--gn-primary)" />{name}<Box component="span" sx={{ ml: 'auto', color: 'var(--gn-text-muted)' }}>{members.length}</Box></Typography>}
                    <Box sx={{ display: 'grid', gap: 0.9 }}>
                      {members.map((m, i) => (
                        <PersonNode key={`${m.employeeId}-${i}`} name={m.employeeName} sub={group === 'role' ? m.employeeId : m.designation || 'Designation not set'} meta={m.projectName ? `Projects: ${m.projectName}` : 'No project assigned'}
                          onClick={canDrillDown && !embedded ? () => goTo(m.employeeName) : undefined}
                          hint={canDrillDown && !embedded ? `View ${displayName(m.employeeName)}'s team` : ''} />
                      ))}
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>
          )}
          {!groups.length && selected && <Typography sx={{ textAlign: 'center', color: 'var(--gn-text-3)', mt: 1 }}>{term ? 'No one in this team matches your search.' : 'No employees report to this manager.'}</Typography>}
        </>
      )}
    </Box>
  );

  if (embedded) {
    return (
      <Box sx={{ mt: 2.5 }}>
        <Typography sx={{ ...panelTitle, mb: 1.2 }}><Network size={14} /> Reporting structure</Typography>
        {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
        {chart}
      </Box>
    );
  }

  return (
    <>
      <PageHeader icon={Network} title="Reporting structure" subtitle={selected ? `Live org chart for ${displayName(selected)}${canDrillDown ? ' · click a team member to view their reports' : ''}` : 'Pick a manager to draw their team'}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.2, maxWidth: 780, height: 54, pl: 1, pr: 1.4, borderRadius: '16px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', boxShadow: 'var(--gn-shadow)' }}>
          <Box sx={{ width: 38, height: 38, flexShrink: 0, borderRadius: '11px', display: 'grid', placeItems: 'center', color: '#fff', background: 'var(--gn-gradient)' }}><Search size={18} /></Box>
          <InputBase value={filter} onChange={(e) => setFilter(e.target.value)} fullWidth placeholder={canBrowseAllTeams ? 'Find a manager, person, role or project…' : 'Find someone in this team…'} inputProps={{ 'aria-label': 'Find in reporting structure' }} sx={{ fontSize: 15 }} />
        </Box>
      </PageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', lg: canBrowseAllTeams ? '280px 1fr' : '1fr' }, gap: 2, alignItems: 'start' }}>
        {canBrowseAllTeams && (
          <Box sx={{ ...panelSx, p: 1.2, maxHeight: { lg: 720 }, overflow: 'auto' }}>
            <Typography sx={{ ...panelTitle, px: 1, pt: 0.8 }}><Users size={14} /> Managers · {pickedManagers.length}</Typography>
            {pickedManagers.map((m) => (
              <Box key={m} component="button" type="button" onClick={() => { setTrail([]); setFilter(''); setManager(m); }}
                sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1.1, p: 1, mb: 0.4, border: 0, borderRadius: '12px', textAlign: 'left', fontFamily: 'inherit', cursor: 'pointer', color: selected === m ? 'var(--gn-side-active-text)' : 'var(--gn-text)', bgcolor: selected === m ? 'var(--gn-primary-soft)' : 'transparent', fontWeight: selected === m ? 800 : 650, fontSize: 13.5, '&:hover': { bgcolor: 'var(--gn-surface-2)' } }}>
                <Avatar sx={{ width: 30, height: 30, fontSize: 11.5, fontWeight: 800, bgcolor: toneOf(displayName(m)), color: '#fff' }}>{initials(displayName(m))}</Avatar>
                <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{displayName(m)}</Box>
              </Box>
            ))}
            {!pickedManagers.length && <Typography sx={{ p: 1.5, color: 'var(--gn-text-3)', fontSize: 13 }}>No manager matches “{filter}”.</Typography>}
          </Box>
        )}
        <Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mb: 1.6, alignItems: 'center' }}>
            {[[`${people.length}`, 'direct reports'], [`${projects}`, 'projects'], [`${designations}`, 'roles']].map(([n, l]) => (
              <Box key={l} sx={{ px: 1.6, py: 0.8, borderRadius: '12px', bgcolor: 'var(--gn-surface)', border: '1px solid var(--gn-border)', fontSize: 13, fontWeight: 650, color: 'var(--gn-text-2)' }}><Box component="b" sx={{ color: 'var(--gn-text)', fontSize: 15, mr: 0.5 }}>{loading ? '…' : n}</Box>{l}</Box>
            ))}
            <Box sx={{ flex: 1 }} />
            {trail.length > 0 && <Box component="button" type="button" onClick={() => back(trail.length - 1)} sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1.4, py: 0.8, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)', fontFamily: 'inherit', fontWeight: 750, fontSize: 13, color: 'var(--gn-text-2)', cursor: 'pointer' }}><ArrowUp size={15} /> Back up</Box>}
            <Box sx={{ display: 'flex', p: 0.4, borderRadius: '12px', border: '1px solid var(--gn-border)', bgcolor: 'var(--gn-surface)' }}>
              {([['role', 'By role'], ['none', 'Everyone']] as const).map(([v, l]) => (
                <Box key={v} component="button" type="button" onClick={() => setGroup(v)} sx={{ px: 1.4, py: 0.6, border: 0, borderRadius: '9px', cursor: 'pointer', fontFamily: 'inherit', fontWeight: 750, fontSize: 13, color: group === v ? '#fff' : 'var(--gn-text-2)', background: group === v ? 'var(--gn-gradient)' : 'transparent' }}>{l}</Box>
              ))}
            </Box>
          </Box>
          {chart}
        </Box>
      </Box>
    </>
  );
}
