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

## 言語

日本語と英語に対応しています。右上のメニュー下部の「日本語 / English」で切り替えられます(ブラウザの言語設定で初期値が決まり、URL に `?lang=en` を付けても指定できます。例: `#/?lang=en`)。

## アカウント(Googleログイン)

ゲームを作るときにログインが必要になります(Googleアカウント、またはメールアドレスで登録)。左上のアイコンからログイン / ログアウトできます。Firebase Authentication を使っています。

設定方法:

1. [Firebase コンソール](https://console.firebase.google.com/)でプロジェクトを作成
2. 「Authentication」を開始し、ログイン方法で **Google** と **メール/パスワード** を有効にする
3. 「Authentication > 設定 > 承認済みドメイン」に `ryuangler-source.github.io` を追加
4. 「プロジェクトの設定 > マイアプリ」でウェブアプリを追加し、表示された `firebaseConfig` の値を `src/firebaseConfig.ts` に貼り付ける

`apiKey` が空のあいだはログイン機能がオフになり、誰でもゲームを作成できます。

## マイゲーム(Cloud Firestore)

ログインすると、作ったゲーム(商品・写真・設定)と過去の結果がアカウントに保存され、別の端末からも開けます。

設定方法:

1. Firebase コンソールの「Firestore Database」→「データベースを作成」(本番環境モード、ロケーションは `asia-northeast1` など)
2. 「ルール」タブに [`firestore.rules`](firestore.rules) の内容を貼り付けて「公開」(本人だけが自分のゲームを読み書きできるルール)

保存場所: `users/{uid}/games/{gameId}`(写真は `.../images/{番号}` に1枚ずつ)

## 仕組み

- 作成者のブラウザが親機になってゲームを進めます。**作成者のタブはゲーム中ずっと開いたままにしてください。** 再読み込みしてもゲームの状態は復元され、参加者は自動で参加し直します。
- Firebase を設定している場合、作成者と参加者のやり取りは Cloud Firestore(`rooms/{コード}`)経由で行います。参加者のログインは不要です。ルールは [`firestore.rules`](firestore.rules) をそのまま貼り付けてください。
- Firebase を設定していない場合は、WebRTC([PeerJS](https://peerjs.com/))の無料公開サーバーで直接つなぎます。自前のサーバーを使う場合は `VITE_PEER_HOST` / `VITE_PEER_PORT` / `VITE_PEER_PATH` を設定してビルドします。

## 開発

```bash
npm install
npm run dev     # http://localhost:5173
npm run build   # dist/ に出力
```

Firebase エミュレーターで試す場合は `VITE_FIREBASE_EMULATOR=1 npm run dev`(Auth: 9099、Firestore: 8080 に接続)。

`main` ブランチに push すると GitHub Actions で GitHub Pages に自動公開されます。
