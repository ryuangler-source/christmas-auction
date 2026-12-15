// 1つ目の画面:作成者ページ
import type { DataConnection } from 'peerjs';
import QRCode from 'qrcode';
import * as engine from './engine';
import { GameView } from './gameView';
import { HostRoom } from './net';
import { resultsHtml } from './results';
import type { ClientMessage, ErrorInfo, GameState, Item } from './types';
import { t, tErr } from './i18n';
import { toast, type Page } from './ui';
import { $, CODE_LENGTH, esc, normalizeCode, parseAmount, randomCode, resizeImage, saveLocal, yen } from './util';

const STORAGE_KEY = 'xmas-auction-host';
const DRAFT_KEY = 'xmas-auction-host-draft';

interface Draft {
  gameName: string;
  money: string;
  code: string;
  items: { name: string; price: string; image?: string }[];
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

export function mountHost(app: HTMLElement, hostName?: string): Page {
  let state: GameState | null = null;
  try {
    state = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    state = null;
  }
  let room: HostRoom | null = null;
  let roomStatus: 'connecting' | 'open' | 'error' = 'connecting';
  let roomError: ErrorInfo | null = null;
  const connPlayer = new Map<DataConnection, string>();
  let gameView: GameView | null = null;
  let qrCache: { url: string; svg: string } | null = null;

  // ---------- 通信 ----------
  function save(): void {
    if (state && !saveLocal(STORAGE_KEY, state)) {
      // 写真で容量オーバーした場合は写真なしで保存
      saveLocal(STORAGE_KEY, { ...state, items: state.items.map(({ name, minPrice }) => ({ name, minPrice })) });
    }
  }

  /** 参加者に送る state(写真は重いので除く) */
  function publicState(s: GameState): GameState {
    return { ...s, items: s.items.map(({ name, minPrice }) => ({ name, minPrice })) };
  }

  function broadcast(): void {
    if (!state || !room) return;
    const pub = publicState(state);
    for (const conn of room.conns) {
      const pid = connPlayer.get(conn);
      if (pid) room.send(conn, { t: 'state', state: pub, you: pid });
    }
  }

  /** 参加した人に商品の写真を1枚ずつ送る */
  function sendImages(conn: DataConnection): void {
    if (!state || !room) return;
    state.items.forEach((it, index) => {
      if (it.image) room!.send(conn, { t: 'image', index, data: it.image });
    });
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
      onError: (error) => {
        roomStatus = 'error';
        roomError = error;
        render();
        toast(tErr(error), 'error');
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
        room.send(conn, { t: 'rejected', key: 'err.started' });
        return;
      }
      if (!name) {
        room.send(conn, { t: 'rejected', key: 'err.noName' });
        return;
      }
      const r = engine.addPlayer(state, String(msg.playerId), name);
      if (!r.ok) {
        room.send(conn, { t: 'rejected', key: r.key, params: r.params });
        return;
      }
      connPlayer.set(conn, String(msg.playerId));
      changed();
      sendImages(conn);
      return;
    }
    const pid = connPlayer.get(conn);
    if (!pid) return;
    if (msg.t === 'bid') {
      const r = engine.placeBid(state, pid, Math.floor(Number(msg.amount)));
      if (!r.ok) room.send(conn, { t: 'error', key: r.key, params: r.params });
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
    if (roomStatus === 'open') return `<span class="status on">${t('host.status.open')}</span>`;
    if (roomStatus === 'error') return `<span class="status err">${roomError ? esc(tErr(roomError)) : ''}</span>`;
    return `<span class="status">${t('host.status.connecting')}</span>`;
  }

  function renderSetup(): void {
    gameView = null;
    const d = loadDraft();
    app.innerHTML = `
      <form id="setup">
        <section class="host-top">
          <div class="fields">
            <label class="field"><span>${t('label.gameName')}</span><input name="gameName" maxlength="40" required /></label>
            <label class="field"><span>${t('label.gameAssets')}</span><input name="money" inputmode="numeric" required /></label>
            <div class="field"><span>${t('label.gameCode')}</span>
              <div class="code-wrap">
                <input name="code" maxlength="${CODE_LENGTH}" autocomplete="off" required />
                <button type="button" class="mini-btn" id="regen">${t('host.regen')}</button>
              </div>
            </div>
          </div>
          <button class="start-btn" type="submit">${t('host.openBtn')}<small>${t('host.open')}</small></button>
        </section>
        <section class="goods-box">
          <div class="goods-head"><div>${t('label.goods')}</div><div>${t('host.photo')}</div><div>${t('label.price')}</div></div>
          <div id="rows"></div>
          <div class="add-row"><button type="button" class="plus-btn" id="addRow" aria-label="${t('host.addItem')}">+</button></div>
        </section>
      </form>`;
    const form = $('#setup', app) as HTMLFormElement;
    const f = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
    f('gameName').value = d.gameName;
    f('money').value = d.money;
    f('code').value = d.code;
    const rows = $('#rows', app);

    const setPhoto = (row: HTMLElement, image: string) => {
      row.dataset.image = image;
      const box = $('.photo-cell', row);
      box.classList.toggle('has-photo', !!image);
      $('.photo-preview', box).style.backgroundImage = image ? `url("${image}")` : '';
    };

    const addRow = (name = '', price = '', image = '') => {
      const row = document.createElement('div');
      row.className = 'goods-row';
      row.innerHTML = `<input data-name maxlength="40" aria-label="${t('host.itemPh')}" />
        <label class="cell photo-cell" title="${t('host.addPhoto')}">
          <input type="file" accept="image/*" data-photo hidden />
          <span class="photo-preview"></span>
          <span class="photo-add" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path fill="currentColor" d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg></span>
          <span class="sr-only">${t('host.addPhoto')}</span>
          <button type="button" class="photo-remove" aria-label="${t('host.removePhoto')}">×</button>
        </label>
        <input data-price inputmode="numeric" aria-label="${t('host.pricePh')}" />
        <button type="button" class="row-del" aria-label="${t('host.delete')}">×</button>`;
      ($('[data-name]', row) as HTMLInputElement).value = name;
      ($('[data-price]', row) as HTMLInputElement).value = price;
      setPhoto(row, image);
      const fileInput = $('[data-photo]', row) as HTMLInputElement;
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) return;
        try {
          setPhoto(row, await resizeImage(file));
          persist();
        } catch {
          toast(t('host.err.image'), 'error');
        }
      });
      $('.photo-remove', row).addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setPhoto(row, '');
        persist();
      });
      $('.row-del', row).addEventListener('click', () => {
        if (rows.children.length > 1) row.remove();
        else {
          row.querySelectorAll<HTMLInputElement>('input[data-name], input[data-price]').forEach((i) => (i.value = ''));
          setPhoto(row, '');
        }
        persist();
      });
      rows.appendChild(row);
      return row;
    };
    d.items.forEach((it) => addRow(it.name, it.price, it.image ?? ''));

    const collect = (): Draft => ({
      gameName: f('gameName').value,
      money: f('money').value,
      code: f('code').value,
      items: [...rows.children].map((r) => ({
        name: ($('[data-name]', r) as HTMLInputElement).value,
        price: ($('[data-price]', r) as HTMLInputElement).value,
        image: (r as HTMLElement).dataset.image || undefined,
      })),
    });
    let warned = false;
    const persist = () => {
      if (!saveLocal(DRAFT_KEY, collect()) && !warned) {
        warned = true;
        toast(t('host.err.storage'), 'error');
      }
    };

    form.addEventListener('input', (e) => {
      const t = e.target as HTMLInputElement;
      if (t.type === 'file') return;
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
        .map((i) => ({ name: i.name.trim(), minPrice: parseAmount(i.price), ...(i.image ? { image: i.image } : {}) }));
      if (!d.gameName.trim()) return toast(t('host.err.name'), 'error');
      if (money <= 0) return toast(t('host.err.money'), 'error');
      if (code.length !== CODE_LENGTH) return toast(t('host.err.code', { n: CODE_LENGTH }), 'error');
      if (items.length === 0) return toast(t('host.err.items'), 'error');
      const tooHigh = items.find((i) => i.minPrice > money);
      if (tooHigh) return toast(t('host.err.tooHigh', { item: tooHigh.name }), 'error');
      state = engine.createGame(d.gameName.trim(), money, code, items);
      if (hostName) state.hostName = hostName;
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
          <div class="field"><span>${t('label.gameName')}</span><b>${esc(s.gameName)}</b></div>
          <div class="field"><span>${t('label.gameAssets')}</span><b>${yen(s.initialMoney)}</b></div>
          <div class="field"><span>${t('label.gameCode')}</span><b style="letter-spacing:.2em">${s.code}</b></div>
          <div>${statusHtml()}</div>
        </div>
        <button class="start-btn" id="start" ${s.players.some((p) => p.connected) && roomStatus === 'open' ? '' : 'disabled'}>${t('host.startBtn')}<small>${t('host.joined', { n: s.players.length })}</small></button>
      </section>
      <section class="qr-box">
        <div class="qr" id="qr" role="img" aria-label="${t('host.qrAria')}">${qrCache?.url === joinUrl ? qrCache.svg : ''}</div>
        <div class="qr-info">
          <div>${t('host.scanQr')}</div>
          <div class="big-code">${s.code}</div>
          <div class="muted" style="word-break:break-all">${t('host.joinPage')}<a href="${esc(joinUrl)}" target="_blank" rel="noopener">${esc(joinUrl)}</a></div>
        </div>
      </section>
      <section class="lobby single">
        <div class="card">
          <b>${t('host.players', { n: s.players.length })}</b>
          ${
            s.players.length
              ? `<ul class="player-list">${s.players.map((p) => `<li class="${p.connected ? '' : 'off'}">${esc(p.name)}</li>`).join('')}</ul>`
              : `<p class="muted">${t('host.noPlayers')}</p>`
          }
        </div>
      </section>
      <p class="center"><button class="btn secondary" id="reset">${t('host.recreate')}</button></p>`;
    if (qrCache?.url !== joinUrl) {
      // 参加ページのQRコード(端末内で生成するので外部サービスは使わない)
      QRCode.toString(joinUrl, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#1d1d1d', light: '#f5e6d3' } })
        .then((svg) => {
          qrCache = { url: joinUrl, svg };
          const el = document.getElementById('qr');
          if (el) el.innerHTML = svg;
        })
        .catch(() => {});
    }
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
            ? `<button class="btn danger" id="sell">${s.leaderId ? t('host.sellNow') : t('host.noSale')}</button>`
            : `<button class="btn" id="next">${isLast ? t('host.showResults') : t('host.next')}</button>`
        }
      </div>
      <p class="center muted">${statusHtml()}　${t('host.passCount', { a: passedCount, b: othersCount })}</p>
      <div class="card game" style="margin-top:12px">
        <b>${t('host.playersTitle')}</b>
        <table class="board">
          <thead><tr><th>${t('host.col.name')}</th><th>${t('host.col.state')}</th><th class="num">${t('host.col.money')}</th></tr></thead>
          <tbody>
            ${s.players
              .map((p) => {
                const tag = !p.connected
                  ? `<span class="tag off">${t('host.tag.off')}</span>`
                  : p.id === s.leaderId
                    ? `<span class="tag lead">${t('host.tag.lead')}</span>`
                    : s.passed.includes(p.id)
                      ? `<span class="tag">${t('host.tag.pass')}</span>`
                      : '';
                return `<tr><td>${esc(p.name)}</td><td>${tag}</td><td class="num">${yen(p.money)}</td></tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
      <p class="center"><button class="btn secondary" id="reset">${t('host.endAndRecreate')}</button></p>`;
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
    app.innerHTML = `${resultsHtml(state, null)}<p class="center"><button class="btn" id="reset">${t('host.newGame')}</button></p>`;
    $('#reset', app).addEventListener('click', resetGame);
  }

  function resetGame(): void {
    const btn = document.getElementById('reset') as HTMLButtonElement | null;
    if (btn && btn.dataset.confirm !== '1' && state?.phase !== 'finished') {
      btn.dataset.confirm = '1';
      btn.textContent = t('host.confirmReset');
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

  return {
    cleanup: () => room?.destroy(),
    rerender: () => {
      gameView = null;
      render();
    },
  };
}
