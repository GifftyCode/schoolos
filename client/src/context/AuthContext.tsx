import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { authApi, type RegisterPayload } from "@/api/authApi";
import { setAccessToken } from "@/api/axios";
import { needsSecondStep, type User } from "@/types/auth";

interface AuthContextValue {
  user: User | null;
  setUser: Dispatch<SetStateAction<User | null>>;
  /**
   * "booting" = we haven't yet tried to silently resume a session via the
   * refresh cookie. Every protected route waits for this before deciding
   * whether to redirect to /login — otherwise a real logged-in user gets
   * bounced to login for a split second on every page refresh.
   */
  booting: boolean;
  /** Returns the user, or a challenge token when a two-factor code is needed next. */
  login: (email: string, password: string) => Promise<User | { challengeToken: string }>;
  completeTwoFactor: (challengeToken: string, code: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await authApi.refresh();
        setAccessToken(data.accessToken);
        setUser(data.user);
      } catch {
        setAccessToken(null);
        setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await authApi.login({ email, password });
    if (needsSecondStep(data)) return { challengeToken: data.challengeToken };
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const completeTwoFactor = useCallback(async (challengeToken: string, code: string) => {
    const { data } = await authApi.verifyTwoFactor({ challengeToken, code });
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const { data } = await authApi.register(payload);
    setAccessToken(data.accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, setUser, booting, login, completeTwoFactor, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
