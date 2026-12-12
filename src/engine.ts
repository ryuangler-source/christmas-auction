// オークションのルール(作成者のブラウザで実行される)
import type { GameState, Item } from './types';

export function createGame(gameName: string, initialMoney: number, code: string, items: Item[]): GameState {
  return {
    gameName,
    initialMoney,
    code,
    items,
    phase: 'lobby',
    currentIndex: 0,
    currentPrice: items[0]?.minPrice ?? 0,
    leaderId: null,
    leaderName: null,
    passed: [],
    players: [],
    results: [],
    rev: 0,
  };
}

function touch(s: GameState): GameState {
  s.rev += 1;
  return s;
}

export function addPlayer(s: GameState, id: string, name: string): { ok: true } | { ok: false; message: string } {
  const existing = s.players.find((p) => p.id === id);
  if (existing) {
    existing.connected = true;
    if (name) existing.name = name;
    touch(s);
    return { ok: true };
  }
  if (s.players.some((p) => p.name === name)) {
    return { ok: false, message: 'その名前はすでに使われています。別の名前にしてください。' };
  }
  s.players.push({ id, name, money: s.initialMoney, connected: true });
  touch(s);
  return { ok: true };
}

export function setConnected(s: GameState, id: string, connected: boolean): void {
  const p = s.players.find((x) => x.id === id);
  if (p && p.connected !== connected) {
    p.connected = connected;
    touch(s);
  }
}

export function startGame(s: GameState): void {
  s.phase = 'bidding';
  s.currentIndex = 0;
  resetItem(s);
  touch(s);
}

function resetItem(s: GameState): void {
  s.currentPrice = s.items[s.currentIndex]?.minPrice ?? 0;
  s.leaderId = null;
  s.leaderName = null;
  s.passed = [];
}

export function placeBid(s: GameState, playerId: string, amount: number): { ok: true } | { ok: false; message: string } {
  if (s.phase !== 'bidding') return { ok: false, message: '今は入札できません。' };
  const p = s.players.find((x) => x.id === playerId);
  if (!p) return { ok: false, message: '参加者が見つかりません。' };
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, message: '金額を正しく入力してください。' };
  if (s.leaderId === playerId) return { ok: false, message: 'あなたが現在の最高入札者です。' };
  if (s.leaderId === null) {
    if (amount < s.currentPrice) return { ok: false, message: `最低価格 ${s.currentPrice.toLocaleString()} 以上で入札してください。` };
  } else if (amount <= s.currentPrice) {
    return { ok: false, message: `現在価格 ${s.currentPrice.toLocaleString()} より高い金額を入力してください。` };
  }
  if (amount > p.money) return { ok: false, message: `所持金(${p.money.toLocaleString()})が足りません。` };

  s.currentPrice = amount;
  s.leaderId = p.id;
  s.leaderName = p.name;
  // 価格が上がったので、他の人はもう一度判断できるようにする
  s.passed = [];
  touch(s);
  return { ok: true };
}

export function pass(s: GameState, playerId: string): void {
  if (s.phase !== 'bidding' || s.leaderId === playerId) return;
  if (!s.passed.includes(playerId)) s.passed.push(playerId);
  touch(s);
  if (everyoneElsePassed(s)) sell(s);
}

/** 最高入札者以外の参加中プレイヤー全員が「No」を選んだか */
export function everyoneElsePassed(s: GameState): boolean {
  const others = s.players.filter((p) => p.connected && p.id !== s.leaderId);
  if (others.length === 0) return false;
  return others.every((p) => s.passed.includes(p.id));
}

/** 現在の商品を落札(入札がなければ流札)にする */
export function sell(s: GameState): void {
  if (s.phase !== 'bidding') return;
  const item = s.items[s.currentIndex];
  const winner = s.players.find((p) => p.id === s.leaderId) ?? null;
  if (winner) winner.money -= s.currentPrice;
  s.results.push({
    itemIndex: s.currentIndex,
    itemName: item.name,
    winnerId: winner?.id ?? null,
    winnerName: winner?.name ?? null,
    price: winner ? s.currentPrice : 0,
  });
  s.phase = 'sold';
  touch(s);
}

export function nextItem(s: GameState): void {
  if (s.phase !== 'sold') return;
  if (s.currentIndex + 1 >= s.items.length) {
    s.phase = 'finished';
  } else {
    s.currentIndex += 1;
    s.phase = 'bidding';
    resetItem(s);
  }
  touch(s);
}
