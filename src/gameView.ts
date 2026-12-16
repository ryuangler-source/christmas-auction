// ゲーム画面(参加者と作成者で共通)
import type { GameState } from './types';
import { t } from './i18n';
import { $, esc, parseAmount, suggestNext, yen } from './util';

export interface GameViewOptions {
  /** 参加者として表示する場合は自分のID。作成者は null */
  meId: string | null;
  onBid?: (amount: number) => void;
  onPass?: () => void;
}

export class GameView {
  readonly el: HTMLElement;
  private lastKey = '';
  private lastSuggestKey = '';
  private amountEdited = false;

  constructor(private opts: GameViewOptions) {
    this.el = document.createElement('section');
    this.el.className = 'game';
    this.el.innerHTML = `
      <div class="progress" data-progress></div>
      <h1 class="game-title fit" data-title></h1>
      <div class="item-card" data-card>
        <span class="no" data-no></span>
        <span class="item-photo" data-photo></span>
        <span class="gift" aria-hidden="true" data-gift>🎁</span>
        <div data-banner></div>
      </div>
      <div class="item-name fit" data-item></div>
      <div class="price-grid">
        <div class="label">${t('game.nowPrice')}<small data-now-sub></small></div>
        <div class="pill now-price" data-now></div>
        <div class="leader-line fit" data-leader></div>
        ${
          opts.meId
            ? `<div class="label" data-add-label>${t('game.bidLabel')}</div>
               <form class="add-row-game" data-bid-form>
                 <input class="pill" data-amount inputmode="numeric" autocomplete="off" aria-label="${t('game.amountAria')}" />
                 <button class="pill go" type="submit" data-bid>${t('game.bidBtn')}</button>
                 <button class="pill no" type="button" data-pass>${t('game.pass')}</button>
               </form>`
            : ''
        }
      </div>
      <div class="wallet fit" data-wallet></div>
    `;

    if (opts.meId) {
      const amount = $('[data-amount]', this.el) as HTMLInputElement;
      amount.addEventListener('input', () => {
        this.amountEdited = true;
        const n = parseAmount(amount.value);
        amount.value = n ? yen(n) : '';
      });
      $('[data-bid-form]', this.el).addEventListener('submit', (e) => {
        e.preventDefault();
        const n = parseAmount(amount.value);
        if (n > 0) opts.onBid?.(n);
      });
      $('[data-pass]', this.el).addEventListener('click', () => opts.onPass?.());
    }
  }

  /** images は商品ごとの写真(参加者は別メッセージで受け取ったもの) */
  update(s: GameState, images: (string | undefined)[] = s.items.map((i) => i.image)): void {
    const item = s.items[s.currentIndex];
    const photo = images[s.currentIndex];
    const photoEl = $('[data-photo]', this.el);
    photoEl.style.backgroundImage = photo ? `url("${photo}")` : '';
    photoEl.hidden = !photo;
    $('[data-card]', this.el).classList.toggle('has-photo', !!photo);
    $('[data-gift]', this.el).hidden = !!photo;
    const me = this.opts.meId ? s.players.find((p) => p.id === this.opts.meId) : undefined;

    $('[data-progress]', this.el).innerHTML = s.items
      .map((_, i) => {
        const cls = i < s.currentIndex || (i === s.currentIndex && s.phase !== 'bidding') ? 'done' : i === s.currentIndex ? 'current' : '';
        return `<span class="${cls}">${i + 1}</span>`;
      })
      .join('');
    $('[data-title]', this.el).textContent = s.gameName;
    $('[data-no]', this.el).textContent = `No.${s.currentIndex + 1} / ${s.items.length}`;
    $('[data-item]', this.el).textContent = item?.name ?? '';

    // 現在価格(変わったら光らせる)
    const now = $('[data-now]', this.el);
    now.textContent = yen(s.currentPrice);
    const key = `${s.currentIndex}:${s.currentPrice}:${s.leaderId}`;
    if (this.lastKey && key !== this.lastKey) {
      now.classList.remove('flash');
      void now.offsetWidth;
      now.classList.add('flash');
    }
    if (this.lastKey.split(':')[0] !== String(s.currentIndex)) this.amountEdited = false;
    this.lastKey = key;

    $('[data-now-sub]', this.el).textContent = s.leaderId ? t('game.highest') : t('game.minimum');
    const leader = $('[data-leader]', this.el);
    if (s.leaderId) {
      leader.innerHTML = s.leaderId === this.opts.meId ? t('game.youLead') : t('game.leader', { name: esc(s.leaderName ?? '') });
    } else {
      leader.textContent = t('game.noBids');
    }

    // 落札・流札の表示
    const banner = $('[data-banner]', this.el);
    const result = s.results.find((r) => r.itemIndex === s.currentIndex);
    if (s.phase === 'sold' && result) {
      const mine = result.winnerId && result.winnerId === this.opts.meId;
      banner.innerHTML = result.winnerId
        ? `<div class="sold-banner"><div class="big">${t('game.sold')}</div><div class="who fit">${mine ? t('game.youWon') : t('game.wonBy', { name: esc(result.winnerName ?? '') })}</div><div>${yen(result.price)}</div></div>`
        : `<div class="sold-banner unsold"><div class="big">${t('game.noBid')}</div><div class="who">${t('game.unsold')}</div></div>`;
    } else {
      banner.innerHTML = '';
    }

    // 入札フォーム
    if (this.opts.meId) {
      const amount = $('[data-amount]', this.el) as HTMLInputElement;
      const bidBtn = $('[data-bid]', this.el) as HTMLButtonElement;
      const passBtn = $('[data-pass]', this.el) as HTMLButtonElement;
      const iAmLeader = s.leaderId === this.opts.meId;
      const passed = s.passed.includes(this.opts.meId);
      const canAct = s.phase === 'bidding' && !iAmLeader && !!me;
      const suggestion = suggestNext(s.currentPrice, !!s.leaderId);

      if (key !== this.lastSuggestKey) {
        const typed = parseAmount(amount.value);
        if (!this.amountEdited || typed <= s.currentPrice) {
          amount.value = yen(suggestion);
          this.amountEdited = false;
        }
        this.lastSuggestKey = key;
      }
      amount.disabled = !canAct;
      bidBtn.disabled = !canAct || (me ? me.money < (s.leaderId ? s.currentPrice + 1 : s.currentPrice) : true);
      passBtn.disabled = !canAct;
      passBtn.classList.toggle('on', passed);
      passBtn.textContent = passed ? `${t('game.pass')} ✓` : t('game.pass');
    }

    // 所持金
    const wallet = $('[data-wallet]', this.el);
    if (me) {
      const won = s.results.filter((r) => r.winnerId === me.id);
      wallet.innerHTML = `${t('game.wallet')} <b>${yen(me.money)}</b>${won.length ? `　/　${t('game.wonItems', { items: won.map((r) => esc(r.itemName)).join(t('game.sep')) })}` : ''}`;
    } else {
      wallet.textContent = '';
    }
  }
}
