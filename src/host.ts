// 1つ目の画面:作成者ページ
import type { DataConnection } from 'peerjs';
import * as engine from './engine';
import { GameView } from './gameView';
import { HostRoom } from './net';
import { resultsHtml } from './results';
import type { ClientMessage, GameState, Item } from './types';
import { toast, type Cleanup } from './ui';
import { $, CODE_LENGTH, esc, normalizeCode, parseAmount, randomCode, yen } from './util';

const STORAGE_KEY = 'xmas-auction-host';
const DRAFT_KEY = 'xmas-auction-host-draft';

interface Draft {
  gameName: string;
  money: string;
  code: string;
  items: { name: string; price: string }[];
}

function loadDraft(): Draft {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? '');
    if (d && Array.isArray(d.items)) return d;
  } catch {
    /* 初回 */
  }
  return { gameName: '', money: '100,000', code: randomCode(), items: [{ name: '', price: '' }] };
}

export function mountHost(app: HTMLElement): Cleanup {
  let state: GameState | null = null;
  try {
    state = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    state = null;
  }
  let room: HostRoom | null = null;
  let roomStatus: 'connecting' | 'open' | 'error' = 'connecting';
  let roomError = '';
  const connPlayer = new Map<DataConnection, string>();
  let gameView: GameView | null = null;

  // ---------- 通信 ----------
  function save(): void {
    if (state) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function broadcast(): void {
    if (!state || !room) return;
    for (const conn of room.conns) {
      const pid = connPlayer.get(conn);
      if (pid) room.send(conn, { t: 'state', state, you: pid });
    }
  }

  function changed(): void {
    save();
    broadcast();
    render();
  }

  function openRoom(): void {
    if (!state) return;
    roomStatus = 'connecting';
    room = new HostRoom(state.code, {
      onOpen: () => {
        roomStatus = 'open';
        render();
      },
      onError: (message) => {
        roomStatus = 'error';
        roomError = message;
        render();
        toast(message, 'error');
      },
      onClose: (conn) => {
        const pid = connPlayer.get(conn);
        connPlayer.delete(conn);
        if (state && pid && ![...connPlayer.values()].includes(pid)) {
          engine.setConnected(state, pid, false);
          // 抜けた人がいて残り全員が No なら落札
          if (state.phase === 'bidding' && state.leaderId && engine.everyoneElsePassed(state)) engine.sell(state);
          changed();
        }
      },
      onMessage: (conn, msg) => handleMessage(conn, msg),
    });
  }

  function handleMessage(conn: DataConnection, msg: ClientMessage): void {
    if (!state || !room) return;
    if (msg.t === 'join') {
      const name = String(msg.name ?? '').trim().slice(0, 20);
      const known = state.players.some((p) => p.id === msg.playerId);
      if (!known && state.phase !== 'lobby') {
        room.send(conn, { t: 'rejected', message: 'ゲームはすでに始まっています。' });
        return;
      }
      if (!name) {
        room.send(conn, { t: 'rejected', message: '名前を入力してください。' });
        return;
      }
      const r = engine.addPlayer(state, String(msg.playerId), name);
      if (!r.ok) {
        room.send(conn, { t: 'rejected', message: r.message });
        return;
      }
      connPlayer.set(conn, String(msg.playerId));
      changed();
      return;
    }
    const pid = connPlayer.get(conn);
    if (!pid) return;
    if (msg.t === 'bid') {
      const r = engine.placeBid(state, pid, Math.floor(Number(msg.amount)));
      if (!r.ok) room.send(conn, { t: 'error', message: r.message });
      else changed();
    } else if (msg.t === 'pass') {
      engine.pass(state, pid);
      changed();
    }
  }

  // ---------- 画面 ----------
  function render(): void {
    if (!state) return renderSetup();
    if (state.phase === 'lobby') return renderLobby();
    if (state.phase === 'finished') return renderFinished();
    renderGame();
  }

  function statusHtml(): string {
    if (roomStatus === 'open') return '<span class="status on">参加受付中</span>';
    if (roomStatus === 'error') return `<span class="status err">${esc(roomError)}</span>`;
    return '<span class="status">接続中…</span>';
  }

  function renderSetup(): void {
    gameView = null;
    const d = loadDraft();
    app.innerHTML = `
      <form id="setup">
        <section class="host-top">
          <div class="fields">
            <label class="field"><span>Game Name</span><input name="gameName" placeholder="例:クリスマス会 2026" maxlength="40" required /></label>
            <label class="field"><span>Game Assets</span><input name="money" inputmode="numeric" placeholder="各プレイヤーの所持金" required /></label>
            <div class="field"><span>Game Code</span>
              <div class="code-wrap">
                <input name="code" maxlength="${CODE_LENGTH}" placeholder="6文字" autocomplete="off" required />
                <button type="button" class="mini-btn" id="regen">自動作成</button>
              </div>
            </div>
          </div>
          <button class="start-btn" type="submit">OPEN<small>参加受付を開始</small></button>
        </section>
        <section class="goods-box">
          <div class="goods-head"><div>Goods</div><div>Price</div><span></span></div>
          <div id="rows"></div>
          <div class="add-row"><button type="button" class="plus-btn" id="addRow" aria-label="商品を追加">+</button></div>
        </section>
      </form>`;
    const form = $('#setup', app) as HTMLFormElement;
    const f = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
    f('gameName').value = d.gameName;
    f('money').value = d.money;
    f('code').value = d.code;
    const rows = $('#rows', app);

    const addRow = (name = '', price = '') => {
      const row = document.createElement('div');
      row.className = 'goods-row';
      row.innerHTML = `<input data-name placeholder="商品名" maxlength="40" /><input data-price inputmode="numeric" placeholder="最低価格" /><button type="button" class="row-del" aria-label="削除">×</button>`;
      ($('[data-name]', row) as HTMLInputElement).value = name;
      ($('[data-price]', row) as HTMLInputElement).value = price;
      $('.row-del', row).addEventListener('click', () => {
        if (rows.children.length > 1) row.remove();
        else row.querySelectorAll('input').forEach((i) => (i.value = ''));
        persist();
      });
      rows.appendChild(row);
      return row;
    };
    d.items.forEach((it) => addRow(it.name, it.price));

    const collect = (): Draft => ({
      gameName: f('gameName').value,
      money: f('money').value,
      code: f('code').value,
      items: [...rows.children].map((r) => ({
        name: ($('[data-name]', r) as HTMLInputElement).value,
        price: ($('[data-price]', r) as HTMLInputElement).value,
      })),
    });
    const persist = () => localStorage.setItem(DRAFT_KEY, JSON.stringify(collect()));

    form.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.name === 'code') t.value = normalizeCode(t.value);
      if (t.name === 'money' || t.hasAttribute('data-price')) {
        const n = parseAmount(t.value);
        t.value = n ? yen(n) : '';
      }
      persist();
    });
    $('#addRow', app).addEventListener('click', () => {
      ($('[data-name]', addRow()) as HTMLInputElement).focus();
      persist();
    });
    $('#regen', app).addEventListener('click', () => {
      f('code').value = randomCode();
      persist();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = collect();
      const money = parseAmount(d.money);
      const code = normalizeCode(d.code);
      const items: Item[] = d.items
        .filter((i) => i.name.trim())
        .map((i) => ({ name: i.name.trim(), minPrice: parseAmount(i.price) }));
      if (!d.gameName.trim()) return toast('Game Name を入力してください', 'error');
      if (money <= 0) return toast('Game Assets(所持金)を入力してください', 'error');
      if (code.length !== CODE_LENGTH) return toast(`Game Code は${CODE_LENGTH}文字の英数字にしてください`, 'error');
      if (items.length === 0) return toast('商品を1つ以上登録してください', 'error');
      const tooHigh = items.find((i) => i.minPrice > money);
      if (tooHigh) return toast(`「${tooHigh.name}」の最低価格が所持金を超えています`, 'error');
      state = engine.createGame(d.gameName.trim(), money, code, items);
      save();
      openRoom();
      render();
    });
  }

  function renderLobby(): void {
    if (!state) return;
    gameView = null;
    const s = state;
    const joinUrl = `${location.origin}${location.pathname}#/?code=${s.code}`;
    app.innerHTML = `
      <section class="host-top">
        <div class="fields">
          <div class="field"><span>Game Name</span><b>${esc(s.gameName)}</b></div>
          <div class="field"><span>Game Assets</span><b>${yen(s.initialMoney)}</b></div>
          <div class="field"><span>Game Code</span><b style="letter-spacing:.2em">${s.code}</b></div>
          <div>${statusHtml()}</div>
        </div>
        <button class="start-btn" id="start" ${s.players.some((p) => p.connected) && roomStatus === 'open' ? '' : 'disabled'}>START<small>${s.players.length}人が参加中</small></button>
      </section>
      <section class="goods-box">
        <div class="goods-head"><div>Goods</div><div>Price</div><span></span></div>
        ${s.items.map((i) => `<div class="goods-row"><div class="cell">${esc(i.name)}</div><div class="cell">${yen(i.minPrice)}</div><span></span></div>`).join('')}
      </section>
      <section class="lobby">
        <div class="card center">
          <div>参加者はこのコードを入力してください</div>
          <div class="big-code">${s.code}</div>
          <div class="muted" style="word-break:break-all">参加ページ：<a href="${esc(joinUrl)}" target="_blank" rel="noopener">${esc(joinUrl)}</a></div>
        </div>
        <div class="card">
          <b>参加者(${s.players.length}人)</b>
          ${
            s.players.length
              ? `<ul class="player-list">${s.players.map((p) => `<li class="${p.connected ? '' : 'off'}">${esc(p.name)}</li>`).join('')}</ul>`
              : '<p class="muted">まだ誰も参加していません。参加者がコードを入力するとここに表示されます。</p>'
          }
        </div>
      </section>
      <p class="center"><button class="btn secondary" id="reset">ゲームを作り直す</button></p>`;
    $('#start', app).addEventListener('click', () => {
      if (!state) return;
      engine.startGame(state);
      changed();
    });
    $('#reset', app).addEventListener('click', resetGame);
  }

  function renderGame(): void {
    if (!state) return;
    const s = state;
    if (!gameView) {
      gameView = new GameView({ meId: null });
      app.innerHTML = '';
      app.appendChild(gameView.el);
      const extra = document.createElement('div');
      extra.id = 'hostExtra';
      app.appendChild(extra);
    }
    gameView.update(s);
    const isLast = s.currentIndex + 1 >= s.items.length;
    const passedCount = s.players.filter((p) => p.connected && p.id !== s.leaderId && s.passed.includes(p.id)).length;
    const othersCount = s.players.filter((p) => p.connected && p.id !== s.leaderId).length;
    $('#hostExtra', app).innerHTML = `
      <div class="host-controls">
        ${
          s.phase === 'bidding'
            ? `<button class="btn danger" id="sell">${s.leaderId ? 'ここで落札にする' : '流札にする'}</button>`
            : `<button class="btn" id="next">${isLast ? '結果を表示' : '次の商品へ'}</button>`
        }
      </div>
      <p class="center muted">${statusHtml()}　No を選んだ人：${passedCount} / ${othersCount}人(全員が No で自動的に落札)</p>
      <div class="card game" style="margin-top:12px">
        <b>参加者</b>
        <table class="board">
          <thead><tr><th>名前</th><th>状態</th><th class="num">所持金</th></tr></thead>
          <tbody>
            ${s.players
              .map((p) => {
                const tag = !p.connected
                  ? '<span class="tag off">離脱</span>'
                  : p.id === s.leaderId
                    ? '<span class="tag lead">最高入札</span>'
                    : s.passed.includes(p.id)
                      ? '<span class="tag">No</span>'
                      : '';
                return `<tr><td>${esc(p.name)}</td><td>${tag}</td><td class="num">${yen(p.money)}</td></tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
      <p class="center"><button class="btn secondary" id="reset">ゲームを終了して作り直す</button></p>`;
    document.getElementById('sell')?.addEventListener('click', () => {
      if (!state) return;
      engine.sell(state);
      changed();
    });
    document.getElementById('next')?.addEventListener('click', () => {
      if (!state) return;
      engine.nextItem(state);
      changed();
    });
    $('#reset', app).addEventListener('click', resetGame);
  }

  function renderFinished(): void {
    if (!state) return;
    gameView = null;
    app.innerHTML = `${resultsHtml(state, null)}<p class="center"><button class="btn" id="reset">新しいゲームを作る</button></p>`;
    $('#reset', app).addEventListener('click', resetGame);
  }

  function resetGame(): void {
    const btn = document.getElementById('reset') as HTMLButtonElement | null;
    if (btn && btn.dataset.confirm !== '1' && state?.phase !== 'finished') {
      btn.dataset.confirm = '1';
      btn.textContent = 'もう一度押すと現在のゲームを終了します';
      return;
    }
    room?.destroy();
    room = null;
    connPlayer.clear();
    state = null;
    localStorage.removeItem(STORAGE_KEY);
    render();
  }

  // 前回のゲームが残っていれば再開する(作成者がページを再読み込みしても続けられる)
  if (state) {
    state.players.forEach((p) => (p.connected = false));
    openRoom();
  }
  render();

  return () => {
    room?.destroy();
  };
}
