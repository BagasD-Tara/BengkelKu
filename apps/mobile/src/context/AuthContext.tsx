import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorCode, LoginRequest, Role, User } from '@bengkelku/shared';
import { authApi } from '../api/auth.api';
import {
  ApiClientError,
  clearStoredToken,
  getStoredToken,
  setOnUnauthorized,
  setStoredToken,
} from '../api/client';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isOwner: boolean;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  login: (payload: LoginRequest) => Promise<User>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const logout = useCallback(async () => {
    await clearStoredToken();
    setUser(null);
    setSessionNotice(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setOnUnauthorized((reason) => {
      setUser(null);
      setSessionNotice(reason);
      queryClient.clear();
    });
    return () => setOnUnauthorized(null);
  }, [queryClient]);

  const refreshProfile = useCallback(async () => {
    const token = await getStoredToken();
    if (!token) {
      setUser(null);
      return;
    }
    try {
      const profile = await authApi.me();
      setUser(profile);
    } catch (err) {
      await clearStoredToken();
      setUser(null);
      if (
        err instanceof ApiClientError &&
        (err.status === 401 || err.code === ErrorCode.USER_INACTIVE)
      ) {
        setSessionNotice(
          err.code === ErrorCode.USER_INACTIVE
            ? 'Akun Anda telah dinonaktifkan. Hubungi Owner.'
            : 'Sesi login Anda telah berakhir. Silakan masuk kembali.',
        );
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await refreshProfile();
      } finally {
        if (mounted) setIsLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshProfile]);

  const login = useCallback(
    async (payload: LoginRequest) => {
      const result = await authApi.login(payload);
      await setStoredToken(result.accessToken);
      queryClient.clear();
      setSessionNotice(null);
      setUser(result.user);
      return result.user;
    },
    [queryClient],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      isOwner: user?.role === Role.OWNER,
      sessionNotice,
      clearSessionNotice,
      login,
      logout,
      refreshProfile,
    }),
    [
      user,
      isLoading,
      sessionNotice,
      clearSessionNotice,
      login,
      logout,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider');
  }
  return ctx;
}
