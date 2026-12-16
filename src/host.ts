// 1つ目の画面:作成者ページ
import QRCode from 'qrcode';
import * as engine from './engine';
import { GameView } from './gameView';
import { createHostRoom, type HostTransport } from './net';
import { resultsHtml } from './results';
import type { ClientMessage, ErrorInfo, GameState, Item } from './types';
import { t, tErr } from './i18n';
import { toast, type Page } from './ui';
import * as cloud from './mygames';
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

export interface HostOptions {
  hostName?: string;
  /** ログイン中ならユーザーID(マイゲームに保存する) */
  uid?: string;
  /** 編集するマイゲームのID('new' で新規) */
  gameId?: string;
}

export function mountHost(app: HTMLElement, opts: HostOptions = {}): Page {
  const { hostName } = opts;
  /** マイゲームに保存するアカウント(保存できないときは undefined にして、この端末だけで作る) */
  let uid = opts.uid;
  /** 編集中のマイゲーム */
  let editingId: string | null = opts.gameId ?? null;
  let destroyed = false;
  let state: GameState | null = null;
  try {
    state = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    state = null;
  }
  let room: HostTransport | null = null;
  /** 部屋を開き直したときに、古い部屋の準備完了を無視するための番号 */
  let roomGen = 0;
  let roomStatus: 'connecting' | 'open' | 'error' = 'connecting';
  let roomError: ErrorInfo | null = null;
  const connPlayer = new Map<object, string>();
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
  function sendImages(conn: object): void {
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
    const gen = ++roomGen;
    // Firebase があれば Firestore 経由、なければ PeerJS 経由でつなぐ
    createHostRoom(state.code, uid ?? opts.uid, {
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
    }).then((r) => {
      if (gen !== roomGen || destroyed) r.destroy();
      else room = r;
    });
  }

  function handleMessage(conn: object, msg: ClientMessage): void {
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
    if (!state) {
      if (uid && !editingId) return renderList();
      return renderSetup();
    }
    if (state.phase === 'lobby') return renderLobby();
    if (state.phase === 'finished') return renderFinished();
    renderGame();
  }

  function statusHtml(): string {
    if (roomStatus === 'open') return `<span class="status on">${t('host.status.open')}</span>`;
    if (roomStatus === 'error') return `<span class="status err">${roomError ? esc(tErr(roomError)) : ''}</span>`;
    return `<span class="status">${t('host.status.connecting')}</span>`;
  }

  /** 設定画面を開く。マイゲームなら Firestore から読み込む */
  function renderSetup(): void {
    gameView = null;
    if (!uid || !editingId) return renderSetupWith(loadDraft(), []);
    if (editingId === 'new') {
      editingId = cloud.newGameId();
      history.replaceState(null, '', `#/host?game=${editingId}`);
      return renderSetupWith({ gameName: '', money: '100,000', code: randomCode(), items: [{ name: '', price: '' }] }, []);
    }
    app.innerHTML = loadingHtml();
    const id = editingId;
    cloud
      .loadGame(uid, id)
      .then((g) => {
        if (destroyed || state || editingId !== id) return;
        if (!g) {
          toast(t('my.notFound'), 'error');
          location.hash = '#/host';
          return;
        }
        renderSetupWith(g, g.results);
      })
      .catch((err) => showCloudError(err));
  }

  function loadingHtml(): string {
    return '<section class="waiting"><div class="snow-dots"><span></span><span></span><span></span></div></section>';
  }

  function showCloudError(err: unknown): void {
    console.error(err);
    if (destroyed) return;
    app.innerHTML = `<section class="waiting">
      <p>${t(cloud.cloudErrorKey(err))}</p>
      <p><button class="btn" id="localOnly">${t('my.localOnly')}</button></p>
      <p><button class="btn secondary" id="retry">${t('my.retry')}</button></p>
    </section>`;
    $('#localOnly', app).addEventListener('click', () => {
      // マイゲームを使わず、これまで通りこの端末だけでゲームを作る
      uid = undefined;
      editingId = null;
      history.replaceState(null, '', '#/host');
      render();
    });
    $('#retry', app).addEventListener('click', () => render());
  }

  function renderSetupWith(d: Draft, results: cloud.SavedResult[]): void {
    app.innerHTML = `
      ${uid ? `<p class="back-link"><a href="#/host">← ${t('my.title')}</a><span class="save-state" id="saveState"></span></p>` : ''}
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
      </form>
      ${results.length ? historyHtml(results) : ''}`;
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
          <input type="file" accept="image/*,.heic,.heif" data-photo hidden />
          <span class="photo-preview"></span>
          <span class="photo-add" aria-hidden="true"><svg viewBox="0 0 24 24" width="30" height="30"><path fill="currentColor" d="M9 3 7.2 5H4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/></svg></span>
          <span class="sr-only">${t('host.addPhoto')}</span>
          <button type="button" class="photo-remove" aria-label="${t('host.removePhoto')}"><svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
        </label>
        <input data-price inputmode="numeric" aria-label="${t('host.pricePh')}" />
        <button type="button" class="row-del" aria-label="${t('host.delete')}"><svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>`;
      ($('[data-name]', row) as HTMLInputElement).value = name;
      ($('[data-price]', row) as HTMLInputElement).value = price;
      setPhoto(row, image);
      const fileInput = $('[data-photo]', row) as HTMLInputElement;
      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (!file) return;
        const cell = $('.photo-cell', row);
        cell.classList.add('loading');
        try {
          setPhoto(row, await resizeImage(file));
          persist();
        } catch {
          toast(t('host.err.image'), 'error');
        } finally {
          cell.classList.remove('loading');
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
    let saveTimer: number | undefined;
    let saving: Promise<void> = Promise.resolve();
    const saveState = document.getElementById('saveState');
    const saveCloud = (): Promise<void> => {
      clearTimeout(saveTimer);
      if (!uid || !editingId) return Promise.resolve();
      const id = editingId;
      const owner = uid;
      const data = collect();
      if (saveState) saveState.textContent = t('my.saving');
      saving = saving
        .then(() => cloud.saveGame(owner, { id, ...data, items: data.items.map((i) => ({ name: i.name, price: i.price, ...(i.image ? { image: i.image } : {}) })) }))
        .then(() => {
          if (saveState) saveState.textContent = t('my.saved');
        })
        .catch((err) => {
          console.error(err);
          if (saveState) saveState.textContent = '';
          toast(t(cloud.cloudErrorKey(err)), 'error');
        });
      return saving;
    };
    const persist = () => {
      if (uid && editingId) {
        // マイゲームに自動保存(入力が止まって1秒後)
        clearTimeout(saveTimer);
        if (saveState) saveState.textContent = '';
        saveTimer = window.setTimeout(saveCloud, 1000);
        return;
      }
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
      if (uid && editingId) {
        state.savedGameId = editingId;
        void saveCloud();
      }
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
          <div class="fit">${t('host.scanQr')}</div>
          <div class="big-code">${s.code}</div>
          <div class="muted fit join-url">${t('host.joinPage')}<a href="${esc(joinUrl)}" target="_blank" rel="noopener">${esc(joinUrl)}</a></div>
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
      <p class="center muted fit">${statusHtml()}　${t('host.passCount', { a: passedCount, b: othersCount })}</p>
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
    saveResultOnce();
    app.innerHTML = `${resultsHtml(state, null)}<p class="center"><button class="btn" id="reset">${uid ? t('my.backToList') : t('host.newGame')}</button></p>`;
    $('#reset', app).addEventListener('click', resetGame);
  }

  /** 終わったゲームの結果をマイゲームに保存(1回だけ) */
  function saveResultOnce(): void {
    if (!state || !uid || !state.savedGameId || state.resultSaved) return;
    const s = state;
    s.resultSaved = true;
    save();
    cloud
      .addResult(uid, s.savedGameId!, {
        playedAt: Date.now(),
        sales: s.results,
        players: s.players.map((p) => ({ name: p.name, money: p.money })),
      })
      .then(() => toast(t('my.resultSaved')))
      .catch((err) => {
        s.resultSaved = false;
        save();
        toast(t(cloud.cloudErrorKey(err)), 'error');
      });
  }

  // ---------- マイゲーム一覧 ----------
  function renderList(): void {
    gameView = null;
    app.innerHTML = loadingHtml();
    cloud
      .listGames(uid!)
      .then((games) => {
        if (destroyed || state || editingId) return;
        app.innerHTML = `
          <section class="mygames">
            <h1>${t('my.title')}</h1>
            ${games.length ? '' : `<p class="muted center">${t('my.empty')}</p>`}
            <div class="game-list">
              ${games
                .map(
                  (g) => `<div class="game-pill-row">
                    <a class="game-pill" href="#/host?game=${encodeURIComponent(g.id)}">
                      <span class="name fit">${esc(g.gameName || t('my.untitled'))}</span>
                      <span class="meta">${t('my.meta', { items: g.itemCount, plays: g.resultCount })}</span>
                    </a>
                    <button type="button" class="game-del" data-del="${esc(g.id)}" aria-label="${t('my.delete')}">×</button>
                  </div>`,
                )
                .join('')}
              <a class="game-pill new" href="#/host?game=new">＋ ${t('my.new')}</a>
            </div>
          </section>`;
        app.querySelectorAll<HTMLButtonElement>('[data-del]').forEach((b) =>
          b.addEventListener('click', async () => {
            if (b.dataset.confirm !== '1') {
              b.dataset.confirm = '1';
              b.classList.add('confirm');
              b.textContent = t('my.confirmDelete');
              return;
            }
            b.disabled = true;
            try {
              await cloud.deleteGame(uid!, b.dataset.del!);
              renderList();
            } catch (err) {
              toast(t(cloud.cloudErrorKey(err)), 'error');
              b.disabled = false;
            }
          }),
        );
      })
      .catch((err) => showCloudError(err));
  }

  function historyHtml(results: cloud.SavedResult[]): string {
    const fmt = new Intl.DateTimeFormat(document.documentElement.lang === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });
    return `
      <section class="history">
        <h2>${t('my.history')}</h2>
        ${[...results]
          .sort((a, b) => b.playedAt - a.playedAt)
          .map(
            (r) => `<details class="history-item">
              <summary>${fmt.format(r.playedAt)}　<span class="muted">${t('my.playersN', { n: r.players.length })}</span></summary>
              <table class="board">
                <thead><tr><th>${t('res.col.item')}</th><th>${t('res.col.winner')}</th><th class="num">${t('res.col.price')}</th></tr></thead>
                <tbody>${r.sales
                  .map((x) => `<tr><td>${esc(x.itemName)}</td><td>${x.winnerName ? esc(x.winnerName) : `<span class="muted">${t('res.unsold')}</span>`}</td><td class="num">${x.winnerId ? yen(x.price) : '-'}</td></tr>`)
                  .join('')}</tbody>
              </table>
            </details>`,
          )
          .join('')}
      </section>`;
  }

  function resetGame(): void {
    const btn = document.getElementById('reset') as HTMLButtonElement | null;
    if (btn && btn.dataset.confirm !== '1' && state?.phase !== 'finished') {
      btn.dataset.confirm = '1';
      btn.textContent = t('host.confirmReset');
      return;
    }
    roomGen++;
    room?.destroy();
    room = null;
    connPlayer.clear();
    const wasSaved = state?.savedGameId;
    state = null;
    localStorage.removeItem(STORAGE_KEY);
    // マイゲームから始めたゲームなら一覧に戻る
    if (uid && wasSaved) {
      editingId = null;
      if (location.hash !== '#/host') {
        location.hash = '#/host';
        return;
      }
    }
    render();
  }

  // 前回のゲームが残っていれば再開する(作成者がページを再読み込みしても続けられる)
  if (state) {
    state.players.forEach((p) => (p.connected = false));
    openRoom();
  }
  render();

  return {
    cleanup: () => {
      destroyed = true;
      roomGen++;
      room?.destroy();
    },
    rerender: () => {
      gameView = null;
      render();
    },
  };
}
