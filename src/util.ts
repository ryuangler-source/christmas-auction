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

/** 画像ファイルを縮小して JPEG の data URL にする(通信量と保存容量を抑えるため) */
function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('image load failed'));
    };
    img.src = url;
  });
}

function toJpeg(src: HTMLImageElement | ImageBitmap, max: number, quality: number): string {
  const scale = Math.min(1, max / Math.max(src.width, src.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(src.width * scale);
  canvas.height = Math.round(src.height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** iPhone の写真(HEIC / HEIF)か、名前と種類から判断 */
function looksHeic(file: File): boolean {
  return /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
}

/**
 * 写真を小さくして JPEG の data URL にする(通信量を抑えるため)。
 * HEIC はブラウザが読めればそのまま、読めなければ変換ライブラリを使う(必要なときだけ読み込む)。
 */
export async function resizeImage(file: File, max = 640, quality = 0.75): Promise<string> {
  try {
    return toJpeg(await loadImage(file), max, quality);
  } catch (err) {
    const heic = await import('heic-to');
    if (!looksHeic(file) && !(await heic.isHeic(file))) throw err;
    const bitmap = await heic.heicTo({ blob: file, type: 'bitmap' });
    try {
      return toJpeg(bitmap, max, quality);
    } finally {
      bitmap.close();
    }
  }
}

/** localStorage への保存(容量オーバーでも落ちないように) */
export function saveLocal(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function $(sel: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`element not found: ${sel}`);
  return el;
}
