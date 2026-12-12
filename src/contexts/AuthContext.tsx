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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  sanitizeAvatarColor,
  sanitizeFontTheme,
  sanitizeRecordsForFirestore,
  sanitizeSettingsForFirestore,
  sanitizeStudioTheme,
} from '../engine/cloudSync';
import type { AppSettings, PlayerStats } from '../engine/storage';

export type AvatarColor = 'cyan' | 'amber' | 'emerald' | 'rose' | 'violet';
export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'local_only';

export interface StudioAuthUser {
  uid: string;
  firebaseUid?: string;
  displayName: string;
  email: string;
  photoURL?: string;
  emailVerified: boolean;
  provider: 'email' | 'quick' | 'google';
}

export interface CloudUserProfile {
  uid: string;
  firebaseUid?: string;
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

export interface PendingEmailVerification {
  email: string;
  displayName: string;
  lastSentAtMs: number;
}

export interface CloudHydrationSnapshot {
  uid: string;
  seq: number;
  avatarColor?: AvatarColor;
  preferences: {
    avatarColor?: AvatarColor;
    studioTheme?: unknown;
    fontTheme?: unknown;
    settings?: Record<string, unknown>;
  } | null;
  records: Record<string, unknown> | null;
}

interface AuthContextValue {
  user: StudioAuthUser | null;
  profile: CloudUserProfile | null;
  authReady: boolean;
  isVerified: boolean;
  firebaseUid: string | null;
  cloudSyncStatus: CloudSyncStatus;
  lastCloudSyncAt: number | null;
  cloudSyncError: string | null;
  cloudHydrationData: CloudHydrationSnapshot | null;
  pendingEmailVerification: PendingEmailVerification | null;
  signInQuick: (displayName: string, avatarColor?: AvatarColor) => Promise<void>;
  signInWithEmail: (
    email: string,
    password: string,
  ) => Promise<'authenticated' | 'verification_pending'>;
  registerWithEmail: (
    displayName: string,
    email: string,
    password: string,
  ) => Promise<'verification_pending'>;
  verifyEmailStatus: () => Promise<boolean>;
  resendVerificationEmail: () => Promise<void>;
  cancelPendingVerification: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  updateAvatarColor: (color: AvatarColor) => Promise<void>;
  syncStatsToCloud: (
    stats: PlayerStats,
    incrementMultiplayerWin?: boolean,
  ) => Promise<void>;
  syncPreferencesToCloud: (
    settings: AppSettings,
    avatarColorOverride?: AvatarColor,
  ) => Promise<void>;
  syncRecordsToCloud: (stats: PlayerStats) => Promise<void>;
  resetCloudData: (
    freshSettings: AppSettings,
    freshStats: PlayerStats,
  ) => Promise<void>;
  forceSyncNow: (
    settings: AppSettings,
    stats: PlayerStats,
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
        return 'Este dominio no está autorizado aún en Firebase Authentication.';
      case 'auth/network-request-failed':
        return 'Error de red al conectar con Firebase. Revisa tu conexión e inténtalo de nuevo.';
      case 'auth/account-exists-with-different-credential':
        return 'Ya existe una cuenta con ese correo usando otro método de acceso.';
      case 'auth/operation-not-allowed':
        return 'Activa el proveedor «Correo electrónico/Contraseña» en Firebase Console → Authentication → Sign-in method para enviar correos de verificación.';
      case 'auth/email-already-in-use':
        return 'Ya existe una cuenta registrada con ese correo electrónico. Prueba a iniciar sesión en «Con Correo».';
      case 'auth/invalid-email':
        return 'El formato del correo electrónico no es válido.';
      case 'auth/weak-password':
        return 'La contraseña es demasiado débil. Usa al menos 6 caracteres.';
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Correo o contraseña incorrectos.';
      case 'auth/user-disabled':
        return 'Esta cuenta ha sido deshabilitada.';
      case 'auth/too-many-requests':
        return 'Demasiados intentos seguidos. Espera un minuto antes de volver a intentarlo.';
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
    firebaseUid: p.firebaseUid,
    displayName: p.displayName,
    email: p.email,
    photoURL: p.photoURL,
    emailVerified: true,
    provider: normalizeProvider(p.provider),
  };
}

function pickAvatarColor(seed: string): AvatarColor {
  const list: AvatarColor[] = ['cyan', 'amber', 'emerald', 'rose', 'violet'];
  let sum = 0;
  for (let i = 0; i < seed.length; i++) sum += seed.charCodeAt(i);
  return list[sum % list.length];
}

function toInt(val: unknown): number {
  return typeof val === 'number' && Number.isFinite(val)
    ? Math.max(0, Math.round(val))
    : 0;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<StudioAuthUser | null>(null);
  const [profile, setProfile] = useState<CloudUserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUid, setFirebaseUid] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<number | null>(null);
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);
  const [cloudHydrationData, setCloudHydrationData] =
    useState<CloudHydrationSnapshot | null>(null);
  const [pendingEmailVerification, setPendingEmailVerification] =
    useState<PendingEmailVerification | null>(null);

  const authFlowBusyRef = useRef(false);
  const currentProviderRef = useRef<'email' | 'quick' | 'google' | null>(null);
  const hydrationSeqRef = useRef(0);
  const activeAvatarColorRef = useRef<AvatarColor>('cyan');

  const applySession = useCallback(
    (token: string, nextProfile: CloudUserProfile) => {
      inMemoryAuthToken = token;
      inMemoryUserUid = nextProfile.uid;
      currentProviderRef.current = normalizeProvider(nextProfile.provider);
      activeAvatarColorRef.current = sanitizeAvatarColor(nextProfile.avatarColor);
      setPendingEmailVerification(null);
      setProfile(nextProfile);
      setUser(profileToAuthUser(nextProfile));
    },
    [],
  );

  const ensureFirestoreUserDoc = useCallback(
    async (
      fbUser: FirebaseUser,
      hint?: {
        displayName?: string;
        email?: string;
        photoURL?: string;
        avatarColor?: AvatarColor;
        totalPoints?: number;
        roundsPlayed?: number;
        gamesPlayed?: number;
        exactCifrasCount?: number;
        longestWord?: string;
        multiplayerWins?: number;
      },
    ): Promise<Record<string, unknown> | null> => {
      const uid = fbUser.uid;
      const userPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);

      let existingData: Record<string, unknown> | null = null;
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          existingData = snap.data() as Record<string, unknown>;
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, userPath);
      }

      const safeDisplayName = (
        hint?.displayName ||
        fbUser.displayName ||
        (fbUser.email ? fbUser.email.split('@')[0] : '') ||
        'Concursante'
      )
        .trim()
        .slice(0, 40);

      const safeEmail = (
        hint?.email ||
        fbUser.email ||
        `${uid}@concursante.firebase`
      )
        .trim()
        .toLowerCase()
        .slice(0, 160);

      const safePhoto =
        typeof (hint?.photoURL || fbUser.photoURL) === 'string' &&
        (hint?.photoURL || fbUser.photoURL)!.length > 0
          ? (hint?.photoURL || fbUser.photoURL)!.slice(0, 512)
          : undefined;

      if (!existingData) {
        const createPayload: Record<string, unknown> = {
          uid,
          displayName: safeDisplayName || 'Concursante',
          email: safeEmail.length >= 3 ? safeEmail : `${uid}@user.local`,
          avatarColor: sanitizeAvatarColor(
            hint?.avatarColor ?? pickAvatarColor(uid),
          ),
          totalPoints: toInt(hint?.totalPoints),
          roundsPlayed: toInt(hint?.roundsPlayed),
          gamesPlayed: toInt(hint?.gamesPlayed),
          exactCifrasCount: toInt(hint?.exactCifrasCount),
          longestWord: String(hint?.longestWord ?? '').slice(0, 24),
          multiplayerWins: toInt(hint?.multiplayerWins),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (safePhoto) {
          createPayload.photoURL = safePhoto;
        }
        try {
          await setDoc(userRef, createPayload);
          return createPayload;
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, userPath);
        }
      }

      const updateFields: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (safeDisplayName && safeDisplayName !== existingData.displayName) {
        updateFields.displayName = safeDisplayName;
      }
      if (safePhoto && safePhoto !== existingData.photoURL) {
        updateFields.photoURL = safePhoto;
      }
      if (Object.keys(updateFields).length > 1) {
        try {
          await updateDoc(userRef, updateFields);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, userPath);
        }
      }
      return existingData;
    },
    [],
  );

  const hydrateCloudAccount = useCallback(
    async (fbUser: FirebaseUser, currentProfile: CloudUserProfile) => {
      const uid = fbUser.uid;
      setFirebaseUid(uid);
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);

      try {
        const userDocData = await ensureFirestoreUserDoc(fbUser, currentProfile);
        const prefPath = `users/${uid}/preferences/current`;
        const recPath = `users/${uid}/records/summary`;
        const prefRef = doc(db, 'users', uid, 'preferences', 'current');
        const recRef = doc(db, 'users', uid, 'records', 'summary');

        let prefSnapData: Record<string, unknown> | null = null;
        try {
          const prefSnap = await getDoc(prefRef);
          if (prefSnap.exists()) {
            prefSnapData = prefSnap.data() as Record<string, unknown>;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, prefPath);
        }

        let recSnapData: Record<string, unknown> | null = null;
        try {
          const recSnap = await getDoc(recRef);
          if (recSnap.exists()) {
            recSnapData = recSnap.data() as Record<string, unknown>;
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, recPath);
        }

        const cloudAvatar = prefSnapData?.avatarColor
          ? sanitizeAvatarColor(prefSnapData.avatarColor)
          : userDocData?.avatarColor
            ? sanitizeAvatarColor(userDocData.avatarColor)
            : currentProfile.avatarColor;

        activeAvatarColorRef.current = cloudAvatar;
        setProfile((prev) => {
          if (!prev) return prev;
          const next = {
            ...prev,
            firebaseUid: uid,
            avatarColor: cloudAvatar,
            multiplayerWins: Math.max(
              prev.multiplayerWins,
              toInt(userDocData?.multiplayerWins),
            ),
          };
          setUser(profileToAuthUser(next));
          return next;
        });

        hydrationSeqRef.current += 1;
        setCloudHydrationData({
          uid,
          seq: hydrationSeqRef.current,
          avatarColor: cloudAvatar,
          preferences: prefSnapData
            ? {
                avatarColor: prefSnapData.avatarColor
                  ? sanitizeAvatarColor(prefSnapData.avatarColor)
                  : undefined,
                studioTheme: prefSnapData.studioTheme,
                fontTheme: prefSnapData.fontTheme,
                settings:
                  prefSnapData.settings && typeof prefSnapData.settings === 'object'
                    ? (prefSnapData.settings as Record<string, unknown>)
                    : undefined,
              }
            : null,
          records: recSnapData,
        });
        setCloudSyncStatus('synced');
        setLastCloudSyncAt(Date.now());
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo cargar tu progreso de Firebase.';
        setCloudSyncStatus('error');
        setCloudSyncError(msg);
      }
    },
    [ensureFirestoreUserDoc],
  );

  const exchangeFirebaseSessionWithBackend = useCallback(
    async (params: {
      fbUser: FirebaseUser;
      idToken: string;
      accessToken?: string | null;
      fbUid: string;
      fbDisplayName: string | null;
      fbEmail: string | null;
      fbPhotoURL: string | null;
      providerHint?: 'google' | 'email';
    }) => {
      const providerHint = params.providerHint ?? 'google';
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
            const primaryEmail =
              peopleData.emailAddresses?.[0]?.value?.trim().toLowerCase();
            if (primaryName) enrichedName = primaryName;
            if (primaryPhoto) enrichedPhoto = primaryPhoto;
            if (!enrichedEmail && primaryEmail) enrichedEmail = primaryEmail;
          }
        } catch {
          // Best-effort People API enrichment
        }
      }

      let activeProfile: CloudUserProfile;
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
        activeProfile = {
          ...res.profile,
          firebaseUid: params.fbUid,
          provider: normalizeProvider(res.profile.provider ?? providerHint),
          photoURL: res.profile.photoURL || enrichedPhoto,
          displayName: res.profile.displayName || enrichedName || 'Concursante',
          email: res.profile.email || enrichedEmail,
        };
        applySession(res.token, activeProfile);
      } catch (err) {
        if (err instanceof AuthRequestError && !err.isStaticFallbackEligible) {
          throw err;
        }
        // Static-only host fallback using Firebase-verified identity
        const uid =
          providerHint === 'email'
            ? `fbe_${params.fbUid}`
            : `ggl_${params.fbUid}`;
        const finalName =
          enrichedName ||
          (enrichedEmail ? enrichedEmail.split('@')[0] : '') ||
          'Concursante';
        activeProfile = {
          uid,
          firebaseUid: params.fbUid,
          displayName: finalName.slice(0, 40),
          email: enrichedEmail,
          photoURL: enrichedPhoto,
          provider: providerHint,
          avatarColor: pickAvatarColor(uid),
          totalPoints: 0,
          roundsPlayed: 0,
          gamesPlayed: 0,
          exactCifrasCount: 0,
          longestWord: '',
          multiplayerWins: 0,
        };
        const token = `cf_tok::${uid}::${Date.now()}`;
        applySession(token, activeProfile);
      }

      await hydrateCloudAccount(params.fbUser, activeProfile);
    },
    [applySession, hydrateCloudAccount],
  );

  // Clean legacy persisted storage and subscribe to Firebase Auth state
  useEffect(() => {
    try {
      sessionStorage.removeItem('cyl_auth_session_v1');
      localStorage.removeItem('cyl_auth_session_v1');
      localStorage.removeItem('cyl_auth_accounts_v1');
      localStorage.removeItem('cyl_auth_accounts_v2');
    } catch {
      // Ignore storage cleanup errors
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        if (!authFlowBusyRef.current) {
          const isGoogleUser = fbUser.providerData.some(
            (p) => p?.providerId === 'google.com',
          );
          if (!fbUser.emailVerified && !isGoogleUser) {
            inMemoryAuthToken = null;
            inMemoryUserUid = null;
            currentProviderRef.current = null;
            setFirebaseUid(null);
            setCloudSyncStatus('idle');
            setCloudHydrationData(null);
            setUser(null);
            setProfile(null);
            setPendingEmailVerification((prev) => ({
              email: fbUser.email ?? prev?.email ?? '',
              displayName: fbUser.displayName ?? prev?.displayName ?? '',
              lastSentAtMs:
                prev && prev.email === (fbUser.email ?? '')
                  ? prev.lastSentAtMs
                  : 0,
            }));
            setAuthReady(true);
            return;
          }

          try {
            const idToken = await fbUser.getIdToken();
            await exchangeFirebaseSessionWithBackend({
              fbUser,
              idToken,
              accessToken: inMemoryGoogleAccessToken,
              fbUid: fbUser.uid,
              fbDisplayName: fbUser.displayName,
              fbEmail: fbUser.email,
              fbPhotoURL: fbUser.photoURL,
              providerHint: isGoogleUser ? 'google' : 'email',
            });
          } catch {
            // Keep clean unauthenticated state if Firebase token was revoked or rejected
          }
        }
      } else if (
        currentProviderRef.current === 'google' ||
        currentProviderRef.current === 'email'
      ) {
        inMemoryAuthToken = null;
        inMemoryGoogleAccessToken = null;
        inMemoryUserUid = null;
        currentProviderRef.current = null;
        setFirebaseUid(null);
        setCloudSyncStatus('idle');
        setCloudHydrationData(null);
        setPendingEmailVerification(null);
        setUser(null);
        setProfile(null);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [exchangeFirebaseSessionWithBackend]);

  const signInQuick = useCallback(
    async (displayName: string, avatarColor?: AvatarColor) => {
      const cleanName =
        displayName.trim() ||
        `Invitado #${Math.floor(1000 + Math.random() * 9000)}`;
      setFirebaseUid(null);
      setCloudSyncStatus('local_only');
      setCloudSyncError(null);
      setCloudHydrationData(null);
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

  const registerWithEmail = useCallback(
    async (
      displayName: string,
      email: string,
      password: string,
    ): Promise<'verification_pending'> => {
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

      authFlowBusyRef.current = true;
      try {
        const cred = await createUserWithEmailAndPassword(
          auth,
          cleanEmail,
          password,
        );
        try {
          await updateProfile(cred.user, { displayName: cleanName });
        } catch {
          // Non-fatal profile name sync
        }
        await sendEmailVerification(cred.user);

        inMemoryAuthToken = null;
        inMemoryUserUid = null;
        currentProviderRef.current = null;
        setFirebaseUid(null);
        setCloudSyncStatus('idle');
        setCloudHydrationData(null);
        setUser(null);
        setProfile(null);
        setPendingEmailVerification({
          email: cleanEmail,
          displayName: cleanName,
          lastSentAtMs: Date.now(),
        });
        return 'verification_pending';
      } catch (err) {
        throw new Error(formatAuthError(err));
      } finally {
        authFlowBusyRef.current = false;
      }
    },
    [],
  );

  const signInWithEmail = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<'authenticated' | 'verification_pending'> => {
      const cleanEmail = email.trim().toLowerCase().slice(0, 160);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        throw new Error('Introduce un correo electrónico válido.');
      }
      if (!password) {
        throw new Error('Introduce tu contraseña.');
      }

      authFlowBusyRef.current = true;
      try {
        const cred = await signInWithEmailAndPassword(
          auth,
          cleanEmail,
          password,
        );
        await cred.user.reload();

        if (!cred.user.emailVerified) {
          inMemoryAuthToken = null;
          inMemoryUserUid = null;
          currentProviderRef.current = null;
          setFirebaseUid(null);
          setCloudSyncStatus('idle');
          setCloudHydrationData(null);
          setUser(null);
          setProfile(null);
          setPendingEmailVerification({
            email: cred.user.email || cleanEmail,
            displayName: cred.user.displayName || '',
            lastSentAtMs: 0,
          });
          return 'verification_pending';
        }

        const idToken = await cred.user.getIdToken(true);
        await exchangeFirebaseSessionWithBackend({
          fbUser: cred.user,
          idToken,
          accessToken: null,
          fbUid: cred.user.uid,
          fbDisplayName: cred.user.displayName,
          fbEmail: cred.user.email,
          fbPhotoURL: cred.user.photoURL,
          providerHint: 'email',
        });
        return 'authenticated';
      } catch (err) {
        throw new Error(formatAuthError(err));
      } finally {
        authFlowBusyRef.current = false;
      }
    },
    [exchangeFirebaseSessionWithBackend],
  );

  const verifyEmailStatus = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error(
        'La sesión pendiente ha caducado. Inicia sesión con tu correo y contraseña.',
      );
    }
    authFlowBusyRef.current = true;
    try {
      await current.reload();
      if (!current.emailVerified) {
        return false;
      }
      const idToken = await current.getIdToken(true);
      await exchangeFirebaseSessionWithBackend({
        fbUser: current,
        idToken,
        accessToken: null,
        fbUid: current.uid,
        fbDisplayName: current.displayName,
        fbEmail: current.email,
        fbPhotoURL: current.photoURL,
        providerHint: 'email',
      });
      return true;
    } catch (err) {
      throw new Error(formatAuthError(err));
    } finally {
      authFlowBusyRef.current = false;
    }
  }, [exchangeFirebaseSessionWithBackend]);

  const resendVerificationEmail = useCallback(async (): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error(
        'Inicia sesión de nuevo con tu correo y contraseña para reenviar el enlace.',
      );
    }
    try {
      await sendEmailVerification(current);
      setPendingEmailVerification((prev) =>
        prev
          ? { ...prev, lastSentAtMs: Date.now() }
          : {
              email: current.email ?? '',
              displayName: current.displayName ?? '',
              lastSentAtMs: Date.now(),
            },
      );
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  }, []);

  const cancelPendingVerification = useCallback(async (): Promise<void> => {
    setPendingEmailVerification(null);
    await signOut(auth).catch(() => {});
  }, []);

  const sendPasswordReset = useCallback(async (email: string): Promise<void> => {
    const cleanEmail = email.trim().toLowerCase().slice(0, 160);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Escribe primero tu correo electrónico arriba.');
    }
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
    } catch (err) {
      throw new Error(formatAuthError(err));
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    authFlowBusyRef.current = true;
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const fbUser = result.user;
      const credential = GoogleAuthProvider.credentialFromResult(result);
      inMemoryGoogleAccessToken = credential?.accessToken ?? null;
      const idToken = await fbUser.getIdToken();

      await exchangeFirebaseSessionWithBackend({
        fbUser,
        idToken,
        accessToken: inMemoryGoogleAccessToken,
        fbUid: fbUser.uid,
        fbDisplayName: fbUser.displayName,
        fbEmail: fbUser.email,
        fbPhotoURL: fbUser.photoURL,
        providerHint: 'google',
      });
    } catch (err) {
      throw new Error(formatAuthError(err));
    } finally {
      authFlowBusyRef.current = false;
    }
  }, [exchangeFirebaseSessionWithBackend]);

  const logout = useCallback(async () => {
    inMemoryAuthToken = null;
    inMemoryGoogleAccessToken = null;
    inMemoryUserUid = null;
    currentProviderRef.current = null;
    setFirebaseUid(null);
    setCloudSyncStatus('idle');
    setLastCloudSyncAt(null);
    setCloudSyncError(null);
    setCloudHydrationData(null);
    setPendingEmailVerification(null);
    setUser(null);
    setProfile(null);
    await signOut(auth).catch(() => {});
  }, []);

  const writePreferencesDoc = useCallback(
    async (
      fbUser: FirebaseUser,
      settings: AppSettings,
      avatarColor: AvatarColor,
    ) => {
      const uid = fbUser.uid;
      const prefPath = `users/${uid}/preferences/current`;
      const prefRef = doc(db, 'users', uid, 'preferences', 'current');
      await ensureFirestoreUserDoc(fbUser, { avatarColor });

      let exists = false;
      try {
        const snap = await getDoc(prefRef);
        exists = snap.exists();
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, prefPath);
      }

      const mutablePayload = {
        avatarColor: sanitizeAvatarColor(avatarColor),
        studioTheme: sanitizeStudioTheme(settings.studioTheme),
        fontTheme: sanitizeFontTheme(settings.fontTheme),
        settings: sanitizeSettingsForFirestore(settings),
        updatedAt: serverTimestamp(),
      };

      if (exists) {
        try {
          await updateDoc(prefRef, mutablePayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, prefPath);
        }
      } else {
        try {
          await setDoc(prefRef, {
            uid,
            ...mutablePayload,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, prefPath);
        }
      }
    },
    [ensureFirestoreUserDoc],
  );

  const writeRecordsDoc = useCallback(
    async (
      fbUser: FirebaseUser,
      stats: PlayerStats,
      incrementMultiplayerWin = false,
    ) => {
      const uid = fbUser.uid;
      const recPath = `users/${uid}/records/summary`;
      const recRef = doc(db, 'users', uid, 'records', 'summary');
      const userPath = `users/${uid}`;
      const userRef = doc(db, 'users', uid);

      const userDoc = await ensureFirestoreUserDoc(fbUser);
      const sanitized = sanitizeRecordsForFirestore(stats, uid);

      let exists = false;
      try {
        const snap = await getDoc(recRef);
        exists = snap.exists();
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, recPath);
      }

      if (exists) {
        const updatePayload: Record<string, unknown> = { ...sanitized };
        delete updatePayload.uid;
        updatePayload.updatedAt = serverTimestamp();
        try {
          await updateDoc(recRef, updatePayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, recPath);
        }
      } else {
        try {
          await setDoc(recRef, {
            ...sanitized,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, recPath);
        }
      }

      const nextMultiWins =
        toInt(userDoc?.multiplayerWins) + (incrementMultiplayerWin ? 1 : 0);
      try {
        await updateDoc(userRef, {
          totalPoints: toInt(stats.totalPoints),
          roundsPlayed: toInt(stats.roundsPlayed),
          gamesPlayed: toInt(stats.gamesPlayed),
          exactCifrasCount: toInt(stats.exactCifrasCount),
          longestWord: String(stats.longestWord || '').slice(0, 24),
          multiplayerWins: nextMultiWins,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, userPath);
      }
    },
    [ensureFirestoreUserDoc],
  );

  const updateAvatarColor = useCallback(async (color: AvatarColor) => {
    const cleanColor = sanitizeAvatarColor(color);
    activeAvatarColorRef.current = cleanColor;
    setProfile((prev) => {
      if (!prev) return prev;
      const next = { ...prev, avatarColor: cleanColor };
      setUser(profileToAuthUser(next));
      return next;
    });

    const fbUser = auth.currentUser;
    if (
      fbUser &&
      (fbUser.emailVerified ||
        fbUser.providerData.some((p) => p?.providerId === 'google.com'))
    ) {
      const uid = fbUser.uid;
      const userRef = doc(db, 'users', uid);
      const prefRef = doc(db, 'users', uid, 'preferences', 'current');
      try {
        await updateDoc(userRef, {
          avatarColor: cleanColor,
          updatedAt: serverTimestamp(),
        });
        const prefSnap = await getDoc(prefRef);
        if (prefSnap.exists()) {
          await updateDoc(prefRef, {
            avatarColor: cleanColor,
            updatedAt: serverTimestamp(),
          });
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
        } catch (handled) {
          setCloudSyncStatus('error');
          setCloudSyncError(
            handled instanceof Error ? handled.message : 'Error guardando color.',
          );
        }
      }
    }

    if (!inMemoryAuthToken) return;
    try {
      const res = await apiAuthRequest<{ profile: CloudUserProfile }>(
        '/api/auth/profile',
        {
          method: 'PATCH',
          body: JSON.stringify({ avatarColor: cleanColor }),
        },
      );
      setProfile((prev) => {
        const merged: CloudUserProfile = {
          ...res.profile,
          firebaseUid: prev?.firebaseUid,
          photoURL: res.profile.photoURL || prev?.photoURL,
        };
        setUser(profileToAuthUser(merged));
        return merged;
      });
    } catch {
      // Already updated optimistically in memory / Firestore
    }
  }, []);

  const syncPreferencesToCloud = useCallback(
    async (settings: AppSettings, avatarColorOverride?: AvatarColor) => {
      const fbUser = auth.currentUser;
      if (
        !fbUser ||
        (!fbUser.emailVerified &&
          !fbUser.providerData.some((p) => p?.providerId === 'google.com'))
      ) {
        return;
      }
      const chosenColor = sanitizeAvatarColor(
        avatarColorOverride ?? profile?.avatarColor ?? activeAvatarColorRef.current,
      );
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      try {
        await writePreferencesDoc(fbUser, settings, chosenColor);
        setCloudSyncStatus('synced');
        setLastCloudSyncAt(Date.now());
      } catch (err) {
        setCloudSyncStatus('error');
        setCloudSyncError(
          err instanceof Error
            ? err.message
            : 'No se pudieron sincronizar tus preferencias.',
        );
      }
    },
    [profile?.avatarColor, writePreferencesDoc],
  );

  const syncRecordsToCloud = useCallback(
    async (stats: PlayerStats) => {
      const fbUser = auth.currentUser;
      if (
        !fbUser ||
        (!fbUser.emailVerified &&
          !fbUser.providerData.some((p) => p?.providerId === 'google.com'))
      ) {
        return;
      }
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      try {
        await writeRecordsDoc(fbUser, stats, false);
        setCloudSyncStatus('synced');
        setLastCloudSyncAt(Date.now());
      } catch (err) {
        setCloudSyncStatus('error');
        setCloudSyncError(
          err instanceof Error
            ? err.message
            : 'No se pudieron sincronizar tus récords.',
        );
      }
    },
    [writeRecordsDoc],
  );

  const resetCloudData = useCallback(
    async (freshSettings: AppSettings, freshStats: PlayerStats) => {
      const fbUser = auth.currentUser;
      if (
        !fbUser ||
        (!fbUser.emailVerified &&
          !fbUser.providerData.some((p) => p?.providerId === 'google.com'))
      ) {
        return;
      }
      const chosenColor = sanitizeAvatarColor(
        profile?.avatarColor ?? activeAvatarColorRef.current,
      );
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      try {
        await Promise.all([
          writePreferencesDoc(fbUser, freshSettings, chosenColor),
          writeRecordsDoc(fbUser, freshStats, false),
        ]);
        setCloudSyncStatus('synced');
        setLastCloudSyncAt(Date.now());
      } catch (err) {
        setCloudSyncStatus('error');
        setCloudSyncError(
          err instanceof Error
            ? err.message
            : 'No se pudo reiniciar la copia en Firebase.',
        );
      }
    },
    [profile?.avatarColor, writePreferencesDoc, writeRecordsDoc],
  );

  const forceSyncNow = useCallback(
    async (settings: AppSettings, stats: PlayerStats) => {
      const fbUser = auth.currentUser;
      if (
        !fbUser ||
        (!fbUser.emailVerified &&
          !fbUser.providerData.some((p) => p?.providerId === 'google.com'))
      ) {
        return;
      }
      const chosenColor = sanitizeAvatarColor(
        profile?.avatarColor ?? activeAvatarColorRef.current,
      );
      setCloudSyncStatus('syncing');
      setCloudSyncError(null);
      try {
        await Promise.all([
          writePreferencesDoc(fbUser, settings, chosenColor),
          writeRecordsDoc(fbUser, stats, false),
        ]);
        setCloudSyncStatus('synced');
        setLastCloudSyncAt(Date.now());
      } catch (err) {
        setCloudSyncStatus('error');
        setCloudSyncError(
          err instanceof Error
            ? err.message
            : 'Error sincronizando con Firebase.',
        );
      }
    },
    [profile?.avatarColor, writePreferencesDoc, writeRecordsDoc],
  );

  const syncStatsToCloud = useCallback(
    async (stats: PlayerStats, incrementMultiplayerWin = false) => {
      const fbUser = auth.currentUser;
      if (
        fbUser &&
        (fbUser.emailVerified ||
          fbUser.providerData.some((p) => p?.providerId === 'google.com'))
      ) {
        setCloudSyncStatus('syncing');
        setCloudSyncError(null);
        try {
          await writeRecordsDoc(fbUser, stats, incrementMultiplayerWin);
          setCloudSyncStatus('synced');
          setLastCloudSyncAt(Date.now());
        } catch (err) {
          setCloudSyncStatus('error');
          setCloudSyncError(
            err instanceof Error
              ? err.message
              : 'No se pudo guardar en Firebase.',
          );
        }
      }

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
          firebaseUid: prev?.firebaseUid,
          photoURL: res.profile.photoURL || prev?.photoURL,
        }));
      } catch {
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
    [profile, writeRecordsDoc],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      isVerified: Boolean(user),
      firebaseUid,
      cloudSyncStatus,
      lastCloudSyncAt,
      cloudSyncError,
      cloudHydrationData,
      pendingEmailVerification,
      signInQuick,
      signInWithEmail,
      registerWithEmail,
      verifyEmailStatus,
      resendVerificationEmail,
      cancelPendingVerification,
      sendPasswordReset,
      signInWithGoogle,
      logout,
      updateAvatarColor,
      syncStatsToCloud,
      syncPreferencesToCloud,
      syncRecordsToCloud,
      resetCloudData,
      forceSyncNow,
    }),
    [
      user,
      profile,
      authReady,
      firebaseUid,
      cloudSyncStatus,
      lastCloudSyncAt,
      cloudSyncError,
      cloudHydrationData,
      pendingEmailVerification,
      signInQuick,
      signInWithEmail,
      registerWithEmail,
      verifyEmailStatus,
      resendVerificationEmail,
      cancelPendingVerification,
      sendPasswordReset,
      signInWithGoogle,
      logout,
      updateAvatarColor,
      syncStatsToCloud,
      syncPreferencesToCloud,
      syncRecordsToCloud,
      resetCloudData,
      forceSyncNow,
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
