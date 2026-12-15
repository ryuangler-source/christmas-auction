import './style.css';
import { authEnabled, authReady, currentUser, initAuth, onAuthChange, signOut } from './auth';
import { mountHost } from './host';
import { getLang, onLangChange, setLang, t, type MsgKey } from './i18n';
import { mountJoin } from './join';
import { mountLogin } from './login';
import { startAutoFit, toast, type Page } from './ui';
import { esc, normalizeCode } from './util';

const app = document.getElementById('app')!;
let page: Page | null = null;
let currentPath = '';
/** 作成者ページでログイン画面を出しているか */
let hostGated = false;

// ハッシュでページを切り替える(GitHub Pages でもそのまま動く)
//   #/host       … 作成者ページ(ログイン機能が有効ならログインが必要)
//   #/login      … ログイン / アカウント登録
//   #/?code=XXX  … 参加者ページ(コード入力済み)
//   それ以外      … 参加者ページ
//   どのページも ?lang=en / ?lang=ja で言語を指定できる
function parseHash(): { path: string; params: URLSearchParams } {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path, query = ''] = hash.split('?');
  return { path, params: new URLSearchParams(query) };
}

function route(): void {
  page?.cleanup();
  page = null;
  hostGated = false;
  const { path, params } = parseHash();
  currentPath = path;
  const lang = params.get('lang');
  if (lang === 'ja' || lang === 'en') setLang(lang);

  if (path === '/login') {
    page = mountLogin(app, { onDone: () => (location.hash = '#/host') });
  } else if (path === '/host') {
    if (authEnabled && !authReady()) {
      app.innerHTML = '<section class="waiting"><div class="snow-dots"><span></span><span></span><span></span></div></section>';
      hostGated = true;
    } else if (authEnabled && !currentUser()) {
      hostGated = true;
      page = mountLogin(app, { lead: true });
    } else {
      const user = currentUser();
      page = mountHost(app, { hostName: user?.name, uid: user?.uid, gameId: params.get('game') ?? undefined });
    }
  } else {
    page = mountJoin(app, normalizeCode(params.get('code') ?? ''));
  }
  window.scrollTo(0, 0);
}

window.addEventListener('hashchange', route);

// ---------- 言語 ----------
function applyStaticText(): void {
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n as MsgKey)));
  document.getElementById('menuBtn')!.setAttribute('aria-label', t('menu.open'));
  document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) => {
    b.classList.toggle('active', b.dataset.lang === getLang());
    b.setAttribute('aria-checked', String(b.dataset.lang === getLang()));
  });
  renderAccount();
}

document.querySelectorAll<HTMLButtonElement>('[data-lang]').forEach((b) =>
  b.addEventListener('click', () => setLang(b.dataset.lang as 'ja' | 'en')),
);
onLangChange(() => {
  applyStaticText();
  page?.rerender();
});

// ---------- アカウント(左上のアイコン) ----------
const accountBtn = document.getElementById('accountBtn')!;
const accountPop = document.getElementById('accountPop')!;
const PERSON_ICON =
  '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><circle cx="12" cy="8" r="4.2" fill="currentColor"/><path d="M3.5 21c.8-4.4 4.3-7 8.5-7s7.7 2.6 8.5 7" fill="currentColor"/></svg>';

function renderAccount(): void {
  const user = currentUser();
  if (user) {
    accountBtn.innerHTML = user.photoURL
      ? `<img src="${esc(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`
      : `<span class="initial">${esc(user.name.slice(0, 1).toUpperCase())}</span>`;
    accountBtn.setAttribute('aria-label', user.name);
    accountPop.innerHTML = `
      <div class="who"><b class="fit">${esc(user.name)}</b><span class="fit">${esc(user.email)}</span></div>
      <a href="#/host">${t('nav.create')}</a>
      <button type="button" id="logoutBtn">${t('account.logout')}</button>`;
    document.getElementById('logoutBtn')!.addEventListener('click', async () => {
      accountPop.hidden = true;
      await signOut();
      toast(t('login.loggedOut'));
    });
  } else {
    accountBtn.innerHTML = PERSON_ICON;
    accountBtn.setAttribute('aria-label', t('account.signedOut'));
    accountPop.innerHTML = '';
    accountPop.hidden = true;
  }
  accountBtn.classList.toggle('signed-in', !!user);
  document.getElementById('drawerLogin')!.hidden = !!user;
}

accountBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!authEnabled) return toast(t('account.notConfigured'));
  if (!currentUser()) {
    location.hash = '#/login';
    return;
  }
  accountPop.hidden = !accountPop.hidden;
  accountBtn.setAttribute('aria-expanded', String(!accountPop.hidden));
});
accountPop.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => {
  accountPop.hidden = true;
  accountBtn.setAttribute('aria-expanded', 'false');
});

onAuthChange(() => {
  renderAccount();
  const user = currentUser();
  if (user && currentPath === '/login') {
    toast(t('login.welcome', { name: user.name }));
    location.hash = '#/host';
  } else if (currentPath === '/host' && (hostGated || !user)) {
    // ログイン状態が変わったら作成者ページを表示し直す
    if (hostGated && user) toast(t('login.welcome', { name: user.name }));
    route();
  }
});

// ---------- ハンバーガーメニュー(右からスライドするパネル) ----------
const menuBtn = document.getElementById('menuBtn')!;
const menu = document.getElementById('menu')!;
const backdrop = document.getElementById('drawerBackdrop')!;

function setMenu(open: boolean): void {
  menu.classList.toggle('open', open);
  menu.setAttribute('aria-hidden', String(!open));
  backdrop.hidden = !open;
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.classList.toggle('open', open);
  menuBtn.setAttribute('aria-label', open ? t('menu.close') : t('menu.open'));
}

// 三本線のボタンがそのまま×になって、閉じるボタンも兼ねる
menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
backdrop.addEventListener('click', () => setMenu(false));
menu.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => setMenu(false)));
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setMenu(false);
});

// ---------- 起動 ----------
applyStaticText();
route();
startAutoFit();
initAuth().catch((err) => console.error('auth init failed', err));
