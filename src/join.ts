// 2つ目の画面:参加者ページ(コード入力 → 待機 → 3つ目のゲーム画面)
import { GameView } from './gameView';
import { ClientConnection } from './net';
import { resultsHtml } from './results';
import type { GameState, HostMessage } from './types';
import { toast, type Cleanup } from './ui';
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

export function mountJoin(app: HTMLElement, presetCode: string): Cleanup {
  let session = loadSession();
  let client: ClientConnection | null = null;
  let state: GameState | null = null;
  let gameView: GameView | null = null;
  let online = false;

  // URL にコードが付いていて、前回と違うゲームなら新規参加にする
  if (presetCode && session && session.code !== presetCode) session = null;

  function leave(): void {
    client?.destroy();
    client = null;
    state = null;
    gameView = null;
    session = null;
    localStorage.removeItem(SESSION_KEY);
    renderCodeEntry('');
  }

  function connect(s: Session): void {
    client?.destroy();
    online = false;
    renderConnecting(s);
    client = new ClientConnection(s.code, {
      onConnected: () => {
        online = true;
        client?.send({ t: 'join', playerId: s.playerId, name: s.name });
      },
      onStage: (stage) => {
        const el = document.getElementById('connStage');
        if (!el) return;
        el.textContent =
          stage === 'server'
            ? '通信サーバーに接続しています…'
            : stage === 'host'
              ? '作成者のブラウザに接続しています…'
              : '時間がかかっています。作成者のページが開いたままか、通信環境を確認してください。自動で再試行しています…';
      },
      onDisconnected: () => {
        online = false;
        toast('接続が切れました。再接続しています…', 'error');
        render();
      },
      onNotFound: () => {
        client?.destroy();
        client = null;
        if (state) return;
        toast('ゲームが見つかりません。コードを確認してください。', 'error');
        localStorage.removeItem(SESSION_KEY);
        session = null;
        renderCodeEntry(s.code, s.name);
      },
      onMessage: (msg: HostMessage) => {
        if (msg.t === 'state') {
          const first = !state;
          state = msg.state;
          localStorage.setItem(SESSION_KEY, JSON.stringify(s));
          if (first) toast(`「${state.gameName}」に参加しました`);
          render();
        } else if (msg.t === 'error') {
          toast(msg.message, 'error');
        } else if (msg.t === 'rejected') {
          toast(msg.message, 'error');
          client?.destroy();
          client = null;
          state = null;
          localStorage.removeItem(SESSION_KEY);
          session = null;
          renderCodeEntry(s.code, s.name);
        }
      },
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
        <h1>Game-Code</h1>
        <div class="code-boxes">
          ${Array.from({ length: CODE_LENGTH }, (_, i) => `<input maxlength="1" data-i="${i}" aria-label="コード${i + 1}文字目" autocapitalize="characters" />`).join('')}
        </div>
        <div class="name-row">
          <input id="name" placeholder="あなたの名前(ニックネーム)" maxlength="20" />
          <button class="btn" type="submit">参加する</button>
        </div>
        <p class="muted">作成者から伝えられた6文字のコードを入力してください</p>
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
      if (c.length !== CODE_LENGTH) return toast('6文字のゲームコードを入力してください', 'error');
      if (!n) return toast('名前を入力してください', 'error');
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
        <p>ゲーム <b style="letter-spacing:.15em">${esc(s.code)}</b> に接続しています</p>
        <p class="muted" id="connStage">通信サーバーに接続しています…</p>
        <div class="snow-dots"><span></span><span></span><span></span></div>
        <p><button class="btn secondary" id="cancel">やめる</button></p>
      </section>`;
    $('#cancel', app).addEventListener('click', leave);
  }

  function renderWaiting(st: GameState, s: Session): void {
    gameView = null;
    const me = st.players.find((p) => p.id === s.playerId);
    app.innerHTML = `
      <section class="waiting">
        <h1>${esc(st.gameName)}</h1>
        <p>ようこそ、<b>${esc(me?.name ?? s.name)}</b> さん</p>
        <div class="money-badge">所持金 ${yen(me?.money ?? st.initialMoney)}</div>
        <p>作成者が <b>START</b> を押すとオークションが始まります</p>
        <div class="snow-dots"><span></span><span></span><span></span></div>
        <div class="card" style="margin-top:24px;text-align:left">
          <b>出品される商品(${st.items.length}点)</b>
          <table class="board"><tbody>
            ${st.items.map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}</td><td class="num">最低 ${yen(it.minPrice)}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="card" style="margin-top:16px;text-align:left">
          <b>参加者(${st.players.length}人)</b>
          <ul class="player-list">${st.players.map((p) => `<li class="${p.connected ? '' : 'off'}">${esc(p.name)}</li>`).join('')}</ul>
        </div>
        <p>${online ? '' : '<span class="status err">再接続中…</span>'}</p>
        <p><button class="btn secondary" id="leave">退出する</button></p>
      </section>`;
    $('#leave', app).addEventListener('click', leave);
  }

  function renderGame(st: GameState, s: Session): void {
    if (!gameView) {
      gameView = new GameView({
        meId: s.playerId,
        onBid: (amount) => (online ? client?.send({ t: 'bid', amount }) : toast('接続が切れています', 'error')),
        onPass: () => client?.send({ t: 'pass' }),
      });
      app.innerHTML = '';
      app.appendChild(gameView.el);
      const status = document.createElement('p');
      status.className = 'center';
      status.id = 'netStatus';
      app.appendChild(status);
    }
    gameView.update(st);
    $('#netStatus', app).innerHTML = online ? '' : '<span class="status err">再接続中…</span>';
  }

  function renderFinished(st: GameState, s: Session): void {
    gameView = null;
    app.innerHTML = `${resultsHtml(st, s.playerId)}<p class="center"><button class="btn secondary" id="leave">別のゲームに参加する</button></p>`;
    $('#leave', app).addEventListener('click', leave);
  }

  if (session) connect(session);
  else render();

  return () => client?.destroy();
}
