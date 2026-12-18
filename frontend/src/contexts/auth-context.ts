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
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
