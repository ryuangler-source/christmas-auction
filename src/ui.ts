let toastTimer: number | undefined;

export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast show ${kind === 'error' ? 'error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.className = 'toast'), 3200);
}

/** ページ切り替え時の後片付け関数 */
export type Cleanup = () => void;

/** ページの後片付けと、言語切り替え時の再描画 */
export interface Page {
  cleanup: Cleanup;
  rerender: () => void;
}
