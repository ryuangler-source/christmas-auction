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

// ハンバーガーメニュー(右からスライドするパネル)
const menuBtn = document.getElementById('menuBtn')!;
const menuClose = document.getElementById('menuClose')!;
const menu = document.getElementById('menu')!;
const backdrop = document.getElementById('drawerBackdrop')!;

function setMenu(open: boolean): void {
  menu.classList.toggle('open', open);
  menu.setAttribute('aria-hidden', String(!open));
  backdrop.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
}

menuBtn.addEventListener('click', () => setMenu(true));
menuClose.addEventListener('click', () => setMenu(false));
backdrop.addEventListener('click', () => setMenu(false));
menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setMenu(false);
});
