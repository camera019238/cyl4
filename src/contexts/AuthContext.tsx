import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { auth, googleProvider } from '../firebase';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { PlayerStats } from '../engine/storage';

export type AvatarColor = 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';

export interface StudioAuthUser {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  emailVerified: boolean;
  provider: 'email' | 'quick' | 'google';
}

export interface CloudUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  provider?: 'email' | 'quick' | 'google';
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
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  updateAvatarColor: (color: AvatarColor) => Promise<void>;
  syncStatsToCloud: (
    stats: PlayerStats,
    incrementMultiplayerWin?: boolean,
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// Bearer & OAuth tokens held strictly in JS memory (never written to localStorage/sessionStorage)
let inMemoryAuthToken: string | null = null;
let inMemoryGoogleAccessToken: string | null = null;
let inMemoryUserUid: string | null = null;

export function getSessionBearerToken(): string | null {
  return inMemoryAuthToken;
}

export function getGoogleAccessToken(): string | null {
  return inMemoryGoogleAccessToken;
}

export function getSessionUserUid(): string | null {
  return inMemoryUserUid;
}

class AuthRequestError extends Error {
  status: number;
  isStaticFallbackEligible: boolean;

  constructor(message: string, status: number, isStaticFallbackEligible: boolean) {
    super(message);
    this.status = status;
    this.isStaticFallbackEligible = isStaticFallbackEligible;
  }
}

export function formatAuthError(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const code = String((err as { code?: unknown }).code ?? '');
    switch (code) {
      case 'auth/popup-closed-by-user':
        return 'Cerraste la ventana emergente de Google antes de completar el acceso.';
      case 'auth/popup-blocked':
        return 'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes e inténtalo de nuevo.';
      case 'auth/cancelled-popup-request':
        return 'Se canceló la solicitud anterior de acceso con Google. Inténtalo de nuevo.';
      case 'auth/unauthorized-domain':
        return 'Este dominio no está autorizado aún en Firebase Authentication para iniciar sesión con Google.';
      case 'auth/network-request-failed':
        return 'Error de red al conectar con Google. Revisa tu conexión e inténtalo de nuevo.';
      case 'auth/account-exists-with-different-credential':
        return 'Ya existe una cuenta con ese correo usando otro método de acceso.';
      case 'auth/operation-not-allowed':
        return 'El inicio de sesión con Google no está habilitado en el proyecto de Firebase.';
      case 'auth/too-many-requests':
        return 'Demasiados intentos seguidos. Espera unos segundos antes de reintentar.';
      default:
        break;
    }
  }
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
  if (inMemoryUserUid) {
    headers['X-User-Uid'] = inMemoryUserUid;
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new AuthRequestError(
      'No se pudo contactar con el servidor.',
      0,
      true,
    );
  }

  const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
  const isJson = contentType.includes('application/json');
  const data = (isJson ? await res.json().catch(() => ({})) : {}) as T & {
    error?: string;
  };

  if (!res.ok) {
    const staticEligible =
      res.status === 405 ||
      res.status === 501 ||
      (res.status === 404 && !isJson);
    throw new AuthRequestError(
      data.error || `Error del servidor (${res.status})`,
      res.status,
      staticEligible,
    );
  }
  return data;
}

function normalizeProvider(p?: string): 'email' | 'quick' | 'google' {
  if (p === 'quick') return 'quick';
  if (p === 'google') return 'google';
  return 'email';
}

function profileToAuthUser(p: CloudUserProfile): StudioAuthUser {
  return {
    uid: p.uid,
    displayName: p.displayName,
    email: p.email,
    photoURL: p.photoURL,
    emailVerified: true,
    provider: normalizeProvider(p.provider),
  };
}

const LOCAL_ACCOUNTS_KEY = 'cyl_auth_accounts_v2';

interface StoredLocalAccount {
  uid: string;
  email: string;
  displayName: string;
  salt: string;
  passHash: string;
  profile: CloudUserProfile;
}

async function hashLocalPassword(password: string, salt: string): Promise<string> {
  const enc = new TextEncoder().encode(`${salt}::${password}`);
  const digest = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function createRandomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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

function pickAvatarColor(seed: string): AvatarColor {
  const list: AvatarColor[] = ['cyan', 'amber', 'emerald', 'rose', 'violet'];
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return list[sum % list.length];
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StudioAuthUser | null>(null);
  const [profile, setProfile] = useState<CloudUserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const googlePopupBusyRef = useRef(false);
  const currentProviderRef = useRef<'email' | 'quick' | 'google' | null>(null);

  const applySession = useCallback(
    (token: string, nextProfile: CloudUserProfile) => {
      inMemoryAuthToken = token;
      inMemoryUserUid = nextProfile.uid;
      currentProviderRef.current = normalizeProvider(nextProfile.provider);
      setProfile(nextProfile);
      setUser(profileToAuthUser(nextProfile));
    },
    [],
  );

  const exchangeGoogleSessionWithBackend = useCallback(
    async (params: {
      idToken: string;
      accessToken?: string | null;
      fbUid: string;
      fbDisplayName: string | null;
      fbEmail: string | null;
      fbPhotoURL: string | null;
    }) => {
      let enrichedName = params.fbDisplayName || '';
      let enrichedPhoto = params.fbPhotoURL || undefined;
      let enrichedEmail = params.fbEmail || '';

      if (params.accessToken) {
        try {
          const peopleRes = await fetch(
            'https://people.googleapis.com/v1/people/me?personFields=names,photos,emailAddresses',
            { headers: { Authorization: `Bearer ${params.accessToken}` } },
          );
          if (peopleRes.ok) {
            const peopleData = (await peopleRes.json()) as {
              names?: Array<{ displayName?: string }>;
              photos?: Array<{ url?: string }>;
              emailAddresses?: Array<{ value?: string }>;
            };
            const primaryName = peopleData.names?.[0]?.displayName?.trim();
            const primaryPhoto = peopleData.photos?.[0]?.url?.trim();
            const primaryEmail = peopleData.emailAddresses?.[0]?.value?.trim().toLowerCase();
            if (primaryName) enrichedName = primaryName;
            if (primaryPhoto) enrichedPhoto = primaryPhoto;
            if (!enrichedEmail && primaryEmail) enrichedEmail = primaryEmail;
          }
        } catch {
          // Best-effort People API enrichment
        }
      }

      try {
        const res = await apiAuthRequest<{
          token: string;
          profile: CloudUserProfile;
        }>('/api/auth/google', {
          method: 'POST',
          body: JSON.stringify({
            idToken: params.idToken,
            accessToken: params.accessToken ?? undefined,
          }),
        });
        const mergedProfile: CloudUserProfile = {
          ...res.profile,
          provider: 'google',
          photoURL: res.profile.photoURL || enrichedPhoto,
          displayName: res.profile.displayName || enrichedName || 'Concursante',
          email: res.profile.email || enrichedEmail,
        };
        applySession(res.token, mergedProfile);
      } catch (err) {
        if (err instanceof AuthRequestError && !err.isStaticFallbackEligible) {
          throw err;
        }
        // Static-only host fallback using Firebase-verified identity (never mock data)
        const uid = `ggl_${params.fbUid}`;
        const finalName =
          enrichedName ||
          (enrichedEmail ? enrichedEmail.split('@')[0] : '') ||
          'Concursante';
        const verifiedProfile: CloudUserProfile = {
          uid,
          displayName: finalName.slice(0, 40),
          email: enrichedEmail,
          photoURL: enrichedPhoto,
          provider: 'google',
          avatarColor: pickAvatarColor(uid),
          totalPoints: 0,
          roundsPlayed: 0,
          gamesPlayed: 0,
          exactCifrasCount: 0,
          longestWord: '',
          multiplayerWins: 0,
        };
        const token = `cf_tok::${uid}::${Date.now()}`;
        applySession(token, verifiedProfile);
      }
    },
    [applySession],
  );

  // Clean legacy persisted bearer token storage and subscribe to Firebase Auth state
  useEffect(() => {
    try {
      sessionStorage.removeItem('cyl_auth_session_v1');
      localStorage.removeItem('cyl_auth_session_v1');
      localStorage.removeItem('cyl_auth_accounts_v1');
    } catch {
      // Ignore storage cleanup errors
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        if (!googlePopupBusyRef.current) {
          try {
            const idToken = await fbUser.getIdToken();
            await exchangeGoogleSessionWithBackend({
              idToken,
              accessToken: inMemoryGoogleAccessToken,
              fbUid: fbUser.uid,
              fbDisplayName: fbUser.displayName,
              fbEmail: fbUser.email,
              fbPhotoURL: fbUser.photoURL,
            });
          } catch {
            // Keep clean unauthenticated state if persisted Firebase token was revoked
          }
        }
      } else if (currentProviderRef.current === 'google') {
        inMemoryAuthToken = null;
        inMemoryGoogleAccessToken = null;
        inMemoryUserUid = null;
        currentProviderRef.current = null;
        setUser(null);
        setProfile(null);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [exchangeGoogleSessionWithBackend]);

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
      } catch (err) {
        if (err instanceof AuthRequestError && !err.isStaticFallbackEligible) {
          throw err;
        }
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
        const token = `cf_tok::${uid}::${Date.now()}`;
        applySession(token, localProfile);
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
      } catch (err) {
        if (err instanceof AuthRequestError && !err.isStaticFallbackEligible) {
          throw err;
        }
        // Fallback for offline / static host 405
        const accounts = getLocalAccounts();
        const found = accounts.find((a) => a.email === cleanEmail);
        if (found) {
          const candidateHash = await hashLocalPassword(password, found.salt);
          if (candidateHash === found.passHash) {
            const token = `cf_tok::${found.uid}::${Date.now()}`;
            applySession(token, found.profile);
            return;
          }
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
      } catch (err) {
        if (err instanceof AuthRequestError && !err.isStaticFallbackEligible) {
          throw err;
        }

        // Static host / Cloudflare Pages 405 Method Not Allowed fallback
        const accounts = getLocalAccounts();
        if (accounts.some((a) => a.email === cleanEmail)) {
          throw new Error(
            'Ya existe una cuenta registrada con ese correo electrónico.',
          );
        }

        const uid = `usr_loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        const salt = createRandomSalt();
        const passHash = await hashLocalPassword(password, salt);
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
          salt,
          passHash,
          profile: localProfile,
        });
        saveLocalAccounts(accounts);

        const token = `cf_tok::${uid}::${Date.now()}`;
        applySession(token, localProfile);
      }
    },
    [applySession],
  );

  const signInWithGoogle = useCallback(async () => {
    googlePopupBusyRef.current = true;
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      inMemoryGoogleAccessToken = credential?.accessToken ?? null;
      const idToken = await fbUser.getIdToken();

      await exchangeGoogleSessionWithBackend({
        idToken,
        accessToken: inMemoryGoogleAccessToken,
        fbUid: fbUser.uid,
        fbDisplayName: fbUser.displayName,
        fbEmail: fbUser.email,
        fbPhotoURL: fbUser.photoURL,
      });
    } catch (err) {
      throw new Error(formatAuthError(err));
    } finally {
      googlePopupBusyRef.current = false;
    }
  }, [exchangeGoogleSessionWithBackend]);

  const logout = useCallback(async () => {
    inMemoryAuthToken = null;
    inMemoryGoogleAccessToken = null;
    inMemoryUserUid = null;
    currentProviderRef.current = null;
    setUser(null);
    setProfile(null);
    await signOut(auth).catch(() => {});
  }, []);

  const updateAvatarColor = useCallback(
    async (color: AvatarColor) => {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, avatarColor: color };
        setUser(profileToAuthUser(next));
        return next;
      });
      if (!inMemoryAuthToken) return;
      try {
        const res = await apiAuthRequest<{ profile: CloudUserProfile }>(
          '/api/auth/profile',
          {
            method: 'PATCH',
            body: JSON.stringify({ avatarColor: color }),
          },
        );
        setProfile((prev) => {
          const merged: CloudUserProfile = {
            ...res.profile,
            photoURL: res.profile.photoURL || prev?.photoURL,
          };
          setUser(profileToAuthUser(merged));
          return merged;
        });
      } catch {
        // Already updated optimistically in memory for static/offline fallback
      }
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
        setProfile((prev) => ({
          ...res.profile,
          photoURL: res.profile.photoURL || prev?.photoURL,
        }));
      } catch {
        // Offline / static host fallback
        setProfile((prev) =>
          prev
            ? {
                ...prev,
                totalPoints: stats.totalPoints,
                roundsPlayed: stats.roundsPlayed,
                gamesPlayed: stats.gamesPlayed,
                exactCifrasCount: stats.exactCifrasCount,
                longestWord: stats.longestWord,
                multiplayerWins: incrementMultiplayerWin
                  ? prev.multiplayerWins + 1
                  : prev.multiplayerWins,
              }
            : prev,
        );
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
      signInWithGoogle,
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
      signInWithGoogle,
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
