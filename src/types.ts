// ゲーム全体で共有するデータ型

export interface Item {
  name: string;
  minPrice: number;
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
}

/** 参加者 → 作成者 */
export type ClientMessage =
  | { t: 'join'; playerId: string; name: string }
  | { t: 'bid'; amount: number }
  | { t: 'pass' };

/** 作成者 → 参加者 */
export type HostMessage =
  | { t: 'state'; state: GameState; you: string }
  | { t: 'error'; message: string }
  | { t: 'rejected'; message: string };
