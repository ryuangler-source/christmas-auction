// アカウント(Firebase Authentication)。Googleログインとメールアドレスでの登録に対応
import type { FirebaseApp } from 'firebase/app';
import type { Auth, User } from 'firebase/auth';
import { firebaseConfig } from './firebaseConfig';
import { t } from './i18n';

export interface AuthUser {
  uid: string;
  name: string;
  email: string;
  photoURL: string | null;
}

export const authEnabled = !!firebaseConfig.apiKey;

let auth: Auth | null = null;
let firebaseApp: FirebaseApp | null = null;
let current: AuthUser | null = null;
let ready = !authEnabled;
let resolveApp: (app: FirebaseApp | null) => void = () => {};
const appReady = new Promise<FirebaseApp | null>((r) => (resolveApp = r));
if (!authEnabled) resolveApp(null);
const listeners = new Set<() => void>();

function toUser(u: User | null): AuthUser | null {
  if (!u) return null;
  return {
    uid: u.uid,
    name: u.displayName || u.email?.split('@')[0] || 'User',
    email: u.email ?? '',
    photoURL: u.photoURL,
  };
}

function notify(): void {
  listeners.forEach((fn) => fn());
}

/** Firebase は必要なときだけ読み込む(未設定なら読み込まない) */
async function mod() {
  return import('firebase/auth');
}

export async function initAuth(): Promise<void> {
  if (!authEnabled) return;
  const [{ initializeApp }, a] = await Promise.all([import('firebase/app'), mod()]);
  const app = initializeApp(firebaseConfig);
  firebaseApp = app;
  resolveApp(app);
  auth = a.getAuth(app);
  // 開発時のみ: VITE_FIREBASE_EMULATOR=1 でローカルのエミュレーターに接続
  if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATOR) {
    a.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  }
  auth.useDeviceLanguage();
  a.onAuthStateChanged(auth, (u) => {
    current = toUser(u);
    ready = true;
    notify();
  });
}

/** Firestore など他の Firebase 機能から使う */
export function getFirebaseApp(): FirebaseApp | null {
  return firebaseApp;
}

/** Firebase の初期化が終わるのを待つ(未設定なら null) */
export function whenFirebaseApp(): Promise<FirebaseApp | null> {
  return appReady;
}

export function currentUser(): AuthUser | null {
  return current;
}

export function authReady(): boolean {
  return ready;
}

export function onAuthChange(fn: () => void): void {
  listeners.add(fn);
}

function requireAuth(): Auth {
  if (!auth) throw Object.assign(new Error('not configured'), { code: 'not-configured' });
  return auth;
}

export async function signInWithGoogle(): Promise<void> {
  const a = await mod();
  await a.signInWithPopup(requireAuth(), new a.GoogleAuthProvider());
}

export async function signUpWithEmail(name: string, email: string, password: string): Promise<void> {
  const a = await mod();
  const cred = await a.createUserWithEmailAndPassword(requireAuth(), email, password);
  await a.updateProfile(cred.user, { displayName: name });
  current = toUser(cred.user);
  notify();
}

export async function signInWithEmail(email: string, password: string): Promise<void> {
  const a = await mod();
  await a.signInWithEmailAndPassword(requireAuth(), email, password);
}

export async function signOut(): Promise<void> {
  const a = await mod();
  await a.signOut(requireAuth());
}

/** Firebase のエラーコードを画面用の文に変換 */
export function authErrorMessage(err: unknown): string {
  const code = (err as { code?: string })?.code ?? 'unknown';
  switch (code) {
    case 'auth/invalid-email':
      return t('login.err.email');
    case 'auth/email-already-in-use':
      return t('login.err.inUse');
    case 'auth/weak-password':
      return t('login.err.weak');
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return t('login.err.wrong');
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return t('login.err.popup');
    case 'auth/unauthorized-domain':
      return t('login.err.domain');
    case 'not-configured':
      return t('account.notConfigured');
    default:
      return t('login.err.other', { code });
  }
}
