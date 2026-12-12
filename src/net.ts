// PeerJS(WebRTC)を使ったリアルタイム通信。
// 作成者のブラウザが「親機」になり、参加者のブラウザが直接つながります。
import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { ClientMessage, HostMessage } from './types';
import { peerIdForCode } from './util';

/**
 * 通信サーバーの設定。通常は PeerJS の無料公開サーバーを使います。
 * 自前のサーバーを使う場合は VITE_PEER_HOST / VITE_PEER_PORT / VITE_PEER_PATH を設定してください。
 */
function peerOptions(): PeerOptions {
  const host = import.meta.env.VITE_PEER_HOST as string | undefined;
  if (!host) return {};
  const port = Number(import.meta.env.VITE_PEER_PORT ?? 443);
  return { host, port, path: (import.meta.env.VITE_PEER_PATH as string | undefined) ?? '/', secure: port === 443 };
}

export interface HostCallbacks {
  onOpen: () => void;
  onMessage: (conn: DataConnection, msg: ClientMessage) => void;
  onClose: (conn: DataConnection) => void;
  onError: (message: string) => void;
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
        cb.onError('このゲームコードは他のゲームで使用中です。別のコードにしてください。');
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
        cb.onError('通信サーバーに接続できません。再接続しています…');
      } else if (err.type !== 'peer-unavailable') {
        cb.onError(`通信エラー: ${err.type ?? err.message}`);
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

export interface ClientCallbacks {
  onConnected: () => void;
  onMessage: (msg: HostMessage) => void;
  onDisconnected: () => void;
  onNotFound: () => void;
}

/** 参加者側。切れたら自動で再接続する */
export class ClientConnection {
  private peer: Peer;
  private conn: DataConnection | null = null;
  private destroyed = false;
  private everConnected = false;
  private retryTimer: number | undefined;

  constructor(private code: string, private cb: ClientCallbacks) {
    this.peer = new Peer(peerOptions());
    this.peer.on('open', () => this.connect());
    this.peer.on('disconnected', () => {
      if (!this.destroyed) setTimeout(() => !this.destroyed && this.peer.reconnect(), 1500);
    });
    this.peer.on('error', (err: Error & { type?: string }) => {
      if (err.type === 'peer-unavailable') {
        if (!this.everConnected) this.cb.onNotFound();
        else this.scheduleRetry();
      }
    });
  }

  private connect(): void {
    if (this.destroyed) return;
    const conn = this.peer.connect(peerIdForCode(this.code), { reliable: true });
    this.conn = conn;
    conn.on('open', () => {
      this.everConnected = true;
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
    this.retryTimer = window.setTimeout(() => this.connect(), 2000);
  }

  send(msg: ClientMessage): void {
    if (this.conn?.open) this.conn.send(msg);
  }

  destroy(): void {
    this.destroyed = true;
    clearTimeout(this.retryTimer);
    this.peer.destroy();
  }
}
