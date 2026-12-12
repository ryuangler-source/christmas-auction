export const CODE_LENGTH = 6;

/** PeerJS 上でのルームID(他サイトと被らないよう接頭辞を付ける) */
export function peerIdForCode(code: string): string {
  return `xmas-auction-room-${code.toLowerCase()}`;
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  const buf = new Uint32Array(CODE_LENGTH);
  crypto.getRandomValues(buf);
  for (const n of buf) s += chars[n % chars.length];
  return s;
}

export function randomId(): string {
  return crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function yen(n: number): string {
  return n.toLocaleString('ja-JP');
}

/** 入力欄の文字列を数値に(カンマ・全角数字も許可) */
export function parseAmount(raw: string): number {
  const half = raw.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  const n = Number(half.replace(/[^0-9]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** 次の入札額の目安(現在価格の約10%、最低100) */
export function suggestNext(current: number, hasBid: boolean): number {
  if (!hasBid) return current;
  const step = Math.max(100, Math.round((current * 0.1) / 100) * 100);
  return current + step;
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function $(sel: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`element not found: ${sel}`);
  return el;
}
