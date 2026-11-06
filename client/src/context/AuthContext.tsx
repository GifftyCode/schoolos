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
import { clearOfflineData } from "@/features/offline/store";
import { getSnapshot } from "@/features/offline/sync";
import { ROLES } from "@/utils/roles";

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
  /** Signed in from this device's memory because there is no signal: only for teachers, for a school day at most. */
  offlineSession: boolean;
  /** Returns the user, or a challenge token when a two-factor code is needed next. */
  login: (email: string, password: string) => Promise<User | { challengeToken: string }>;
  completeTwoFactor: (challengeToken: string, code: string) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Resuming a session rotates the refresh cookie, so two refreshes at the same instant (React's dev double-run, or two
// tabs opening together) would make the loser look signed out. Share one request, and if another tab rotated the
// cookie first, try once more: the browser now holds the new one.
let resuming: ReturnType<typeof authApi.refresh> | null = null;
function resumeSession() {
  resuming ??= authApi.refresh()
    .catch(async (e: { response?: { status?: number } }) => {
      if (e?.response?.status !== 401) throw e;
      await new Promise((r) => setTimeout(r, 400));
      return authApi.refresh();
    })
    .finally(() => { setTimeout(() => { resuming = null; }, 1000); });
  return resuming;
}

// Teachers must be able to open the app and take registers with no signal. To allow that, the basics of who they
// are (name and role, nothing else) are remembered on this device after each sign-in, and trusted for one school
// day. After that, or for anyone else, opening the app needs a connection and a real session.
const SESSION_KEY = "ih-session";
export const OFFLINE_SESSION_MS = 12 * 60 * 60 * 1000;
const CAN_WORK_OFFLINE = [ROLES.TEACHER, ROLES.FORM_TUTOR] as string[];

function rememberSession(user: User | null): void {
  try {
    if (user && CAN_WORK_OFFLINE.includes(user.role)) {
      const { _id, firstName, lastName, email, role, isActive, isEmailVerified, createdAt, twoFactor } = user;
      localStorage.setItem(SESSION_KEY, JSON.stringify({ at: Date.now(), user: { _id, firstName, lastName, email, role, isActive, isEmailVerified, createdAt, twoFactor } }));
    } else localStorage.removeItem(SESSION_KEY);
  } catch { /* working offline just won't be available */ }
}
function recallSession(now = Date.now()): User | null {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as { at: number; user: User } | null;
    return saved && now - saved.at <= OFFLINE_SESSION_MS && CAN_WORK_OFFLINE.includes(saved.user.role) ? saved.user : null;
  } catch { return null; }
}
const noAnswer = (e: unknown) => !(e as { response?: unknown } | null)?.response;

/** Test helper: forget the shared "resume session" request so each test starts fresh. */
// eslint-disable-next-line react-refresh/only-export-components
export const resetSessionResume = (): void => { resuming = null; };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [offlineSession, setOfflineSession] = useState(false);
  // Every way of becoming signed in (or out) goes through here, so the remembered basics stay in step.
  const setUser: Dispatch<SetStateAction<User | null>> = useCallback((next) => {
    setUserState((prev) => { const value = typeof next === "function" ? next(prev) : next; rememberSession(value); return value; });
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await resumeSession();
        setAccessToken(data.accessToken);
        setUser(data.user);
      } catch (e) {
        setAccessToken(null);
        const remembered = noAnswer(e) ? recallSession() : null; // no signal (not "signed out"): carry on from this device's memory
        if (remembered) { setUser(remembered); setOfflineSession(true); } else setUser(null);
      } finally {
        setBooting(false);
      }
    })();
  }, [setUser]);

  // Signed in from memory: as soon as there's a connection, get a real session (which is also what lets registers be sent).
  useEffect(() => {
    if (!offlineSession) return;
    let stopped = false;
    const reconnect = async () => {
      if (stopped || navigator.onLine === false) return;
      try {
        const { data } = await authApi.refresh();
        if (stopped) return;
        setAccessToken(data.accessToken); setUser(data.user); setOfflineSession(false);
      } catch (e) {
        if (!noAnswer(e) && !stopped) { setAccessToken(null); setUser(null); setOfflineSession(false); } // the session really has ended: back to sign-in
      }
    };
    window.addEventListener("online", reconnect);
    const timer = setInterval(reconnect, 20_000);
    return () => { stopped = true; window.removeEventListener("online", reconnect); clearInterval(timer); };
  }, [offlineSession, setUser]);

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
    // Registers taken offline live only on this device until they are sent: signing out would delete them.
    const unsent = getSnapshot().items.length;
    if (unsent > 0 && !window.confirm(`${unsent} register${unsent === 1 ? " hasn't" : "s haven't"} been sent yet and will be deleted if you sign out now. Sign out anyway?`)) return;
    try {
      await authApi.logout();
    } finally {
      setAccessToken(null);
      setUser(null);
      setOfflineSession(false);
      void clearOfflineData();
    }
  }, [setUser]);

  return (
    <AuthContext.Provider value={{ user, setUser, booting, offlineSession, login, completeTwoFactor, register, logout }}>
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
