import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { PlayerStats } from '../engine/storage';

export type AvatarColor = 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';

export interface StudioAuthUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  emailVerified: boolean;
  provider: 'email' | 'quick';
}

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  provider?: 'email' | 'quick';
  avatarColor: AvatarColor;
  totalPoints: number;
  roundsPlayed: number;
  gamesPlayed: number;
  exactCifrasCount: number;
  longestWord: string;
  multiplayerWins: number;
}

interface AuthContextValue {
  user: StudioAuthUser | null;
  profile: CloudUserProfile | null;
  authReady: boolean;
  isVerified: boolean;
  signInQuick: (displayName: string, avatarColor?: AvatarColor) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    displayName: string,
    email: string,
    password: string,
  ) => Promise<void>;
  logout: () => Promise<void>;
  updateAvatarColor: (color: AvatarColor) => Promise<void>;
  syncStatsToCloud: (
    stats: PlayerStats,
    incrementMultiplayerWin?: boolean,
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Bearer token held strictly in JS memory (never written to localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;

export function getSessionBearerToken(): string | null {
  return inMemoryAuthToken;
}

export function formatAuthError(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return 'No se pudo completar la autenticación.';
}

async function apiAuthRequest<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Error del servidor (${res.status})`);
  }
  return data;
}

function profileToAuthUser(p: CloudUserProfile): StudioAuthUser {
  return {
    uid: p.uid,
    displayName: p.displayName,
    email: p.email,
    photoURL: p.photoURL,
    emailVerified: true,
    provider: p.provider === 'quick' ? 'quick' : 'email',
  };
}

const LOCAL_ACCOUNTS_KEY = 'cyl_auth_accounts_v1';
const ACTIVE_SESSION_KEY = 'cyl_auth_session_v1';

interface StoredLocalAccount {
  uid: string;
  email: string;
  displayName: string;
  pass: string;
  profile: CloudUserProfile;
}

function getLocalAccounts(): StoredLocalAccount[] {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    return raw ? (JSON.parse(raw) as StoredLocalAccount[]) : [];
  } catch {
    return [];
  }
}

function saveLocalAccounts(list: StoredLocalAccount[]): void {
  try {
    localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(list));
  } catch {
    // Ignore quota limits
  }
}

function getStoredActiveSession(): {
  token: string;
  profile: CloudUserProfile;
} | null {
  try {
    const raw =
      sessionStorage.getItem(ACTIVE_SESSION_KEY) ||
      localStorage.getItem(ACTIVE_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setStoredActiveSession(
  sess: { token: string; profile: CloudUserProfile } | null,
): void {
  try {
    if (!sess) {
      sessionStorage.removeItem(ACTIVE_SESSION_KEY);
      localStorage.removeItem(ACTIVE_SESSION_KEY);
    } else {
      sessionStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(sess));
      localStorage.setItem(ACTIVE_SESSION_KEY, JSON.stringify(sess));
    }
  } catch {
    // Ignore quota limits
  }
}

function pickAvatarColor(seed: string): AvatarColor {
  const list: AvatarColor[] = ['cyan', 'amber', 'emerald', 'rose', 'violet'];
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return list[sum % list.length];
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StudioAuthUser | null>(null);
  const [profile, setProfile] = useState<CloudUserProfile | null>(null);
  const [authReady] = useState(true);

  const applySession = useCallback(
    (token: string, nextProfile: CloudUserProfile) => {
      inMemoryAuthToken = token;
      setProfile(nextProfile);
      setUser(profileToAuthUser(nextProfile));
    },
    [],
  );

  // Restore saved session across page reloads
  useEffect(() => {
    const saved = getStoredActiveSession();
    if (saved && saved.token && saved.profile) {
      applySession(saved.token, saved.profile);
    }
  }, [applySession]);

  const signInQuick = useCallback(
    async (displayName: string, avatarColor?: AvatarColor) => {
      const cleanName =
        displayName.trim() ||
        `Invitado #${Math.floor(1000 + Math.random() * 9000)}`;
      try {
        const res = await apiAuthRequest<{
          token: string;
          profile: CloudUserProfile;
        }>('/api/auth/quick', {
          method: 'POST',
          body: JSON.stringify({ displayName: cleanName, avatarColor }),
        });
        applySession(res.token, res.profile);
        setStoredActiveSession({ token: res.token, profile: res.profile });
      } catch {
        // Fallback for static hosts / 405 Method Not Allowed
        const uid = `usr_qck_${Date.now().toString(36)}`;
        const localProfile: CloudUserProfile = {
          uid,
          displayName: cleanName,
          email: `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'invitado'}@invitado.local`,
          avatarColor: avatarColor || 'cyan',
          provider: 'quick',
          totalPoints: 0,
          roundsPlayed: 0,
          gamesPlayed: 0,
          exactCifrasCount: 0,
          longestWord: '',
          multiplayerWins: 0,
        };
        const token = `loc_qck_${uid}_${Date.now()}`;
        applySession(token, localProfile);
        setStoredActiveSession({ token, profile: localProfile });
      }
    },
    [applySession],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      try {
        const res = await apiAuthRequest<{
          token: string;
          profile: CloudUserProfile;
        }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email: cleanEmail, password }),
        });
        applySession(res.token, res.profile);
        setStoredActiveSession({ token: res.token, profile: res.profile });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('incorrectos') || msg.includes('contraseña')) {
          throw err;
        }
        // Fallback for offline / static host 405
        const accounts = getLocalAccounts();
        const found = accounts.find((a) => a.email === cleanEmail);
        if (found && found.pass === password) {
          const token = `loc_jwt_${found.uid}_${Date.now()}`;
          applySession(token, found.profile);
          setStoredActiveSession({ token, profile: found.profile });
          return;
        }
        throw new Error('Correo o contraseña incorrectos.');
      }
    },
    [applySession],
  );

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      const cleanName = displayName.trim().slice(0, 40);
      const cleanEmail = email.trim().toLowerCase().slice(0, 160);

      if (cleanName.length < 2) {
        throw new Error('Escribe un nombre de al menos 2 caracteres.');
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Introduce un correo electrónico válido.');
      }
      if (password.length < 6) {
        throw new Error('La contraseña debe tener al menos 6 caracteres.');
      }

      try {
        const res = await apiAuthRequest<{
          token: string;
          profile: CloudUserProfile;
        }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            displayName: cleanName,
            email: cleanEmail,
            password,
          }),
        });
        applySession(res.token, res.profile);
        setStoredActiveSession({ token: res.token, profile: res.profile });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (
          msg.includes('Ya existe una cuenta') ||
          msg.includes('contraseña') ||
          msg.includes('Introduce')
        ) {
          throw err;
        }

        // Static host / Cloudflare Pages 405 Method Not Allowed fallback
        const accounts = getLocalAccounts();
        if (accounts.some((a) => a.email === cleanEmail)) {
          throw new Error('Ya existe una cuenta registrada con ese correo electrónico.');
        }

        const uid = `usr_loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const localProfile: CloudUserProfile = {
          uid,
          displayName: cleanName,
          email: cleanEmail,
          avatarColor: pickAvatarColor(cleanName),
          provider: 'email',
          totalPoints: 0,
          roundsPlayed: 0,
          gamesPlayed: 0,
          exactCifrasCount: 0,
          longestWord: '',
          multiplayerWins: 0,
        };

        accounts.push({
          uid,
          email: cleanEmail,
          displayName: cleanName,
          pass: password,
          profile: localProfile,
        });
        saveLocalAccounts(accounts);

        const token = `loc_jwt_${uid}_${Date.now()}`;
        applySession(token, localProfile);
        setStoredActiveSession({ token, profile: localProfile });
      }
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    inMemoryAuthToken = null;
    setStoredActiveSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const updateAvatarColor = useCallback(
    async (color: AvatarColor) => {
      setProfile((prev) => (prev ? { ...prev, avatarColor: color } : prev));
      if (!inMemoryAuthToken) return;
      try {
        const res = await apiAuthRequest<{ profile: CloudUserProfile }>(
          '/api/auth/profile',
          {
            method: 'PATCH',
            body: JSON.stringify({ avatarColor: color }),
          },
        );
        setProfile(res.profile);
        setUser(profileToAuthUser(res.profile));
        setStoredActiveSession({ token: inMemoryAuthToken, profile: res.profile });
      } catch {
        // Fallback for local profile
        if (profile) {
          const next = { ...profile, avatarColor: color };
          setProfile(next);
          setUser(profileToAuthUser(next));
          setStoredActiveSession({ token: inMemoryAuthToken, profile: next });
        }
      }
    },
    [profile],
  );

  const syncStatsToCloud = useCallback(
    async (stats: PlayerStats, incrementMultiplayerWin = false) => {
      if (!inMemoryAuthToken || !profile) return;
      try {
        const res = await apiAuthRequest<{ profile: CloudUserProfile }>(
          '/api/auth/profile',
          {
            method: 'PATCH',
            body: JSON.stringify({
              totalPoints: stats.totalPoints,
              roundsPlayed: stats.roundsPlayed,
              gamesPlayed: stats.gamesPlayed,
              exactCifrasCount: stats.exactCifrasCount,
              longestWord: stats.longestWord,
              incrementMultiplayerWin,
            }),
          },
        );
        setProfile(res.profile);
        setStoredActiveSession({ token: inMemoryAuthToken, profile: res.profile });
      } catch {
        // Fallback for local profile
        const next: CloudUserProfile = {
          ...profile,
          totalPoints: stats.totalPoints,
          roundsPlayed: stats.roundsPlayed,
          gamesPlayed: stats.gamesPlayed,
          exactCifrasCount: stats.exactCifrasCount,
          longestWord: stats.longestWord,
          multiplayerWins: incrementMultiplayerWin
            ? profile.multiplayerWins + 1
            : profile.multiplayerWins,
        };
        setProfile(next);
        setStoredActiveSession({ token: inMemoryAuthToken, profile: next });
      }
    },
    [profile],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      isVerified: Boolean(user),
      signInQuick,
      signInWithEmail,
      registerWithEmail,
      logout,
      updateAvatarColor,
      syncStatsToCloud,
    }),
    [
      user,
      profile,
      authReady,
      signInQuick,
      signInWithEmail,
      registerWithEmail,
      logout,
      updateAvatarColor,
      syncStatsToCloud,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe usarse dentro de AuthProvider');
  }
  return ctx;
}
