import type { UserRole } from '../../config/navigation';

export function roleLabel(role?: UserRole | string) {
  switch (role) {
    case 'ADMIN': return 'Administrator';
    case 'HR': return 'HR';
    case 'PROJECT_MANAGER': return 'Project Manager';
    case 'MANAGER': return 'Delivery Manager';
    case 'TEAM_MANAGER': return 'Manager';
    case 'EMPLOYEE': return 'Employee';
    default: return role ? String(role).replaceAll('_', ' ') : 'Employee';
  }
}

export function userInitials(name?: string) {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  return ((parts[0][0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function firstName(name?: string) {
  return (name ?? '').trim().split(/\s+/)[0] || 'there';
}
