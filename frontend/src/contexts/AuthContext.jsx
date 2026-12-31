import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authAPI } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });
  const [loading, setLoading] = useState(false);

  const login = useCallback(async (usn, password) => {
    const { data } = await authAPI.login(usn, password);
    localStorage.setItem('access_token', data.access);
    localStorage.setItem('refresh_token', data.refresh);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('user');
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const { data } = await authAPI.me();
      localStorage.setItem('user', JSON.stringify(data));
      setUser(data);
    } catch {
      // silent fail
    }
  }, []);

  useEffect(() => {
    if (localStorage.getItem('access_token')) {
      refreshProfile();
    }
  }, [refreshProfile]);

  const isRole = useCallback((role) => user?.role === role, [user]);
  const isAnyRole = useCallback((...roles) => roles.includes(user?.role), [user]);

  return (
    <AuthContext.Provider value={{
      user, loading, login, logout, refreshProfile,
      isRole, isAnyRole,
      isAuthenticated: !!user,
      isDeveloper: user?.role === 'DEVELOPER',
      isAdmin: user?.role === 'ADMIN' || user?.role === 'DEVELOPER',
      isTeacher: user?.role === 'TEACHER',
      isStudent: user?.role === 'STUDENT',
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
