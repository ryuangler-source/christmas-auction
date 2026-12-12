# 🎄 Christmas Auction

クリスマスイベント用のリアルタイムオークションサイトです(TypeScript + Vite)。

公開URL: https://ryuangler-source.github.io/christmas-auction/

## 画面

| 画面 | URL | 内容 |
| --- | --- | --- |
| ① 作成者ページ | `#/host` | Game Name・Game Assets(各プレイヤーの所持金)・Game Code・Goods(商品)と Price(最低価格)を入力し、OPEN で受付開始、START でゲーム開始 |
| ② 参加者ページ | `#/`(トップ) | 6文字の Game-Code と名前を入力して参加。作成者が START を押すまで待機 |
| ③ ゲーム画面 | 自動で切り替わり | プロジェクト名・商品名・現在価格(リアルタイム更新)。Add?? に金額を入れて **Add** で入札、**No** で見送り |

## 遊び方

1. 作成者が `#/host` を開き、ゲーム名・所持金・コード・商品を入力して **OPEN**
2. 参加者はトップページでコードと名前を入力して参加(`#/?code=XXXXXX` のリンクならコード入力済み)
3. 作成者が **START** を押すとゲーム開始
4. 参加者は現在価格より高い金額で入札(所持金を超える額は不可)。最高入札者以外の全員が **No** を押すと自動で落札
5. 作成者は「ここで落札にする」で締め切り、「次の商品へ」で進行。最後の商品のあとに結果を表示

## 仕組み

- サーバーは不要です。作成者のブラウザが親機になり、参加者のブラウザと WebRTC([PeerJS](https://peerjs.com/))で直接つながります。
- **作成者のタブはゲーム中ずっと開いたままにしてください。** 再読み込みしてもゲームの状態は復元され、参加者は自動で再接続します。
- 接続の仲介には PeerJS の無料公開サーバーを使います。自前のサーバーを使う場合は `VITE_PEER_HOST` / `VITE_PEER_PORT` / `VITE_PEER_PATH` を設定してビルドします。

## 開発

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # dist/ に出力
```

`main` ブランチに push すると GitHub Actions で GitHub Pages に自動公開されます。
