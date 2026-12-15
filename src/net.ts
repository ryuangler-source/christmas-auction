// PeerJS(WebRTC)を使ったリアルタイム通信。
// 作成者のブラウザが「親機」になり、参加者のブラウザが直接つながります。
import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { ClientMessage, ErrorInfo, HostMessage } from './types';
import { peerIdForCode } from './util';
import { authEnabled } from './auth';

/**
 * 通信サーバーの設定。通常は PeerJS の無料公開サーバーを使います。
 * 自前のサーバーを使う場合は VITE_PEER_HOST / VITE_PEER_PORT / VITE_PEER_PATH を設定してください。
 */
// NAT 越え用の STUN/TURN サーバー(Google の STUN + PeerJS 公式の TURN)
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
  {
    urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'],
    username: 'peerjs',
    credential: 'peerjsp',
  },
];

function peerOptions(): PeerOptions {
  const config = { iceServers: ICE_SERVERS };
  const host = import.meta.env.VITE_PEER_HOST as string | undefined;
  if (!host) return { config };
  const port = Number(import.meta.env.VITE_PEER_PORT ?? 443);
  return { config, host, port, path: (import.meta.env.VITE_PEER_PATH as string | undefined) ?? '/', secure: port === 443 };
}

export interface HostCallbacks<C = DataConnection> {
  onOpen: () => void;
  onMessage: (conn: C, msg: ClientMessage) => void;
  onClose: (conn: C) => void;
  onError: (error: ErrorInfo) => void;
}

/** 作成者側の通信(PeerJS 版と Firestore 版で共通) */
export interface HostTransport {
  readonly conns: Set<object>;
  send(conn: object, msg: HostMessage): void;
  destroy(): void;
}

/** 参加者側の通信(PeerJS 版と Firestore 版で共通) */
export interface ClientTransport {
  send(msg: ClientMessage): void;
  destroy(): void;
}

/**
 * 通信方法を選ぶ。Firebase が設定されていれば Firestore 経由(安定)、
 * なければ PeerJS の無料サーバー経由。
 */
export async function createHostRoom(code: string, uid: string | undefined, cb: HostCallbacks<object>): Promise<HostTransport> {
  if (authEnabled && uid) {
    const { CloudHostRoom } = await import('./cloudNet');
    return new CloudHostRoom(code, uid, cb as HostCallbacks<import('./cloudNet').CloudConn>) as unknown as HostTransport;
  }
  return new HostRoom(code, cb as HostCallbacks) as unknown as HostTransport;
}

export async function createClient(code: string, playerId: string, cb: ClientCallbacks): Promise<ClientTransport> {
  if (authEnabled) {
    const { CloudClient } = await import('./cloudNet');
    return new CloudClient(code, playerId, cb);
  }
  return new ClientConnection(code, cb);
}

export class HostRoom {
  private peer: Peer;
  readonly conns = new Set<DataConnection>();
  private destroyed = false;

  constructor(code: string, cb: HostCallbacks) {
    this.peer = new Peer(peerIdForCode(code), peerOptions());
    this.peer.on('open', () => cb.onOpen());
    this.peer.on('connection', (conn) => {
      conn.on('open', () => this.conns.add(conn));
      conn.on('data', (data) => cb.onMessage(conn, data as ClientMessage));
      conn.on('close', () => {
        this.conns.delete(conn);
        cb.onClose(conn);
      });
      conn.on('error', () => {
        this.conns.delete(conn);
        cb.onClose(conn);
      });
    });
    this.peer.on('disconnected', () => {
      if (!this.destroyed) setTimeout(() => !this.destroyed && this.peer.reconnect(), 1500);
    });
    this.peer.on('error', (err: Error & { type?: string }) => {
      if (err.type === 'unavailable-id') {
        cb.onError({ key: 'host.err.codeInUse' });
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        cb.onError({ key: 'host.err.network' });
      } else if (err.type !== 'peer-unavailable') {
        cb.onError({ key: 'host.err.other', params: { type: err.type ?? err.message } });
      }
    });
  }

  send(conn: DataConnection, msg: HostMessage): void {
    if (conn.open) conn.send(msg);
  }

  destroy(): void {
    this.destroyed = true;
    this.peer.destroy();
  }
}

export type ClientStage = 'server' | 'host' | 'slow';

export interface ClientCallbacks {
  onConnected: () => void;
  onMessage: (msg: HostMessage) => void;
  onDisconnected: () => void;
  onNotFound: () => void;
  /** 接続の進み具合(画面表示用) */
  onStage?: (stage: ClientStage) => void;
}

/** 作成者のブラウザとの接続が開くまで待つ時間 */
const CONNECT_TIMEOUT_MS = 8000;

/** 参加者側。つながらない・切れたときは自動で再接続する */
export class ClientConnection {
  private peer!: Peer;
  private conn: DataConnection | null = null;
  private destroyed = false;
  private everConnected = false;
  private retryTimer: number | undefined;
  private timeoutTimer: number | undefined;
  private attempts = 0;

  constructor(
    private code: string,
    private cb: ClientCallbacks,
  ) {
    this.createPeer();
  }

  private createPeer(): void {
    this.cb.onStage?.('server');
    const peer = new Peer(peerOptions());
    this.peer = peer;
    peer.on('open', () => this.connect());
    peer.on('disconnected', () => {
      if (!this.destroyed && this.peer === peer) setTimeout(() => !this.destroyed && !peer.destroyed && peer.reconnect(), 1500);
    });
    peer.on('error', (err: Error & { type?: string }) => {
      if (this.destroyed || this.peer !== peer) return;
      if (err.type === 'peer-unavailable') {
        if (!this.everConnected) this.cb.onNotFound();
        else this.scheduleRetry();
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        // 通信サーバーにつながらない → 作り直して再試行
        this.cb.onStage?.('slow');
        clearTimeout(this.retryTimer);
        this.retryTimer = window.setTimeout(() => {
          if (this.destroyed) return;
          peer.destroy();
          this.createPeer();
        }, 3000);
      }
    });
  }

  private connect(): void {
    if (this.destroyed) return;
    this.attempts += 1;
    this.cb.onStage?.(this.attempts > 1 && !this.everConnected ? 'slow' : 'host');
    const conn = this.peer.connect(peerIdForCode(this.code), { reliable: true });
    this.conn = conn;
    clearTimeout(this.timeoutTimer);
    this.timeoutTimer = window.setTimeout(() => {
      // 一定時間で開かなければ張り直す
      if (this.conn === conn && !conn.open) {
        this.conn = null;
        conn.close();
        this.connect();
      }
    }, Math.min(CONNECT_TIMEOUT_MS * this.attempts, 30000)); // 回線が遅いと 8 秒では足りないので、再試行のたびに待ち時間を延ばす
    conn.on('open', () => {
      clearTimeout(this.timeoutTimer);
      this.everConnected = true;
      this.attempts = 0;
      this.cb.onConnected();
    });
    conn.on('data', (data) => this.cb.onMessage(data as HostMessage));
    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.cb.onDisconnected();
      this.scheduleRetry();
    });
  }

  private scheduleRetry(): void {
    if (this.destroyed) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      if (this.destroyed) return;
      if (this.peer.destroyed || this.peer.disconnected) {
        this.peer.destroy();
        this.createPeer();
      } else {
        this.connect();
      }
    }, 2000);
  }

  send(msg: ClientMessage): void {
    if (this.conn?.open) this.conn.send(msg);
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.retryTimer);
    clearTimeout(this.timeoutTimer);
    this.peer.destroy();
  }
}
