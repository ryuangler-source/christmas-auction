import type { MsgKey } from './i18n';

// ゲーム全体で共有するデータ型

export interface Item {
  name: string;
  minPrice: number;
  /** 商品の写真(JPEG の data URL)。参加者への state には含めず、参加時に別メッセージで送る */
  image?: string;
}

export interface Player {
  id: string;
  name: string;
  money: number;
  connected: boolean;
}

export interface SaleResult {
  itemIndex: number;
  itemName: string;
  winnerId: string | null;
  winnerName: string | null;
  price: number;
}

export type Phase = 'lobby' | 'bidding' | 'sold' | 'finished';

export interface GameState {
  gameName: string;
  initialMoney: number;
  code: string;
  items: Item[];
  phase: Phase;
  currentIndex: number;
  /** 現在の価格(入札がなければ最低価格) */
  currentPrice: number;
  /** 現在の最高入札者 */
  leaderId: string | null;
  leaderName: string | null;
  /** 今の商品で「No」を選んだプレイヤーID */
  passed: string[];
  players: Player[];
  results: SaleResult[];
  /** 状態が変わるたびに増える番号 */
  rev: number;
  /** 作成者の表示名(ログインしている場合) */
  hostName?: string;
  /** マイゲームのID(作成者のブラウザだけで使う) */
  savedGameId?: string;
  /** 結果をマイゲームに保存済みか */
  resultSaved?: boolean;
}

/** エラー内容(各自の言語で表示できるようキーで送る。金額は数値のまま) */
export interface ErrorInfo {
  key: MsgKey;
  params?: Record<string, number | string>;
}

/** 参加者 → 作成者 */
export type ClientMessage =
  | { t: 'join'; playerId: string; name: string }
  | { t: 'bid'; amount: number }
  | { t: 'pass' };

/** 作成者 → 参加者 */
export type HostMessage =
  | { t: 'state'; state: GameState; you: string }
  | { t: 'image'; index: number; data: string }
  | ({ t: 'error' } & ErrorInfo)
  | ({ t: 'rejected' } & ErrorInfo);
