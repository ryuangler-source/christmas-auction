// Cloud Firestore への接続(マイゲームと、ゲーム中の通信で共用)
import type { Firestore } from 'firebase/firestore';
import { whenFirebaseApp } from './auth';

let db: Firestore | null = null;

export async function fs() {
  return import('firebase/firestore');
}

export async function getDb(): Promise<Firestore> {
  if (db) return db;
  const app = await whenFirebaseApp();
  if (!app) throw Object.assign(new Error('not configured'), { code: 'not-configured' });
  const f = await fs();
  if (db) return db;
  db = f.getFirestore(app);
  // 開発時のみ: VITE_FIREBASE_EMULATOR=1 でローカルのエミュレーターに接続
  if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATOR) {
    f.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return db;
}
