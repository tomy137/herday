import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from 'react';
import { api, type User } from '../api/client';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (token: string, email: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

/** At most one profile refresh per return to the app (focus + visibility fire together). */
const RETURN_REFRESH_MS = 5000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const didCheck = useRef(false);

  useEffect(() => {
    // Prevent StrictMode double-check
    if (didCheck.current) return;
    didCheck.current = true;

    api.users.me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  // Role and consent can change on the other side (she accepts on the web while
  // the app stays open): re-read the profile when the app comes back to the
  // front. Quiet: an error here never signs anyone out.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return;
    let last = 0;
    const onReturn = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < RETURN_REFRESH_MS) return;
      last = Date.now();
      api.users.me()
        .then((fresh) =>
          setUser((prev) => (prev && JSON.stringify(prev) !== JSON.stringify(fresh) ? fresh : prev)),
        )
        .catch(() => {});
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [signedIn]);

  const refreshUser = async () => {
    try {
      const u = await api.users.me();
      setUser(u);
    } catch {
      setUser(null);
    }
  };

  const login = async (token: string, email: string) => {
    await api.auth.verify(token, email);
    await refreshUser();
  };

  const logout = async () => {
    try {
      await api.auth.logout();
    } catch {
      // ignore logout errors
    }
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
