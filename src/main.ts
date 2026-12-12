import './style.css';
import { mountHost } from './host';
import { mountJoin } from './join';
import type { Cleanup } from './ui';
import { normalizeCode } from './util';

const app = document.getElementById('app')!;
let cleanup: Cleanup | null = null;

// ハッシュでページを切り替える(GitHub Pages でもそのまま動く)
//   #/host       … 作成者ページ
//   #/?code=XXX  … 参加者ページ(コード入力済み)
//   それ以外      … 参加者ページ
function route(): void {
  cleanup?.();
  cleanup = null;
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = hash.split('?');
  const params = new URLSearchParams(query);
  if (path === '/host') {
    cleanup = mountHost(app);
  } else {
    cleanup = mountJoin(app, normalizeCode(params.get('code') ?? ''));
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);
route();

// ハンバーガーメニュー
const menuBtn = document.getElementById('menuBtn')!;
const menu = document.getElementById('menu')!;
menuBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  menu.hidden = !menu.hidden;
  menuBtn.setAttribute('aria-expanded', String(!menu.hidden));
});
document.addEventListener('click', () => {
  menu.hidden = true;
  menuBtn.setAttribute('aria-expanded', 'false');
});
