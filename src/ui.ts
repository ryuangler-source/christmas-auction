let toastTimer: number | undefined;

export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className = `toast fit show ${kind === 'error' ? 'error' : ''}`;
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

/**
 * class="fit" の要素は、1行に収まるまで文字を小さくする(スマホで改行させないため)。
 * data-fit-min で最小サイズ(px)を指定できる。最小でも入らないときだけ折り返す。
 */
function fitOne(el: HTMLElement): void {
  el.style.fontSize = '';
  el.style.whiteSpace = 'nowrap';
  if (el.scrollWidth <= el.clientWidth) return;
  const base = parseFloat(getComputedStyle(el).fontSize);
  const min = Number(el.dataset.fitMin) || Math.max(11, Math.round(base * 0.5));
  let size = base;
  while (el.scrollWidth > el.clientWidth && size > min) {
    size = Math.max(min, size - Math.max(1, size * 0.06));
    el.style.fontSize = `${size}px`;
  }
  if (el.scrollWidth > el.clientWidth) el.style.whiteSpace = '';
}

let fitQueued = false;
export function fitAll(): void {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => {
    fitQueued = false;
    document.querySelectorAll<HTMLElement>('.fit').forEach(fitOne);
  });
}

/** 画面の書き換えや画面サイズの変化に合わせて自動で調整する */
export function startAutoFit(): void {
  new MutationObserver(fitAll).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.addEventListener('resize', fitAll);
  document.fonts?.ready.then(fitAll);
  fitAll();
}
