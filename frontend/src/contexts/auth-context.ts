import { createContext } from 'react';
import type { UserRole } from '../config/navigation';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  roles?: UserRole[];
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (employeeId: string, password: string, expectedRole?: UserRole) => Promise<AuthUser>;
  switchRole: (role: UserRole) => Promise<AuthUser>;
  /** Checks the password and starts the session, but does not enter the app yet: the caller may first let a
   *  person with several roles choose one. Finish with enterAs. */
  verifyLogin: (employeeId: string, password: string) => Promise<AuthUser>;
  /** Enters the app as `role` (one of user.roles) after verifyLogin. */
  enterAs: (user: AuthUser, role: UserRole) => Promise<AuthUser>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
