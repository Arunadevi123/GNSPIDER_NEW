import { clearFormMemory } from '../components/formMemoryStore';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '../api/authApi';
import { clearReadCache } from '../api/readCache';
import { AuthContext, type AuthUser } from './auth-context';
import type { UserRole } from '../config/navigation';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    authApi.currentUser()
      .then((currentUser) => { if (mounted) setUser(currentUser); })
      .catch(() => { if (mounted) setUser(null); })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  // The session (and its active role) is shared by every tab. When this tab comes back into view, take the
  // server's current user, so a role switched in another tab never shows one role's screen with another's data.
  useEffect(() => {
    const sync = () => {
      if (document.visibilityState !== 'visible') return;
      clearReadCache();
      authApi.currentUser()
        .then((current) => setUser((shown) => (shown && current && shown.id === current.id && shown.role === current.role ? shown : current)))
        .catch(() => setUser(null));
    };
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('focus', sync);
    return () => { document.removeEventListener('visibilitychange', sync); window.removeEventListener('focus', sync); };
  }, []);

  const login = useCallback(async (employeeId: string, password: string, expectedRole?: UserRole) => {
    const authenticatedUser = await authApi.login(employeeId, password);
    if (expectedRole && authenticatedUser.role !== expectedRole) {
      try { await authApi.logout(); } catch { /* Keep the role mismatch as the login error. */ }
      throw new Error('The selected role does not match this Employee ID. Please select the correct role and try again.');
    }
    setUser(authenticatedUser);
    return authenticatedUser;
  }, []);

  const switchRole = useCallback(async (role: UserRole) => {
    const switchedUser = await authApi.switchRole(role);
    setUser(switchedUser);
    return switchedUser;
  }, []);

  const verifyLogin = useCallback((employeeId: string, password: string) => authApi.login(employeeId, password), []);

  const enterAs = useCallback(async (signedIn: AuthUser, role: UserRole) => {
    const entered = role === signedIn.role ? signedIn : await authApi.switchRole(role);
    setUser(entered);
    return entered;
  }, []);

  const logout = useCallback(async () => {
    // Drafts typed in forms stay in this browser only until logout.
    try { await authApi.logout(); } finally { clearFormMemory(); setUser(null); }
  }, []);

  const value = useMemo(() => ({ user, loading, login, switchRole, verifyLogin, enterAs, logout }), [user, loading, login, switchRole, verifyLogin, enterAs, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
