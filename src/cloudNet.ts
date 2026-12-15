// Cloud Firestore を使ったリアルタイム通信。
// 作成者のブラウザがゲームを進める「親機」なのは PeerJS 版と同じで、やり取りだけを Firestore 経由にします。
//
//   rooms/{code}                    … 作成者のID・生存確認の時刻・ゲームの状態(JSON)
//   rooms/{code}/images/{n}         … n 番目の商品の写真
//   rooms/{code}/inbox/{id}         … 参加者 → 作成者 のメッセージ(作成者が読んだら消す)
//   rooms/{code}/clients/{cid}      … 参加者の生存確認
//   rooms/{code}/clients/{cid}/msgs … 作成者 → その参加者だけ へのメッセージ(エラーなど)
import type { DocumentReference, Unsubscribe } from 'firebase/firestore';
import { fs, getDb } from './db';
import type { ClientMessage, ErrorInfo, HostMessage } from './types';
import { randomId } from './util';
import type { ClientCallbacks, HostCallbacks } from './net';

/** 作成者の生存確認を書く間隔 */
const HOST_BEAT_MS = 15000;
/** 参加者の生存確認を書く間隔 */
const CLIENT_BEAT_MS = 15000;
/** これだけ生存確認がなければ、切断したとみなす */
const CLIENT_GONE_MS = 40000;
const HOST_GONE_MS = 60000;
/** これより古い部屋は使われていないとみなす(同じコードを別の人が使える) */
const ROOM_STALE_MS = 6 * 60 * 60 * 1000;

function roomKey(code: string): string {
  return code.toLowerCase();
}

function millis(v: unknown): number {
  return v && typeof (v as { toMillis?: () => number }).toMillis === 'function' ? (v as { toMillis: () => number }).toMillis() : 0;
}

/** 作成者側から見た参加者1人分の接続 */
export interface CloudConn {
  cid: string;
  lastSeen: number;
}

export class CloudHostRoom {
  readonly conns = new Set<CloudConn>();
  private byCid = new Map<string, CloudConn>();
  private unsubs: Unsubscribe[] = [];
  private timers: number[] = [];
  private destroyed = false;
  private roomRef: DocumentReference | null = null;
  private lastStateJson = '';
  private pendingState: string | null = null;
  private stateTimer: number | undefined;
  private sentImages = new Map<number, string>();
  /** 参加者ごとの最後の参加メッセージ(いったん切断扱いになった人が戻ってきたときに使う) */
  private joins = new Map<string, ClientMessage>();

  constructor(
    private code: string,
    private uid: string,
    private cb: HostCallbacks<CloudConn>,
  ) {
    this.start().catch((err) => {
      console.error(err);
      if (!this.destroyed) this.cb.onError({ key: 'host.err.network' });
    });
  }

  private async start(): Promise<void> {
    const f = await fs();
    const db = await getDb();
    const roomRef = f.doc(db, 'rooms', roomKey(this.code));
    this.roomRef = roomRef;

    // 同じコードを別の人が使っていないか確認してから部屋を作る
    const snap = await f.getDoc(roomRef);
    const d = snap.data();
    if (d && d.hostUid !== this.uid && Date.now() - millis(d.hostSeen) < ROOM_STALE_MS) {
      this.cb.onError({ key: 'host.err.codeInUse' });
      return;
    }
    if (this.destroyed) return;
    // session は作成者がページを開き直すたびに変わる(参加者はそれを見て参加し直す)
    await f.setDoc(roomRef, { hostUid: this.uid, hostSeen: f.serverTimestamp(), session: randomId(), stateJson: this.lastStateJson || null });
    if (this.destroyed) return;

    // 前回のゲームの写真が残っていれば消す
    const old = await f.getDocs(f.collection(roomRef, 'images'));
    old.forEach((img) => {
      if (!this.sentImages.has(Number(img.id))) f.deleteDoc(img.ref).catch(() => {});
    });

    // 参加者からのメッセージ
    this.unsubs.push(
      f.onSnapshot(f.query(f.collection(roomRef, 'inbox'), f.orderBy('at')), (s) => {
        s.docChanges().forEach((ch) => {
          if (ch.type !== 'added') return;
          const m = ch.doc.data();
          f.deleteDoc(ch.doc.ref).catch(() => {});
          if (typeof m.cid !== 'string' || !m.msg) return;
          const msg = m.msg as ClientMessage;
          if (msg.t === 'join') this.joins.set(m.cid, msg);
          const conn = this.connFor(m.cid, msg.t !== 'join');
          conn.lastSeen = Date.now();
          this.cb.onMessage(conn, msg);
        });
      }),
    );

    // 参加者の生存確認
    this.unsubs.push(
      f.onSnapshot(f.collection(roomRef, 'clients'), (s) => {
        s.docChanges().forEach((ch) => {
          const conn = this.byCid.get(ch.doc.id);
          if (ch.type === 'removed') {
            if (conn) this.close(conn);
          } else if (conn) {
            conn.lastSeen = Date.now();
          } else if (this.joins.has(ch.doc.id)) {
            // 切断扱いになった人が戻ってきた
            this.connFor(ch.doc.id, true);
          }
        });
      }),
    );

    this.timers.push(
      window.setInterval(() => {
        f.updateDoc(roomRef, { hostSeen: f.serverTimestamp() }).catch(() => {});
      }, HOST_BEAT_MS),
      window.setInterval(() => {
        const now = Date.now();
        this.conns.forEach((c) => now - c.lastSeen > CLIENT_GONE_MS && this.close(c));
      }, 5000),
    );
    if (!this.destroyed) this.cb.onOpen();
  }

  /** cid の接続を返す。新しく作ったとき、以前に参加済みの人なら参加をやり直す(rejoin) */
  private connFor(cid: string, rejoin: boolean): CloudConn {
    let conn = this.byCid.get(cid);
    if (!conn) {
      conn = { cid, lastSeen: Date.now() };
      this.byCid.set(cid, conn);
      this.conns.add(conn);
      const join = this.joins.get(cid);
      if (rejoin && join) this.cb.onMessage(conn, join);
    }
    return conn;
  }

  private close(conn: CloudConn): void {
    if (!this.conns.has(conn)) return;
    this.conns.delete(conn);
    this.byCid.delete(conn.cid);
    this.cb.onClose(conn);
  }

  send(conn: CloudConn, msg: HostMessage): void {
    if (this.destroyed) return;
    if (msg.t === 'state') {
      // 全員に同じ内容なので、部屋に1回だけ書く(you は参加者が自分で知っている)
      const json = JSON.stringify(msg.state);
      if (json === this.lastStateJson) return;
      this.lastStateJson = json;
      this.pendingState = json;
      // 短い間の連続した変更はまとめて書く
      if (this.stateTimer === undefined) {
        this.stateTimer = window.setTimeout(() => this.flushState(), 60);
      }
      return;
    }
    void this.write(conn, msg);
  }

  private async flushState(): Promise<void> {
    this.stateTimer = undefined;
    const json = this.pendingState;
    this.pendingState = null;
    if (json === null || !this.roomRef) return;
    const f = await fs();
    await f.updateDoc(this.roomRef, { stateJson: json }).catch((err) => console.error(err));
  }

  private async write(conn: CloudConn, msg: HostMessage): Promise<void> {
    if (!this.roomRef) return;
    const f = await fs();
    if (msg.t === 'image') {
      if (this.sentImages.get(msg.index) === msg.data) return;
      this.sentImages.set(msg.index, msg.data);
      await f.setDoc(f.doc(this.roomRef, 'images', String(msg.index)), { data: msg.data }).catch((err) => console.error(err));
      return;
    }
    await f.addDoc(f.collection(this.roomRef, 'clients', conn.cid, 'msgs'), { msg, at: Date.now() }).catch((err) => console.error(err));
  }

  destroy(): void {
    this.destroyed = true;
    this.unsubs.forEach((u) => u());
    this.timers.forEach((t) => clearInterval(t));
    clearTimeout(this.stateTimer);
    if (this.pendingState !== null) void this.flushState();
  }
}

export class CloudClient {
  private cid = randomId().replace(/-/g, '');
  private unsubs: Unsubscribe[] = [];
  private timers: number[] = [];
  private destroyed = false;
  private connected = false;
  private everConnected = false;
  private hostSeen = 0;
  private hostSession = '';
  private lastStateJson = '';
  private roomRef: DocumentReference | null = null;
  private clientRef: DocumentReference | null = null;
  private readonly onHide = () => this.leaveRoom();

  constructor(
    private code: string,
    private playerId: string,
    private cb: ClientCallbacks,
  ) {
    this.cb.onStage?.('server');
    this.start().catch((err) => {
      console.error(err);
      if (!this.destroyed) this.cb.onStage?.('slow');
    });
  }

  private async start(): Promise<void> {
    const f = await fs();
    const db = await getDb();
    if (this.destroyed) return;
    const roomRef = f.doc(db, 'rooms', roomKey(this.code));
    this.roomRef = roomRef;
    this.clientRef = f.doc(roomRef, 'clients', this.cid);
    this.cb.onStage?.('host');

    this.unsubs.push(
      f.onSnapshot(
        roomRef,
        (snap) => {
          const d = snap.data();
          if (!d || Date.now() - millis(d.hostSeen) > ROOM_STALE_MS) {
            if (!this.everConnected) this.cb.onNotFound();
            return;
          }
          this.hostSeen = millis(d.hostSeen) || Date.now();
          const restarted = !!this.hostSession && d.session !== this.hostSession;
          this.hostSession = String(d.session ?? '');
          this.checkHost();
          // 作成者がページを開き直した → 参加し直す
          if (restarted && this.connected) this.cb.onConnected();
          if (typeof d.stateJson === 'string' && d.stateJson !== this.lastStateJson) {
            const state = JSON.parse(d.stateJson);
            // 自分の参加が受け付けられてから表示する
            if (Array.isArray(state.players) && state.players.some((p: { id: string }) => p.id === this.playerId)) {
              this.lastStateJson = d.stateJson;
              this.cb.onMessage({ t: 'state', state, you: this.playerId });
            }
          }
        },
        (err) => {
          console.error(err);
          this.cb.onStage?.('slow');
        },
      ),
    );

    // 商品の写真
    this.unsubs.push(
      f.onSnapshot(f.collection(roomRef, 'images'), (snap) => {
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') return;
          const data = ch.doc.data().data;
          if (typeof data === 'string') this.cb.onMessage({ t: 'image', index: Number(ch.doc.id), data });
        });
      }),
    );

    // 自分あてのメッセージ(エラーなど)
    this.unsubs.push(
      f.onSnapshot(f.collection(this.clientRef, 'msgs'), (snap) => {
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'added') this.cb.onMessage(ch.doc.data().msg as HostMessage);
        });
      }),
    );

    // 生存確認
    const beat = () => {
      if (this.clientRef) f.setDoc(this.clientRef, { seen: Date.now() }).catch(() => {});
    };
    beat();
    this.timers.push(window.setInterval(beat, CLIENT_BEAT_MS), window.setInterval(() => this.checkHost(), 5000));
    window.addEventListener('pagehide', this.onHide);
  }

  /** 作成者のページが開いているか(生存確認が新しいか) */
  private checkHost(): void {
    const alive = Date.now() - this.hostSeen < HOST_GONE_MS;
    if (alive && !this.connected) {
      this.connected = true;
      this.everConnected = true;
      this.cb.onConnected();
    } else if (!alive && this.connected) {
      this.connected = false;
      this.cb.onDisconnected();
    }
  }

  send(msg: ClientMessage): void {
    if (!this.roomRef || this.destroyed) return;
    const roomRef = this.roomRef;
    fs()
      .then((f) => f.addDoc(f.collection(roomRef, 'inbox'), { cid: this.cid, msg, at: Date.now() }))
      .catch((err) => console.error(err));
  }

  private leaveRoom(): void {
    const ref = this.clientRef;
    if (ref) fs().then((f) => f.deleteDoc(ref)).catch(() => {});
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.unsubs.forEach((u) => u());
    this.timers.forEach((t) => clearInterval(t));
    window.removeEventListener('pagehide', this.onHide);
    this.leaveRoom();
  }
}

export type { ErrorInfo };
