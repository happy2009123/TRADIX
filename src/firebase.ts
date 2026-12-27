import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const firebaseProjectId = firebaseConfig.projectId;
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Ignore persistence error in restricted private browsing modes
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export type AuthProviderKind = 'google' | 'password' | 'multi';

export function getAuthProviderKind(user: User | null | undefined): AuthProviderKind {
  if (!user) return 'password';
  const ids = new Set((user.providerData || []).map((p) => p.providerId).filter(Boolean));
  const hasGoogle = ids.has('google.com');
  const hasPassword = ids.has('password');
  if (hasGoogle && hasPassword) return 'multi';
  if (hasGoogle) return 'google';
  return 'password';
}

export function formatAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  switch (code) {
    case 'auth/popup-blocked':
      return 'Sign-in popup was blocked by your browser. Allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in window was closed before finishing.';
    case 'auth/network-request-failed':
      return 'Network error during sign-in. Check your connection and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Double-check your details or reset your password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or Continue with Google.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/operation-not-allowed':
      return `Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method) for project ${firebaseProjectId}. Use Continue with Google or enable Email/Password.`;
    case 'auth/too-many-requests':
      return 'Too many requests in a short window. Wait a moment before trying again.';
    case 'auth/requires-recent-login':
      return 'Please sign out and sign in again to perform this security action.';
    case 'auth/unauthorized-domain': {
      const host =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : 'this domain';
      return `Domain "${host}" is not authorized for sign-in. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    default:
      return error instanceof Error && error.message
        ? error.message
        : 'Unable to authenticate right now. Please try again.';
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

void getRedirectResult(auth).catch(() => {
  // Ignore transient redirect probe error on non-redirect loads
});

export async function signInWithGoogleAccount(): Promise<User> {
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function signInWithGoogleRedirectFallback(): Promise<void> {
  try {
    await signInWithRedirect(auth, googleProvider);
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function signInWithEmailAccount(email: string, password: string): Promise<User> {
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    return cred.user;
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function registerWithEmailAccount(
  displayName: string,
  email: string,
  password: string
): Promise<User> {
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
    const cleanName = displayName.trim().slice(0, 80);
    if (cleanName) {
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => {
        // Profile update is best-effort
      });
    }
    if (!cred.user.emailVerified) {
      await sendEmailVerification(cred.user).catch(() => {
        // User can also trigger resend from verification screen
      });
    }
    return cred.user;
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function resendVerificationEmail(user?: User | null): Promise<void> {
  const target = user ?? auth.currentUser;
  if (!target) {
    throw new Error('No active account found to verify.');
  }
  try {
    await sendEmailVerification(target);
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function reloadCurrentUser(): Promise<User | null> {
  const current = auth.currentUser;
  if (!current) return null;
  try {
    await current.reload();
    return auth.currentUser;
  } catch (error) {
    throw new Error(formatAuthError(error));
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export { onAuthStateChanged, type User };
