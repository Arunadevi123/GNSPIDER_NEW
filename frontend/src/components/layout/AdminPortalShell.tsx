import type { ReactNode } from 'react';
import AppShell from '../../app/AppShell';
import { adminPortalNavigation } from '../../config/navigation';

/** Legacy super-admin (EMP001) now shares the main shell with its own full menu. */
export default function AdminPortalShell({ children }: { children: ReactNode }) {
  return <AppShell navItems={adminPortalNavigation}>{children}</AppShell>;
}
