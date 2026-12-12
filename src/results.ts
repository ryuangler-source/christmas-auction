import type { GameState } from './types';
import { esc, yen } from './util';

export function resultsHtml(s: GameState, meId: string | null): string {
  const me = meId ? s.players.find((p) => p.id === meId) : undefined;
  const myWins = me ? s.results.filter((r) => r.winnerId === me.id) : [];
  const ranking = [...s.players].sort((a, b) => b.money - a.money);
  return `
    <section class="results game">
      <h1>Merry Christmas!</h1>
      <p class="center">「${esc(s.gameName)}」のオークションが終了しました</p>
      ${
        me
          ? `<div class="card center" style="margin-bottom:20px">
              <div>${esc(me.name)} さんの結果</div>
              <div class="money-badge">残り ${yen(me.money)}</div>
              <div>${myWins.length ? `落札した商品：${myWins.map((r) => `${esc(r.itemName)}(${yen(r.price)})`).join('、')}` : '落札した商品はありません'}</div>
            </div>`
          : ''
      }
      <div class="card">
        <b>落札結果</b>
        <table class="board">
          <thead><tr><th>#</th><th>商品</th><th>落札者</th><th class="num">落札価格</th></tr></thead>
          <tbody>
            ${s.results
              .map(
                (r) => `<tr><td>${r.itemIndex + 1}</td><td>${esc(r.itemName)}</td><td>${r.winnerName ? esc(r.winnerName) : '<span class="muted">流札</span>'}</td><td class="num">${r.winnerId ? yen(r.price) : '-'}</td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
      <div class="card" style="margin-top:20px">
        <b>参加者の残高</b>
        <table class="board">
          <thead><tr><th>名前</th><th class="num">使った金額</th><th class="num">残り</th></tr></thead>
          <tbody>
            ${ranking
              .map((p) => `<tr><td>${esc(p.name)}</td><td class="num">${yen(s.initialMoney - p.money)}</td><td class="num">${yen(p.money)}</td></tr>`)
              .join('')}
          </tbody>
        </table>
      </div>
    </section>`;
}
