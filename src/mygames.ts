// マイゲーム一覧(Cloud Firestore に保存)
//
// 保存場所:
//   users/{uid}/games/{gameId}            … ゲーム名・所持金・コード・商品(写真以外)・過去の結果
//   users/{uid}/games/{gameId}/images/{n} … n 番目の商品の写真(1枚ずつ別に保存して 1MB の上限を避ける)
import type { Firestore } from 'firebase/firestore';
import { getFirebaseApp } from './auth';
import type { SaleResult } from './types';

export interface SavedItem {
  name: string;
  price: string;
  image?: string;
}

export interface SavedResult {
  playedAt: number;
  sales: SaleResult[];
  players: { name: string; money: number }[];
}

export interface SavedGame {
  id: string;
  gameName: string;
  money: string;
  code: string;
  items: SavedItem[];
  results: SavedResult[];
  updatedAt: number;
}

export type GameSummary = Pick<SavedGame, 'id' | 'gameName' | 'updatedAt'> & { itemCount: number; resultCount: number };

let db: Firestore | null = null;
/** 写真の保存済み内容(同じ写真を何度も書き込まないため) */
const imageCache = new Map<string, Map<number, string>>();

async function fs() {
  return import('firebase/firestore');
}

async function getDb(): Promise<Firestore> {
  if (db) return db;
  const app = getFirebaseApp();
  if (!app) throw Object.assign(new Error('not configured'), { code: 'not-configured' });
  const f = await fs();
  db = f.getFirestore(app);
  if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATOR) {
    f.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return db;
}

function gamesPath(uid: string): string {
  return `users/${uid}/games`;
}

/** 応答がないまま待ち続けないよう、一定時間で打ち切る */
const TIMEOUT_MS = 8000;
function withTimeout<T>(p: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'timeout' })), TIMEOUT_MS);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

export function newGameId(): string {
  return crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '').slice(0, 20) : `${Date.now()}${Math.random().toString(36).slice(2, 10)}`;
}

async function listGamesRaw(uid: string): Promise<GameSummary[]> {
  const f = await fs();
  const snap = await f.getDocs(f.query(f.collection(await getDb(), gamesPath(uid)), f.orderBy('updatedAt', 'desc')));
  return snap.docs.map((d) => {
    const g = d.data();
    return {
      id: d.id,
      gameName: String(g.gameName ?? ''),
      updatedAt: Number(g.updatedAt ?? 0),
      itemCount: Array.isArray(g.items) ? g.items.length : 0,
      resultCount: Array.isArray(g.results) ? g.results.length : 0,
    };
  });
}

async function loadGameRaw(uid: string, id: string): Promise<SavedGame | null> {
  const f = await fs();
  const database = await getDb();
  const ref = f.doc(database, gamesPath(uid), id);
  const [snap, imgs] = await Promise.all([f.getDoc(ref), f.getDocs(f.collection(ref, 'images'))]);
  if (!snap.exists()) return null;
  const g = snap.data();
  const images = new Map<number, string>();
  imgs.forEach((d) => {
    const data = d.data().data;
    if (typeof data === 'string') images.set(Number(d.id), data);
  });
  imageCache.set(id, new Map(images));
  const items: SavedItem[] = (Array.isArray(g.items) ? g.items : []).map((it: { name?: string; price?: string }, i: number) => ({
    name: String(it.name ?? ''),
    price: String(it.price ?? ''),
    ...(images.has(i) ? { image: images.get(i) } : {}),
  }));
  return {
    id,
    gameName: String(g.gameName ?? ''),
    money: String(g.money ?? ''),
    code: String(g.code ?? ''),
    items,
    results: Array.isArray(g.results) ? g.results : [],
    updatedAt: Number(g.updatedAt ?? 0),
  };
}

/** ゲームの設定を保存(結果はここでは触らない) */
async function saveGameRaw(uid: string, game: Omit<SavedGame, 'results' | 'updatedAt'>): Promise<void> {
  const f = await fs();
  const database = await getDb();
  const ref = f.doc(database, gamesPath(uid), game.id);
  await f.setDoc(
    ref,
    {
      gameName: game.gameName,
      money: game.money,
      code: game.code,
      items: game.items.map(({ name, price }) => ({ name, price })),
      updatedAt: Date.now(),
    },
    { merge: true },
  );
  // 写真は変わったものだけ書き込む
  const cache = imageCache.get(game.id) ?? new Map<number, string>();
  const writes: Promise<void>[] = [];
  game.items.forEach((it, i) => {
    if (it.image && cache.get(i) !== it.image) {
      writes.push(f.setDoc(f.doc(ref, 'images', String(i)), { data: it.image }));
      cache.set(i, it.image);
    } else if (!it.image && cache.has(i)) {
      writes.push(f.deleteDoc(f.doc(ref, 'images', String(i))));
      cache.delete(i);
    }
  });
  for (const i of [...cache.keys()]) {
    if (i >= game.items.length) {
      writes.push(f.deleteDoc(f.doc(ref, 'images', String(i))));
      cache.delete(i);
    }
  }
  imageCache.set(game.id, cache);
  await Promise.all(writes);
}

async function addResultRaw(uid: string, id: string, result: SavedResult): Promise<void> {
  const f = await fs();
  const ref = f.doc(await getDb(), gamesPath(uid), id);
  await f.updateDoc(ref, { results: f.arrayUnion(result), updatedAt: Date.now() });
}

async function deleteGameRaw(uid: string, id: string): Promise<void> {
  const f = await fs();
  const ref = f.doc(await getDb(), gamesPath(uid), id);
  const imgs = await f.getDocs(f.collection(ref, 'images'));
  await Promise.all(imgs.docs.map((d) => f.deleteDoc(d.ref)));
  await f.deleteDoc(ref);
  imageCache.delete(id);
}

/** Firestore のエラーを画面用のキーに */
export function cloudErrorKey(err: unknown): 'my.err.rules' | 'my.err.noDb' | 'my.err.other' {
  const code = (err as { code?: string })?.code ?? '';
  const message = String((err as { message?: string })?.message ?? '');
  // Firestore がまだ作られていないとき:"Permission denied on the service" や "database does not exist"
  if (/on the service|does not exist|has not been used|is disabled/i.test(message)) return 'my.err.noDb';
  if (code === 'permission-denied') return 'my.err.rules';
  if (code === 'not-found' || code === 'failed-precondition' || code === 'unavailable' || code === 'timeout' || code === 'not-configured') return 'my.err.noDb';
  return 'my.err.other';
}

export const listGames = (uid: string) => withTimeout(listGamesRaw(uid));
export const loadGame = (uid: string, id: string) => withTimeout(loadGameRaw(uid, id));
export const saveGame = (...a: Parameters<typeof saveGameRaw>) => withTimeout(saveGameRaw(...a));
export const addResult = (...a: Parameters<typeof addResultRaw>) => withTimeout(addResultRaw(...a));
export const deleteGame = (uid: string, id: string) => withTimeout(deleteGameRaw(uid, id));
