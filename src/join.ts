// 2つ目の画面:参加者ページ(コード入力 → 待機 → 3つ目のゲーム画面)
import { GameView } from './gameView';
import { createClient, type ClientTransport } from './net';
import { resultsHtml } from './results';
import type { GameState, HostMessage } from './types';
import { t, tErr } from './i18n';
import { toast, type Page } from './ui';
import { $, CODE_LENGTH, esc, normalizeCode, randomId, yen } from './util';

const SESSION_KEY = 'xmas-auction-player';

interface Session {
  code: string;
  name: string;
  playerId: string;
}

function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    return s && s.code && s.playerId ? s : null;
  } catch {
    return null;
  }
}

export function mountJoin(app: HTMLElement, presetCode: string): Page {
  let session = loadSession();
  let client: ClientTransport | null = null;
  /** つなぎ直したときに、古い接続の準備完了を無視するための番号 */
  let clientGen = 0;
  let state: GameState | null = null;
  let gameView: GameView | null = null;
  let online = false;
  /** 作成者から届いた商品の写真 */
  let images: (string | undefined)[] = [];
  let imageTimer: number | undefined;

  // URL にコードが付いていて、前回と違うゲームなら新規参加にする
  if (presetCode && session && session.code !== presetCode) session = null;

  function leave(): void {
    clientGen++;
    client?.destroy();
    client = null;
    state = null;
    gameView = null;
    session = null;
    images = [];
    localStorage.removeItem(SESSION_KEY);
    renderCodeEntry('');
  }

  function connect(s: Session): void {
    client?.destroy();
    client = null;
    online = false;
    renderConnecting(s);
    const gen = ++clientGen;
    createClient(s.code, s.playerId, {
      onConnected: () => {
        online = true;
        client?.send({ t: 'join', playerId: s.playerId, name: s.name });
      },
      onStage: (stage) => {
        const el = document.getElementById('connStage');
        if (!el) return;
        el.textContent =
          stage === 'server' ? t('join.stage.server') : stage === 'host' ? t('join.stage.host') : t('join.stage.slow');
      },
      onDisconnected: () => {
        online = false;
        toast(t('join.lost'), 'error');
        render();
      },
      onNotFound: () => {
        client?.destroy();
        client = null;
        if (state) return;
        toast(t('join.notFound'), 'error');
        localStorage.removeItem(SESSION_KEY);
        session = null;
        renderCodeEntry(s.code, s.name);
      },
      onMessage: (msg: HostMessage) => {
        if (msg.t === 'state') {
          const first = !state;
          state = msg.state;
          localStorage.setItem(SESSION_KEY, JSON.stringify(s));
          if (first) toast(t('join.joined', { game: state.gameName }));
          render();
        } else if (msg.t === 'image') {
          if (Number.isInteger(msg.index) && typeof msg.data === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(msg.data)) {
            images[msg.index] = msg.data;
            // 写真がまとめて届くので、少し待ってから描き直す
            clearTimeout(imageTimer);
            imageTimer = window.setTimeout(() => state && render(), 120);
          }
        } else if (msg.t === 'error') {
          toast(tErr(msg), 'error');
        } else if (msg.t === 'rejected') {
          toast(tErr(msg), 'error');
          client?.destroy();
          client = null;
          state = null;
          localStorage.removeItem(SESSION_KEY);
          session = null;
          renderCodeEntry(s.code, s.name);
        }
      },
    }).then((c) => {
      if (gen !== clientGen) c.destroy();
      else client = c;
    });
  }

  function render(): void {
    if (!session) return renderCodeEntry(presetCode);
    if (!state) return renderConnecting(session);
    if (state.phase === 'lobby') return renderWaiting(state, session);
    if (state.phase === 'finished') return renderFinished(state, session);
    renderGame(state, session);
  }

  // ---------- コード入力 ----------
  function renderCodeEntry(code: string, name = ''): void {
    gameView = null;
    app.innerHTML = `
      <form class="join" id="joinForm" autocomplete="off">
        <h1>${t('join.title')}</h1>
        <div class="code-boxes">
          ${Array.from({ length: CODE_LENGTH }, (_, i) => `<input maxlength="1" data-i="${i}" aria-label="${t('join.codeAria', { n: i + 1 })}" autocapitalize="characters" />`).join('')}
        </div>
        <div class="name-row">
          <input id="name" placeholder="${t('join.namePh')}" maxlength="20" />
          <button class="btn" type="submit">${t('join.submit')}</button>
        </div>
        <p class="muted fit">${t('join.hint')}</p>
      </form>`;
    const boxes = [...app.querySelectorAll<HTMLInputElement>('.code-boxes input')];
    const nameInput = $('#name', app) as HTMLInputElement;
    nameInput.value = name || localStorage.getItem('xmas-auction-last-name') || '';

    const fill = (text: string, from = 0) => {
      const chars = normalizeCode(text).split('');
      chars.forEach((c, k) => {
        if (boxes[from + k]) boxes[from + k].value = c;
      });
      boxes.forEach((b) => b.classList.toggle('filled', !!b.value));
      const nextEmpty = boxes.find((b) => !b.value);
      (nextEmpty ?? nameInput).focus();
    };
    if (code) fill(code);
    else boxes[0].focus();

    boxes.forEach((b, i) => {
      b.addEventListener('input', () => {
        const v = normalizeCode(b.value);
        b.value = '';
        if (v) fill(v, i);
        else b.classList.remove('filled');
      });
      b.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !b.value && i > 0) {
          boxes[i - 1].value = '';
          boxes[i - 1].classList.remove('filled');
          boxes[i - 1].focus();
          e.preventDefault();
        }
      });
      b.addEventListener('paste', (e) => {
        e.preventDefault();
        fill(e.clipboardData?.getData('text') ?? '', i);
      });
    });

    $('#joinForm', app).addEventListener('submit', (e) => {
      e.preventDefault();
      const c = boxes.map((b) => b.value).join('');
      const n = nameInput.value.trim();
      if (c.length !== CODE_LENGTH) return toast(t('join.err.code'), 'error');
      if (!n) return toast(t('join.err.name'), 'error');
      localStorage.setItem('xmas-auction-last-name', n);
      session = { code: c, name: n, playerId: randomId() };
      connect(session);
    });
  }

  function renderConnecting(s: Session): void {
    gameView = null;
    app.innerHTML = `
      <section class="waiting">
        <h1>Connecting…</h1>
        <p>${t('join.connectingTo', { code: `<b style="letter-spacing:.15em">${esc(s.code)}</b>` })}</p>
        <p class="muted" id="connStage">${t('join.stage.server')}</p>
        <div class="snow-dots"><span></span><span></span><span></span></div>
        <p><button class="btn secondary" id="cancel">${t('join.cancel')}</button></p>
      </section>`;
    $('#cancel', app).addEventListener('click', leave);
  }

  function renderWaiting(st: GameState, s: Session): void {
    gameView = null;
    const me = st.players.find((p) => p.id === s.playerId);
    app.innerHTML = `
      <section class="waiting">
        <h1 class="fit">${esc(st.gameName)}</h1>
        <p class="fit">${t('join.welcome', { name: `<b>${esc(me?.name ?? s.name)}</b>` })}</p>
        <div class="money-badge">${t('join.money', { money: yen(me?.money ?? st.initialMoney) })}</div>
        <p class="fit">${t('join.waitStart')}</p>${st.hostName ? `<p class="muted fit">${esc(t('host.by', { name: st.hostName }))}</p>` : ''}
        <div class="snow-dots"><span></span><span></span><span></span></div>
        <div class="card" style="margin-top:24px;text-align:left">
          <b>${t('join.items', { n: st.items.length })}</b>
          <table class="board"><tbody>
            ${st.items.map((it, i) => `<tr><td>${i + 1}</td><td><div class="thumb-cell">${images[i] ? `<span class="thumb" style="background-image:url('${esc(images[i]!)}')"></span>` : ''}<span class="fit">${esc(it.name)}</span></div></td><td class="num">${t('join.min', { price: yen(it.minPrice) })}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="card" style="margin-top:16px;text-align:left">
          <b>${t('join.players', { n: st.players.length })}</b>
          <ul class="player-list">${st.players.map((p) => `<li class="${p.connected ? '' : 'off'}">${esc(p.name)}</li>`).join('')}</ul>
        </div>
        <p>${online ? '' : `<span class="status err">${t('join.reconnecting')}</span>`}</p>
        <p><button class="btn secondary" id="leave">${t('join.leave')}</button></p>
      </section>`;
    $('#leave', app).addEventListener('click', leave);
  }

  function renderGame(st: GameState, s: Session): void {
    if (!gameView) {
      gameView = new GameView({
        meId: s.playerId,
        onBid: (amount) => (online ? client?.send({ t: 'bid', amount }) : toast(t('join.offline'), 'error')),
        onPass: () => client?.send({ t: 'pass' }),
      });
      app.innerHTML = '';
      app.appendChild(gameView.el);
      const status = document.createElement('p');
      status.className = 'center';
      status.id = 'netStatus';
      app.appendChild(status);
    }
    gameView.update(st, images);
    $('#netStatus', app).innerHTML = online ? '' : `<span class="status err">${t('join.reconnecting')}</span>`;
  }

  function renderFinished(st: GameState, s: Session): void {
    gameView = null;
    app.innerHTML = `${resultsHtml(st, s.playerId)}<p class="center"><button class="btn secondary" id="leave">${t('join.another')}</button></p>`;
    $('#leave', app).addEventListener('click', leave);
  }

  if (session) connect(session);
  else render();

  return {
    cleanup: () => {
      clientGen++;
      client?.destroy();
    },
    rerender: () => {
      gameView = null;
      // 接続中・コード入力中の画面は入力内容を保つため作り直さない
      if (state) render();
      else if (!session) {
        const name = (document.getElementById('name') as HTMLInputElement | null)?.value ?? '';
        const code = [...app.querySelectorAll<HTMLInputElement>('.code-boxes input')].map((b) => b.value).join('');
        renderCodeEntry(code || presetCode, name);
      }
    },
  };
}
