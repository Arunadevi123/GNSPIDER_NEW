import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '../api/authApi';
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

  const logout = useCallback(async () => {
    try { await authApi.logout(); } finally { setUser(null); }
  }, []);

  const value = useMemo(() => ({ user, loading, login, switchRole, logout }), [user, loading, login, switchRole, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
