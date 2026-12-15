import type { GameState } from './types';
import { t } from './i18n';
import { esc, yen } from './util';

export function resultsHtml(s: GameState, meId: string | null): string {
  const me = meId ? s.players.find((p) => p.id === meId) : undefined;
  const myWins = me ? s.results.filter((r) => r.winnerId === me.id) : [];
  const ranking = [...s.players].sort((a, b) => b.money - a.money);
  return `
    <section class="results game">
      <h1>Merry Christmas!</h1>
      <p class="center fit">${t('res.ended', { game: esc(s.gameName) })}</p>
      ${
        me
          ? `<div class="card center" style="margin-bottom:20px">
              <div>${t('res.yours', { name: esc(me.name) })}</div>
              <div class="money-badge">${t('res.left', { money: yen(me.money) })}</div>
              <div>${myWins.length ? t('game.wonItems', { items: myWins.map((r) => `${esc(r.itemName)} (${yen(r.price)})`).join(t('game.sep')) }) : t('res.none')}</div>
            </div>`
          : ''
      }
      <div class="card">
        <b>${t('res.results')}</b>
        <table class="board">
          <thead><tr><th>#</th><th>${t('res.col.item')}</th><th>${t('res.col.winner')}</th><th class="num">${t('res.col.price')}</th></tr></thead>
          <tbody>
            ${s.results
              .map(
                (r) => `<tr><td>${r.itemIndex + 1}</td><td>${esc(r.itemName)}</td><td>${r.winnerName ? esc(r.winnerName) : `<span class="muted">${t('res.unsold')}</span>`}</td><td class="num">${r.winnerId ? yen(r.price) : '-'}</td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div class="card" style="margin-top:20px">
        <b>${t('res.balances')}</b>
        <table class="board">
          <thead><tr><th>${t('host.col.name')}</th><th class="num">${t('res.col.spent')}</th><th class="num">${t('res.col.left')}</th></tr></thead>
          <tbody>
            ${ranking
              .map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${yen(s.initialMoney - p.money)}</td><td class="num">${yen(p.money)}</td></tr>`)
              .join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}
