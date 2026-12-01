import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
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

  const signInQuick = useCallback(
    async (displayName: string, avatarColor?: AvatarColor) => {
      const res = await apiAuthRequest<{
        token: string;
        profile: CloudUserProfile;
      }>('/api/auth/quick', {
        method: 'POST',
        body: JSON.stringify({ displayName, avatarColor }),
      });
      applySession(res.token, res.profile);
    },
    [applySession],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const res = await apiAuthRequest<{
        token: string;
        profile: CloudUserProfile;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      applySession(res.token, res.profile);
    },
    [applySession],
  );

  const registerWithEmail = useCallback(
    async (displayName: string, email: string, password: string) => {
      const res = await apiAuthRequest<{
        token: string;
        profile: CloudUserProfile;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          displayName: displayName.trim(),
          email: email.trim(),
          password,
        }),
      });
      applySession(res.token, res.profile);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    inMemoryAuthToken = null;
    setUser(null);
    setProfile(null);
  }, []);

  const updateAvatarColor = useCallback(
    async (color: AvatarColor) => {
      if (!inMemoryAuthToken) return;
      const res = await apiAuthRequest<{ profile: CloudUserProfile }>(
        '/api/auth/profile',
        {
          method: 'PATCH',
          body: JSON.stringify({ avatarColor: color }),
        },
      );
      setProfile(res.profile);
      setUser(profileToAuthUser(res.profile));
    },
    [],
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
      } catch (err) {
        console.warn('syncStatsToCloud skipped:', err);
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
