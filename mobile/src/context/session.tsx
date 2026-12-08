// Sesiunea: auth real prin backend-ul Spring Boot (JWT).
//
// signIn / signUp doar verifică la server și întorc user-ul + token-ul; sesiunea pornește
// abia la startSession. Așa ecranul poate rula întâi animația de intrare și schimbă
// user-ul când ecranul e acoperit.
// La pornire, dacă există un token salvat: intri direct cu copia contului de pe telefon și
// verificăm token-ul cu GET /api/me în fundal. 401 → delogare; serverul nu răspunde → rămâi
// logat (connected = false) și reîncercăm când revii în aplicație.
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState } from 'react-native';

import { api, ApiError } from '@/services/api';
import {
  clearToken,
  getCachedUser,
  getToken,
  setCachedUser,
  setToken,
} from '@/services/token-storage';
import type { ProfileInput, ThemePreference, User } from '@/types';
import i18n from '@/i18n';

type Result = { ok: true; user: User; token?: string } | { ok: false; error: string };

type ServerUser = {
  id: string;
  firstName: string;
  lastName: string | null; // null la conturile vechi, de dinainte de prenume + nume
  nickname: string | null;
  bio: string | null;
  email: string;
  theme: ThemePreference;
};
type AuthResponse = { token: string; user: ServerUser };

type Session = {
  user: User | null;
  /** false până verificăm token-ul salvat (la pornire). */
  ready: boolean;
  /** JWT-ul pentru cererile spre backend; null pentru Guest / delogat. */
  token: string | null;
  /** false când ești logat, dar serverul n-a răspuns încă (pornire fără rețea / server oprit). */
  connected: boolean;
  signIn: (email: string, password: string) => Promise<Result>;
  signUp: (firstName: string, lastName: string, email: string, password: string) => Promise<Result>;
  startSession: (user: User, token?: string) => void;
  continueAsGuest: () => void;
  signOut: () => void;
  updateProfile: (profile: ProfileInput) => Promise<Result>;
  /** Setările contului, salvate pe server (deocamdată tema). */
  updatePreferences: (prefs: { theme: ThemePreference }) => Promise<Result>;
  deleteAccount: () => Promise<Result>;
};

const SessionContext = createContext<Session | null>(null);

const toUser = (u: ServerUser): User => ({ ...u, lastName: u.lastName ?? '', isGuest: false });

const fail = (e: unknown): Result => ({
  ok: false,
  error: e instanceof ApiError ? e.message : i18n.t('errors.generic'),
});

export function SessionProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [connected, setConnected] = useState(true);
  const checking = useRef(false);

  /** Verifică token-ul la server. true = ok, false = invalid (delogat), null = serverul nu răspunde. */
  async function verify(saved: string): Promise<boolean | null> {
    if (checking.current) return null;
    checking.current = true;
    try {
      const me = await api<ServerUser>('/api/me', { token: saved, timeoutMs: 6000 });
      setUser(toUser(me));
      setCachedUser(me);
      setConnected(true);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        // token expirat / cont șters
        await clearToken();
        setTokenState(null);
        setUser(null);
        setConnected(true);
        return false;
      }
      setConnected(false);
      return null;
    } finally {
      checking.current = false;
    }
  }

  // Restaurăm sesiunea din token-ul salvat.
  useEffect(() => {
    (async () => {
      const saved = await getToken();
      if (saved) {
        const cached = await getCachedUser<ServerUser>();
        if (cached) {
          // intri imediat; verificarea merge în fundal
          setUser(toUser(cached));
          setTokenState(saved);
          setReady(true);
          verify(saved);
          return;
        }
        // prima pornire fără copie: așteptăm serverul (fără el nu avem ce arăta)
        setTokenState(saved);
        if ((await verify(saved)) !== true) setTokenState(null);
      }
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Serverul n-a răspuns: reîncercăm când revii în aplicație și, cât ești în ea, din minut în minut.
  useEffect(() => {
    if (connected || !token || !user || user.isGuest) return;
    const retry = () => verify(token);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && retry());
    const timer = setInterval(retry, 60_000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, token, user?.id]);

  async function signIn(email: string, password: string): Promise<Result> {
    try {
      const res = await api<AuthResponse>('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
      });
      return { ok: true, user: toUser(res.user), token: res.token };
    } catch (e) {
      return fail(e);
    }
  }

  async function signUp(
    firstName: string,
    lastName: string,
    email: string,
    password: string,
  ): Promise<Result> {
    try {
      const res = await api<AuthResponse>('/api/auth/register', {
        method: 'POST',
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          password,
        },
      });
      return { ok: true, user: toUser(res.user), token: res.token };
    } catch (e) {
      return fail(e);
    }
  }

  function startSession(u: User, t?: string) {
    if (t) {
      setTokenState(t);
      setToken(t);
    }
    if (!u.isGuest) setCachedUser(u);
    setConnected(true);
    setUser(u);
  }

  // Guest: doar local, fără cont pe server.
  function continueAsGuest() {
    setUser({
      id: 'guest',
      firstName: 'Guest',
      lastName: '',
      nickname: null,
      bio: null,
      email: '',
      theme: 'system',
      isGuest: true,
    });
  }

  function signOut() {
    clearToken();
    setTokenState(null);
    setConnected(true);
    setUser(null);
  }

  async function updateProfile(p: ProfileInput): Promise<Result> {
    if (!user || user.isGuest || !token)
      return { ok: false, error: i18n.t('errors.createAccountFirst') };
    try {
      const me = await api<ServerUser>('/api/me', {
        method: 'PUT',
        token,
        body: {
          firstName: p.firstName.trim(),
          lastName: p.lastName.trim(),
          nickname: p.nickname.trim() || null,
          bio: p.bio.trim() || null,
          email: p.email.trim(),
        },
      });
      const updated = toUser(me);
      setUser(updated);
      setCachedUser(me);
      return { ok: true, user: updated };
    } catch (e) {
      return fail(e);
    }
  }

  async function updatePreferences(prefs: { theme: ThemePreference }): Promise<Result> {
    if (!user) return { ok: false, error: i18n.t('errors.generic') };
    // Guest: doar local
    if (user.isGuest || !token) {
      const updated = { ...user, ...prefs };
      setUser(updated);
      return { ok: true, user: updated };
    }
    try {
      const me = await api<ServerUser>('/api/me/preferences', {
        method: 'PUT',
        token,
        body: prefs,
      });
      const updated = toUser(me);
      setUser(updated);
      setCachedUser(me);
      return { ok: true, user: updated };
    } catch (e) {
      return fail(e);
    }
  }

  /** Șterge contul pe server. Delogarea o face ecranul (după animație), cu signOut. */
  async function deleteAccount(): Promise<Result> {
    if (!user || user.isGuest || !token) return { ok: false, error: i18n.t('errors.noAccount') };
    try {
      await api('/api/me', { method: 'DELETE', token });
      return { ok: true, user };
    } catch (e) {
      return fail(e);
    }
  }

  return (
    <SessionContext.Provider
      value={{
        user,
        ready,
        token,
        connected,
        signIn,
        signUp,
        startSession,
        continueAsGuest,
        signOut,
        updateProfile,
        updatePreferences,
        deleteAccount,
      }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
